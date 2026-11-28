#!/usr/bin/env python3
"""From-scratch 3-Layer Pre-LN AST-Token Transformer v2 + Execution-Verified Self-Play (Expert Iteration).
- Zero pretrained weights; initialized from seed 20261128.
- Phase 1: Supervised foundation training on 62 task families (checkpoint selected strictly by held-out validation loss).
- Phase 2: 3 rounds of Execution-Verified Self-Play on 14 unlabeled compositional challenges (using ONLY prompts + I/O oracle tests via safe AST VM; never reads reference ASTs or held-out benchmarks).
"""
import argparse, copy, json, math, pathlib, subprocess, time
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

R = pathlib.Path(__file__).resolve().parent.parent
SEED = 20261128
D = 64
NH = 4
HD = 16
FF = 160
NL = 3
Q = 384
CTX = 20
JOSA = set('은는이가을를의에로와과도만')

torch.set_num_threads(2)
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

class CausalBlock(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln1 = nn.LayerNorm(D, eps=1e-5)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D, eps=1e-5)
        self.fc1 = nn.Linear(D, FF)
        self.fc2 = nn.Linear(FF, D)

    def forward(self, x, mask):
        b, t, d = x.shape
        z = self.ln1(x)
        q, k, v = self.qkv(z).chunk(3, dim=-1)
        q = q.view(b, t, NH, HD).transpose(1, 2)
        k = k.view(b, t, NH, HD).transpose(1, 2)
        v = v.view(b, t, NH, HD).transpose(1, 2)
        att = (q @ k.transpose(-2, -1)) / math.sqrt(HD)
        att = att.masked_fill(mask[:t, :t], float('-inf'))
        att = F.softmax(att, dim=-1)
        mix = (att @ v).transpose(1, 2).contiguous().view(b, t, d)
        x = x + self.proj(mix)
        x = x + self.fc2(F.gelu(self.fc1(self.ln2(x)), approximate='tanh'))
        return x

class OmegaTransformer(nn.Module):
    def __init__(self):
        super().__init__()
        self.embedding = nn.Embedding(EMBED_N, D)
        self.position = nn.Embedding(CTX, D)
        self.q_drop = nn.Dropout(0.22)
        self.condition = nn.Linear(Q, D, bias=True)
        self.blocks = nn.ModuleList([CausalBlock() for _ in range(NL)])
        self.final = nn.LayerNorm(D, eps=1e-5)
        self.out = nn.Linear(D, VOCAB_OUT)
        self.register_buffer('causal_mask', torch.ones(CTX, CTX, dtype=torch.bool).triu(1), persistent=False)

    def forward(self, x, q):
        b, t = x.shape
        cond = torch.tanh(self.condition(self.q_drop(q)))
        pos = self.position(torch.arange(t, device=x.device))[None, :, :]
        h = self.embedding(x) + pos + cond[:, None, :]
        for idx, blk in enumerate(self.blocks):
            if idx > 0:
                h = h + 0.5 * cond[:, None, :]
            h = blk(h, self.causal_mask)
        return self.out(self.final(h))

# Grammar state helpers matching neuro-symbolic-ast.js
def init_decode_state():
    return (0, None, (), False)

def valid_next_ids(state):
    pos, sig_id, stack, done = state
    if done:
        return []
    if pos == 0:
        return list(range(SIG_COUNT))
    if len(stack) == 0:
        return [EOS_ID]
    expected = stack[-1]
    base_pending = len(stack) - 1
    max_new = (CTX - pos - 2) - base_pending
    if max_new < 0:
        return []
    sig = TOKENS[sig_id]
    valid = []
    for tid in range(SIG_COUNT, len(TOKENS)):
        tok = TOKENS[tid]
        if len(tok['args']) > max_new:
            continue
        if tok['kind'] == 'arg':
            a_idx = tok['argIndex']
            if a_idx < len(sig['params']) and sig['params'][a_idx] == expected:
                valid.append(tid)
        elif tok['ret'] == expected:
            valid.append(tid)
    return valid

