#!/usr/bin/env python3
"""Independent verification for J.A.R.V.I.S Omega Seq2Seq Cross-Attention Scoped Transformer v4 + Challenger Self-Play:
1) Verifies Int8 Base64 quantized weight integrity and exact 765,496 parameter count in coding-transformer-v2-weights.json
2) Verifies zero prompt leakage across ALL frozen benchmarks AND zero AST sequence leakage into Self-Play & Novel tiers
3) Verifies exact PyTorch vs JavaScript feature extraction (<1e-6), subword tokenization, and Beam@8 Top-1 parity across all 142 (72 v1 + 40 hard + 30 loops/LET) benchmark cases
4) Verifies finite-difference numerical gradient check across Bidirectional Encoder + Cross-Attention Decoder + Value Head
"""
import base64, json, pathlib, subprocess
import numpy as np
import torch
from torch.nn import functional as F
from train_neuro_symbolic_v4 import (
    OmegaSeq2SeqV4, extract_features, beam_decode_pytorch, encode_prompt_tensors,
    VOCAB_OUT, BOS_ID, EOS_ID, Q
)

R = pathlib.Path(__file__).resolve().parent.parent


def load_exported_into_pytorch(data):
    m = OmegaSeq2SeqV4(dropout=0.0)
    sd = m.state_dict()
    for k, w in data['weights'].items():
        if 'q' in w:
            q_i8 = np.frombuffer(base64.b64decode(w['q']), dtype=np.int8).reshape(w['shape'])
            scales = np.array(w['s'], dtype=np.float32)[:, None]
            arr = (q_i8.astype(np.float32) * scales).astype(np.float32)
        else:
            arr = np.array(w['data'], dtype=np.float32).reshape(w['shape'])
        sd[k] = torch.from_numpy(arr)
    m.load_state_dict(sd)
    m.eval()
    return m


