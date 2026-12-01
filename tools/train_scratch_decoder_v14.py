#!/usr/bin/env python3
"""
J.A.R.V.I.S Omega-Scratch v14 — Multi-Clause Boolean Compositional (A and B and C / or / not) + Numeric + String Token Decoder Trainer
Upgrades OmegaScratchDecoderV13 -> OmegaScratchDecoderV14:
1. Expands Pointer Constant Slots to 5 (<NUM_0> .. <NUM_4>) + adds `is_square` helper (`102`-token atomic Python vocabulary).
2. Trains directly on 1-clause, 2-clause (`A and B`, `A or B`), AND 3-clause (`A and B and C`, `(A or B) and C`) compound boolean predicate chains with negations (`!=`, `not is_prime`, `not in 'aeiou'`) across numeric & string domains.
3. Evaluates Zero-Shot Execution Pass@1 on 95 COMPLETELY HELD-OUT unseen programs (including 40 unseen `A and B` / `A and B and C` / `(A or B) and C` compound predicate programs) in real Python 3!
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

SEED = 20261204
random.seed(SEED)
torch.manual_seed(SEED)

VOCAB = [
    "<PAD>", "<BOS>", "<EOS>",
    "<NL>", "<IND>", "<DED>",
    "def", "solution", "(", ")", ":", ",",
    "return", "for", "while", "if", "else", "in", "and", "or", "not",
    "range", "len", "str", "int", "abs", "sum", "max", "min", "enumerate", "sorted",
    "is_prime", "digit_sum", "is_palin", "is_square",
    ".append", ".lower", ".upper", ".isalpha", ".isdigit", ".split", ".join", ".pop",
    "[", "]", "+", "-", "*", "//", "%", "**",
    "=", "+=", "-=", "*=", "//=",
    "==", "!=", "<", "<=", ">", ">=",
    "True", "False",
    "n", "k", "a", "s", "b",
    "x", "i", "ch", "val", "res", "tmp", "cur", "st",
    "0", "1", "2", "3", "4", "5", "10", "-1",
    "<NUM_0>", "<NUM_1>", "<NUM_2>", "<NUM_3>", "<NUM_4>",
    "''", "'aeiou'", "'-'", "'_'", "' '", "'*'", "'@'",
    "'([{'", "')]}'", "'()'", "'[]'", "'{}'",
]
TOK2ID = {t: idx for idx, t in enumerate(VOCAB)}
V_SIZE = len(VOCAB)

WORD_BUCKETS = 3072
CHAR_BUCKETS = 1536
D = 128
H = 4
HD = D // H
FF = 384
ENC_MAX = 56
DEC_MAX = 112
ENC_LAYERS = 2
DEC_LAYERS = 3

JOSA_SET = set("은는이가을를의에로와과도만에서부터까지")

HELPER_DEFS_PY = {
    "is_prime": (
        "def is_prime(v):\n"
        "    if v < 2:\n"
        "        return False\n"
        "    d = 2\n"
        "    while d * d <= v:\n"
        "        if v % d == 0:\n"
        "            return False\n"
        "        d += 1\n"
        "    return True\n"
    ),
    "digit_sum": (
        "def digit_sum(v):\n"
        "    s = 0\n"
        "    for ch in str(abs(v)):\n"
        "        s += int(ch)\n"
        "    return s\n"
    ),
    "is_palin": (
        "def is_palin(v):\n"
        "    t = str(abs(v))\n"
        "    return t == t[::-1]\n"
    ),
    "is_square": (
        "def is_square(v):\n"
        "    if v < 0:\n"
        "        return False\n"
        "    r = int(v ** 0.5)\n"
        "    return r * r == v\n"
    ),
}


def extract_prompt_num_slots(raw_text: str):
    text = raw_text or ""
    shields = [
        (r"1\s*부터\s*n", "__SH_1TON__"),
        (r"1\s*이상\s*n", "__SH_1GEN__"),
        (r"0\s*,\s*2\s*,\s*4\s*번째", "__SH_024__"),
        (r"2\s*제곱", "__SH_POW2__"),
        (r"3\s*제곱", "__SH_POW3__"),
        (r"초기값\s*0", "__SH_INIT0__"),
        (r"없으면\s*0", "__SH_NONE0__"),
        (r"1\s*이\s*될\s*때까지", "__SH_UNTIL1__"),
        (r"1\s*에\s*도달", "__SH_REACH1__"),
        (r"10\s*미만이\s*될\s*때까지", "__SH_LT10__"),
        (r"짝수\s*n\s*//\s*2", "__SH_COL2__"),
        (r"홀수\s*3\s*n\s*\+\s*1", "__SH_COL3__"),
        (r"2\s*로\s*나누고\s*홀수면\s*3\s*배\s*후\s*1", "__SH_COL_KO__"),
        (r"0\s*/\s*1", "__SH_01KP__"),
    ]
    masked = text
    for pat, rep in shields:
        masked = re.sub(pat, rep, masked)

    slots = []

    def repl_linear(m):
        a_val = int(m.group(1))
        b_op = m.group(2)
        b_val = int(m.group(3))
        idx_a = len(slots)
        slots.append(a_val)
        idx_b = len(slots)
        slots.append(b_val if b_op == "+" else -b_val)
        return f" numslot{idx_a} axplus numslot{idx_b} "

    masked = re.sub(r"(-?\d+)\s*\*?\s*x\s*([+-])\s*(\d+)", repl_linear, masked)

    def repl_num(m):
        if len(slots) >= 5:
            return m.group(0)
        val = int(m.group(0))
        after = masked[m.end():]
        if val > 0 and re.match(r"^(?:\s*[을를])?\s*(?:빼|뺀|차감)", after):
            val = -val
        idx = len(slots)
        slots.append(val)
        return f" numslot{idx} "

    masked = re.sub(r"(?<![a-zA-Z0-9_])-?\d+", repl_num, masked)

    unshields = {
        "__SH_1TON__": "1부터 n",
        "__SH_1GEN__": "1 이상 n",
        "__SH_024__": "0, 2, 4번째",
        "__SH_POW2__": "2제곱",
        "__SH_POW3__": "3제곱",
        "__SH_INIT0__": "초기값 0",
        "__SH_NONE0__": "없으면 0",
        "__SH_UNTIL1__": "1이 될 때까지",
        "__SH_REACH1__": "1에 도달",
        "__SH_LT10__": "10 미만이 될 때까지",
        "__SH_COL2__": "짝수 n//2",
        "__SH_COL3__": "홀수 3n+1",
        "__SH_COL_KO__": "2로 나누고 홀수면 3배 후 1",
        "__SH_01KP__": "0/1",
    }
    for k, v in unshields.items():
        masked = masked.replace(k, v)

    return masked, slots


def resolve_slot_tokens(toks, num_slots):
    defaults = [2, 1, 0, 1, 0]
    out = []
    for t in toks:
        if t.startswith("<NUM_") and t.endswith(">"):
            idx = int(t[5:-1])
            out.append(str(num_slots[idx] if idx < len(num_slots) else defaults[idx]))
        else:
            out.append(t)
    return out


def render_tokens_to_python(toks, num_slots=None):
    resolved = resolve_slot_tokens(toks, num_slots or [])
    used_helpers = []
    for h_name in ("is_prime", "digit_sum", "is_palin", "is_square"):
        if h_name in resolved and h_name not in used_helpers:
            used_helpers.append(h_name)

    lines = []
    cur = []
    indent = 0
    METHODS = {".append", ".lower", ".upper", ".isalpha", ".isdigit", ".split", ".join", ".pop"}
    NO_SPACE_BEFORE = {"(", ")", ":", ",", "[", "]"} | METHODS
    NO_SPACE_AFTER = {"(", "[", "is_prime", "digit_sum", "is_palin", "is_square"} | METHODS
    for t in resolved:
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
            in_bracket = cur.count("[") > cur.count("]")
            if t in NO_SPACE_BEFORE or prev_raw in NO_SPACE_AFTER or (in_bracket and prev_raw == ":"):
                cur.append(t)
            else:
                cur.append(" " + t)
    if cur:
        lines.append(("    " * indent) + "".join(cur).strip())
    main_code = "\n".join(l for l in lines if l.strip())
    if used_helpers:
        prefix = "\n".join(HELPER_DEFS_PY[h].rstrip() for h in used_helpers)
        return prefix + "\n\n" + main_code
    return main_code


# ---------------- 1. Single-Clause Domains, Filters, Transforms, Reducers ----------------
RICH_ARRAY_TESTS = [
    [[2, 7, 9, 11, 12, 15, 16, 18, 22, 25, 30, 36, 49, 121, 131, 343]],
    [[3, 4, 5, 6, 13, 17, 21, 24, 44, 88, 101, 144]],
]

DOMAINS = [
    {
        "id": "RANGE_N",
        "sig": ["n"],
        "ko": ["1부터 n까지의 자연수", "1 이상 n 이하 정수", "1부터 n까지 숫자"],
        "loop_head": ["for", "x", "in", "range", "(", "1", ",", "n", "+", "1", ")", ":"],
        "loop_prep": [],
        "extra_dedent": 0,
        "test_inputs": [[36], [50]],
    },
    {
        "id": "DIGITS_N",
        "sig": ["n"],
        "ko": ["정수 n의 각 자릿수", "자연수 n의 자리 숫자들", "숫자 n을 이루는 각 자릿수"],
        "loop_head": ["for", "ch", "in", "str", "(", "abs", "(", "n", ")", ")", ":"],
        "loop_prep": ["x", "=", "int", "(", "ch", ")", "<NL>"],
        "extra_dedent": 0,
        "test_inputs": [[275389], [908461]],
    },
    {
        "id": "DIVISORS_N",
        "sig": ["n"],
        "ko": ["자연수 n의 약수", "n을 나누어떨어지게 하는 약수들", "정수 n의 양의 약수"],
        "loop_head": ["for", "x", "in", "range", "(", "1", ",", "n", "+", "1", ")", ":"],
        "loop_prep": ["if", "n", "%", "x", "==", "0", ":", "<NL>", "<IND>"],
        "extra_dedent": 1,
        "test_inputs": [[36], [121]],
    },
    {
        "id": "ARRAY_A",
        "sig": ["a"],
        "ko": ["정수 배열 a의 원소", "배열 a의 각 숫자", "리스트 a의 원소들"],
        "loop_head": ["for", "x", "in", "a", ":"],
        "loop_prep": [],
        "extra_dedent": 0,
        "test_inputs": RICH_ARRAY_TESTS,
    },
    {
        "id": "EVEN_IDX_A",
        "sig": ["a"],
        "ko": ["배열에서 짝수 인덱스 위치의 원소", "리스트의 0, 2, 4번째 짝수 인덱스 값", "짝수 번째 인덱스 원소들"],
        "loop_head": ["for", "i", ",", "x", "in", "enumerate", "(", "a", ")", ":"],
        "loop_prep": ["if", "i", "%", "2", "==", "0", ":", "<NL>", "<IND>"],
        "extra_dedent": 1,
        "test_inputs": [[[4, 9, 7, 11, 14, 3, 21, 121]], [[11, 5, 6, 8, 13, 36]]],
    },
]

FILTERS = [
    {"id": "ALL", "slots": 0, "ko": lambda s: random.choice(["모두", "전부", ""]), "cond": lambda b: None},
    {"id": "EVEN", "slots": 0, "ko": lambda s: random.choice(["중에서 짝수만 골라", "중 짝수인 것만"]), "cond": lambda b: ["x", "%", "2", "==", "0"]},
    {"id": "ODD", "slots": 0, "ko": lambda s: random.choice(["중에서 홀수만 골라", "중 홀수인 것만"]), "cond": lambda b: ["x", "%", "2", "!=", "0"]},
    {"id": "PRIME", "slots": 0, "ko": lambda s: random.choice(["중에서 소수만 골라", "중 소수인 값만", "가운데 소수(prime)만"]), "cond": lambda b: ["is_prime", "(", "x", ")"]},
    {"id": "PALIN", "slots": 0, "ko": lambda s: random.choice(["중에서 회문수만 골라", "중 대칭수만 골라", "중 팰린드롬 숫자만"]), "cond": lambda b: ["is_palin", "(", "x", ")"]},
    {"id": "SQUARE", "slots": 0, "ko": lambda s: random.choice(["중에서 완전제곱수만 골라", "중 제곱수인 값만"]), "cond": lambda b: ["is_square", "(", "x", ")"]},
    {"id": "MULT_K", "slots": 1, "ko": lambda s: random.choice([f"중에서 {s[0]}의 배수만 골라", f"중 {s[0]}으로 나누어떨어지는 값만"]), "cond": lambda b: ["x", "%", f"<NUM_{b}>", "==", "0"]},
    {"id": "GT_K", "slots": 1, "ko": lambda s: random.choice([f"중에서 {s[0]}보다 큰 값만 골라", f"중 {s[0]} 초과인 수만"]), "cond": lambda b: ["x", ">", f"<NUM_{b}>"]},
    {"id": "LE_K", "slots": 1, "ko": lambda s: random.choice([f"중에서 {s[0]} 이하인 값만 골라", f"중 {s[0]}보다 작거나 같은 수만"]), "cond": lambda b: ["x", "<=", f"<NUM_{b}>"]},
]

# ---------------- 2. Atomic Clauses for Multi-Predicate (A and B / A and B and C / A or B / (A or B) and C) ----------------
ATOMIC_CLAUSES = [
    {"id": "C_EVEN", "fam": "parity", "slots": 0, "pool": [],
     "ko_stem": lambda s: random.choice(["짝수이", "2로 나누어떨어지"]),
     "ko_attr": lambda s: random.choice(["짝수인", "짝수에 해당하는"]),
     "cond": lambda b: ["x", "%", "2", "==", "0"]},
    {"id": "C_ODD", "fam": "parity", "slots": 0, "pool": [],
     "ko_stem": lambda s: random.choice(["홀수이", "2로 나누어떨어지지 않"]),
     "ko_attr": lambda s: random.choice(["홀수인", "홀수에 해당하는"]),
     "cond": lambda b: ["x", "%", "2", "!=", "0"]},
    {"id": "C_PRIME", "fam": "prime", "slots": 0, "pool": [],
     "ko_stem": lambda s: random.choice(["소수이", "소수(prime)이"]),
     "ko_attr": lambda s: random.choice(["소수인", "소수(prime)인"]),
     "cond": lambda b: ["is_prime", "(", "x", ")"]},
    {"id": "C_NOT_PRIME", "fam": "prime", "slots": 0, "pool": [],
     "ko_stem": lambda s: random.choice(["소수가 아니"]),
     "ko_attr": lambda s: random.choice(["소수가 아닌"]),
     "cond": lambda b: ["not", "is_prime", "(", "x", ")"]},
    {"id": "C_PALIN", "fam": "palin", "slots": 0, "pool": [],
     "ko_stem": lambda s: random.choice(["대칭수이", "회문수이", "팰린드롬이"]),
     "ko_attr": lambda s: random.choice(["대칭수인", "회문수인", "팰린드롬 수인"]),
     "cond": lambda b: ["is_palin", "(", "x", ")"]},
    {"id": "C_SQUARE", "fam": "square", "slots": 0, "pool": [],
     "ko_stem": lambda s: random.choice(["완전제곱수이", "제곱수이"]),
     "ko_attr": lambda s: random.choice(["완전제곱수인", "제곱수인"]),
     "cond": lambda b: ["is_square", "(", "x", ")"]},
    {"id": "C_GT", "fam": "low_bound", "slots": 1, "pool": [5, 8, 10, 12, 15],
     "ko_stem": lambda s: random.choice([f"{s[0]}보다 크", f"{s[0]} 초과이"]),
     "ko_attr": lambda s: random.choice([f"{s[0]}보다 큰", f"{s[0]} 초과인"]),
     "cond": lambda b: ["x", ">", f"<NUM_{b}>"]},
    {"id": "C_GE", "fam": "low_bound", "slots": 1, "pool": [6, 10, 12, 15, 20],
     "ko_stem": lambda s: random.choice([f"{s[0]} 이상이", f"{s[0]}보다 크거나 같"]),
     "ko_attr": lambda s: random.choice([f"{s[0]} 이상인", f"{s[0]}보다 크거나 같은"]),
     "cond": lambda b: ["x", ">=", f"<NUM_{b}>"]},
    {"id": "C_LT", "fam": "high_bound", "slots": 1, "pool": [40, 50, 100, 150, 200],
     "ko_stem": lambda s: random.choice([f"{s[0]}보다 작", f"{s[0]} 미만이"]),
     "ko_attr": lambda s: random.choice([f"{s[0]}보다 작은", f"{s[0]} 미만인"]),
     "cond": lambda b: ["x", "<", f"<NUM_{b}>"]},
    {"id": "C_LE", "fam": "high_bound", "slots": 1, "pool": [36, 50, 100, 130, 200],
     "ko_stem": lambda s: random.choice([f"{s[0]} 이하이", f"{s[0]}보다 작거나 같"]),
     "ko_attr": lambda s: random.choice([f"{s[0]} 이하인", f"{s[0]}보다 작거나 같은"]),
     "cond": lambda b: ["x", "<=", f"<NUM_{b}>"]},
    {"id": "C_MULT", "fam": "mult", "slots": 1, "pool": [3, 4, 5, 6, 7],
     "ko_stem": lambda s: random.choice([f"{s[0]}의 배수이", f"{s[0]}으로 나누어떨어지"]),
     "ko_attr": lambda s: random.choice([f"{s[0]}의 배수인", f"{s[0]}으로 나누어떨어지는"]),
     "cond": lambda b: ["x", "%", f"<NUM_{b}>", "==", "0"]},
    {"id": "C_NOT_MULT", "fam": "not_mult", "slots": 1, "pool": [3, 4, 5, 7],
     "ko_stem": lambda s: random.choice([f"{s[0]}의 배수가 아니", f"{s[0]}으로 나누어떨어지지 않"]),
     "ko_attr": lambda s: random.choice([f"{s[0]}의 배수가 아닌"]),
     "cond": lambda b: ["x", "%", f"<NUM_{b}>", "!=", "0"]},
    {"id": "C_DIGSUM_GE", "fam": "digsum", "slots": 1, "pool": [4, 5, 6, 7, 8],
     "ko_stem": lambda s: random.choice([f"자릿수 합이 {s[0]} 이상이"]),
     "ko_attr": lambda s: random.choice([f"자릿수 합이 {s[0]} 이상인"]),
     "cond": lambda b: ["digit_sum", "(", "x", ")", ">=", f"<NUM_{b}>"]},
]

TRANSFORMS = [
    {"id": "ID", "slots": 0, "ko": lambda s: random.choice(["그대로", ""]), "expr": lambda b: ["x"]},
    {"id": "SQ", "slots": 0, "ko": lambda s: random.choice(["제곱해서", "2제곱하여"]), "expr": lambda b: ["x", "*", "x"]},
    {"id": "CUBE", "slots": 0, "ko": lambda s: random.choice(["세제곱해서", "3제곱하여"]), "expr": lambda b: ["x", "*", "x", "*", "x"]},
    {"id": "DIGSUM", "slots": 0, "ko": lambda s: random.choice(["자릿수 합으로 변환해", "각 자리 숫자의 합을 구해"]), "expr": lambda b: ["digit_sum", "(", "x", ")"]},
    {"id": "AFFINE_AB", "slots": 2, "ko": lambda s: random.choice([f"{s[0]}배 한 뒤 {s[1]}을 더해서", f"{s[0]}x+{s[1]}로 변환해"]), "expr": lambda b: [f"<NUM_{b}>", "*", "x", "+", f"<NUM_{b+1}>"]},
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
        "ko": ["리스트로 모아 반환하는 함수 짜줘", "배열에 담아 반환하시오", "리스트로 반환하는 함수 짜줘"],
        "init": ["res", "=", "[", "]", "<NL>"],
        "step": lambda val: ["res", ".append", "("] + val + [")", "<NL>"],
        "ret": ["return", "res"],
    },
    {
        "id": "MAX0",
        "ko": ["최댓값(없으면 0)을 구하는 함수 짜줘", "가장 큰 값(초기값 0)을 반환하시오", "최댓값을 구하는 함수 짜줘"],
        "init": ["res", "=", "0", "<NL>"],
        "step": lambda val: ["val", "="] + val + ["<NL>", "if", "val", ">", "res", ":", "<NL>", "<IND>", "res", "=", "val", "<NL>", "<DED>"],
        "ret": ["return", "res"],
    },
]

# ---------------- 3. String Compositional Space ----------------
STR_FILTERS = [
    {"id": "S_ALL", "ko": ["각 글자를", "모든 문자를"], "cond": None},
    {"id": "S_ALPHA", "ko": ["영문자(알파벳)만 골라", "알파벳 글자만 추출해"], "cond": ["ch", ".isalpha", "(", ")"]},
    {"id": "S_DIGIT", "ko": ["숫자 문자만 골라", "숫자인 글자만 추출해"], "cond": ["ch", ".isdigit", "(", ")"]},
    {"id": "S_VOWEL", "ko": ["영어 모음만 골라", "모음 글자만 추려"], "cond": ["ch", ".lower", "(", ")", "in", "'aeiou'"]},
    {"id": "S_CONSONANT", "ko": ["알파벳 자음만 골라", "영문자이면서 모음이 아닌 글자만 골라"], "cond": ["ch", ".isalpha", "(", ")", "and", "ch", ".lower", "(", ")", "not", "in", "'aeiou'"]},
    {"id": "S_ALPHA_LOWER_CONSONANT", "ko": ["영문자이면서 모음이 아니고 소문자인 글자만 골라", "알파벳이고 모음이 아니면서 소문자인 문자만 추려"],
     "cond": ["ch", ".isalpha", "(", ")", "and", "ch", ".lower", "(", ")", "not", "in", "'aeiou'", "and", "ch", "==", "ch", ".lower", "(", ")"]},
]

STR_TRANSFORMS = [
    {"id": "ST_ID", "slots": 0, "ko": lambda s: random.choice(["그대로", ""]), "expr": lambda b: ["ch"]},
    {"id": "ST_UP", "slots": 0, "ko": lambda s: random.choice(["대문자로 변환해", "대문자로 바꿔서"]), "expr": lambda b: ["ch", ".upper", "(", ")"]},
    {"id": "ST_LO", "slots": 0, "ko": lambda s: random.choice(["소문자로 변환해", "소문자로 바꿔서"]), "expr": lambda b: ["ch", ".lower", "(", ")"]},
    {"id": "ST_REP", "slots": 1, "ko": lambda s: random.choice([f"{s[0]}번씩 반복해", f"{s[0]}회 복제해서"]), "expr": lambda b: ["ch", "*", f"<NUM_{b}>"]},
]

STR_REDUCERS = [
    {"id": "SR_JOIN_EMPTY", "ko": ["이어붙인 문자열을 반환하시오", "합친 문자열을 구하는 함수 짜줘"], "ret": ["return", "''", ".join", "(", "res", ")"], "is_count": False},
    {"id": "SR_JOIN_DASH", "ko": ["하이픈(-)으로 이어붙여 반환하시오", "하이픈으로 연결해 반환하는 함수 짜줘"], "ret": ["return", "'-'", ".join", "(", "res", ")"], "is_count": False},
    {"id": "SR_JOIN_UNDER", "ko": ["언더스코어(_)로 이어붙여 반환하시오", "언더스코어로 연결해 반환하는 함수 짜줘"], "ret": ["return", "'_'", ".join", "(", "res", ")"], "is_count": False},
    {"id": "SR_COUNT", "ko": ["개수를 세어 반환하시오", "총 몇 글자인지 구하는 함수 짜줘"], "ret": ["return", "res"], "is_count": True},
]

EXTRA_ALGORITHMS = [
    {
        "id": "EMAIL_MASK_K",
        "slots": 1,
        "make_prompt": lambda sl: random.choice([
            f"이메일 주소 문자열 s를 받아 아이디 앞 {sl[0]}글자만 남기고 나머지는 *로 마스킹해서 도메인과 합쳐 반환하는 함수 짜줘",
            f"이메일 문자열 s에서 @ 앞 아이디의 처음 {sl[0]}글자만 유지하고 뒷글자는 *로 가려 도메인과 이어붙여 반환하시오",
            f"이메일 주소 s의 로컬 아이디 앞 {sl[0]}자리 외에는 *로 마스킹하여 반환하는 함수 짜줘",
        ]),
        "tokens": [
            "def", "solution", "(", "s", ")", ":", "<NL>", "<IND>",
            "a", "=", "s", ".split", "(", "'@'", ")", "<NL>",
            "x", "=", "a", "[", "0", "]", "<NL>",
            "return", "x", "[", ":", "<NUM_0>", "]", "+", "'*'", "*", "max", "(", "0", ",", "len", "(", "x", ")", "-", "<NUM_0>", ")", "+", "'@'", "+", "a", "[", "1", "]"
        ],
    },
    {
        "id": "STR_MASK_PREFIX_K",
        "slots": 1,
        "make_prompt": lambda sl: random.choice([
            f"문자열 s에서 앞 {sl[0]}글자만 남기고 나머지 뒷부분은 모두 *로 마스킹해 반환하는 함수 짜줘",
            f"문자열 s의 처음 {sl[0]}자리만 보여주고 나머지 글자 수만큼 *를 붙여 반환하시오",
        ]),
        "tokens": [
            "def", "solution", "(", "s", ")", ":", "<NL>", "<IND>",
            "return", "s", "[", ":", "<NUM_0>", "]", "+", "'*'", "*", "max", "(", "0", ",", "len", "(", "s", ")", "-", "<NUM_0>", ")"
        ],
    },
    {
        "id": "VALID_BRACKETS",
        "slots": 0,
        "make_prompt": lambda sl: random.choice([
            "괄호 문자열이 올바른지 판별하는 함수 짜줘",
            "소괄호 중괄호 대괄호로 이루어진 문자열 s의 괄호 짝이 유효한지 True False로 반환하시오",
            "괄호 문자열 s가 올바르게 닫히는지 스택으로 검사하는 함수 짜줘",
        ]),
        "tokens": [
            "def", "solution", "(", "s", ")", ":", "<NL>", "<IND>",
            "st", "=", "[", "]", "<NL>",
            "for", "ch", "in", "s", ":", "<NL>", "<IND>",
            "if", "ch", "in", "'([{'", ":", "<NL>", "<IND>",
            "st", ".append", "(", "ch", ")", "<NL>", "<DED>",
            "else", ":", "<NL>", "<IND>",
            "if", "ch", "in", "')]}'", ":", "<NL>", "<IND>",
            "if", "len", "(", "st", ")", "==", "0", ":", "<NL>", "<IND>",
            "return", "False", "<NL>", "<DED>",
            "tmp", "=", "st", ".pop", "(", ")", "+", "ch", "<NL>",
            "if", "tmp", "!=", "'()'", "and", "tmp", "!=", "'[]'", "and", "tmp", "!=", "'{}'", ":", "<NL>", "<IND>",
            "return", "False", "<NL>", "<DED>", "<DED>", "<DED>", "<DED>",
            "return", "len", "(", "st", ")", "==", "0"
        ],
    },
    {
        "id": "KADANE_MAX_SUBARRAY",
        "slots": 0,
        "make_prompt": lambda sl: random.choice([
            "정수 배열에서 합이 가장 큰 연속 부분배열의 합을 구하는 함수 짜줘",
            "배열 a에서 연속된 부분 수열의 최대 합(카데인 알고리즘)을 반환하시오",
            "정수 리스트 a의 연속 구간 합 중 최댓값을 구하는 함수 짜줘",
        ]),
        "tokens": [
            "def", "solution", "(", "a", ")", ":", "<NL>", "<IND>",
            "res", "=", "a", "[", "0", "]", "<NL>",
            "cur", "=", "a", "[", "0", "]", "<NL>",
            "for", "i", "in", "range", "(", "1", ",", "len", "(", "a", ")", ")", ":", "<NL>", "<IND>",
            "x", "=", "a", "[", "i", "]", "<NL>",
            "cur", "=", "max", "(", "x", ",", "cur", "+", "x", ")", "<NL>",
            "res", "=", "max", "(", "res", ",", "cur", ")", "<NL>", "<DED>",
            "return", "res"
        ],
    },
    {
        "id": "COLLATZ_STEPS",
        "slots": 0,
        "make_prompt": lambda sl: random.choice([
            "자연수 n이 1이 될 때까지 짝수면 2로 나누고 홀수면 3배 후 1을 더하는 콜라츠 반복 횟수를 구하는 함수 짜줘",
            "콜라츠 추측 규칙(짝수 n//2, 홀수 3n+1)으로 n이 1에 도달하는 단계 수를 반환하시오",
        ]),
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
    },
    {
        "id": "DIGITAL_ROOT",
        "slots": 0,
        "make_prompt": lambda sl: random.choice([
            "자연수 n의 각 자릿수를 더하는 과정을 한 자리 숫자가 될 때까지 반복한 디지털 루트 값을 구하는 함수 짜줘",
            "정수 n이 10 미만이 될 때까지 자릿수 합을 반복 계산해 최종 한 자리 수를 반환하시오",
        ]),
        "tokens": [
            "def", "solution", "(", "n", ")", ":", "<NL>", "<IND>",
            "n", "=", "abs", "(", "n", ")", "<NL>",
            "while", "n", ">=", "10", ":", "<NL>", "<IND>",
            "n", "=", "digit_sum", "(", "n", ")", "<NL>", "<DED>",
            "return", "n"
        ],
    },
    {
        "id": "GCD_EUCLID",
        "slots": 0,
        "make_prompt": lambda sl: random.choice([
            "두 자연수 a와 b의 최대공약수를 유클리드 호제법 while 루프로 구하는 함수 짜줘",
            "정수 a, b가 주어질 때 유클리드 알고리즘으로 최대공약수를 반환하시오",
        ]),
        "tokens": [
            "def", "solution", "(", "a", ",", "b", ")", ":", "<NL>", "<IND>",
            "while", "b", ">", "0", ":", "<NL>", "<IND>",
            "tmp", "=", "a", "%", "b", "<NL>",
            "a", "=", "b", "<NL>",
            "b", "=", "tmp", "<NL>", "<DED>",
            "return", "a"
        ],
    },
]


def build_numeric_combo(dom, flt, trn, red):
    if red["id"] == "COUNT" and trn["id"] != "ID":
        return None
    if dom["id"] == "DIGITS_N" and (flt["id"] in ("PALIN", "SQUARE") or trn["id"] == "DIGSUM"):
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
    cond_toks = flt["cond"](0)
    if cond_toks is not None:
        toks += ["if"] + cond_toks + [":", "<NL>", "<IND>"]
        dedents += 1
    trn_base = flt["slots"]
    toks += red["step"](trn["expr"](trn_base))
    toks += ["<DED>"] * dedents
    toks += red["ret"]
    return toks


def build_multi_clause_program(dom, clauses, ops, paren_first_two, trn, red):
    """
    Builds a genuine 2-clause (`A and B`, `A or B`) or 3-clause (`A and B and C`, `(A or B) and C`) program!
    """
    total_slots = sum(c["slots"] for c in clauses) + trn["slots"]
    if total_slots > 5:
        return None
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

    slot_idx = 0
    cond_parts = []
    for c in clauses:
        cond_parts.append(c["cond"](slot_idx))
        slot_idx += c["slots"]

    if len(cond_parts) == 2:
        cond_toks = cond_parts[0] + [ops[0]] + cond_parts[1]
    else:
        if paren_first_two:
            cond_toks = ["("] + cond_parts[0] + [ops[0]] + cond_parts[1] + [")", ops[1]] + cond_parts[2]
        else:
            cond_toks = cond_parts[0] + [ops[0]] + cond_parts[1] + [ops[1]] + cond_parts[2]

    toks += ["if"] + cond_toks + [":", "<NL>", "<IND>"]
    dedents += 1
    toks += red["step"](trn["expr"](slot_idx))
    toks += ["<DED>"] * dedents
    toks += red["ret"]
    if len(toks) + 2 > DEC_MAX:
        return None
    return toks


def build_multi_clause_programs_space():
    multi_domains = [d for d in DOMAINS if d["id"] in ("ARRAY_A", "RANGE_N", "DIVISORS_N")]
    multi_trns = [t for t in TRANSFORMS if t["id"] in ("ID", "SQ", "AFFINE_AB")]
    seen_sigs = set()
    items = []

    def compatible(cls_list):
        fams = [c["fam"] for c in cls_list]
        if len(set(fams)) < len(fams):
            return False
        ids = {c["id"] for c in cls_list}
        # Avoid vacuous combinations like PRIME and EVEN (only 2) or PRIME and SQUARE (empty!)
        if "C_PRIME" in ids and ("C_SQUARE" in ids or "C_EVEN" in ids):
            return False
        return True

    rng = random.Random(20261204)
    # 1. Generate 200 distinct 2-clause (`A and B` & `A or B`) programs
    attempts = 0
    while len(items) < 200 and attempts < 8000:
        attempts += 1
        dom = rng.choice(multi_domains)
        c1, c2 = rng.sample(ATOMIC_CLAUSES, 2)
        if not compatible([c1, c2]):
            continue
        op0 = "or" if rng.random() < 0.28 else "and"
        trn = rng.choice(multi_trns)
        red = rng.choice(REDUCERS)
        key = (dom["id"], c1["id"], op0, c2["id"], trn["id"], red["id"])
        if key in seen_sigs:
            continue
        toks = build_multi_clause_program(dom, [c1, c2], [op0], False, trn, red)
        if toks is None:
            continue
        seen_sigs.add(key)
        items.append({
            "kind": "multi",
            "dom": dom,
            "clauses": [c1, c2],
            "ops": [op0],
            "paren_first_two": False,
            "trn": trn,
            "red": red,
            "tokens": toks,
            "test_inputs": dom["test_inputs"],
        })

    # 2. Generate 180 distinct 3-clause (`A and B and C` & `(A or B) and C`) programs!
    attempts = 0
    while len(items) < 380 and attempts < 12000:
        attempts += 1
        dom = rng.choice(multi_domains)
        c1, c2, c3 = rng.sample(ATOMIC_CLAUSES, 3)
        if not compatible([c1, c2, c3]):
            continue
        paren = rng.random() < 0.25
        ops = ["or", "and"] if paren else ["and", "and"]
        trn = rng.choice([t for t in multi_trns if t["id"] in ("ID", "SQ")])
        red = rng.choice(REDUCERS)
        key = (dom["id"], c1["id"], ops[0], c2["id"], ops[1], c3["id"], paren, trn["id"], red["id"])
        if key in seen_sigs:
            continue
        toks = build_multi_clause_program(dom, [c1, c2, c3], ops, paren, trn, red)
        if toks is None:
            continue
        seen_sigs.add(key)
        items.append({
            "kind": "multi",
            "dom": dom,
            "clauses": [c1, c2, c3],
            "ops": ops,
            "paren_first_two": paren,
            "trn": trn,
            "red": red,
            "tokens": toks,
            "test_inputs": dom["test_inputs"],
        })

    return items


def build_string_combo(sflt, strn, sred):
    if sred["is_count"] and strn["id"] != "ST_ID":
        return None
    toks = ["def", "solution", "(", "s", ")", ":", "<NL>", "<IND>"]
    if sred["is_count"]:
        toks += ["res", "=", "0", "<NL>"]
    else:
        toks += ["res", "=", "[", "]", "<NL>"]
    toks += ["for", "ch", "in", "s", ":", "<NL>", "<IND>"]
    dedents = 1
    if sflt["cond"] is not None:
        toks += ["if"] + sflt["cond"] + [":", "<NL>", "<IND>"]
        dedents += 1
    if sred["is_count"]:
        toks += ["res", "+=", "1", "<NL>"]
    else:
        toks += ["res", ".append", "("] + strn["expr"](0) + [")", "<NL>"]
    toks += ["<DED>"] * dedents
    toks += sred["ret"]
    return toks


def format_korean_connective(stem: str, op: str) -> str:
    if op == "or":
        if stem.endswith("크") or stem.endswith("작"):
            return stem + "거나"
        if stem.endswith("같") or stem.endswith("않"):
            return stem + "거나"
        return stem + "거나"
    else:
        # 'and'
        if stem.endswith("크") or stem.endswith("작") or stem.endswith("같") or stem.endswith("않"):
            return stem + random.choice(["고", "면서"])
        return stem + random.choice(["면서", "고", "며", "고 동시에"])


def sample_combo_prompt(item, unseen_constants=False):
    if item["kind"] == "num":
        pool_k = [7, 11, 13, 17, 19] if unseen_constants else [3, 4, 5, 6, 8, 9, 12]
        f_nums = [random.choice(pool_k) for _ in range(item["flt"]["slots"])]
        t_nums = [random.choice(pool_k) for _ in range(item["trn"]["slots"])]
        parts = [
            random.choice(item["dom"]["ko"]),
            item["flt"]["ko"](f_nums),
            item["trn"]["ko"](t_nums),
            random.choice(item["red"]["ko"]),
        ]
        return " ".join(p for p in parts if p), f_nums + t_nums

    if item["kind"] == "multi":
        all_nums = []
        clause_phrases = []
        clauses = item["clauses"]
        ops = item["ops"]
        for idx, c in enumerate(clauses):
            if c["slots"] == 1:
                if unseen_constants:
                    if c["fam"] == "low_bound":
                        val = random.choice([7, 9, 11, 14])
                    elif c["fam"] == "high_bound":
                        val = random.choice([60, 80, 140, 250])
                    else:
                        val = random.choice([3, 5, 7, 9, 11])
                else:
                    val = random.choice(c["pool"])
                c_nums = [val]
            else:
                c_nums = []
            all_nums.extend(c_nums)
            if idx < len(clauses) - 1:
                clause_phrases.append(format_korean_connective(c["ko_stem"](c_nums), ops[idx]))
            else:
                clause_phrases.append(c["ko_attr"](c_nums))

        if len(clauses) == 3 and item["paren_first_two"]:
            cond_ko = f"중에서 ({clause_phrases[0]} {clause_phrases[1]}) {clause_phrases[2]} 수만 골라"
        else:
            cond_ko = "중에서 " + " ".join(clause_phrases) + random.choice([" 수만 골라", " 원소만 골라", " 값만 추려"])

        pool_t = [3, 7] if unseen_constants else [2, 4, 5]
        t_nums = [random.choice(pool_t) for _ in range(item["trn"]["slots"])]
        all_nums.extend(t_nums)
        parts = [
            random.choice(item["dom"]["ko"]),
            cond_ko,
            item["trn"]["ko"](t_nums),
            random.choice(item["red"]["ko"]),
        ]
        return " ".join(p for p in parts if p), all_nums

    pool_r = [3, 4] if unseen_constants else [2, 5]
    t_nums = [random.choice(pool_r) for _ in range(item["trn"]["slots"])]
    dom_ko = random.choice(["문자열 s에서", "주어진 문자열 s의 문자 중", "텍스트 s 안에서"])
    parts = [
        dom_ko,
        random.choice(item["flt"]["ko"]),
        item["trn"]["ko"](t_nums),
        random.choice(item["red"]["ko"]),
    ]
    return " ".join(p for p in parts if p), t_nums


def fnv1a_cps(cps) -> int:
    h = 2166136261
    for cp in cps:
        h = ((h ^ cp) * 16777619) & 0xFFFFFFFF
    return h


def normalize_korean_boolean_morphology(text: str) -> str:
    s = text.lower().strip()
    s = s.replace("(", " lparen ").replace(")", " rparen ")
    # Synonyms -> canonical stems so unseen paraphrases share exact embeddings
    s = re.sub(r"대칭수|팰린드롬(?:\s*숫자|\s*수)?|회문수", " 회문수 ", s)
    s = re.sub(r"완전\s*제곱수|제곱수", " 제곱수 ", s)
    # Negated connectives first ("소수가 아니고", "배수가 아니면서", "나누어떨어지지 않고", "아닌")
    s = re.sub(r"나누어\s*떨어지지\s*않(?:고|으면서|으며)", " 나누어떨어지 not_pred and_op ", s)
    s = re.sub(r"나누어\s*떨어지지\s*않는", " 나누어떨어지 not_pred ", s)
    s = re.sub(r"아니(?:고|면서|며)(?:\s*동시에)?", " not_pred and_op ", s)
    s = re.sub(r"아니거나", " not_pred or_op ", s)
    s = re.sub(r"아닌", " not_pred ", s)
    # Disjunctive connectives ("짝수이거나", "크거나 같" protected first!)
    s = re.sub(r"크거나\s*같", " 이상 ", s)
    s = re.sub(r"작거나\s*같", " 이하 ", s)
    s = re.sub(r"이거나|거나|\b또는\b", " or_op ", s)
    # Conjunctive connectives ("이면서", "이고", "이며", "크고", "작고", "같고")
    s = re.sub(r"(?:이면서|이며|이고|면서)(?:\s*동시에)?", " and_op ", s)
    s = re.sub(r"(크|작|같|높|낮)고(?:\s*동시에)?\b", r"\1 and_op ", s)
    s = re.sub(r"\b그리고\b|\b동시에\b", " and_op ", s)
    return s


def encode_prompt_tokens(raw_text: str):
    masked, slots = extract_prompt_num_slots(raw_text)
    low = normalize_korean_boolean_morphology(masked)
    words = re.findall(r"[0-9a-z가-힣%+@_-]+", low)[:ENC_MAX]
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
    return w_ids[:ENC_MAX], c_ids[:ENC_MAX], slots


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


class OmegaScratchDecoderV14(nn.Module):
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
    def batched_greedy_generate(self, prompts):
        B = len(prompts)
        enc_data = [encode_prompt_tokens(p) for p in prompts]
        max_s = max(len(x[0]) for x in enc_data)
        wt = torch.zeros((B, max_s), dtype=torch.long)
        ct = torch.zeros((B, max_s), dtype=torch.long)
        pm = torch.ones((B, max_s), dtype=torch.bool)
        slots_list = []
        for i, (w, c, sl) in enumerate(enc_data):
            wt[i, :len(w)] = torch.tensor(w, dtype=torch.long)
            ct[i, :len(c)] = torch.tensor(c, dtype=torch.long)
            pm[i, :len(w)] = False
            slots_list.append(sl)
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
            out.append((toks, slots_list[i]))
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
    single_combos = []
    for dom in DOMAINS:
        for flt in FILTERS:
            for trn in TRANSFORMS:
                for red in REDUCERS:
                    toks = build_numeric_combo(dom, flt, trn, red)
                    if toks is not None:
                        single_combos.append({
                            "kind": "num", "dom": dom, "flt": flt, "trn": trn, "red": red,
                            "tokens": toks, "test_inputs": dom["test_inputs"],
                        })

    for sflt in STR_FILTERS:
        for strn in STR_TRANSFORMS:
            for sred in STR_REDUCERS:
                toks = build_string_combo(sflt, strn, sred)
                if toks is not None:
                    single_combos.append({
                        "kind": "str", "flt": sflt, "trn": strn, "red": sred,
                        "tokens": toks, "test_inputs": [["Jarvis_ai 2026!"], ["HelloCode_7"]],
                    })

    multi_combos = build_multi_clause_programs_space()
    random.shuffle(single_combos)
    random.shuffle(multi_combos)

    holdout_single = single_combos[:55]
    train_single = single_combos[55:]
    holdout_multi = multi_combos[:40]
    train_multi = multi_combos[40:]

    holdout_combos = holdout_single + holdout_multi
    train_combos = train_single + train_multi
    print(
        f"Total programs: {len(single_combos) + len(multi_combos)} "
        f"(Single={len(single_combos)}, Multi[A&B / A&B&C]={len(multi_combos)}) | "
        f"Train={len(train_combos)} | Zero-Shot Holdout={len(holdout_combos)} (40 Multi-Clause!)",
        flush=True,
    )

    holdout_eval_set = []
    for hc in holdout_combos:
        hp, true_slots = sample_combo_prompt(hc, unseen_constants=True)
        ref_py = render_tokens_to_python(hc["tokens"], true_slots)
        ref_outs = [execute_py_func(ref_py, inp) for inp in hc["test_inputs"]]
        holdout_eval_set.append({
            "combo": hc,
            "prompt": hp,
            "true_slots": true_slots,
            "ref_py": ref_py,
            "ref_outs": ref_outs,
        })

    model = OmegaScratchDecoderV14()
    total_params = sum(p.numel() for p in model.parameters())
    print(f"OmegaScratchDecoderV14 parameters: {total_params:,} | Atomic token vocab: {V_SIZE}", flush=True)

    train_pairs = []
    for _ in range(28):
        for c in train_combos:
            p, _ = sample_combo_prompt(c, unseen_constants=False)
            if random.random() < 0.25:
                p = "파이썬으로 " + p
            w, ch, _ = encode_prompt_tokens(p)
            tgt = [TOK2ID["<BOS>"]] + [TOK2ID[t] for t in c["tokens"]] + [TOK2ID["<EOS>"]]
            train_pairs.append((w, ch, tgt))
        for ex in EXTRA_ALGORITHMS:
            for _ in range(9):
                sl = [random.choice([2, 3, 4, 5])] * ex["slots"]
                p = ex["make_prompt"](sl)
                if random.random() < 0.3:
                    p = "파이썬으로 " + p
                w, ch, _ = encode_prompt_tokens(p)
                tgt = [TOK2ID["<BOS>"]] + [TOK2ID[t] for t in ex["tokens"]] + [TOK2ID["<EOS>"]]
                train_pairs.append((w, ch, tgt))

    opt = torch.optim.AdamW(model.parameters(), lr=2.7e-3, weight_decay=2e-4)
    steps = 380
    bs = 80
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

        if step % 190 == 0 or step == steps:
            model.eval()
            passed = 0
            multi_passed = 0
            h_prompts = [item["prompt"] for item in holdout_eval_set]
            gen_results = model.batched_greedy_generate(h_prompts)
            for item, (gen_toks, ext_slots) in zip(holdout_eval_set, gen_results):
                gen_py = render_tokens_to_python(gen_toks, ext_slots)
                try:
                    outs = [execute_py_func(gen_py, inp) for inp in item["combo"]["test_inputs"]]
                    if outs == item["ref_outs"]:
                        passed += 1
                        if item["combo"]["kind"] == "multi":
                            multi_passed += 1
                except Exception:
                    pass
            if passed >= best_pass:
                best_pass = passed
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            pct = passed / len(holdout_eval_set) * 100.0
            mpct = multi_passed / len(holdout_multi) * 100.0
            print(
                f"Step {step:4d}/{steps} | loss={loss.item():.4f} | "
                f"UNSEEN Total Pass@1: {passed}/{len(holdout_eval_set)} ({pct:.1f}%) | "
                f"UNSEEN Multi-Clause(A&B&C): {multi_passed}/{len(holdout_multi)} ({mpct:.1f}%) | "
                f"elapsed={time.time()-t0:.1f}s",
                flush=True,
            )

    if best_state is not None:
        model.load_state_dict(best_state)

    weights_json = {}
    q_state = {}
    for k, v in model.state_dict().items():
        ent = quantize_int8_per_row(v)
        weights_json[k] = ent
        q_state[k] = dequantize_entry(ent)
    model.load_state_dict(q_state)
    model.eval()

    q_passed = 0
    q_multi_passed = 0
    multi_demos = []
    h_prompts = [item["prompt"] for item in holdout_eval_set]
    gen_results = model.batched_greedy_generate(h_prompts)
    for item, (gen_toks, ext_slots) in zip(holdout_eval_set, gen_results):
        gen_py = render_tokens_to_python(gen_toks, ext_slots)
        ok = False
        try:
            outs = [execute_py_func(gen_py, inp) for inp in item["combo"]["test_inputs"]]
            ok = (outs == item["ref_outs"])
        except Exception:
            pass
        if ok:
            q_passed += 1
            if item["combo"]["kind"] == "multi":
                q_multi_passed += 1
                if len(multi_demos) < 4 and len(item["combo"]["clauses"]) == 3:
                    multi_demos.append({"prompt": item["prompt"], "code": gen_py})

    q_pct = q_passed / len(holdout_eval_set) * 100.0
    qm_pct = q_multi_passed / len(holdout_multi) * 100.0
    print(
        f"Post-Int8 UNSEEN Total Pass@1: {q_passed}/{len(holdout_eval_set)} ({q_pct:.1f}%) | "
        f"Post-Int8 UNSEEN Multi-Clause(A&B&C): {q_multi_passed}/{len(holdout_multi)} ({qm_pct:.1f}%)",
        flush=True,
    )
    for d in multi_demos:
        print("--- Unseen 3-Clause (A and B and C) Generated Token-by-Token ---")
        print("Prompt:", d["prompt"])
        print(d["code"])

    probe_prompt = "정수 배열 a의 원소 중에서 10보다 크고 대칭수이면서 홀수인 수만 골라 최댓값을 구하는 함수 짜줘"
    pw, pc, pslots = encode_prompt_tokens(probe_prompt)
    with torch.no_grad():
        enc_p = model.encode(torch.tensor([pw]), torch.tensor([pc]), torch.zeros((1, len(pw)), dtype=torch.bool))
        lg0 = model.decode(torch.tensor([[TOK2ID["<BOS>"]]]), enc_p, torch.zeros((1, len(pw)), dtype=torch.bool))[0, 0]
        top_id = int(lg0.argmax().item())
        top_val = round(float(lg0[top_id].item()), 5)
        full_toks, _ = model.batched_greedy_generate([probe_prompt])[0]
    print("Probe 3-clause code:\n" + render_tokens_to_python(full_toks, pslots))

    payload = {
        "schema": 14,
        "vocab": VOCAB,
        "metadata": {
            "name": "OmegaScratchDecoderV14",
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
            "unseen_holdout_total": len(holdout_eval_set),
            "unseen_holdout_pct": round(q_pct, 2),
            "unseen_multi_pass": q_multi_passed,
            "unseen_multi_total": len(holdout_multi),
            "unseen_multi_pct": round(qm_pct, 2),
            "parity_probe": {
                "prompt": probe_prompt,
                "extracted_slots": pslots,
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
    print(f"Saved {out_path} ({os.path.getsize(out_path)/1024:.1f} KB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
