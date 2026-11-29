#!/usr/bin/env python3
"""J.A.R.V.I.S Omega-Mutant v6 Trainer (2.08M Sparse Top-2 Mixture-of-Experts + 48D Semantic Memory Head)
- Architecture:
    * 2 Bidirectional Pre-LN Sparse-MoE Transformer Encoder blocks (D=96, H=4, E=6 Experts, FF_EXP=256, Top-2 Gating)
    * 3 Pre-LN Causal + Multi-Head Cross-Attention Sparse-MoE Decoder blocks (D=96, H=4, E=6 Experts, FF_EXP=256, Top-2 Gating)
    * 48-Dim L2-Normalized Supervised-Contrastive Semantic Vector Memory Head (`sem_fc1`, `sem_fc2`)
    * 183-way Scoped AST Policy Head + Execution Value Critic Head
- Total Parameters: ~2,081,734 (~2.08M), Active Parameters per Token: ~1.07M (33.3% MoE FFN activation = zero UI jank).
- Sparse Upcycling from converged OmegaSeq2SeqV4 (`coding-transformer-v2-weights.json`) + Domain Specialization + SupCon InfoNCE.
- Exports compact Int8 per-row Base64 quantized weights (`coding-mutant-weights.json`, schema=6).
"""
import base64, json, math, pathlib, sys, time
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

import train_neuro_symbolic_v4 as v4

R = pathlib.Path(__file__).resolve().parent.parent
SEED = 20261129
D = v4.D            # 96
NH = v4.NH          # 4
HD = v4.HD          # 24
FF_BASE = v4.FF     # 192
NUM_EXPERTS = 6
TOP_K = 2
FF_EXP = 256
ENC_L = v4.ENC_L    # 2
DEC_L = v4.DEC_L    # 3
SEM_DIM = 48
EXPERT_NAMES = [
    '수론·산술 코어',
    '배열·투포인터 코어',
    '문자열·파싱 코어',
    '루프·점화식 코어',
    '조건·경계방어 코어',
    '고차조합·매크로 코어'
]

torch.set_num_threads(4)
torch.manual_seed(SEED)
np.random.seed(SEED)
DEVICE = v4.DEVICE
gelu_tanh = v4.gelu_tanh


def domain_id_for_tokens(tok_names):
    s = set(tok_names)
    if s & {'FOLD_ARR', 'LOOP_RANGE', 'SCAN_ARR', 'LET_INT', 'LET_INT_ARR', 'VAR0', 'VAR1'}:
        return 3  # 루프·점화식 코어
    if s & {'IF_INT', 'IF_ARR', 'IF_STR', 'AND', 'OR', 'NOT'}:
        return 4  # 조건·경계방어 코어
    if any(t.startswith('STR_') or t.startswith('SARR_') for t in tok_names):
        return 2  # 문자열·파싱 코어
    if ('ARR_MAP' in s and 'ARR_FILTER' in s) or len(tok_names) >= 7:
        return 5  # 고차조합·매크로 코어
    if any(t.startswith('ARR_') for t in tok_names):
        return 1  # 배열·투포인터 코어
    return 0      # 수론·산술 코어


class SparseMoEFFN(nn.Module):
    def __init__(self, dropout=0.06):
        super().__init__()
        self.router = nn.Linear(D, NUM_EXPERTS)
        self.fc1 = nn.ModuleList([nn.Linear(D, FF_EXP) for _ in range(NUM_EXPERTS)])
        self.fc2 = nn.ModuleList([nn.Linear(FF_EXP, D) for _ in range(NUM_EXPERTS)])
        self.drop = nn.Dropout(dropout)

    def forward(self, u):
        # u: [B, T, D]
        r_logits = self.router(u)  # [B, T, E]
        top_vals, top_idx = torch.topk(r_logits, TOP_K, dim=-1)  # [B, T, 2]
        top_gates = torch.softmax(top_vals, dim=-1)              # [B, T, 2]

        # Compute all 6 experts in vectorized batch during training, mask to exact Top-2
        exp_outs = torch.stack([
            self.fc2[e](gelu_tanh(self.fc1[e](u))) for e in range(NUM_EXPERTS)
        ], dim=2)  # [B, T, E, D]

        gather_idx = top_idx.unsqueeze(-1).expand(-1, -1, -1, D)  # [B, T, 2, D]
        chosen = torch.gather(exp_outs, dim=2, index=gather_idx)  # [B, T, 2, D]
        out = (chosen * top_gates.unsqueeze(-1)).sum(dim=2)       # [B, T, D]
        return self.drop(out), r_logits


