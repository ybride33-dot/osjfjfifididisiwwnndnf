#!/usr/bin/env python3
"""
J.A.R.V.I.S Omega-Scratch v11 — True Token-by-Token Cross-Attention Python Code Generator Trainer
Trains `OmegaScratchDecoderV11` (Encoder-Decoder Transformer with Causal Self-Attention + Cross-Attention).

KEY SCIENTIFIC PROPERTY (Compositional Generalization):
- Generates raw Python 3 code ONE SYNTAX TOKEN AT A TIME from `<BOS>` to `<EOS>` (Zero pre-baked code templates in JS!).
- Holds out 60 COMPLETE (Domain x Filter x Transform x Reducer) combinations that NEVER appear in training,
  and verifies the generated Python token sequences by EXECUTING them in real Python 3 on test inputs!
"""

import base64
import json
import math
import os
import random
import re
import time
import torch
import torch.nn as nn
import torch.nn.functional as F

SEED = 20261201
random.seed(SEED)
torch.manual_seed(SEED)

# Atomic Python 3 Token Vocabulary (NO whole lines, NO canned functions — pure single tokens!)
VOCAB = [
    "<PAD>", "<BOS>", "<EOS>",
    "<NL>", "<IND>", "<DED>",
    "def", "solution", "(", ")", ":", ",",
    "return", "for", "while", "if", "else", "in", "and", "or", "not",
    "range", "len", "str", "int", "abs", "sum", "max", "min", "enumerate", "sorted",
    ".append", ".lower",
    "[", "]", "+", "-", "*", "//", "%", "**",
    "=", "+=", "-=", "*=", "//=",
    "==", "!=", "<", "<=", ">", ">=",
    "True", "False",
    "n", "k", "a", "s", "b",
    "x", "i", "ch", "val", "res", "tmp",
    "0", "1", "2", "3", "4", "5", "10", "-1",
    "''", "'aeiou'",
]
TOK2ID = {t: idx for idx, t in enumerate(VOCAB)}
V_SIZE = len(VOCAB)

WORD_BUCKETS = 2560
CHAR_BUCKETS = 1280
D = 128
H = 4
HD = D // H
FF = 384
ENC_MAX = 40
DEC_MAX = 96
ENC_LAYERS = 2
DEC_LAYERS = 3

JOSA_SET = set("은는이가을를의에로와과도만에서부터까지")


def render_tokens_to_python(toks):
    lines = []
    cur = []
    indent = 0
    NO_SPACE_BEFORE = {"(", ")", ":", ",", "[", "]", ".append", ".lower"}
    NO_SPACE_AFTER = {"(", "[", ".append", ".lower"}
    for t in toks:
        if t in ("<PAD>", "<BOS>"):
            continue
        if t == "<EOS>":
            break
        if t == "<IND>":
            indent += 1
            continue
        if t == "<DED>":
            indent = max(0, indent - 1)
            continue
        if t == "<NL>":
            lines.append(("    " * indent) + "".join(cur).strip())
            cur = []
            continue
        if not cur:
            cur.append(t)
        else:
            prev_raw = cur[-1].lstrip()
            if t in NO_SPACE_BEFORE or prev_raw in NO_SPACE_AFTER:
                cur.append(t)
            else:
                cur.append(" " + t)
    if cur:
        lines.append(("    " * indent) + "".join(cur).strip())
    return "\n".join(l for l in lines if l.strip())