def advance_state(state, tid):
    pos, sig_id, stack, done = state
    if done:
        return state
    if tid == EOS_ID:
        return (pos + 1, sig_id, (), True)
    tok = TOKENS[tid]
    if pos == 0:
        return (1, tid, (tok['ret'],), False)
    next_stack = list(stack[:-1])
    for child_t in reversed(tok['args']):
        next_stack.append(child_t)
    return (pos + 1, sig_id, tuple(next_stack), False)

@torch.no_grad()
def constrained_beam_and_sample(model, prompt_vec, beam_width=10, rollouts=24, rng=None):
    model.eval()
    q = torch.from_numpy(prompt_vec).unsqueeze(0)
    results = {}

    # 1. Deterministic Grammar-Constrained Beam Search
    beams = [(0.0, [], init_decode_state())]
    for pos in range(CTX):
        if all(st[3] for _, _, st in beams):
            break
        nxt = []
        # Batch active beams
        active = [(i, b) for i, b in enumerate(beams) if not b[2][3]]
        for b in beams:
            if b[2][3]:
                nxt.append(b)
        if active:
            seqs = [[BOS_ID] + b[1] for _, b in active]
            x = torch.tensor(seqs, dtype=torch.long)
            q_batch = q.expand(len(seqs), -1)
            logits_all = model(x, q_batch)[:, -1, :].numpy()
            for row_idx, (_, (lp_so_far, ids, st)) in enumerate(active):
                v_ids = valid_next_ids(st)
                if not v_ids:
                    continue
                row = logits_all[row_idx, v_ids]
                m = float(row.max())
                lps = row - (m + math.log(float(np.exp(row - m).sum())))
                order = np.argsort(-lps)[:beam_width]
                for idx in order:
                    tid = v_ids[int(idx)]
                    st2 = advance_state(st, tid)
                    ids2 = ids if tid == EOS_ID else ids + [tid]
                    nxt.append((lp_so_far + float(lps[int(idx)]), ids2, st2))
        nxt.sort(key=lambda item: item[0] / max(1, len(item[1])), reverse=True)
        seen = set()
        dedup = []
        for item in nxt:
            key = (tuple(item[1]), item[2][3])
            if key not in seen:
                seen.add(key)
                dedup.append(item)
                if len(dedup) >= beam_width:
                    break
        beams = dedup

    for lp, ids, st in beams:
        if st[3] and len(ids) >= 2:
            t_names = tuple(TOKENS[i]['name'] for i in ids)
            if t_names not in results or lp > results[t_names]:
                results[t_names] = lp

    # 2. Grammar-Constrained Temperature Exploration Rollouts for Self-Play Discovery
    token_prior = {}
    for _, ids, _ in beams:
        for tid in ids:
            if tid >= SIG_COUNT:
                tname = TOKENS[tid]['name']
                token_prior[tname] = max(token_prior.get(tname, 0.0), 0.65)

    if rollouts > 0 and rng is not None:
        temps = [1.35] * (rollouts // 2) + [2.2] * (rollouts - rollouts // 2)
        states = [init_decode_state() for _ in range(rollouts)]
        seqs = [[] for _ in range(rollouts)]
        lps = [0.0] * rollouts
        for pos in range(CTX):
            alive = [i for i in range(rollouts) if not states[i][3]]
            if not alive:
                break
            x = torch.tensor([[BOS_ID] + seqs[i] for i in alive], dtype=torch.long)
            logits_all = model(x, q.expand(len(alive), -1))[:, -1, :].numpy()
            for r_i, idx in enumerate(alive):
                v_ids = valid_next_ids(states[idx])
                if not v_ids:
                    states[idx] = (pos + 1, states[idx][1], (), True)
                    continue
                temp = temps[idx]
                scaled = logits_all[r_i, v_ids] / temp
                m = float(scaled.max())
                probs = np.exp(scaled - m)
                probs /= probs.sum()
                if pos == 1:
                    for loc_i, tid_cand in enumerate(v_ids):
                        if tid_cand >= SIG_COUNT:
                            nm = TOKENS[tid_cand]['name']
                            token_prior[nm] = max(token_prior.get(nm, 0.0), min(0.8, float(probs[loc_i])))
                pick_local = int(rng.choice(len(v_ids), p=probs))
                tid = v_ids[pick_local]
                # Store true (unscaled) log prob
                raw_v = logits_all[r_i, v_ids]
                rm = float(raw_v.max())
                true_lp = float(raw_v[pick_local] - (rm + math.log(float(np.exp(raw_v - rm).sum()))))
                lps[idx] += true_lp
                states[idx] = advance_state(states[idx], tid)
                if tid != EOS_ID:
                    seqs[idx].append(tid)
        for i in range(rollouts):
            if states[i][3] and len(seqs[i]) >= 2:
                t_names = tuple(TOKENS[t]['name'] for t in seqs[i])
                if t_names not in results or lps[i] > results[t_names]:
                    results[t_names] = lps[i]

    return results, token_prior

def verify_candidates_via_node(challenges_batch, search_budget=0):
    """Executes neural candidate ASTs + optional Neural-Prior-Guided Expert Search against oracle_tests."""
    script = """
    const fs = require('node:fs');
    const AST = require('./neuro-symbolic-ast');
    const SYNTH = require('./coding-synthesizer');
    const payload = JSON.parse(fs.readFileSync(0, 'utf8'));
    const out = {};
    for (const item of payload.items) {
      const passing = [];
      for (const cand of item.candidates) {
        const parsed = AST.parseAST(cand.tokens);
        if (parsed.error) continue;
        let usesAll = true;
        for (let i = 0; i < parsed.sig.params.length; i++) {
          if (!parsed.tokens.includes('ARG' + i)) usesAll = false;
        }
        if (!usesAll) continue;
        const v = SYNTH.verifyAST(parsed, item.oracle_tests);
        if (!v.error && v.passed) {
          passing.push({ tokens: parsed.tokens, lp: cand.lp, len: parsed.tokens.length, source: 'neural_rollout' });
        }
      }
      if (!passing.length && payload.searchBudget > 0) {
        const synth = SYNTH.synthesizeFromExamples(item.oracle_tests, {
          maxSize: 5,
          maxEvals: payload.searchBudget,
          tokenPrior: item.token_prior || null
        });
        if (!synth.error && synth.matches.length > 0) {
          const m = synth.matches[0];
          const v = SYNTH.verifyAST(m.tokens, item.oracle_tests);
          if (!v.error && v.passed) {
            passing.push({ tokens: m.tokens, lp: -m.cost, len: m.tokens.length, source: 'expert_search' });
          }
        }
      }
      passing.sort((a, b) => (a.len - b.len) || (b.lp - a.lp));
      out[item.id] = passing.length ? passing[0] : null;
    }
    process.stdout.write(JSON.stringify(out));
    """
    res = subprocess.run(
        ['node', '-e', script],
        input=json.dumps({'items': challenges_batch, 'searchBudget': search_budget}),
        cwd=R, check=True, capture_output=True, text=True
    )
    return json.loads(res.stdout)

def encode_row(prompt, token_names):
    ids = [TOKEN_TO_ID[n] for n in token_names] + [EOS_ID]
    assert len(ids) <= CTX, f'Sequence exceeds CTX={CTX}: {token_names}'
    x = np.full(CTX, BOS_ID, dtype=np.int64)
    y = np.full(CTX, -1, dtype=np.int64)
    x[:len(ids)] = [BOS_ID] + ids[:-1]
    y[:len(ids)] = ids
    return x, y, extract_features(prompt), prompt, list(token_names)

def make_batches(rows, indices):
    sel = [rows[i] for i in indices]
    x = torch.from_numpy(np.stack([r[0] for r in sel]))
    y = torch.from_numpy(np.stack([r[1] for r in sel]))
    q = torch.from_numpy(np.stack([r[2] for r in sel]))
    return x, y, q

@torch.no_grad()
def eval_loss(model, rows):
    model.eval()
    total_loss = 0.0
    total_n = 0
    for i in range(0, len(rows), 32):
        x, y, q = make_batches(rows, range(i, min(i + 32, len(rows))))
        logits = model(x, q)
        l = F.cross_entropy(logits.reshape(-1, VOCAB_OUT), y.reshape(-1), ignore_index=-1)
        total_loss += float(l) * len(x)
        total_n += len(x)
    return round(total_loss / max(1, total_n), 6)

@torch.no_grad()
def eval_val_exact(model, val_rows):
    exact = 0
    for _, _, q_vec, _, target_tokens in val_rows:
        cands, _ = constrained_beam_and_sample(model, q_vec, beam_width=1, rollouts=0)
        pred = list(next(iter(cands.keys()))) if cands else []
        if pred == target_tokens:
            exact += 1
    return exact

def export_weights(model, metadata, out_path):
    weights = {}
    for k, v in model.state_dict().items():
        if k == 'causal_mask':
            continue
        arr = v.detach().cpu().numpy().astype(np.float32)
        weights[k] = {
            'shape': list(arr.shape),
            'data': [round(float(x), 6) for x in arr.reshape(-1)]
        }
    payload = {
        'schema': 2,
        'tokens': [t['name'] for t in TOKENS],
        'metadata': metadata,
        'weights': weights
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=True, separators=(',', ':')))

