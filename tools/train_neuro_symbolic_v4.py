#!/usr/bin/env python3
"""From-scratch Seq2Seq Encoder-Decoder Cross-Attention Scoped AST Transformer v4
+ Value Head + Autonomous Challenger Self-Play + DreamCoder Concept Discovery.

- Zero pretrained weights; initialized deterministically from seed 20261128.
- Architecture:
    * Ordered Subword+Word Sequence Encoder: 2 Bidirectional Pre-LN Transformer blocks (D=96, H=4, FF=192, S<=28)
    * Causal + Multi-Head Cross-Attention Scoped AST Decoder: 3 Pre-LN Transformer blocks (D=96, H=4, FF=192, CTX=26)
    * Dual Heads: 183-way Lexical-Scope Grammar-Constrained AST Policy Head + Execution-Outcome Value Head
- Phase 1: Supervised Foundation (106 families) + Compositional & Loop/LET Grammar (557 AST tasks, strictly 0% AST overlap
  with held-out Tier2/Tier3/Tier4B/Tier5B benchmarks) + Contrastive Value learning.
- Phase 2: 3 rounds of Execution-Verified Self-Play on 32 unlabeled curriculum challenges + 6 Autonomous Challenger tasks
  invented & verified via JVSLibraryLearner + MDL-positive DreamCoder macro concept extraction.
- Exports compact Int8 per-row Base64 quantized weights (`coding-transformer-v2-weights.json`, schema=4).
"""
import base64, collections, copy, json, math, pathlib, re, subprocess, sys, time
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

R = pathlib.Path(__file__).resolve().parent.parent
SEED = 20261128
D = 96
NH = 4
HD = 24
FF = 192
ENC_L = 2
DEC_L = 3
Q = 384
SUB_B = 512
WORD_V = 1536
SRC_CTX = 28
CTX = 26
VAL_H = 48
JOSA = set('은는이가을를의에로와과도만')
TOKEN_RE = re.compile(r'[가-힣a-z0-9_]+|[+\-*/%<>=]+')

MAX_SUB_PER_WORD = 20
DEVICE = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
torch.set_num_threads(4)
torch.manual_seed(SEED)
np.random.seed(SEED)


def load_grammar_spec():
    script = """
    const AST = require('./neuro-symbolic-ast');
    process.stdout.write(JSON.stringify({
      tokens: AST.TOKENS,
      sigCount: AST.SIGNATURES.length,
      eos: AST.EOS_ID,
      bos: AST.BOS_ID,
      vocabOut: AST.VOCAB_OUT
    }));
    """
    res = subprocess.run(['node', '-e', script], cwd=R, check=True, capture_output=True, text=True)
    return json.loads(res.stdout)


SPEC = load_grammar_spec()
TOKENS = SPEC['tokens']
TOKEN_NAMES = [t['name'] for t in TOKENS]
TOKEN_TO_ID = {t['name']: t['id'] for t in TOKENS}
SIG_COUNT = SPEC['sigCount']
EOS_ID = SPEC['eos']
BOS_ID = SPEC['bos']
VOCAB_OUT = SPEC['vocabOut']
EMBED_N = BOS_ID + 1


def fnv1a_cps(cps):
    h = 2166136261
    for cp in cps:
        h = ((h ^ cp) * 16777619) & 0xffffffff
    return h


def is_word_cp(cp):
    return (48 <= cp <= 57) or (97 <= cp <= 122) or (0xAC00 <= cp <= 0xD7A3)


def extract_features(prompt: str) -> np.ndarray:
    """Exact bit-for-bit match with coding-transformer-v2.js features(prompt)."""
    raw = list(str(prompt or '').lower().strip())[:240]
    q = np.zeros(Q, dtype=np.float32)
    non_ws = [ord(ch) for ch in raw if ch not in (' ', '\t', '\n', '\r')]
    count_a = 0
    for width in (1, 2, 3):
        for i in range(len(non_ws) - width + 1):
            h = 2166136261
            for k in range(width):
                h = ((h ^ non_ws[i + k]) * 16777619) & 0xffffffff
            q[h % 256] += 1.0
            count_a += 1
    if count_a > 0:
        q[:256] /= math.sqrt(count_a)

    words = []
    cur = []
    for ch in raw:
        cp = ord(ch)
        if is_word_cp(cp):
            cur.append(cp)
        elif cur:
            words.append(cur)
            cur = []
    if cur:
        words.append(cur)

    count_b = 0
    for i, w in enumerate(words):
        q[256 + (fnv1a_cps(w) % 128)] += 1.0
        count_b += 1
        if len(w) >= 3 and chr(w[-1]) in JOSA:
            stem = w[:-1]
            q[256 + (fnv1a_cps(stem) % 128)] += 1.0
            count_b += 1
        if i + 1 < len(words):
            bigram = w + [95] + words[i + 1]
            q[256 + (fnv1a_cps(bigram) % 128)] += 1.0
            count_b += 1
    if count_b > 0:
        q[256:] /= math.sqrt(count_b)
    return q


def build_word_vocab(sup_prompts, other_prompts):
    vocab = {'<unk>': 0}
    for weight_mul, plist in [(5, sup_prompts), (1, other_prompts)]:
        freq = collections.Counter()
        for p in plist:
            norm = re.sub(r'\s+', ' ', str(p or '').lower().strip())
            for w in (TOKEN_RE.findall(norm) or ['_empty_']):
                freq[w] += weight_mul
                stem = w
                while len(stem) >= 2 and stem[-1] in JOSA:
                    stem = stem[:-1]
                if stem != w:
                    freq[stem] += weight_mul
        for tok, _ in freq.most_common(WORD_V * 2):
            if len(vocab) >= WORD_V:
                break
            if tok not in vocab:
                vocab[tok] = len(vocab)
    return vocab


def tokenize_source(prompt: str, word_vocab: dict):
    """Exact match with coding-transformer-v2.js tokenizeSource(prompt, wordVocab)."""
    norm = re.sub(r'\s+', ' ', str(prompt or '').lower().strip())
    raw = (TOKEN_RE.findall(norm) or ['_empty_'])[:SRC_CTX - 1]
    out = []
    for w in raw:
        stem = w
        while len(stem) >= 2 and stem[-1] in JOSA:
            stem = stem[:-1]
        wid = word_vocab.get(w, word_vocab.get(stem, 0))
        wrapped = f'<{w}>'
        cps = [ord(ch) for ch in wrapped]
        sub_ids = []
        for n in (1, 2, 3):
            seq = cps[1:-1] if n == 1 else cps
            for i in range(0, len(seq) - n + 1):
                if len(sub_ids) >= MAX_SUB_PER_WORD:
                    break
                sub_ids.append(fnv1a_cps([n + 10, *seq[i:i + n]]) % SUB_B)
        out.append((wid, sub_ids))
    return out