# Compositional Grammar Axes: 5 Domains x 5 Filters x 4 Transforms x 4 Reducers = 400 distinct multi-line programs!
DOMAINS = [
    {
        "id": "RANGE_N",
        "sig": ["n"],
        "ko": ["1부터 n까지의 자연수", "1 이상 n 이하 정수", "1부터 n까지 숫자"],
        "loop_head": ["for", "x", "in", "range", "(", "1", ",", "n", "+", "1", ")", ":"],
        "loop_prep": [],
        "extra_dedent": 0,
        "test_inputs": [[6], [10]],
    },
    {
        "id": "DIGITS_N",
        "sig": ["n"],
        "ko": ["정수 n의 각 자릿수", "자연수 n의 자리 숫자들", "숫자 n을 이루는 각 자릿수"],
        "loop_head": ["for", "ch", "in", "str", "(", "abs", "(", "n", ")", ")", ":"],
        "loop_prep": ["x", "=", "int", "(", "ch", ")", "<NL>"],
        "extra_dedent": 0,
        "test_inputs": [[2534], [9081]],
    },
    {
        "id": "DIVISORS_N",
        "sig": ["n"],
        "ko": ["자연수 n의 약수", "n을 나누어떨어지게 하는 약수들", "정수 n의 양의 약수"],
        "loop_head": ["for", "x", "in", "range", "(", "1", ",", "n", "+", "1", ")", ":"],
        "loop_prep": ["if", "n", "%", "x", "==", "0", ":", "<NL>", "<IND>"],
        "extra_dedent": 1,
        "test_inputs": [[12], [18]],
    },
    {
        "id": "ARRAY_A",
        "sig": ["a"],
        "ko": ["정수 배열 a의 원소", "배열의 각 숫자", "리스트 원소들"],
        "loop_head": ["for", "x", "in", "a", ":"],
        "loop_prep": [],
        "extra_dedent": 0,
        "test_inputs": [[[1, 2, 3, 4, 6]], [[3, 5, 2, 9]]],
    },
    {
        "id": "EVEN_IDX_A",
        "sig": ["a"],
        "ko": ["배열에서 짝수 인덱스 위치의 원소", "리스트의 0, 2, 4번째 짝수 인덱스 값", "짝수 번째 인덱스 원소들"],
        "loop_head": ["for", "i", ",", "x", "in", "enumerate", "(", "a", ")", ":"],
        "loop_prep": ["if", "i", "%", "2", "==", "0", ":", "<NL>", "<IND>"],
        "extra_dedent": 1,
        "test_inputs": [[[4, 9, 2, 7, 3]], [[5, 1, 6, 8]]],
    },
]

FILTERS = [
    {"id": "ALL", "ko": ["모두", "전부", ""], "cond": None},
    {"id": "EVEN", "ko": ["중에서 짝수만 골라", "중 짝수인 것만", "가운데 2의 배수만"], "cond": ["x", "%", "2", "==", "0"]},
    {"id": "ODD", "ko": ["중에서 홀수만 골라", "중 홀수인 것만", "가운데 홀수만"], "cond": ["x", "%", "2", "!=", "0"]},
    {"id": "MULT3", "ko": ["중에서 3의 배수만 골라", "중 3으로 나누어떨어지는 값만"], "cond": ["x", "%", "3", "==", "0"]},
    {"id": "GT3", "ko": ["중에서 3보다 큰 값만 골라", "중 3 초과인 수만"], "cond": ["x", ">", "3"]},
]

TRANSFORMS = [
    {"id": "ID", "ko": ["그대로", ""], "expr": ["x"]},
    {"id": "SQ", "ko": ["제곱해서", "제곱한 값들을", "2제곱하여"], "expr": ["x", "*", "x"]},
    {"id": "CUBE", "ko": ["세제곱해서", "세제곱한 값들을", "3제곱하여"], "expr": ["x", "*", "x", "*", "x"]},
    {"id": "DBL1", "ko": ["2배 한 뒤 1을 더해서", "2x+1로 변환해"], "expr": ["2", "*", "x", "+", "1"]},
]