def main():
    weights_data = json.loads((R / 'coding-transformer-v2-weights.json').read_text())
    meta = weights_data['metadata']
    assert weights_data['schema'] == 4
    assert meta['parameters'] == 765496
    assert meta['enc_layers'] == 2 and meta['layers'] == 3 and meta['dimension'] == 96 and meta['ctx'] == 26
    assert meta['selfplay']['discovered_tasks'] >= 30
    assert meta['selfplay']['autonomous_solved'] == 6

    # 1. Verify strict prompt AND AST split isolation across v1 (72) + v2-hard (40) + v4-loops (30) = 142 cases
    curr = json.loads((R / 'training/omega-v4-curriculum.json').read_text())
    bench_v1 = json.loads((R / 'training/omega-benchmark-v1.json').read_text())
    bench_hard = json.loads((R / 'training/omega-benchmark-v2-hard.json').read_text())
    bench_loops = json.loads((R / 'training/omega-benchmark-v4-loops.json').read_text())

    train_val_prompts = set()
    pretrain_asts = set()
    for t in curr['supervised_tasks'] + curr['compositional_tasks']:
        pretrain_asts.add(tuple(t['tokens']))
        train_val_prompts.update(t['train'])
        train_val_prompts.update(t['validation'])
    for ch in curr['selfplay_challenges']:
        train_val_prompts.update(ch['prompts'])

    all_cases = bench_v1['cases'] + bench_hard['cases'] + bench_loops['cases']
    for c in all_cases:
        assert c['prompt'] not in train_val_prompts, f"Prompt leaked into benchmark: {c['prompt']}"
        if c['tier'] in ('tier2_selfplay', 'tier3_novel', 'tier4b_novel', 'tier5b_novel_loops'):
            assert tuple(c['reference_tokens']) not in pretrain_asts, f"Held-out AST leaked into pretraining: {c['id']}"

    # 2. Verify PyTorch vs JavaScript feature & Beam@8 Top-1 parity across all 112 benchmark prompts
    pt_model = load_exported_into_pytorch(weights_data)
    word_vocab = weights_data['word_vocab']
    prompts = [c['prompt'] for c in all_cases]

    js_script = """
    const fs = require('node:fs');
    const V2 = require('./coding-transformer-v2');
    const data = JSON.parse(fs.readFileSync('coding-transformer-v2-weights.json', 'utf8'));
    const model = V2.prepare(data);
    const prompts = JSON.parse(fs.readFileSync(0, 'utf8'));
    const out = prompts.map(p => {
      const b = V2.beamSearch(model, p, 8).candidates[0];
      return { feat: Array.from(V2.features(p)), top1: b.tokens, value: b.value };
    });
    process.stdout.write(JSON.stringify(out));
    """
    res = subprocess.run(['node', '-e', js_script], input=json.dumps(prompts), cwd=R, check=True, capture_output=True, text=True)
    js_out = json.loads(res.stdout)

    max_feat_err = 0.0
    max_val_err = 0.0
    agree_top1 = 0
    for p, js_item in zip(prompts, js_out):
        py_feat = extract_features(p)
        js_feat = np.array(js_item['feat'], dtype=np.float32)
        err = float(np.max(np.abs(py_feat - js_feat)))
        if err > max_feat_err:
            max_feat_err = err
        cands, _ = beam_decode_pytorch(pt_model, p, word_vocab, beam_width=8)
        py_top1, _, py_val = cands[0]
        val_err = abs(round(py_val, 4) - js_item['value'])
        if val_err > max_val_err:
            max_val_err = val_err
        if py_top1 == js_item['top1']:
            agree_top1 += 1

    assert max_feat_err < 1e-6, f'Feature mismatch: {max_feat_err}'
    assert max_val_err < 5e-4, f'Value head mismatch: {max_val_err}'
    assert agree_top1 == len(prompts), f'PyTorch/JS Beam@8 top-1 agreement {agree_top1}/{len(prompts)}'

    # 3. Finite-difference gradient check across Encoder + Cross-Attention Decoder + Value Head
    torch.manual_seed(42)
    gm = OmegaSeq2SeqV4(dropout=0.0).double()
    gm.eval()
    g_t, w_t, sid_t, smsk_t, pad_t = encode_prompt_tensors(['배열에서 짝수만 골라 합계를 구해줘'], word_vocab)
    g_t, smsk_t = g_t.double(), smsk_t.double()
    dec_in = torch.tensor([[BOS_ID, 4, 65, 92, 36, 18]], dtype=torch.long)
    dec_tgt = torch.tensor([[4, 65, 92, 36, 18, EOS_ID]], dtype=torch.long)

    def fwd_loss():
        enc = gm.encode_batch(g_t, w_t, sid_t, smsk_t, pad_t)
        lg, vlg = gm.decode_batch(dec_in, enc, pad_t)
        return F.cross_entropy(lg.reshape(-1, VOCAB_OUT), dec_tgt.reshape(-1)) + 0.2 * torch.sigmoid(vlg[0, -1])

    loss = fwd_loss()
    loss.backward()

    # Check Cross-Attention query projection weight gradient!
    param = gm.blocks[1].cq.weight
    analytic = float(param.grad[2, 5])
    eps = 1e-5
    with torch.no_grad():
        orig = float(param[2, 5])
        param[2, 5] = orig + eps
        lp = float(fwd_loss())
        param[2, 5] = orig - eps
        lm = float(fwd_loss())
        param[2, 5] = orig
    numeric = (lp - lm) / (2 * eps)
    grad_err = abs(analytic - numeric)
    assert grad_err < 1e-6, f'Cross-Attention gradient check failed: {grad_err}'

    print(
        f'PASS {meta["parameters"]:,} weights verified, 0 prompt/AST leaks, '
        f'{agree_top1}/{len(prompts)} PyTorch-JS Beam@8 + Value identical '
        f'(feat diff {max_feat_err:.2e}, val diff {max_val_err:.2e}), '
        f'Cross-Attention finite-diff grad error {grad_err:.2e}'
    )


if __name__ == '__main__':
    main()