def expand_selfplay_prompts(base_prompts):
    swaps = [('배열', '목록'), ('배열', '리스트'), ('원소', '요소'), ('원소', '숫자'), ('정수', '숫자'), ('문자열', '문장')]
    suffixes = ['', ' 함수를 만들어줘', ' 코드를 작성해줘', ' 결과를 반환해줘', ' 계산해줘', ' 돌려줘']
    stems = list(base_prompts)
    for p in base_prompts:
        clean = p.replace(' 함수를 만들어줘', '').replace(' 구해줘', '').replace(' 반환해줘', '').strip()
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
            if cand not in out:
                out.append(cand)
    return out[:24]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sup-steps', type=int, default=3200)
    ap.add_argument('--sp-rounds', type=int, default=3)
    ap.add_argument('--sp-steps', type=int, default=700)
    ap.add_argument('--batch', type=int, default=32)
    ap.add_argument('--interval', type=int, default=400)
    ap.add_argument('--save-pre-sp', type=str, default='')
    args = ap.parse_args()

    curr = json.loads((R / 'training/omega-curriculum.json').read_text())
    sup_train = []
    sup_val = []
    for t in curr['supervised_tasks']:
        for p in t['train']:
            sup_train.append(encode_row(p, t['tokens']))
        for p in t['validation']:
            sup_val.append(encode_row(p, t['tokens']))

    challenges = curr['selfplay_challenges']
    rng = np.random.default_rng(SEED)
    model = OmegaTransformer()
    init_state = copy.deepcopy(model.state_dict())
    param_count = sum(p.numel() for p in model.parameters())
    init_val_loss = eval_loss(model, sup_val)
    t0 = time.time()

    print('SETUP', json.dumps({
        'parameters': param_count,
        'layers': NL, 'dim': D, 'heads': NH, 'ff': FF,
        'vocab_tokens': len(TOKENS),
        'sup_tasks': len(curr['supervised_tasks']),
        'sup_train': len(sup_train),
        'sup_val': len(sup_val),
        'selfplay_challenges': len(challenges),
        'initial_val_loss': init_val_loss
    }), flush=True)

    # Phase 1: Supervised Foundation Training
    optim = torch.optim.AdamW(model.parameters(), lr=1.8e-3, weight_decay=0.025)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(optim, T_max=args.sup_steps, eta_min=2e-4)
    best_val = 1e9
    best_sup_state = None
    best_sup_step = 0

    for step in range(1, args.sup_steps + 1):
        model.train()
        ix = rng.integers(0, len(sup_train), args.batch)
        x, y, q = make_batches(sup_train, ix)
        logits = model(x, q)
        loss = F.cross_entropy(logits.reshape(-1, VOCAB_OUT), y.reshape(-1), ignore_index=-1, label_smoothing=0.04)
        optim.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optim.step()
        sched.step()

        if step % args.interval == 0 or step == args.sup_steps:
            vl = eval_loss(model, sup_val)
            print(f'SUPERVISED step={step} train_loss={float(loss.detach()):.4f} val_loss={vl:.4f} sec={time.time()-t0:.1f}', flush=True)
            if vl < best_val:
                best_val = vl
                best_sup_state = copy.deepcopy(model.state_dict())
                best_sup_step = step

    model.load_state_dict(best_sup_state)
    pre_sp_val_exact = eval_val_exact(model, sup_val)
    print(f'SUPERVISED_BEST step={best_sup_step} val_loss={best_val:.4f} val_exact={pre_sp_val_exact}/{len(sup_val)}', flush=True)

    base_meta = {
        'model': 'jarvis-omega-coding-transformer-v2',
        'parameters': param_count,
        'layers': NL, 'dimension': D, 'heads': NH, 'ff': FF, 'features': Q, 'ctx': CTX,
        'vocab_tokens': len(TOKENS),
        'seed': SEED,
        'supervised_tasks': len(curr['supervised_tasks']),
        'supervised_prompts': len(sup_train),
        'validation_total': len(sup_val),
        'initial_validation_loss': init_val_loss,
        'pre_selfplay_validation_loss': best_val,
        'pre_selfplay_validation_exact': pre_sp_val_exact
    }
    if args.save_pre_sp:
        export_weights(model, base_meta, pathlib.Path(args.save_pre_sp))

    # Phase 2: Execution-Verified Self-Play / Expert Iteration
    discovered_by_id = {}
    sp_history = []
    round_budgets = [0, 1800, 4800]  # Round 1: Pure Neural Exploration; Round 2-3: Progressive Expert Search Distillation

    for r_idx in range(1, args.sp_rounds + 1):
        verify_req = []
        total_proposed = 0
        budget = round_budgets[min(r_idx - 1, len(round_budgets) - 1)]
        for ch in challenges:
            cand_map = {}
            merged_prior = {}
            for p in ch['prompts']:
                p_vec = extract_features(p)
                cands, p_prior = constrained_beam_and_sample(model, p_vec, beam_width=12, rollouts=36, rng=rng)
                for tok_tuple, lp in cands.items():
                    if tok_tuple not in cand_map or lp > cand_map[tok_tuple]:
                        cand_map[tok_tuple] = lp
                for op_k, op_v in p_prior.items():
                    if op_v > merged_prior.get(op_k, 0.0):
                        merged_prior[op_k] = round(op_v, 4)
            total_proposed += len(cand_map)
            verify_req.append({
                'id': ch['id'],
                'oracle_tests': ch['oracle_tests'],
                'token_prior': merged_prior,
                'candidates': [{'tokens': list(k), 'lp': v} for k, v in cand_map.items()]
            })

        verified = verify_candidates_via_node(verify_req, search_budget=budget)
        newly_found = 0
        neural_found = 0
        expert_found = 0
        for ch in challenges:
            cid = ch['id']
            win = verified.get(cid)
            if win is not None:
                if cid not in discovered_by_id or win['len'] < len(discovered_by_id[cid]['tokens']):
                    if cid not in discovered_by_id:
                        newly_found += 1
                        if win.get('source') == 'neural_rollout':
                            neural_found += 1
                        else:
                            expert_found += 1
                    discovered_by_id[cid] = {
                        'tokens': win['tokens'],
                        'prompts': expand_selfplay_prompts(ch['prompts']),
                        'round': r_idx,
                        'source': win.get('source', 'neural_rollout'),
                        'matches_audit_ref': win['tokens'] == ch['audit_only_reference_tokens']
                    }

        sp_rows = []
        for cid, info in discovered_by_id.items():
            for p in info['prompts']:
                sp_rows.append(encode_row(p, info['tokens']))

        print(f'SELFPLAY_DISCOVERY round={r_idx} proposed={total_proposed} newly_found={newly_found}(neural={neural_found},expert={expert_found}) total_discovered={len(discovered_by_id)}/{len(challenges)} replay_rows={len(sp_rows)}', flush=True)

        if sp_rows:
            sp_optim = torch.optim.AdamW(model.parameters(), lr=8e-4, weight_decay=0.01)
            sp_sched = torch.optim.lr_scheduler.CosineAnnealingLR(sp_optim, T_max=args.sp_steps, eta_min=1e-4)
            sup_part = int(args.batch * 0.72)
            sp_part = args.batch - sup_part
            for step in range(1, args.sp_steps + 1):
                model.train()
                ix_sup = rng.integers(0, len(sup_train), sup_part)
                ix_sp = rng.integers(0, len(sp_rows), sp_part)
                xs1, ys1, qs1 = make_batches(sup_train, ix_sup)
                xs2, ys2, qs2 = make_batches(sp_rows, ix_sp)
                x = torch.cat([xs1, xs2], dim=0)
                y = torch.cat([ys1, ys2], dim=0)
                q = torch.cat([qs1, qs2], dim=0)
                logits = model(x, q)
                loss = F.cross_entropy(logits.reshape(-1, VOCAB_OUT), y.reshape(-1), ignore_index=-1, label_smoothing=0.04)
                sp_optim.zero_grad()
                loss.backward()
                nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                sp_optim.step()
                sp_sched.step()

        post_vl = eval_loss(model, sup_val)
        sp_history.append({
            'round': r_idx,
            'search_budget': budget,
            'proposed_candidates': total_proposed,
            'newly_found_neural': neural_found,
            'newly_found_expert': expert_found,
            'discovered_cumulative': len(discovered_by_id),
            'validation_loss': post_vl
        })
        print(f'SELFPLAY_TRAINED round={r_idx} val_loss={post_vl:.4f} sec={time.time()-t0:.1f}', flush=True)

    final_val_loss = eval_loss(model, sup_val)
    final_val_exact = eval_val_exact(model, sup_val)
    weight_l1 = sum(float(torch.abs(model.state_dict()[k] - init_state[k]).sum()) for k in init_state if k != 'causal_mask')

    meta = dict(base_meta)
    meta.update({
        'supervised_steps_run': args.sup_steps,
        'supervised_selected_step': best_sup_step,
        'final_validation_loss': final_val_loss,
        'final_validation_exact': final_val_exact,
        'weight_change_l1': round(weight_l1, 4),
        'selfplay': {
            'rounds': args.sp_rounds,
            'steps_per_round': args.sp_steps,
            'challenges': len(challenges),
            'discovered_tasks': len(discovered_by_id),
            'discovered_ids': sorted(discovered_by_id.keys()),
            'history': sp_history
        }
    })

    export_weights(model, meta, R / 'coding-transformer-v2-weights.json')
    log_payload = {
        'metadata': meta,
        'selfplay_discoveries': {
            k: {'tokens': v['tokens'], 'round': v['round'], 'source': v['source'], 'matches_audit_ref': v['matches_audit_ref']}
            for k, v in sorted(discovered_by_id.items())
        }
    }
    (R / 'training/omega-selfplay-log.json').write_text(json.dumps(log_payload, ensure_ascii=False, indent=2) + '\n')
    print('DONE', json.dumps(meta, ensure_ascii=False), flush=True)

if __name__ == '__main__':
    main()