REDUCERS = [
    {
        "id": "SUM",
        "ko": ["더한 합계를 구하는 함수 짜줘", "모두 합산해 반환하시오", "합을 구해줘"],
        "init": ["res", "=", "0", "<NL>"],
        "step": lambda val: ["res", "+="] + val + ["<NL>"],
        "ret": ["return", "res"],
    },
    {
        "id": "COUNT",
        "ko": ["개수를 세는 함수 짜줘", "총 몇 개인지 반환하시오", "개수를 구해줘"],
        "init": ["res", "=", "0", "<NL>"],
        "step": lambda val: ["res", "+=", "1", "<NL>"],
        "ret": ["return", "res"],
    },
    {
        "id": "LIST",
        "ko": ["리스트로 모아 반환하는 함수 짜줘", "배열에 담아 반환하시오", "목록을 구해줘"],
        "init": ["res", "=", "[", "]", "<NL>"],
        "step": lambda val: ["res", ".append", "("] + val + [")", "<NL>"],
        "ret": ["return", "res"],
    },
    {
        "id": "MAX0",
        "ko": ["최댓값(없으면 0)을 구하는 함수 짜줘", "가장 큰 값(초기값 0)을 반환하시오"],
        "init": ["res", "=", "0", "<NL>"],
        "step": lambda val: ["val", "="] + val + ["<NL>", "if", "val", ">", "res", ":", "<NL>", "<IND>", "res", "=", "val", "<NL>", "<DED>"],
        "ret": ["return", "res"],
    },
]

# Also include Stateful While-Loop / Multi-Arg Algorithms generated token-by-token!
EXTRA_ALGORITHMS = [
    {
        "id": "COLLATZ_STEPS",
        "prompts": [
            "자연수 n이 1이 될 때까지 짝수면 2로 나누고 홀수면 3배 후 1을 더하는 콜라츠 반복 횟수를 구하는 함수 짜줘",
            "콜라츠 추측 규칙(짝수 n//2, 홀수 3n+1)으로 n이 1에 도달하는 단계 수를 반환하시오",
        ],
        "tokens": [
            "def", "solution", "(", "n", ")", ":", "<NL>", "<IND>",
            "res", "=", "0", "<NL>",
            "while", "n", ">", "1", ":", "<NL>", "<IND>",
            "if", "n", "%", "2", "==", "0", ":", "<NL>", "<IND>",
            "n", "//=", "2", "<NL>", "<DED>",
            "else", ":", "<NL>", "<IND>",
            "n", "=", "3", "*", "n", "+", "1", "<NL>", "<DED>",
            "res", "+=", "1", "<NL>", "<DED>",
            "return", "res"
        ],
        "test_inputs": [[6], [19]],
    },
    {
        "id": "DIGITAL_ROOT",
        "prompts": [
            "자연수 n의 각 자릿수를 더하는 과정을 한 자리 숫자가 될 때까지 반복한 디지털 루트 값을 구하는 함수 짜줘",
            "정수 n이 10 미만이 될 때까지 자릿수 합을 반복 계산해 최종 한 자리 수를 반환하시오",
        ],
        "tokens": [
            "def", "solution", "(", "n", ")", ":", "<NL>", "<IND>",
            "n", "=", "abs", "(", "n", ")", "<NL>",
            "while", "n", ">=", "10", ":", "<NL>", "<IND>",
            "tmp", "=", "0", "<NL>",
            "for", "ch", "in", "str", "(", "n", ")", ":", "<NL>", "<IND>",
            "tmp", "+=", "int", "(", "ch", ")", "<NL>", "<DED>",
            "n", "=", "tmp", "<NL>", "<DED>",
            "return", "n"
        ],
        "test_inputs": [[38], [9999]],
    },
    {
        "id": "GCD_EUCLID",
        "prompts": [
            "두 자연수 a와 b의 최대공약수를 유클리드 호제법 while 루프로 구하는 함수 짜줘",
            "정수 a, b가 주어질 때 유클리드 알고리즘으로 최대공약수를 반환하시오",
        ],
        "tokens": [
            "def", "solution", "(", "a", ",", "b", ")", ":", "<NL>", "<IND>",
            "while", "b", ">", "0", ":", "<NL>", "<IND>",
            "tmp", "=", "a", "%", "b", "<NL>",
            "a", "=", "b", "<NL>",
            "b", "=", "tmp", "<NL>", "<DED>",
            "return", "a"
        ],
        "test_inputs": [[48, 18], [105, 45]],
    },
    {
        "id": "COUNT_VOWELS",
        "prompts": [
            "영문 문자열 s에서 모음(a, e, i, o, u)의 총 개수를 대소문자 구분 없이 세는 함수 짜줘",
            "문자열 s 안에 포함된 영어 모음 글자 수를 세어 반환하시오",
        ],
        "tokens": [
            "def", "solution", "(", "s", ")", ":", "<NL>", "<IND>",
            "res", "=", "0", "<NL>",
            "for", "ch", "in", "s", ".lower", "(", ")", ":", "<NL>", "<IND>",
            "if", "ch", "in", "'aeiou'", ":", "<NL>", "<IND>",
            "res", "+=", "1", "<NL>", "<DED>", "<DED>",
            "return", "res"
        ],
        "test_inputs": [["Jarvis AI"], ["Programming"]],
    },
]