def gelu_tanh(x):
    return F.gelu(x, approximate='tanh')


class EncoderBlock(nn.Module):
    def __init__(self, dropout=0.10):
        super().__init__()
        self.ln1 = nn.LayerNorm(D, eps=1e-5)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D, eps=1e-5)
        self.fc1 = nn.Linear(D, FF)
        self.fc2 = nn.Linear(FF, D)
        self.drop = nn.Dropout(dropout)

    def forward(self, x, src_pad_mask=None):
        B, S, _ = x.shape
        u = self.ln1(x)
        qkv = self.qkv(u).view(B, S, 3, NH, HD)
        q = qkv[:, :, 0].transpose(1, 2)
        k = qkv[:, :, 1].transpose(1, 2)
        v = qkv[:, :, 2].transpose(1, 2)
        scores = torch.matmul(q, k.transpose(-2, -1)) / math.sqrt(HD)
        if src_pad_mask is not None:
            scores = scores.masked_fill(src_pad_mask[:, None, None, :], -1e9)
        attn = torch.softmax(scores, dim=-1)
        mix = torch.matmul(attn, v).transpose(1, 2).contiguous().view(B, S, D)
        x = x + self.drop(self.proj(mix))
        v2 = self.ln2(x)
        x = x + self.drop(self.fc2(gelu_tanh(self.fc1(v2))))
        return x


class DecoderBlock(nn.Module):
    def __init__(self, dropout=0.10):
        super().__init__()
        self.ln1 = nn.LayerNorm(D, eps=1e-5)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.lnc = nn.LayerNorm(D, eps=1e-5)
        self.cq = nn.Linear(D, D)
        self.ckv = nn.Linear(D, 2 * D)
        self.cproj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D, eps=1e-5)
        self.fc1 = nn.Linear(D, FF)
        self.fc2 = nn.Linear(FF, D)
        self.drop = nn.Dropout(dropout)

    def forward(self, x, enc_out, src_pad_mask=None):
        B, T, _ = x.shape
        S = enc_out.shape[1]
        u1 = self.ln1(x)
        qkv = self.qkv(u1).view(B, T, 3, NH, HD)
        q = qkv[:, :, 0].transpose(1, 2)
        k = qkv[:, :, 1].transpose(1, 2)
        v = qkv[:, :, 2].transpose(1, 2)
        scores = torch.matmul(q, k.transpose(-2, -1)) / math.sqrt(HD)
        causal = torch.triu(torch.ones(T, T, device=x.device, dtype=torch.bool), diagonal=1)
        scores = scores.masked_fill(causal[None, None, :, :], -1e9)
        attn = torch.softmax(scores, dim=-1)
        mix = torch.matmul(attn, v).transpose(1, 2).contiguous().view(B, T, D)
        x = x + self.drop(self.proj(mix))

        uc = self.lnc(x)
        cq = self.cq(uc).view(B, T, NH, HD).transpose(1, 2)
        ckv = self.ckv(enc_out).view(B, S, 2, NH, HD)
        ck = ckv[:, :, 0].transpose(1, 2)
        cv = ckv[:, :, 1].transpose(1, 2)
        cscores = torch.matmul(cq, ck.transpose(-2, -1)) / math.sqrt(HD)
        if src_pad_mask is not None:
            cscores = cscores.masked_fill(src_pad_mask[:, None, None, :], -1e9)
        cattn = torch.softmax(cscores, dim=-1)
        cmix = torch.matmul(cattn, cv).transpose(1, 2).contiguous().view(B, T, D)
        x = x + self.drop(self.cproj(cmix))

        u2 = self.ln2(x)
        x = x + self.drop(self.fc2(gelu_tanh(self.fc1(u2))))
        return x


class OmegaSeq2SeqV4(nn.Module):
    def __init__(self, dropout=0.10):
        super().__init__()
        self.src_word_emb = nn.Embedding(WORD_V, D)
        self.src_sub_emb = nn.Embedding(SUB_B, D)
        self.g_drop = nn.Dropout(0.18)
        self.src_global = nn.Linear(Q, D)
        self.src_pos = nn.Embedding(SRC_CTX, D)
        self.enc_blocks = nn.ModuleList([EncoderBlock(dropout) for _ in range(ENC_L)])
        self.enc_final = nn.LayerNorm(D, eps=1e-5)

        self.embedding = nn.Embedding(EMBED_N, D)
        self.position = nn.Embedding(CTX, D)
        self.blocks = nn.ModuleList([DecoderBlock(dropout) for _ in range(DEC_L)])
        self.final = nn.LayerNorm(D, eps=1e-5)
        self.out = nn.Linear(D, VOCAB_OUT)
        self.val_fc1 = nn.Linear(D, VAL_H)
        self.val_fc2 = nn.Linear(VAL_H, 1)

    def encode_batch(self, g_feat, word_ids, sub_ids, sub_mask, src_pad_mask):
        B, S = src_pad_mask.shape
        cls_tok = self.src_global(self.g_drop(g_feat)).unsqueeze(1)
        if S > 1:
            sub_vecs = (self.src_sub_emb(sub_ids) * sub_mask.unsqueeze(-1)).sum(dim=2)
            w_vec = self.src_word_emb(word_ids) + sub_vecs
            seq = torch.cat([cls_tok, w_vec], dim=1)
        else:
            seq = cls_tok
        pos_ids = torch.arange(S, device=g_feat.device).unsqueeze(0)
        seq = seq + self.src_pos(pos_ids)
        for blk in self.enc_blocks:
            seq = blk(seq, src_pad_mask)
        return self.enc_final(seq)

    def decode_batch(self, dec_in, enc_out, src_pad_mask=None):
        B, T = dec_in.shape
        pos_ids = torch.arange(T, device=dec_in.device).unsqueeze(0)
        h = self.embedding(dec_in) + self.position(pos_ids) + enc_out[:, 0:1, :]
        for blk in self.blocks:
            h = blk(h, enc_out, src_pad_mask)
        fin = self.final(h)
        logits = self.out(fin)
        val_logits = self.val_fc2(gelu_tanh(self.val_fc1(fin))).squeeze(-1)
        return logits, val_logits