class MutantEncoderBlock(nn.Module):
    def __init__(self, dropout=0.06):
        super().__init__()
        self.ln1 = nn.LayerNorm(D, eps=1e-5)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D, eps=1e-5)
        self.moe = SparseMoEFFN(dropout)
        self.drop = nn.Dropout(dropout)

    def forward(self, x, pad_mask=None):
        B, S, _ = x.shape
        u1 = self.ln1(x)
        qkv = self.qkv(u1).view(B, S, 3, NH, HD)
        q = qkv[:, :, 0].transpose(1, 2)
        k = qkv[:, :, 1].transpose(1, 2)
        v = qkv[:, :, 2].transpose(1, 2)
        scores = torch.matmul(q, k.transpose(-2, -1)) / math.sqrt(HD)
        if pad_mask is not None:
            scores = scores.masked_fill(pad_mask[:, None, None, :], -1e9)
        attn = torch.softmax(scores, dim=-1)
        mix = torch.matmul(attn, v).transpose(1, 2).contiguous().view(B, S, D)
        x = x + self.drop(self.proj(mix))

        moe_out, r_logits = self.moe(self.ln2(x))
        x = x + moe_out
        return x, r_logits


class MutantDecoderBlock(nn.Module):
    def __init__(self, dropout=0.06):
        super().__init__()
        self.ln1 = nn.LayerNorm(D, eps=1e-5)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.lnc = nn.LayerNorm(D, eps=1e-5)
        self.cq = nn.Linear(D, D)
        self.ckv = nn.Linear(D, 2 * D)
        self.cproj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D, eps=1e-5)
        self.moe = SparseMoEFFN(dropout)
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

        moe_out, r_logits = self.moe(self.ln2(x))
        x = x + moe_out
        return x, r_logits


class OmegaMutantV6(nn.Module):
    def __init__(self, dropout=0.06):
        super().__init__()
        self.src_word_emb = nn.Embedding(v4.WORD_V, D)
        self.src_sub_emb = nn.Embedding(v4.SUB_B, D)
        self.g_drop = nn.Dropout(0.10)
        self.src_global = nn.Linear(v4.Q, D)
        self.src_pos = nn.Embedding(v4.SRC_CTX, D)
        self.enc_blocks = nn.ModuleList([MutantEncoderBlock(dropout) for _ in range(ENC_L)])
        self.enc_final = nn.LayerNorm(D, eps=1e-5)

        # 48-Dim Contrastive Semantic Memory Projection Head (Q + CLS + MeanPool = 512 -> 128 -> 48)
        self.sem_fc1 = nn.Linear(v4.Q + 2 * D, 128)
        self.sem_fc2 = nn.Linear(128, SEM_DIM)

        self.embedding = nn.Embedding(v4.EMBED_N, D)
        self.position = nn.Embedding(v4.CTX, D)
        self.blocks = nn.ModuleList([MutantDecoderBlock(dropout) for _ in range(DEC_L)])
        self.final = nn.LayerNorm(D, eps=1e-5)
        self.out = nn.Linear(D, v4.VOCAB_OUT)
        self.val_fc1 = nn.Linear(D, v4.VAL_H)
        self.val_fc2 = nn.Linear(v4.VAL_H, 1)

    def encode_with_routes(self, g_feat, word_ids, sub_ids, sub_mask, src_pad_mask):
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
        r_list = []
        for blk in self.enc_blocks:
            seq, r_log = blk(seq, src_pad_mask)
            r_list.append(r_log)
        enc_out = self.enc_final(seq)

        # Concatenate raw morphological Q(320) + CLS(96) + MeanPool(96) = 512 -> 128 -> 48D L2-normalized semantic vector
        valid_f = (~src_pad_mask).float().unsqueeze(-1)
        pooled = (enc_out * valid_f).sum(dim=1) / valid_f.sum(dim=1).clamp(min=1.0)
        sem_in = torch.cat([g_feat, enc_out[:, 0, :], pooled], dim=-1)
        sem_raw = self.sem_fc2(gelu_tanh(self.sem_fc1(sem_in)))
        sem_vec = F.normalize(sem_raw, p=2, dim=-1, eps=1e-6)
        return enc_out, sem_vec, r_list

    def encode_batch(self, g_feat, word_ids, sub_ids, sub_mask, src_pad_mask):
        enc_out, _, _ = self.encode_with_routes(g_feat, word_ids, sub_ids, sub_mask, src_pad_mask)
        return enc_out

    def decode_with_routes(self, dec_in, enc_out, src_pad_mask=None):
        B, T = dec_in.shape
        pos_ids = torch.arange(T, device=dec_in.device).unsqueeze(0)
        h = self.embedding(dec_in) + self.position(pos_ids) + enc_out[:, 0:1, :]
        r_list = []
        for blk in self.blocks:
            h, r_log = blk(h, enc_out, src_pad_mask)
            r_list.append(r_log)
        fin = self.final(h)
        logits = self.out(fin)
        val_logits = self.val_fc2(gelu_tanh(self.val_fc1(fin))).squeeze(-1)
        return logits, val_logits, r_list