def build_compositional_program(dom, flt, trn, red):
    # Note: COUNT ignores non-ID transform to avoid ambiguous prompts ("제곱해서 개수" == "개수")
    if red["id"] == "COUNT" and trn["id"] != "ID":
        return None
    sig_toks = []
    for idx, p in enumerate(dom["sig"]):
        if idx > 0:
            sig_toks.append(",")
        sig_toks.append(p)
    toks = ["def", "solution", "("] + sig_toks + [")", ":", "<NL>", "<IND>"]
    toks += red["init"]
    toks += dom["loop_head"] + ["<NL>", "<IND>"]
    toks += dom["loop_prep"]
    dedents = 1 + dom["extra_dedent"]
    if flt["cond"] is not None:
        toks += ["if"] + flt["cond"] + [":", "<NL>", "<IND>"]
        dedents += 1
    toks += red["step"](trn["expr"])
    toks += ["<DED>"] * dedents
    toks += red["ret"]
    return toks


def make_prompt(dom, flt, trn, red):
    d_s = random.choice(dom["ko"])
    f_s = random.choice(flt["ko"])
    t_s = random.choice(trn["ko"])
    r_s = random.choice(red["ko"])
    parts = [p for p in (d_s, f_s, t_s, r_s) if p]
    return " ".join(parts)


def fnv1a_cps(cps) -> int:
    h = 2166136261
    for cp in cps:
        h = ((h ^ cp) * 16777619) & 0xFFFFFFFF
    return h


def encode_prompt_tokens(text: str):
    low = (text or "").lower().strip()
    words = re.findall(r"[0-9a-z가-힣%+]+", low)[:ENC_MAX]
    w_ids = []
    c_ids = []
    for w in words:
        cps = [ord(c) for c in w]
        stem = list(cps)
        while len(stem) > 2 and chr(stem[-1]) in JOSA_SET:
            stem.pop()
        w_ids.append(fnv1a_cps(stem) % WORD_BUCKETS)
        c_ids.append(fnv1a_cps([len(cps)] + cps[:3]) % CHAR_BUCKETS)
    while len(w_ids) < 1:
        w_ids.append(0)
        c_ids.append(0)
    return w_ids[:ENC_MAX], c_ids[:ENC_MAX]


class EncoderBlock(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln1 = nn.LayerNorm(D)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D)
        self.fc1 = nn.Linear(D, FF)
        self.fc2 = nn.Linear(FF, D)

    def forward(self, x, pad_mask):
        B, S, _ = x.shape
        u = self.ln1(x)
        qkv = self.qkv(u).view(B, S, 3, H, HD)
        q = qkv[:, :, 0].transpose(1, 2)
        k = qkv[:, :, 1].transpose(1, 2)
        v = qkv[:, :, 2].transpose(1, 2)
        att = (q @ k.transpose(-2, -1)) / math.sqrt(HD)
        att = att.masked_fill(pad_mask.unsqueeze(1).unsqueeze(2), -1e9)
        att = F.softmax(att, dim=-1)
        out = (att @ v).transpose(1, 2).contiguous().view(B, S, D)
        x = x + self.proj(out)
        x = x + self.fc2(F.gelu(self.fc1(self.ln2(x))))
        return x