class ScopedGrammarHelper:
    """Exact bit-for-bit match with neuro-symbolic-ast.js lexical-scope grammar state machine."""
    def init_state(self):
        return (0, None, (), False)

    @staticmethod
    def child_env_for_slot(tok, cur_env, slot_idx):
        kind = tok.get('kind')
        if kind == 'let':
            if slot_idx == 0:
                return cur_env
            return (tok['bindType'], *cur_env[:1])
        if kind in ('fold', 'loop', 'scan'):
            if slot_idx == 2:
                return tuple(tok['envTypes'])
            return cur_env
        return cur_env

    def valid_next(self, state):
        pos, sig_id, stack, done = state
        if done:
            return []
        if pos == 0:
            return list(range(SIG_COUNT))
        if len(stack) == 0:
            return [EOS_ID]
        expected, cur_env = stack[-1]
        base_pending = len(stack) - 1
        max_new = (CTX - pos - 2) - base_pending
        if max_new < 0:
            return []
        sig = TOKENS[sig_id]
        valid = []
        for tid in range(SIG_COUNT, VOCAB_OUT - 1):
            tok = TOKENS[tid]
            if len(tok['args']) > max_new:
                continue
            kind = tok['kind']
            if kind == 'arg':
                if tok['argIndex'] < len(sig['params']) and sig['params'][tok['argIndex']] == expected:
                    valid.append(tid)
            elif kind == 'var':
                if tok['varIndex'] < len(cur_env) and cur_env[tok['varIndex']] == expected:
                    valid.append(tid)
            elif tok['ret'] == expected:
                valid.append(tid)
        return valid

    def advance(self, state, tid):
        pos, sig_id, stack, done = state
        if done:
            return state
        if tid == EOS_ID:
            return (pos + 1, sig_id, (), True)
        tok = TOKENS[tid]
        if pos == 0:
            return (1, tid, ((tok['ret'], ()),), False)
        _, cur_env = stack[-1]
        nxt = list(stack[:-1])
        if tok['kind'] not in ('arg', 'var'):
            for slot_i in range(len(tok['args']) - 1, -1, -1):
                nxt.append((tok['args'][slot_i], self.child_env_for_slot(tok, cur_env, slot_i)))
        return (pos + 1, sig_id, tuple(nxt), False)


GRAMMAR = ScopedGrammarHelper()


def encode_prompt_tensors(prompts, word_vocab):
    N = len(prompts)
    g_arr = np.zeros((N, Q), dtype=np.float32)
    tok_lists = []
    max_words = 1
    for i, p in enumerate(prompts):
        g_arr[i] = extract_features(p)
        tl = tokenize_source(p, word_vocab)
        tok_lists.append(tl)
        if len(tl) > max_words:
            max_words = len(tl)
    S = 1 + max_words
    w_arr = np.zeros((N, max_words), dtype=np.int64)
    sub_ids_arr = np.zeros((N, max_words, MAX_SUB_PER_WORD), dtype=np.int64)
    sub_msk_arr = np.zeros((N, max_words, MAX_SUB_PER_WORD), dtype=np.float32)
    pad_arr = np.ones((N, S), dtype=bool)
    pad_arr[:, 0] = False
    for i, tl in enumerate(tok_lists):
        for j, (wid, sids) in enumerate(tl):
            w_arr[i, j] = wid
            pad_arr[i, 1 + j] = False
            if sids:
                sc = np.float32(1.0 / math.sqrt(len(sids)))
                for k_idx, b in enumerate(sids[:MAX_SUB_PER_WORD]):
                    sub_ids_arr[i, j, k_idx] = b
                    sub_msk_arr[i, j, k_idx] = sc
    return (
        torch.from_numpy(g_arr),
        torch.from_numpy(w_arr),
        torch.from_numpy(sub_ids_arr),
        torch.from_numpy(sub_msk_arr),
        torch.from_numpy(pad_arr)
    )


def make_corrupted_ast(tok_ids, rng):
    """Creates a syntactically & lexically valid but semantically wrong AST for contrastive Value Head negative training."""
    names = [TOKEN_NAMES[i] for i in tok_ids]
    cands = []
    for idx in range(1, len(names)):
        cur = TOKENS[tok_ids[idx]]
        if cur['kind'] in ('arg', 'var'):
            continue
        for alt in TOKENS[SIG_COUNT:]:
            if alt['name'] == cur['name'] or alt['kind'] != cur['kind']:
                continue
            if alt['ret'] == cur.get('ret') and alt['args'] == cur.get('args') and alt.get('bindType') == cur.get('bindType'):
                mut = list(tok_ids)
                mut[idx] = alt['id']
                cands.append(mut)
    if cands:
        return cands[rng.integers(0, len(cands))]
    alt_sig = int((tok_ids[0] + 1) % SIG_COUNT)
    ret_t = TOKENS[alt_sig]['ret']
    term_map = {'int': 'C_0', 'bool': 'C_FALSE', 'arr': 'C_EMPTY_ARR', 'str': 'C_EMPTY_STR', 'sarr': 'C_EMPTY_SARR'}
    return [alt_sig, TOKEN_TO_ID[term_map[ret_t]]]


def pack_examples(records, word_vocab, include_negatives=True):
    rng = np.random.default_rng(SEED + len(records))
    all_recs = list(records)
    if include_negatives:
        for rec in records:
            p, tok_names, v_lbl = rec[0], rec[1], rec[2]
            if v_lbl > 0.5 and rng.random() < 0.22:
                ids = [TOKEN_TO_ID[t] for t in tok_names] if isinstance(tok_names[0], str) else list(tok_names)
                all_recs.append((p, make_corrupted_ast(ids, rng), 0.0, 1.0))

    prompts = [r[0] for r in all_recs]
    g_t, w_t, sid_t, smsk_t, pad_t = encode_prompt_tensors(prompts, word_vocab)
    N = len(all_recs)
    dec_in = torch.full((N, CTX), EOS_ID, dtype=torch.long)
    dec_tgt = torch.full((N, CTX), -100, dtype=torch.long)
    eos_pos = torch.zeros(N, dtype=torch.long)
    val_label = torch.ones(N, dtype=torch.float32)
    row_weight = torch.ones(N, dtype=torch.float32)

    for i, rec in enumerate(all_recs):
        tok_names, v_lbl = rec[1], rec[2]
        rw = rec[3] if len(rec) > 3 else 1.0
        ids = [TOKEN_TO_ID[t] for t in tok_names] if isinstance(tok_names[0], str) else list(tok_names)
        seq_in = [BOS_ID] + ids
        seq_out = ids + [EOS_ID]
        L_seq = min(CTX, len(seq_out))
        dec_in[i, :L_seq] = torch.tensor(seq_in[:L_seq], dtype=torch.long)
        if v_lbl > 0.5:
            dec_tgt[i, :L_seq] = torch.tensor(seq_out[:L_seq], dtype=torch.long)
        eos_pos[i] = L_seq - 1
        val_label[i] = v_lbl
        row_weight[i] = rw

    return {
        'g': g_t, 'w': w_t, 'sid': sid_t, 'smsk': smsk_t, 'pad': pad_t,
        'dec_in': dec_in, 'dec_tgt': dec_tgt, 'eos_pos': eos_pos, 'val_label': val_label, 'weight': row_weight
    }