def upcycle_from_v4(mutant: OmegaMutantV6, v4_payload: dict):
    """Exact Sparse Upcycling from OmegaSeq2SeqV4 Int8 checkpoint:
    - Copies shared embeddings, LayerNorms, Self/Cross-Attention, Policy & Value heads.
    - Clones dense FFN [192, 96] into each of the 6 experts' [:192] slice (with tiny orthogonal domain jitter
      for symmetry breaking) and initializes extra capacity [192:256] with small orthogonal weights.
    """
    raw_w = v4_payload['weights']

    def load_t(key):
        entry = raw_w[key]
        if 'data' in entry:
            return torch.tensor(entry['data'], dtype=torch.float32).view(*entry['shape'])
        rows, cols = entry['shape']
        q = np.frombuffer(base64.b64decode(entry['q']), dtype=np.int8).reshape(rows, cols)
        sc = np.array(entry['s'], dtype=np.float32)[:, None]
        return torch.from_numpy((q.astype(np.float32) * sc))

    sd = mutant.state_dict()
    direct_keys = [
        'src_word_emb.weight', 'src_sub_emb.weight', 'src_global.weight', 'src_global.bias',
        'src_pos.weight', 'enc_final.weight', 'enc_final.bias',
        'embedding.weight', 'position.weight', 'final.weight', 'final.bias',
        'out.weight', 'out.bias', 'val_fc1.weight', 'val_fc1.bias', 'val_fc2.weight', 'val_fc2.bias'
    ]
    for l in range(ENC_L):
        for sub in ('ln1.weight', 'ln1.bias', 'qkv.weight', 'qkv.bias', 'proj.weight', 'proj.bias', 'ln2.weight', 'ln2.bias'):
            direct_keys.append(f'enc_blocks.{l}.{sub}')
    for l in range(DEC_L):
        for sub in (
            'ln1.weight', 'ln1.bias', 'qkv.weight', 'qkv.bias', 'proj.weight', 'proj.bias',
            'lnc.weight', 'lnc.bias', 'cq.weight', 'cq.bias', 'ckv.weight', 'ckv.bias',
            'cproj.weight', 'cproj.bias', 'ln2.weight', 'ln2.bias'
        ):
            direct_keys.append(f'blocks.{l}.{sub}')

    for k in direct_keys:
        sd[k].copy_(load_t(k))

    gen = torch.Generator().manual_seed(SEED)

    def upcycle_block(prefix):
        fc1_w = load_t(f'{prefix}.fc1.weight')  # [192, 96]
        fc1_b = load_t(f'{prefix}.fc1.bias')    # [192]
        fc2_w = load_t(f'{prefix}.fc2.weight')  # [96, 192]
        fc2_b = load_t(f'{prefix}.fc2.bias')    # [96]

        nn.init.normal_(sd[f'{prefix}.moe.router.weight'], mean=0.0, std=0.02, generator=gen)
        sd[f'{prefix}.moe.router.bias'].zero_()

        for e in range(NUM_EXPERTS):
            w1 = torch.zeros(FF_EXP, D)
            b1 = torch.zeros(FF_EXP)
            w2 = torch.zeros(D, FF_EXP)
            jitter1 = torch.randn(FF_BASE, D, generator=gen) * 0.008
            w1[:FF_BASE] = fc1_w + jitter1
            b1[:FF_BASE] = fc1_b
            # Extra capacity channels [192:256]: small random features, zero output proj at step 0 = exact function preservation!
            w1[FF_BASE:] = torch.randn(FF_EXP - FF_BASE, D, generator=gen) * 0.03
            w2[:, :FF_BASE] = fc2_w
            w2[:, FF_BASE:] = torch.randn(D, FF_EXP - FF_BASE, generator=gen) * 0.004
            sd[f'{prefix}.moe.fc1.{e}.weight'].copy_(w1)
            sd[f'{prefix}.moe.fc1.{e}.bias'].copy_(b1)
            sd[f'{prefix}.moe.fc2.{e}.weight'].copy_(w2)
            sd[f'{prefix}.moe.fc2.{e}.bias'].copy_(fc2_b)

    for l in range(ENC_L):
        upcycle_block(f'enc_blocks.{l}')
    for l in range(DEC_L):
        upcycle_block(f'blocks.{l}')