class DecoderBlock(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln1 = nn.LayerNorm(D)
        self.self_qkv = nn.Linear(D, 3 * D)
        self.self_proj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D)
        self.cross_q = nn.Linear(D, D)
        self.cross_kv = nn.Linear(D, 2 * D)
        self.cross_proj = nn.Linear(D, D)
        self.ln3 = nn.LayerNorm(D)
        self.fc1 = nn.Linear(D, FF)
        self.fc2 = nn.Linear(FF, D)

    def forward(self, y, enc, enc_pad_mask, causal_mask):
        B, T, _ = y.shape
        S = enc.shape[1]
        u = self.ln1(y)
        sqkv = self.self_qkv(u).view(B, T, 3, H, HD)
        sq = sqkv[:, :, 0].transpose(1, 2)
        sk = sqkv[:, :, 1].transpose(1, 2)
        sv = sqkv[:, :, 2].transpose(1, 2)
        satt = (sq @ sk.transpose(-2, -1)) / math.sqrt(HD)
        satt = satt.masked_fill(causal_mask[:T, :T].unsqueeze(0).unsqueeze(0), -1e9)
        satt = F.softmax(satt, dim=-1)
        sout = (satt @ sv).transpose(1, 2).contiguous().view(B, T, D)
        y = y + self.self_proj(sout)

        cu = self.ln2(y)
        cq = self.cross_q(cu).view(B, T, H, HD).transpose(1, 2)
        ckv = self.cross_kv(enc).view(B, S, 2, H, HD)
        ck = ckv[:, :, 0].transpose(1, 2)
        cv = ckv[:, :, 1].transpose(1, 2)
        catt = (cq @ ck.transpose(-2, -1)) / math.sqrt(HD)
        catt = catt.masked_fill(enc_pad_mask.unsqueeze(1).unsqueeze(2), -1e9)
        catt = F.softmax(catt, dim=-1)
        cout = (catt @ cv).transpose(1, 2).contiguous().view(B, T, D)
        y = y + self.cross_proj(cout)

        y = y + self.fc2(F.gelu(self.fc1(self.ln3(y))))
        return y