@torch.no_grad()
def beam_decode_pytorch(model, prompt, word_vocab, beam_width=8):
    model.eval()
    g_t, w_t, sid_t, smsk_t, pad_t = encode_prompt_tensors([prompt], word_vocab)
    g_t, w_t, sid_t, smsk_t, pad_t = (
        g_t.to(DEVICE), w_t.to(DEVICE), sid_t.to(DEVICE), smsk_t.to(DEVICE), pad_t.to(DEVICE)
    )
    enc_out = model.encode_batch(g_t, w_t, sid_t, smsk_t, pad_t)

    beams = [([], GRAMMAR.init_state(), 0.0, 0.5, False)]
    token_prior = {}

    for pos in range(CTX):
        if all(b[4] for b in beams):
            break
        active_idx = [i for i, b in enumerate(beams) if not b[4]]
        next_beams = [b for b in beams if b[4]]
        if active_idx:
            B_act = len(active_idx)
            dec_in = torch.full((B_act, pos + 1), EOS_ID, dtype=torch.long, device=DEVICE)
            for bi, orig_i in enumerate(active_idx):
                seq = [BOS_ID] + beams[orig_i][0]
                dec_in[bi, :len(seq)] = torch.tensor(seq, dtype=torch.long, device=DEVICE)
            enc_rep = enc_out.expand(B_act, -1, -1)
            pad_rep = pad_t.expand(B_act, -1)
            logits, val_logits = model.decode_batch(dec_in, enc_rep, pad_rep)
            last_logits = logits[:, -1, :].cpu().numpy()
            last_vals = torch.sigmoid(val_logits[:, -1]).cpu().numpy()

            for bi, orig_i in enumerate(active_idx):
                toks, st, lp_sum, _, _ = beams[orig_i]
                valid = GRAMMAR.valid_next(st)
                if not valid:
                    continue
                lg = last_logits[bi, valid]
                m = float(lg.max())
                lse = m + math.log(float(np.exp(lg - m).sum()))
                lps = lg - lse
                bw = math.exp(max(-8.0, lp_sum))
                for vid, vlp in zip(valid, lps):
                    if SIG_COUNT <= vid < len(TOKENS):
                        nm = TOKEN_NAMES[vid]
                        pr = min(0.85, math.exp(float(vlp)) * bw)
                        if pr > token_prior.get(nm, 0.0):
                            token_prior[nm] = pr
                order = np.argsort(-lps)[:beam_width]
                val_p = float(last_vals[bi])
                for oi in order:
                    tid = valid[int(oi)]
                    nxt_st = GRAMMAR.advance(st, tid)
                    nxt_toks = toks if tid == EOS_ID else toks + [tid]
                    next_beams.append((nxt_toks, nxt_st, lp_sum + float(lps[int(oi)]), val_p, nxt_st[3]))

        def rank_key(b):
            vb = 0.06 * math.log(max(0.05, b[3])) if b[4] else 0.0
            return (b[2] / (max(1, len(b[0])) ** 0.45)) + vb

        next_beams.sort(key=rank_key, reverse=True)
        uniq, seen = [], set()
        for b in next_beams:
            k = (tuple(b[0]), b[4])
            if k not in seen:
                seen.add(k)
                uniq.append(b)
                if len(uniq) >= beam_width:
                    break
        beams = uniq

    cands = []
    for toks, _, lp, val_p, done in beams:
        if done and len(toks) >= 2:
            cands.append(([TOKEN_NAMES[i] for i in toks], lp, val_p))
    return cands, token_prior


@torch.no_grad()
def sample_rollouts_pytorch(model, prompt, word_vocab, num_samples=14, temp=0.85):
    model.eval()
    g_t, w_t, sid_t, smsk_t, pad_t = encode_prompt_tensors([prompt], word_vocab)
    g_t, w_t, sid_t, smsk_t, pad_t = (
        g_t.to(DEVICE), w_t.to(DEVICE), sid_t.to(DEVICE), smsk_t.to(DEVICE), pad_t.to(DEVICE)
    )
    enc_out = model.encode_batch(g_t, w_t, sid_t, smsk_t, pad_t).expand(num_samples, -1, -1)
    pad_rep = pad_t.expand(num_samples, -1)

    states = [GRAMMAR.init_state() for _ in range(num_samples)]
    seqs = [[] for _ in range(num_samples)]
    rng = np.random.default_rng(SEED + len(prompt))

    for pos in range(CTX):
        if all(s[3] for s in states):
            break
        dec_in = torch.full((num_samples, pos + 1), EOS_ID, dtype=torch.long, device=DEVICE)
        for i in range(num_samples):
            row = [BOS_ID] + seqs[i]
            dec_in[i, :len(row)] = torch.tensor(row[:pos + 1], dtype=torch.long, device=DEVICE)
        logits, _ = model.decode_batch(dec_in, enc_out, pad_rep)
        step_lg = logits[:, -1, :].cpu().numpy()
        for i in range(num_samples):
            if states[i][3]:
                continue
            valid = GRAMMAR.valid_next(states[i])
            if not valid:
                states[i] = (pos + 1, states[i][1], (), True)
                continue
            vlg = step_lg[i, valid] / temp
            vlg -= vlg.max()
            probs = np.exp(vlg)
            probs /= probs.sum()
            pick = int(rng.choice(valid, p=probs))
            states[i] = GRAMMAR.advance(states[i], pick)
            if pick != EOS_ID:
                seqs[i].append(pick)

    out = []
    seen = set()
    for s, st in zip(seqs, states):
        if st[3] and len(s) >= 2:
            tup = tuple(s)
            if tup not in seen:
                seen.add(tup)
                out.append([TOKEN_NAMES[i] for i in s])
    return out


def verify_and_explore_via_node(requests, concepts=None):
    """Evaluates candidate ASTs against oracle_tests and runs loop/conditional/concept CEGIS exploration."""
    payload = {'requests': requests, 'concepts': concepts or []}
    script = """
    const fs = require('fs');
    const SYN = require('./coding-synthesizer');
    const { requests, concepts } = JSON.parse(fs.readFileSync(0, 'utf8'));
    const out = requests.map(r => {
      const passed = [];
      const failed = [];
      for (const toks of r.candidates) {
        const v = SYN.verifyAST(toks, r.oracle_tests);
        if (!v.error && v.passed) passed.push(toks);
        else failed.push(toks);
      }
      if (!passed.length && r.allow_cegis) {
        const syn = SYN.synthesizeFromExamples(r.oracle_tests, {
          maxSize: r.max_size || 4,
          maxEvals: r.max_evals || 3200,
          tokenPrior: r.token_prior || null,
          concepts
        });
        if (!syn.error && syn.matches.length > 0) {
          passed.push(syn.matches[0].tokens);
        }
      }
      return { id: r.id, passed, failed: failed.slice(0, 4) };
    });
    process.stdout.write(JSON.stringify(out));
    """
    res = subprocess.run(['node', '-e', script], input=json.dumps(payload, ensure_ascii=False),
                         cwd=R, check=True, capture_output=True, text=True)
    return json.loads(res.stdout)