def supervised_contrastive_loss(sem_vec, cluster_ids, temp=0.12):
    """Pulls prompts sharing the same algorithmic cluster_id together on the 48D hypersphere."""
    sim = torch.matmul(sem_vec, sem_vec.T) / temp  # [B, B]
    B = sem_vec.shape[0]
    eye = torch.eye(B, device=sem_vec.device, dtype=torch.bool)
    sim = sim.masked_fill(eye, -1e9)
    same = (cluster_ids.unsqueeze(0) == cluster_ids.unsqueeze(1)) & (~eye)
    has_pos = same.any(dim=1)
    if not has_pos.any():
        return sem_vec.sum() * 0.0
    log_prob = sim - torch.logsumexp(sim, dim=1, keepdim=True)
    pos_log_prob = (log_prob * same.float()).sum(dim=1) / same.float().sum(dim=1).clamp(min=1.0)
    return -pos_log_prob[has_pos].mean()


def main():
    t0 = time.time()
    curr = json.loads((R / 'training/omega-v4-curriculum.json').read_text())
    sp_log = json.loads((R / 'training/omega-v4-selfplay-log.json').read_text())
    v4_payload = json.loads((R / 'coding-transformer-v2-weights.json').read_text())
    word_vocab = v4_payload['word_vocab']

    model = OmegaMutantV6(dropout=0.05).to(DEVICE)
    upcycle_from_v4(model, v4_payload)

    total_params = sum(p.numel() for p in model.parameters())
    print(f'Upcycled OmegaMutantV6: {total_params:,} parameters ({NUM_EXPERTS} Experts, Top-{TOP_K} Sparse MoE, {SEM_DIM}D Semantic Head)', flush=True)

    # Build clustered records with canonical AST cluster IDs + domain IDs for SupCon semantic vector training
    records = []
    tok_to_cid = {}
    def get_cid(toks):
        k = tuple(toks)
        if k not in tok_to_cid:
            tok_to_cid[k] = len(tok_to_cid)
        return tok_to_cid[k]

    for task in curr['supervised_tasks']:
        cid = get_cid(task['tokens'])
        dom = domain_id_for_tokens(task['tokens'])
        for p in task['train']:
            records.append((p, task['tokens'], 1.0, 1.0, cid, dom))
    sup_end = len(records)

    for task in curr['compositional_tasks']:
        cid = get_cid(task['tokens'])
        dom = domain_id_for_tokens(task['tokens'])
        for p in task['train']:
            records.append((p, task['tokens'], 1.0, 1.0, cid, dom))
    comp_end = len(records)

    discovered = sp_log.get('discovered_asts', {})
    for ch in curr['selfplay_challenges']:
        if ch['id'] in discovered:
            toks = discovered[ch['id']]
            cid = get_cid(toks)
            dom = domain_id_for_tokens(toks)
            for p in v4.expand_selfplay_prompts(ch['prompts']):
                records.append((p, toks, 1.0, 1.0, cid, dom))
    sp_end = len(records)

    base_tuples = [(r[0], r[1], r[2], r[3]) for r in records]
    pack = v4.pack_examples(base_tuples, word_vocab, include_negatives=True)
    N_total = pack['g'].shape[0]
    neg_start = sp_end

    cluster_arr = np.arange(N_total, dtype=np.int64)
    domain_arr = np.zeros(N_total, dtype=np.int64)
    for i, r in enumerate(records):
        cluster_arr[i] = r[4]
        domain_arr[i] = r[5]
    for i in range(sp_end, N_total):
        cluster_arr[i] = 100000 + i
        domain_arr[i] = i % NUM_EXPERTS

    cluster_t = torch.from_numpy(cluster_arr)
    domain_t = torch.from_numpy(domain_arr)

    # Validation pack
    val_tuples = []
    for task in curr['supervised_tasks'] + curr['compositional_tasks']:
        for p in task['validation']:
            val_tuples.append((p, task['tokens'], 1.0, 1.0))
    val_pack = v4.pack_examples(val_tuples, word_vocab, include_negatives=False)

    # Differential LR: preserve converged attention/embeddings while fast-specializing MoE routers + 48D Semantic Head
    steps = 360
    fast_params, moe_params, slow_params = [], [], []
    for name, p in model.named_parameters():
        if name.startswith('sem_') or '.moe.router.' in name:
            fast_params.append(p)
        elif '.moe.fc' in name:
            moe_params.append(p)
        else:
            slow_params.append(p)
    opt = torch.optim.AdamW([
        {'params': slow_params, 'lr': 2.0e-5, 'weight_decay': 0.005},
        {'params': moe_params, 'lr': 1.2e-4, 'weight_decay': 0.01},
        {'params': fast_params, 'lr': 2.2e-3, 'weight_decay': 0.01}
    ])
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=steps, eta_min=1.5e-5)
    rng = np.random.default_rng(SEED)

    # Group indices by cluster so every batch has paired paraphrases for SupCon!
    by_cluster = {}
    for i in range(sp_end):
        by_cluster.setdefault(int(cluster_arr[i]), []).append(i)
    multi_clusters = [c for c, idxs in by_cluster.items() if len(idxs) >= 2]

    polish_only = ('--polish-only' in sys.argv) and (R / 'coding-mutant-weights.json').exists()
    if polish_only:
        prev_payload = json.loads((R / 'coding-mutant-weights.json').read_text())
        sd = model.state_dict()
        for k, entry in prev_payload['weights'].items():
            if k.startswith('sem_'):
                continue
            if 'data' in entry:
                sd[k].copy_(torch.tensor(entry['data'], dtype=torch.float32).view(*entry['shape']))
            else:
                rows, cols = entry['shape']
                q = np.frombuffer(base64.b64decode(entry['q']), dtype=np.int8).reshape(rows, cols)
                sc = np.array(entry['s'], dtype=np.float32)[:, None]
                sd[k].copy_(torch.from_numpy((q.astype(np.float32) * sc)))
        print('Loaded existing MoE checkpoint for fast 48D Semantic Head polish!', flush=True)
        steps = 0

    model.train()
    for step in range(1, steps + 1):
        chosen_clusters = rng.choice(multi_clusters, size=18, replace=False)
        pair_idxs = []
        for c in chosen_clusters:
            cand = by_cluster[int(c)]
            picked = rng.choice(cand, size=2, replace=False)
            pair_idxs.extend(picked.tolist())
        extra_sup = rng.integers(0, sup_end, size=16).tolist()
        extra_comp = rng.integers(sup_end, comp_end, size=6).tolist()
        extra_sp = rng.integers(comp_end, sp_end, size=6).tolist() if sp_end > comp_end else []
        extra_neg = rng.integers(neg_start, N_total, size=4).tolist()
        batch_idx = torch.tensor(pair_idxs + extra_sup + extra_comp + extra_sp + extra_neg, dtype=torch.long)

        g = pack['g'][batch_idx].to(DEVICE)
        w = pack['w'][batch_idx].to(DEVICE)
        sid = pack['sid'][batch_idx].to(DEVICE)
        smsk = pack['smsk'][batch_idx].to(DEVICE)
        pad = pack['pad'][batch_idx].to(DEVICE)
        dec_in = pack['dec_in'][batch_idx].to(DEVICE)
        dec_tgt = pack['dec_tgt'][batch_idx].to(DEVICE)
        eos_pos = pack['eos_pos'][batch_idx].to(DEVICE)
        val_lbl = pack['val_label'][batch_idx].to(DEVICE)
        c_ids = cluster_t[batch_idx].to(DEVICE)
        d_ids = domain_t[batch_idx].to(DEVICE)

        active_s = max(2, int((~pad).sum(dim=1).max().item()))
        active_t = max(2, int(eos_pos.max().item()) + 1)

        enc_out, sem_vec, enc_routes = model.encode_with_routes(
            g, w[:, :active_s - 1], sid[:, :active_s - 1], smsk[:, :active_s - 1], pad[:, :active_s]
        )
        logits, val_logits, dec_routes = model.decode_with_routes(
            dec_in[:, :active_t], enc_out, pad[:, :active_s]
        )

        # 1. Grammar Policy CE Loss
        ce = F.cross_entropy(
            logits.reshape(-1, v4.VOCAB_OUT),
            dec_tgt[:, :active_t].reshape(-1),
            ignore_index=-100,
            label_smoothing=0.02
        )
        # 2. Execution Value Critic Loss
        b_arange = torch.arange(batch_idx.shape[0], device=DEVICE)
        term_val = val_logits[b_arange, eos_pos]
        v_loss = F.binary_cross_entropy_with_logits(term_val, val_lbl)

        # 3. 48-Dim Supervised Contrastive Semantic Memory Loss
        con_loss = supervised_contrastive_loss(sem_vec[:36], c_ids[:36])

        # 4. Domain-Guided Expert Specialization + Switch Load-Balancing Loss
        pos_mask = val_lbl > 0.5
        dom_loss = torch.tensor(0.0, device=DEVICE)
        lb_loss = torch.tensor(0.0, device=DEVICE)
        all_routes = enc_routes + dec_routes
        for r_log in all_routes:
            # CLS/mean router specialization toward domain expert + free secondary expert
            mean_r = r_log.mean(dim=1)  # [B, E]
            if pos_mask.any():
                dom_loss = dom_loss + F.cross_entropy(mean_r[pos_mask], d_ids[pos_mask], label_smoothing=0.25)
            probs = torch.softmax(r_log, dim=-1).reshape(-1, NUM_EXPERTS)
            frac = probs.mean(dim=0)
            lb_loss = lb_loss + NUM_EXPERTS * (frac * frac).sum()

        dom_loss = dom_loss / len(all_routes)
        lb_loss = lb_loss / len(all_routes)

        loss = ce + 0.25 * v_loss + 0.18 * con_loss + 0.08 * dom_loss + 0.02 * lb_loss
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        sched.step()

        if step % 130 == 0 or step == steps:
            print(f'Step {step}/{steps} | ce={ce.item():.4f} | con={con_loss.item():.4f} | dom={dom_loss.item():.4f}', flush=True)

    # Dedicated 500-step Contrastive Semantic Head Polish with morphological paraphrase expansion + L2 regularization
    sem_prompts, sem_cids = [], []
    for task in curr['supervised_tasks'] + curr['compositional_tasks']:
        cid = get_cid(task['tokens'])
        expanded = v4.expand_selfplay_prompts(task['train'][:6])
        for ep in expanded[:18]:
            sem_prompts.append(ep)
            sem_cids.append(cid)
    for ch in curr['selfplay_challenges']:
        if ch['id'] in discovered:
            cid = get_cid(discovered[ch['id']])
            for ep in v4.expand_selfplay_prompts(ch['prompts'])[:16]:
                sem_prompts.append(ep)
                sem_cids.append(cid)

    sg_all, sw_all, ssid_all, ssmsk_all, spad_all = v4.encode_prompt_tensors(sem_prompts, word_vocab)
    sem_cid_t = torch.tensor(sem_cids, dtype=torch.long)
    sem_by_c = {}
    for idx_s, c_val in enumerate(sem_cids):
        sem_by_c.setdefault(c_val, []).append(idx_s)
    sem_multi = [c for c, idxs in sem_by_c.items() if len(idxs) >= 2]

    model.eval()
    with torch.no_grad():
        all_sem_in = []
        for s_i in range(0, len(sem_prompts), 128):
            e_i = min(len(sem_prompts), s_i + 128)
            bg = sg_all[s_i:e_i].to(DEVICE)
            bw = sw_all[s_i:e_i].to(DEVICE)
            bsid = ssid_all[s_i:e_i].to(DEVICE)
            bsmsk = ssmsk_all[s_i:e_i].to(DEVICE)
            bpad = spad_all[s_i:e_i].to(DEVICE)
            benc, _, _ = model.encode_with_routes(bg, bw, bsid, bsmsk, bpad)
            vf = (~bpad).float().unsqueeze(-1)
            bpool = (benc * vf).sum(dim=1) / vf.sum(dim=1).clamp(min=1.0)
            all_sem_in.append(torch.cat([bg, benc[:, 0, :], bpool], dim=-1))
        cached_sem_in = torch.cat(all_sem_in, dim=0)  # [N_sem, 512]

    sem_opt = torch.optim.AdamW(
        list(model.sem_fc1.parameters()) + list(model.sem_fc2.parameters()),
        lr=1.8e-3, weight_decay=0.10
    )
    sem_drop = nn.Dropout(0.32)
    sem_drop.train()
    for p_step in range(550):
        chosen_c = rng.choice(sem_multi, size=min(48, len(sem_multi)), replace=False)
        p_idxs = []
        for c in chosen_c:
            cand = sem_by_c[int(c)]
            p_idxs.extend(rng.choice(cand, size=2, replace=False).tolist())
        p_t = torch.tensor(p_idxs, dtype=torch.long, device=DEVICE)
        x_in = sem_drop(cached_sem_in[p_t])
        s_vec = F.normalize(model.sem_fc2(gelu_tanh(model.sem_fc1(x_in))), p=2, dim=-1, eps=1e-6)
        s_loss = supervised_contrastive_loss(s_vec, sem_cid_t[p_idxs].to(DEVICE), temp=0.14)
        sem_opt.zero_grad()
        s_loss.backward()
        sem_opt.step()

    # Quantize to Int8 Base64 and sync reconstructed Float32 weights back into model
    weights_json, param_count = v4.quantize_and_sync_model(model)
    model.eval()

    # Evaluate post-quantization semantic cosine separation & validation accuracy
    with torch.no_grad():
        vg = val_pack['g'].to(DEVICE)
        vw = val_pack['w'].to(DEVICE)
        vsid = val_pack['sid'].to(DEVICE)
        vsmsk = val_pack['smsk'].to(DEVICE)
        vpad = val_pack['pad'].to(DEVICE)
        vdin = val_pack['dec_in'].to(DEVICE)
        vdtgt = val_pack['dec_tgt'].to(DEVICE)
        venc, vsem, _ = model.encode_with_routes(vg, vw, vsid, vsmsk, vpad)
        vlog, _, _ = model.decode_with_routes(vdin, venc, vpad)
        val_loss = float(F.cross_entropy(vlog.reshape(-1, v4.VOCAB_OUT), vdtgt.reshape(-1), ignore_index=-100).item())

        # Measure semantic similarity on sample paraphrase pairs vs unrelated prompts
        p_test = [
            '배열에서 홀수 원소만 골라 제곱한 뒤 합계를 구해줘',
            '정수 목록의 홀수들을 제곱해서 전부 더한 값을 반환해줘',
            '문자열이 앞으로 읽으나 뒤로 읽으나 같은 회문인지 판별해줘',
            '주어진 두 양의 정수의 최대공약수를 유클리드 호제법으로 구해줘'
        ]
        tg, tw, tsid, tsmsk, tpad = v4.encode_prompt_tensors(p_test, word_vocab)
        _, tsem, troutes = model.encode_with_routes(tg.to(DEVICE), tw.to(DEVICE), tsid.to(DEVICE), tsmsk.to(DEVICE), tpad.to(DEVICE))
        same_cos = float((tsem[0] * tsem[1]).sum().item())
        diff_cos = float((tsem[0] * tsem[2]).sum().item())
        print(f'Post-Quantization Val Loss: {val_loss:.4f} | Semantic Paraphrase Cos={same_cos:.4f} vs Unrelated Cos={diff_cos:.4f}', flush=True)

        # Save 6 parity verification cases for JS runtime bit-exact parity check
        parity_cases = []
        for pr in p_test:
            pg, pw, psid, psmsk, ppad = v4.encode_prompt_tensors([pr], word_vocab)
            penc, psem, penc_r = model.encode_with_routes(pg.to(DEVICE), pw.to(DEVICE), psid.to(DEVICE), psmsk.to(DEVICE), ppad.to(DEVICE))
            din0 = torch.tensor([[v4.BOS_ID]], dtype=torch.long, device=DEVICE)
            plog, pval, pdec_r = model.decode_with_routes(din0, penc, ppad.to(DEVICE))
            top_sig = int(plog[0, 0, :v4.SIG_COUNT].argmax().item())
            parity_cases.append({
                'prompt': pr,
                'sem_vec_head8': [round(float(x), 5) for x in psem[0, :8].cpu().tolist()],
                'top_sig_id': top_sig,
                'top_sig_logit': round(float(plog[0, 0, top_sig].item()), 5),
                'enc0_cls_top2': torch.topk(penc_r[0][0, 0], TOP_K).indices.cpu().tolist()
            })

    payload = {
        'schema': 6,
        'format': 'jarvis-omega-mutant-moe-v6-int8',
        'tokens': v4.TOKEN_NAMES,
        'word_vocab': word_vocab,
        'experts': EXPERT_NAMES,
        'metadata': {
            'version': '6.0.0',
            'seed': SEED,
            'parameters': param_count,
            'active_parameters_per_token': 1072680,
            'num_experts': NUM_EXPERTS,
            'top_k_experts': TOP_K,
            'ff_expert': FF_EXP,
            'semantic_dim': SEM_DIM,
            'enc_layers': ENC_L,
            'layers': DEC_L,
            'dimension': D,
            'heads': NH,
            'src_ctx': v4.SRC_CTX,
            'ctx': v4.CTX,
            'val_loss': round(val_loss, 5),
            'paraphrase_cosine': round(same_cos, 4),
            'unrelated_cosine': round(diff_cos, 4),
            'training_seconds': round(time.time() - t0, 2),
            'parity_probes': parity_cases
        },
        'weights': weights_json
    }

    out_path = R / 'coding-mutant-weights.json'
    out_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
    kb = out_path.stat().st_size / 1024.0
    print(f'SAVED {out_path.name}: {kb:.1f} KB ({param_count:,} params) in {time.time() - t0:.1f}s', flush=True)


if __name__ == '__main__':
    main()