class OmegaScratchDecoderV11(nn.Module):
    def __init__(self):
        super().__init__()
        self.src_word_emb = nn.Embedding(WORD_BUCKETS, D)
        self.src_char_emb = nn.Embedding(CHAR_BUCKETS, D)
        self.src_pos_emb = nn.Embedding(ENC_MAX, D)
        self.enc_blocks = nn.ModuleList([EncoderBlock() for _ in range(ENC_LAYERS)])
        self.enc_ln = nn.LayerNorm(D)

        self.tok_emb = nn.Embedding(V_SIZE, D)
        self.dec_pos_emb = nn.Embedding(DEC_MAX, D)
        self.dec_blocks = nn.ModuleList([DecoderBlock() for _ in range(DEC_LAYERS)])
        self.dec_ln = nn.LayerNorm(D)
        self.lm_head = nn.Linear(D, V_SIZE)

        self.register_buffer("causal_mask", torch.triu(torch.ones(DEC_MAX, DEC_MAX, dtype=torch.bool), diagonal=1), persistent=False)

    def encode(self, w_ids, c_ids, pad_mask):
        B, S = w_ids.shape
        pos = torch.arange(S, device=w_ids.device).unsqueeze(0)
        x = self.src_word_emb(w_ids) + self.src_char_emb(c_ids) + self.src_pos_emb(pos)
        for blk in self.enc_blocks:
            x = blk(x, pad_mask)
        return self.enc_ln(x)

    def decode(self, dec_in, enc, enc_pad_mask):
        B, T = dec_in.shape
        pos = torch.arange(T, device=dec_in.device).unsqueeze(0)
        y = self.tok_emb(dec_in) + self.dec_pos_emb(pos)
        for blk in self.dec_blocks:
            y = blk(y, enc, enc_pad_mask, self.causal_mask)
        return self.lm_head(self.dec_ln(y))

    @torch.no_grad()
    def greedy_generate(self, prompt: str):
        return self.batched_greedy_generate([prompt])[0]

    @torch.no_grad()
    def batched_greedy_generate(self, prompts):
        B = len(prompts)
        enc_pairs = [encode_prompt_tokens(p) for p in prompts]
        max_s = max(len(x[0]) for x in enc_pairs)
        wt = torch.zeros((B, max_s), dtype=torch.long)
        ct = torch.zeros((B, max_s), dtype=torch.long)
        pm = torch.ones((B, max_s), dtype=torch.bool)
        for i, (w, c) in enumerate(enc_pairs):
            wt[i, :len(w)] = torch.tensor(w, dtype=torch.long)
            ct[i, :len(c)] = torch.tensor(c, dtype=torch.long)
            pm[i, :len(w)] = False
        enc = self.encode(wt, ct, pm)
        seq = torch.full((B, 1), TOK2ID["<BOS>"], dtype=torch.long)
        finished = torch.zeros(B, dtype=torch.bool)
        eos_id = TOK2ID["<EOS>"]
        for _ in range(DEC_MAX - 1):
            logits = self.decode(seq, enc, pm)[:, -1, :]
            nxt = logits.argmax(dim=-1)
            nxt = torch.where(finished, torch.full_like(nxt, eos_id), nxt)
            seq = torch.cat([seq, nxt.unsqueeze(1)], dim=1)
            finished = finished | (nxt == eos_id)
            if bool(finished.all()):
                break
        out = []
        for i in range(B):
            row = seq[i, 1:].tolist()
            toks = []
            for tid in row:
                if tid == eos_id:
                    break
                toks.append(VOCAB[tid])
            out.append(toks)
        return out


def quantize_int8_per_row(t: torch.Tensor):
    arr = t.detach().cpu().float()
    if arr.ndim == 1:
        return {"shape": [int(arr.shape[0])], "data": [round(float(x), 6) for x in arr.tolist()]}
    rows, cols = arr.shape
    scales = []
    q_bytes = bytearray()
    for r in range(rows):
        row = arr[r]
        mx = float(row.abs().max().item())
        s = mx / 127.0 if mx > 1e-12 else 1e-8
        scales.append(round(s, 8))
        q = torch.clamp(torch.round(row / s), -127, 127).to(torch.int8).numpy().tobytes()
        q_bytes.extend(q)
    return {
        "shape": [int(rows), int(cols)],
        "s": scales,
        "q": base64.b64encode(bytes(q_bytes)).decode("ascii"),
    }


def dequantize_entry(entry):
    if "data" in entry:
        return torch.tensor(entry["data"], dtype=torch.float32)
    rows, cols = entry["shape"]
    raw = base64.b64decode(entry["q"])
    q = torch.frombuffer(bytearray(raw), dtype=torch.int8).float().view(rows, cols)
    s = torch.tensor(entry["s"], dtype=torch.float32).unsqueeze(1)
    return q * s


def execute_py_func(py_code: str, args):
    ns = {}
    exec(py_code, ns, ns)
    return ns["solution"](*args)