def run_autonomous_challenger_and_concepts(discovered_map):
    """Runs JVSLibraryLearner autonomous challenger cycle + extracts MDL-positive DreamCoder concepts."""
    payload = {'programs': [{'tokens': toks} for toks in discovered_map.values()]}
    script = """
    const fs = require('fs');
    const LIB = require('./coding-library-learner');
    const data = JSON.parse(fs.readFileSync(0, 'utf8'));
    const evo = LIB.runEvolutionCycle({ count: 6, seed: 20261128 });
    const mergedConcepts = LIB.extractConcepts(data.programs, { minSupport: 2, minSavedTokens: 1, maxConcepts: 16 });
    const seen = new Set();
    const concepts = [];
    for (const c of evo.concepts.concat(mergedConcepts)) {
      if (!seen.has(c.formula) && concepts.length < 16) {
        seen.add(c.formula);
        concepts.push(Object.assign({}, c, { id: 'CONCEPT_' + String(concepts.length + 1).padStart(2, '0') }));
      }
    }
    process.stdout.write(JSON.stringify({
      generated: evo.challengesCount,
      solvedCount: evo.solvedCount,
      details: evo.details,
      concepts
    }));
    """
    res = subprocess.run(['node', '-e', script], input=json.dumps(payload, ensure_ascii=False),
                         cwd=R, check=True, capture_output=True, text=True)
    return json.loads(res.stdout)


def expand_selfplay_prompts(base_prompts):
    swaps = [('배열', '목록'), ('배열', '리스트'), ('원소', '요소'), ('원소', '숫자'), ('정수', '숫자'), ('문자열', '문장')]
    suffixes = ['', ' 함수를 만들어줘', ' 코드를 작성해줘', ' 결과를 반환해줘', ' 계산해줘', ' 돌려줘']
    stems = list(base_prompts)
    for p in base_prompts:
        clean = p.replace(' 함수를 만들어줘', '').replace(' 구해줘', '').replace(' 반환해줘', '').replace(' 돌려줘', '').strip()
        if clean not in stems:
            stems.append(clean)
        for a, b in swaps:
            if a in clean:
                s2 = clean.replace(a, b, 1)
                if s2 not in stems:
                    stems.append(s2)
    out = []
    for st in stems:
        for s in suffixes:
            cand = (st + s).strip()
            if cand and cand not in out:
                out.append(cand)
    return out[:24]


def train_step_indices(model, pack, idx, optimizer, scheduler=None, label_smoothing=0.035):
    model.train()
    pad = pack['pad'][idx]
    active_s = int((~pad).sum(dim=0).nonzero()[-1].item()) + 1
    eos_pos = pack['eos_pos'][idx]
    active_t = int(eos_pos.max().item()) + 1

    g = pack['g'][idx].to(DEVICE)
    w = pack['w'][idx, :max(1, active_s - 1)].to(DEVICE)
    sid = pack['sid'][idx, :max(1, active_s - 1)].to(DEVICE)
    smsk = pack['smsk'][idx, :max(1, active_s - 1)].to(DEVICE)
    pad_b = pad[:, :max(2, active_s)].to(DEVICE)
    dec_in = pack['dec_in'][idx, :active_t].to(DEVICE)
    dec_tgt = pack['dec_tgt'][idx, :active_t].to(DEVICE)
    eos_pos_b = eos_pos.to(DEVICE)
    val_lbl = pack['val_label'][idx].to(DEVICE)

    enc_out = model.encode_batch(g, w, sid, smsk, pad_b)
    logits, val_logits = model.decode_batch(dec_in, enc_out, pad_b)

    pos_mask = val_lbl > 0.5
    ce_loss = torch.tensor(0.0, device=DEVICE)
    if pos_mask.any():
        ce_loss = F.cross_entropy(
            logits[pos_mask].reshape(-1, VOCAB_OUT),
            dec_tgt[pos_mask].reshape(-1),
            ignore_index=-100,
            label_smoothing=label_smoothing
        )

    end_val_logits = val_logits.gather(1, eos_pos_b.unsqueeze(1)).squeeze(1)
    val_loss = F.binary_cross_entropy_with_logits(end_val_logits, val_lbl)

    loss = ce_loss + 0.20 * val_loss
    optimizer.zero_grad()
    loss.backward()
    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
    optimizer.step()
    if scheduler is not None:
        scheduler.step()
    return float(loss.item())


@torch.no_grad()
def eval_val_loss(model, pack):
    model.eval()
    g = pack['g'].to(DEVICE)
    w = pack['w'].to(DEVICE)
    sid = pack['sid'].to(DEVICE)
    smsk = pack['smsk'].to(DEVICE)
    pad = pack['pad'].to(DEVICE)
    dec_in = pack['dec_in'].to(DEVICE)
    dec_tgt = pack['dec_tgt'].to(DEVICE)
    enc_out = model.encode_batch(g, w, sid, smsk, pad)
    logits, _ = model.decode_batch(dec_in, enc_out, pad)
    loss = F.cross_entropy(logits.reshape(-1, VOCAB_OUT), dec_tgt.reshape(-1), ignore_index=-100)
    return float(loss.item())


def quantize_and_sync_model(model):
    """Per-row Int8 Base64 quantization for 2D matrices + exact Float32 reconstruction into model."""
    weights_json = {}
    sd = model.state_dict()
    total_params = 0
    for k, tensor in sd.items():
        arr = tensor.detach().cpu().numpy().astype(np.float32)
        total_params += arr.size
        if arr.ndim == 2:
            rows, cols = arr.shape
            max_abs = np.abs(arr).max(axis=1)
            scales = np.where(max_abs < 1e-8, 1e-8, max_abs / 127.0).astype(np.float32)
            scale_list = [round(float(s), 7) for s in scales]
            scale_f32 = np.array(scale_list, dtype=np.float32)
            q_i8 = np.clip(np.round(arr / np.maximum(scale_f32[:, None], 1e-12)), -127, 127).astype(np.int8)
            b64 = base64.b64encode(q_i8.tobytes()).decode('ascii')
            weights_json[k] = {'shape': [rows, cols], 'q': b64, 's': scale_list}
            deq = (q_i8.astype(np.float32) * scale_f32[:, None]).astype(np.float32)
            sd[k].copy_(torch.from_numpy(deq))
        else:
            lst = [round(float(x), 6) for x in arr.tolist()]
            weights_json[k] = {'shape': list(arr.shape), 'data': lst}
            sd[k].copy_(torch.tensor(lst, dtype=torch.float32))
    return weights_json, total_params