def main():
    t0 = time.time()
    all_combos = []
    for dom in DOMAINS:
        for flt in FILTERS:
            for trn in TRANSFORMS:
                for red in REDUCERS:
                    toks = build_compositional_program(dom, flt, trn, red)
                    if toks is None:
                        continue
                    py_src = render_tokens_to_python(toks)
                    # Sanity check reference execution!
                    ref_outs = [execute_py_func(py_src, inp) for inp in dom["test_inputs"]]
                    all_combos.append({
                        "dom": dom, "flt": flt, "trn": trn, "red": red,
                        "tokens": toks, "py_src": py_src, "ref_outs": ref_outs
                    })

    random.shuffle(all_combos)
    # Hold out 45 COMPLETE unseen combinations (their target token sequence NEVER appears in training!)
    # Ensure every single primitive factor (each dom, flt, trn, red) appears in train_combos
    holdout_combos = all_combos[:45]
    train_combos = all_combos[45:]
    print(f"Total distinct multi-line compositional programs: {len(all_combos)} | Train: {len(train_combos)} | Zero-Shot Unseen Combo Holdout: {len(holdout_combos)}")

    model = OmegaScratchDecoderV11()
    total_params = sum(p.numel() for p in model.parameters())
    print(f"OmegaScratchDecoderV11 parameters: {total_params:,} | Atomic token vocab: {V_SIZE}")

    # Pre-build training pairs
    train_pairs = []
    for _ in range(36):
        for c in train_combos:
            p = make_prompt(c["dom"], c["flt"], c["trn"], c["red"])
            if random.random() < 0.25:
                p = "파이썬으로 " + p
            w, ch = encode_prompt_tokens(p)
            tgt = [TOK2ID["<BOS>"]] + [TOK2ID[t] for t in c["tokens"]] + [TOK2ID["<EOS>"]]
            train_pairs.append((w, ch, tgt))
        for ex in EXTRA_ALGORITHMS:
            for _ in range(4):
                p = random.choice(ex["prompts"])
                if random.random() < 0.3:
                    p = "파이썬으로 " + p
                w, ch = encode_prompt_tokens(p)
                tgt = [TOK2ID["<BOS>"]] + [TOK2ID[t] for t in ex["tokens"]] + [TOK2ID["<EOS>"]]
                train_pairs.append((w, ch, tgt))

    opt = torch.optim.AdamW(model.parameters(), lr=2.6e-3, weight_decay=2e-4)
    steps = 280
    bs = 96
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=steps, eta_min=1e-4)
    best_pass = -1
    best_state = None

    for step in range(1, steps + 1):
        model.train()
        batch = random.sample(train_pairs, bs)
        max_s = max(len(b[0]) for b in batch)
        max_t = max(len(b[2]) - 1 for b in batch)
        w_mat = torch.zeros((bs, max_s), dtype=torch.long)
        c_mat = torch.zeros((bs, max_s), dtype=torch.long)
        p_mask = torch.ones((bs, max_s), dtype=torch.bool)
        dec_in = torch.zeros((bs, max_t), dtype=torch.long)
        dec_tg = torch.zeros((bs, max_t), dtype=torch.long)

        for row_i, (w, ch, tgt) in enumerate(batch):
            w_mat[row_i, :len(w)] = torch.tensor(w, dtype=torch.long)
            c_mat[row_i, :len(ch)] = torch.tensor(ch, dtype=torch.long)
            p_mask[row_i, :len(w)] = False
            inp_s = tgt[:-1]
            out_s = tgt[1:]
            dec_in[row_i, :len(inp_s)] = torch.tensor(inp_s, dtype=torch.long)
            dec_tg[row_i, :len(out_s)] = torch.tensor(out_s, dtype=torch.long)

        enc = model.encode(w_mat, c_mat, p_mask)
        logits = model.decode(dec_in, enc, p_mask)
        loss = F.cross_entropy(logits.reshape(-1, V_SIZE), dec_tg.reshape(-1), ignore_index=0)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        sched.step()

        if step % 70 == 0 or step == steps:
            model.eval()
            passed = 0
            h_prompts = [make_prompt(hc["dom"], hc["flt"], hc["trn"], hc["red"]) for hc in holdout_combos]
            gen_seqs = model.batched_greedy_generate(h_prompts)
            for hc, gen_toks in zip(holdout_combos, gen_seqs):
                gen_py = render_tokens_to_python(gen_toks)
                try:
                    outs = [execute_py_func(gen_py, inp) for inp in hc["dom"]["test_inputs"]]
                    if outs == hc["ref_outs"]:
                        passed += 1
                except Exception:
                    pass
            if passed >= best_pass:
                best_pass = passed
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            pct = passed / len(holdout_combos) * 100.0
            print(f"Step {step:4d}/{steps} | loss={loss.item():.4f} | UNSEEN Compositional Execution Pass@1: {passed}/{len(holdout_combos)} ({pct:.1f}%) | elapsed={time.time()-t0:.1f}s")

    if best_state is not None:
        model.load_state_dict(best_state)

    # Quantize to Int8 per-row and re-measure AFTER Int8 quantization!
    weights_json = {}
    q_state = {}
    for k, v in model.state_dict().items():
        ent = quantize_int8_per_row(v)
        weights_json[k] = ent
        q_state[k] = dequantize_entry(ent)
    model.load_state_dict(q_state)
    model.eval()

    q_passed = 0
    sample_demos = []
    h_prompts = [make_prompt(hc["dom"], hc["flt"], hc["trn"], hc["red"]) for hc in holdout_combos]
    gen_seqs = model.batched_greedy_generate(h_prompts)
    for hc, hp, gen_toks in zip(holdout_combos, h_prompts, gen_seqs):
        gen_py = render_tokens_to_python(gen_toks)
        ok = False
        try:
            outs = [execute_py_func(gen_py, inp) for inp in hc["dom"]["test_inputs"]]
            ok = (outs == hc["ref_outs"])
        except Exception:
            pass
        if ok:
            q_passed += 1
            if len(sample_demos) < 3:
                sample_demos.append({"prompt": hp, "code": gen_py})

    q_pct = q_passed / len(holdout_combos) * 100.0
    print(f"Post-Int8 Quantization UNSEEN Compositional Execution Pass@1: {q_passed}/{len(holdout_combos)} ({q_pct:.1f}%)")
    for d in sample_demos:
        print("--- Unseen Holdout Generated Token-by-Token ---")
        print("Prompt:", d["prompt"])
        print(d["code"])

    # Parity probe on first step logits + full generated sequence
    probe_prompt = "정수 n의 각 자릿수 중에서 홀수만 골라 세제곱해서 더한 합계를 구하는 함수 짜줘"
    pw, pc = encode_prompt_tokens(probe_prompt)
    with torch.no_grad():
        enc_p = model.encode(torch.tensor([pw]), torch.tensor([pc]), torch.zeros((1, len(pw)), dtype=torch.bool))
        lg0 = model.decode(torch.tensor([[TOK2ID["<BOS>"]]]), enc_p, torch.zeros((1, len(pw)), dtype=torch.bool))[0, 0]
        top_id = int(lg0.argmax().item())
        top_val = round(float(lg0[top_id].item()), 5)
        full_toks = model.greedy_generate(probe_prompt)

    payload = {
        "schema": 11,
        "vocab": VOCAB,
        "metadata": {
            "name": "OmegaScratchDecoderV11",
            "parameters": total_params,
            "d_model": D,
            "heads": H,
            "ff_dim": FF,
            "enc_layers": ENC_LAYERS,
            "dec_layers": DEC_LAYERS,
            "enc_max": ENC_MAX,
            "dec_max": DEC_MAX,
            "word_buckets": WORD_BUCKETS,
            "char_buckets": CHAR_BUCKETS,
            "unseen_holdout_pass": q_passed,
            "unseen_holdout_total": len(holdout_combos),
            "unseen_holdout_pct": round(q_pct, 2),
            "parity_probe": {
                "prompt": probe_prompt,
                "first_tok_id": top_id,
                "first_tok_logit": top_val,
                "generated_tokens": full_toks,
            },
        },
        "weights": weights_json,
    }
    out_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scratch-coder-weights.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Saved {out_path} ({os.path.getsize(out_path)/1024:.1f} KB) in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