def evaluate_pass1_subset(model, cases, word_vocab):
    reqs = []
    for c in cases:
        cands, _ = beam_decode_pytorch(model, c['prompt'], word_vocab, beam_width=8)
        top1 = [cands[0][0]] if cands else []
        reqs.append({'id': c['id'], 'candidates': top1, 'oracle_tests': c['oracle_tests'], 'allow_cegis': False})
    res = verify_and_explore_via_node(reqs)
    return sum(1 for r in res if len(r['passed']) > 0)


def main():
    t_start = time.time()
    curr = json.loads((R / 'training/omega-v4-curriculum.json').read_text())
    omega_b1 = json.loads((R / 'training/omega-benchmark-v1.json').read_text())

    sup_tasks = curr['supervised_tasks']
    comp_tasks = curr['compositional_tasks']
    sp_challenges = curr['selfplay_challenges']

    sup_prompts_only = []
    other_prompts = []
    sup_records = []
    comp_records = []
    sup_val_records = []
    comp_val_records = []

    for task in sup_tasks:
        for p in task['train']:
            sup_prompts_only.append(p)
            sup_records.append((p, task['tokens'], 1.0, 1.0))
        for p in task['validation']:
            sup_val_records.append((p, task['tokens'], 1.0, 1.0))

    for task in comp_tasks:
        for p in task['train']:
            other_prompts.append(p)
            comp_records.append((p, task['tokens'], 1.0, 1.0))
        for p in task['validation']:
            comp_val_records.append((p, task['tokens'], 1.0, 1.0))

    for ch in sp_challenges:
        other_prompts.extend(ch['prompts'])

    word_vocab = build_word_vocab(sup_prompts_only, other_prompts)
    n_sup = len(sup_records)
    n_comp = len(comp_records)
    combined_records = sup_records + comp_records
    print(f'Device: {DEVICE} | Word vocab: {len(word_vocab)}/{WORD_V} | Sup: {n_sup} | Comp: {n_comp} | SupVal: {len(sup_val_records)}', flush=True)

    train_pack = pack_examples(combined_records, word_vocab, include_negatives=True)
    n_total = train_pack['g'].shape[0]
    sup_range = (0, n_sup)
    comp_range = (n_sup, n_sup + n_comp)
    neg_range = (n_sup + n_comp, n_total)

    val_pack = pack_examples(sup_val_records, word_vocab, include_negatives=False)
    comp_val_pack = pack_examples(comp_val_records, word_vocab, include_negatives=False)

    model = OmegaSeq2SeqV4(dropout=0.10).to(DEVICE)
    param_count = sum(p.numel() for p in model.parameters())
    print(f'OmegaSeq2SeqV4 initialized from scratch: {param_count:,} parameters (VOCAB_OUT={VOCAB_OUT}, CTX={CTX})', flush=True)

    # Phase 1: Stratified Supervised + Compositional & Loop/LET Grammar Pretraining (2,500 AdamW steps, batch=52)
    rng = np.random.default_rng(SEED)
    sup_steps = 2500
    optimizer = torch.optim.AdamW(model.parameters(), lr=2.0e-3, weight_decay=0.02)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=sup_steps, eta_min=1.8e-4)

    best_val = float('inf')
    best_state = None
    running_loss = 0.0
    for step in range(1, sup_steps + 1):
        i_sup = rng.integers(sup_range[0], sup_range[1], size=33)
        i_cmp = rng.integers(comp_range[0], comp_range[1], size=15)
        i_neg = rng.integers(neg_range[0], neg_range[1], size=4)
        idx = torch.from_numpy(np.concatenate([i_sup, i_cmp, i_neg]))
        running_loss += train_step_indices(model, train_pack, idx, optimizer, scheduler, label_smoothing=0.04)

        if step % 500 == 0 or step == sup_steps:
            vl_sup = eval_val_loss(model, val_pack)
            vl_cmp = eval_val_loss(model, comp_val_pack)
            vl_joint = 0.65 * vl_sup + 0.35 * vl_cmp
            print(f'[Phase 1] Step {step:04d}/{sup_steps} | train={running_loss/500:.4f} | sup_val={vl_sup:.4f} | comp_val={vl_cmp:.4f} | sec={time.time()-t_start:.1f}s', flush=True)
            running_loss = 0.0
            if vl_joint < best_val:
                best_val = vl_joint
                best_state = copy.deepcopy(model.state_dict())

    model.load_state_dict(best_state)

    # Save pre-Self-Play snapshot to /tmp so evaluate_omega_v2.js can verify exact Self-Play gain!
    pre_sp_copy = copy.deepcopy(model)
    pre_w_json, pre_params = quantize_and_sync_model(pre_sp_copy)
    pathlib.Path('/tmp/omega-pre-sp-weights.json').write_text(json.dumps({
        'schema': 4,
        'format': 'jarvis-omega-ast-transformer-v4-int8',
        'tokens': TOKEN_NAMES,
        'word_vocab': word_vocab,
        'metadata': {
            'version': '4.0.0-pre-sp', 'seed': SEED, 'parameters': pre_params,
            'enc_layers': ENC_L, 'layers': DEC_L, 'dimension': D, 'heads': NH, 'ff': FF,
            'features': Q, 'sub_buckets': SUB_B, 'word_vocab_size': WORD_V,
            'src_ctx': SRC_CTX, 'ctx': CTX, 'vocab_tokens': len(TOKEN_NAMES)
        },
        'weights': pre_w_json
    }, ensure_ascii=False, separators=(',', ':')))

    tier2_cases = [c for c in omega_b1['cases'] if c['tier'] == 'tier2_selfplay']
    pre_sp_tier2 = evaluate_pass1_subset(model, tier2_cases, word_vocab)
    print(f'Pre-Self-Play Tier-2 Pass@1: {pre_sp_tier2}/{len(tier2_cases)}', flush=True)

    # Phase 2A: Autonomous Challenger & Initial Concept Library Bootstrap
    evo_info = run_autonomous_challenger_and_concepts({t['id']: t['tokens'] for t in comp_tasks[:80]})
    learned_concepts = evo_info['concepts']
    print(f'[Autonomous Challenger] Solved {evo_info["solvedCount"]}/{evo_info["generated"]} self-invented loop/let tasks | Initial concepts: {len(learned_concepts)}', flush=True)

    # Phase 2B: 3 Rounds of Execution-Verified Self-Play + Concept Library Growth + Contrastive Value Learning
    discovered = {}
    neg_bank = {}
    sp_log = []
    round_budgets = [(3, 1200), (4, 3000), (5, 5500)]

    for r_idx, (max_sz, max_ev) in enumerate(round_budgets, start=1):
        reqs = []
        for ch in sp_challenges:
            already = ch['id'] in discovered
            merged = []
            seen_c = set()
            merged_prior = {}
            prompts_to_probe = ch['prompts'][:1] if already else ch['prompts']
            for p_ch in prompts_to_probe:
                beam_cands, prior = beam_decode_pytorch(model, p_ch, word_vocab, beam_width=6 if already else 8)
                rollouts = [] if already else sample_rollouts_pytorch(model, p_ch, word_vocab, num_samples=12, temp=0.85)
                for k_op, v_op in prior.items():
                    if v_op > merged_prior.get(k_op, 0.0):
                        merged_prior[k_op] = v_op
                for toks, _, _ in beam_cands:
                    t = tuple(toks)
                    if t not in seen_c:
                        seen_c.add(t)
                        merged.append(toks)
                for toks in rollouts:
                    t = tuple(toks)
                    if t not in seen_c:
                        seen_c.add(t)
                        merged.append(toks)
            reqs.append({
                'id': ch['id'],
                'candidates': merged,
                'oracle_tests': ch['oracle_tests'],
                'allow_cegis': not already,
                'max_size': max_sz,
                'max_evals': max_ev,
                'token_prior': merged_prior
            })

        ver_res = verify_and_explore_via_node(reqs, concepts=learned_concepts)
        newly_found = 0
        for ch, vr in zip(sp_challenges, ver_res):
            if vr['passed']:
                shortest = min(vr['passed'], key=len)
                if ch['id'] not in discovered or len(shortest) < len(discovered[ch['id']]):
                    if ch['id'] not in discovered:
                        newly_found += 1
                    discovered[ch['id']] = shortest
            if vr['failed']:
                neg_bank[ch['id']] = vr['failed'][:3]

        # Refresh DreamCoder concept library with newly discovered Self-Play solutions!
        evo_refresh = run_autonomous_challenger_and_concepts(discovered)
        learned_concepts = evo_refresh['concepts']

        print(f'[Self-Play Round {r_idx}] Newly discovered: {newly_found} | Cumulative: {len(discovered)}/{len(sp_challenges)} | Concepts: {len(learned_concepts)} | elapsed={time.time()-t_start:.1f}s', flush=True)
        sp_log.append({
            'round': r_idx,
            'newly_discovered': newly_found,
            'cumulative_discovered': len(discovered),
            'total_challenges': len(sp_challenges),
            'concepts_count': len(learned_concepts)
        })

        sp_pos_records = []
        sp_neg_records = []
        for ch in sp_challenges:
            cid = ch['id']
            if cid in discovered:
                toks = discovered[cid]
                for p_exp in expand_selfplay_prompts(ch['prompts']):
                    sp_pos_records.append((p_exp, toks, 1.0, 1.0))
            if cid in neg_bank:
                for p_raw in ch['prompts']:
                    for bad_toks in neg_bank[cid]:
                        sp_neg_records.append((p_raw, bad_toks, 0.0, 1.0))

        full_sp_list = sup_records + comp_records + sp_pos_records + sp_neg_records
        sp_pack = pack_examples(full_sp_list, word_vocab, include_negatives=True)
        s0, s1 = 0, len(sup_records)
        c0, c1 = s1, s1 + len(comp_records)
        p0_i, p1_i = c1, c1 + len(sp_pos_records)
        n0_i, n1_i = p1_i, sp_pack['g'].shape[0]

        sp_steps = 320
        sp_opt = torch.optim.AdamW(model.parameters(), lr=6.5e-4, weight_decay=0.015)
        sp_sched = torch.optim.lr_scheduler.CosineAnnealingLR(sp_opt, T_max=sp_steps, eta_min=8e-5)
        for _ in range(sp_steps):
            parts = [
                rng.integers(s0, s1, size=26),
                rng.integers(c0, c1, size=12),
                rng.integers(p0_i, p1_i, size=11) if p1_i > p0_i else rng.integers(s0, s1, size=11),
                rng.integers(n0_i, n1_i, size=3)
            ]
            idx = torch.from_numpy(np.concatenate(parts))
            train_step_indices(model, sp_pack, idx, sp_opt, sp_sched, label_smoothing=0.035)

    # Phase 3: Low-LR Logit-Sharpening Consolidation across Supervised + Compositional + Discovered Self-Play
    sp_pos_final = []
    for ch in sp_challenges:
        cid = ch['id']
        if cid in discovered:
            for p_exp in expand_selfplay_prompts(ch['prompts']):
                sp_pos_final.append((p_exp, discovered[cid], 1.0, 1.0))
    cons_pack = pack_examples(sup_records + comp_records + sp_pos_final, word_vocab, include_negatives=True)
    cs0, cs1 = 0, len(sup_records)
    cc0, cc1 = cs1, cs1 + len(comp_records)
    cp0, cp1 = cc1, cc1 + len(sp_pos_final)
    cn0, cn1 = cp1, cons_pack['g'].shape[0]
    cons_steps = 380
    cons_opt = torch.optim.AdamW(model.parameters(), lr=2.2e-4, weight_decay=0.01)
    cons_sched = torch.optim.lr_scheduler.CosineAnnealingLR(cons_opt, T_max=cons_steps, eta_min=2.5e-5)
    for _ in range(cons_steps):
        parts = [
            rng.integers(cs0, cs1, size=38),
            rng.integers(cc0, cc1, size=10),
            rng.integers(cp0, cp1, size=9) if cp1 > cp0 else rng.integers(cs0, cs1, size=9),
            rng.integers(cn0, cn1, size=2)
        ]
        idx = torch.from_numpy(np.concatenate(parts))
        train_step_indices(model, cons_pack, idx, cons_opt, cons_sched, label_smoothing=0.02)

    # Quantize to Int8 Base64 and sync reconstructed Float32 weights back into PyTorch
    weights_json, total_params = quantize_and_sync_model(model)
    post_val = eval_val_loss(model, val_pack)
    post_sp_tier2 = evaluate_pass1_subset(model, tier2_cases, word_vocab)
    print(f'Post-Quantization Val Loss: {post_val:.4f} | Post-Self-Play Tier-2 Pass@1: {post_sp_tier2}/{len(tier2_cases)} (was {pre_sp_tier2})', flush=True)

    export_payload = {
        'schema': 4,
        'format': 'jarvis-omega-ast-transformer-v4-int8',
        'tokens': TOKEN_NAMES,
        'word_vocab': word_vocab,
        'metadata': {
            'version': '4.0.0',
            'seed': SEED,
            'parameters': total_params,
            'quantization': 'int8-per-row-base64',
            'enc_layers': ENC_L,
            'layers': DEC_L,
            'dimension': D,
            'heads': NH,
            'ff': FF,
            'features': Q,
            'sub_buckets': SUB_B,
            'word_vocab_size': WORD_V,
            'src_ctx': SRC_CTX,
            'ctx': CTX,
            'vocab_tokens': len(TOKEN_NAMES),
            'supervised_tasks': len(sup_tasks),
            'compositional_tasks': len(comp_tasks),
            'supervised_prompts': sum(len(t['train']) for t in (sup_tasks + comp_tasks)),
            'best_val_loss': round(post_val, 5),
            'training_seconds': round(time.time() - t_start, 2),
            'selfplay': {
                'rounds': len(round_budgets),
                'challenges': len(sp_challenges),
                'discovered_tasks': len(discovered),
                'autonomous_challenges': evo_refresh['generated'],
                'autonomous_solved': evo_refresh['solvedCount'],
                'discovered_concepts': len(learned_concepts),
                'pre_sp_tier2_pass1': pre_sp_tier2,
                'post_sp_tier2_pass1': post_sp_tier2,
                'history': sp_log
            }
        },
        'weights': weights_json
    }

    out_path = R / 'coding-transformer-v2-weights.json'
    out_path.write_text(json.dumps(export_payload, ensure_ascii=False, separators=(',', ':')))
    kb = out_path.stat().st_size / 1024.0
    print(f'SAVED {out_path.name}: {kb:.1f} KB ({total_params:,} params)', flush=True)

    (R / 'training/omega-v4-selfplay-log.json').write_text(json.dumps({
        'pre_sp_tier2_pass1': pre_sp_tier2,
        'post_sp_tier2_pass1': post_sp_tier2,
        'autonomous_challenges': evo_refresh['generated'],
        'autonomous_solved': evo_refresh['solvedCount'],
        'discovered_concepts': learned_concepts,
        'rounds': sp_log,
        'discovered_asts': discovered
    }, ensure_ascii=False, indent=2) + '\n')


def run_consolidate_only():
    t0 = time.time()
    curr = json.loads((R / 'training/omega-v4-curriculum.json').read_text())
    omega_b1 = json.loads((R / 'training/omega-benchmark-v1.json').read_text())
    sp_log_data = json.loads((R / 'training/omega-v4-selfplay-log.json').read_text())
    w_file = R / 'coding-transformer-v2-weights.json'
    payload = json.loads(w_file.read_text())
    word_vocab = payload['word_vocab']
    discovered = sp_log_data['discovered_asts']

    model = OmegaSeq2SeqV4(dropout=0.06).to(DEVICE)
    sd = model.state_dict()
    for k, entry in payload['weights'].items():
        if 'data' in entry:
            sd[k].copy_(torch.tensor(entry['data'], dtype=torch.float32).view(*entry['shape']))
        else:
            rows, cols = entry['shape']
            raw_b = np.frombuffer(base64.b64decode(entry['q']), dtype=np.int8).reshape(rows, cols)
            sc = np.array(entry['s'], dtype=np.float32)[:, None]
            sd[k].copy_(torch.from_numpy((raw_b.astype(np.float32) * sc).astype(np.float32)))

    sup_records = [(p, t['tokens'], 1.0, 1.0) for t in curr['supervised_tasks'] for p in t['train']]
    val_records = [(p, t['tokens'], 1.0, 1.0) for t in curr['supervised_tasks'] for p in t['validation']]
    comp_records = [(p, t['tokens'], 1.0, 1.0) for t in curr['compositional_tasks'] for p in t['train']]
    sp_pos_final = [
        (p_exp, discovered[ch['id']], 1.0, 1.0)
        for ch in curr['selfplay_challenges'] if ch['id'] in discovered
        for p_exp in expand_selfplay_prompts(ch['prompts'])
    ]
    cons_pack = pack_examples(sup_records + comp_records + sp_pos_final, word_vocab, include_negatives=True)
    val_pack = pack_examples(val_records, word_vocab, include_negatives=False)
    cs0, cs1 = 0, len(sup_records)
    cc0, cc1 = cs1, cs1 + len(comp_records)
    cp0, cp1 = cc1, cc1 + len(sp_pos_final)
    cn0, cn1 = cp1, cons_pack['g'].shape[0]

    rng = np.random.default_rng(SEED + 99)
    cons_steps = 380
    cons_opt = torch.optim.AdamW(model.parameters(), lr=2.2e-4, weight_decay=0.01)
    cons_sched = torch.optim.lr_scheduler.CosineAnnealingLR(cons_opt, T_max=cons_steps, eta_min=2.5e-5)
    for _ in range(cons_steps):
        parts = [
            rng.integers(cs0, cs1, size=38),
            rng.integers(cc0, cc1, size=10),
            rng.integers(cp0, cp1, size=9),
            rng.integers(cn0, cn1, size=2)
        ]
        idx = torch.from_numpy(np.concatenate(parts))
        train_step_indices(model, cons_pack, idx, cons_opt, cons_sched, label_smoothing=0.02)

    weights_json, total_params = quantize_and_sync_model(model)
    post_val = eval_val_loss(model, val_pack)
    tier2_cases = [c for c in omega_b1['cases'] if c['tier'] == 'tier2_selfplay']
    post_sp_tier2 = evaluate_pass1_subset(model, tier2_cases, word_vocab)
    payload['weights'] = weights_json
    payload['metadata']['best_val_loss'] = round(post_val, 5)
    payload['metadata']['training_seconds'] = round(payload['metadata'].get('training_seconds', 0) + (time.time() - t0), 2)
    payload['metadata']['selfplay']['post_sp_tier2_pass1'] = post_sp_tier2
    w_file.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
    sp_log_data['post_sp_tier2_pass1'] = post_sp_tier2
    (R / 'training/omega-v4-selfplay-log.json').write_text(json.dumps(sp_log_data, ensure_ascii=False, indent=2) + '\n')
    print(f'Consolidated in {time.time()-t0:.1f}s | val_loss={post_val:.4f} | Tier-2 Pass@1={post_sp_tier2}/20', flush=True)


if __name__ == '__main__':
    if '--consolidate-only' in sys.argv:
        run_consolidate_only()
    else:
        main()
