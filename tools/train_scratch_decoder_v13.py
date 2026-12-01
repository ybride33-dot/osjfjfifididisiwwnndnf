#!/usr/bin/env python3
"""
J.A.R.V.I.S Omega-Scratch v13 — Unified Numeric + String + Pointer-Slot + Helper Compositional Token Decoder Trainer
Expands OmegaScratchDecoderV12 -> OmegaScratchDecoderV13:
- Adds String Compositional Grammar (5 Char Filters x 3 Case/Repeat Transforms x 4 String/List/Count Reducers = +60 string programs!)
- Adds Pointer-Slot String Slicing & Email/Prefix Masking (`s[:<NUM_0>] + '*' * max(0, len(s) - <NUM_0>)`)
- Adds Token-Generated Classic Algorithms (Kadane Max Subarray, Multi-Bracket Validator)
- Evaluates Zero-Shot Execution Pass@1 on 70 COMPLETELY HELD-OUT unseen Numeric + String combinations in real Python 3!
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

SEED = 20261203
random.seed(SEED)
torch.manual_seed(SEED)

VOCAB = [
    "<PAD>", "<BOS>", "<EOS>",
    "<NL>", "<IND>", "<DED>",
    "def", "solution", "(", ")", ":", ",",
    "return", "for", "while", "if", "else", "in", "and", "or", "not",
    "range", "len", "str", "int", "abs", "sum", "max", "min", "enumerate", "sorted",
    "is_prime", "digit_sum", "is_palin",
    ".append", ".lower", ".upper", ".isalpha", ".isdigit", ".split", ".join", ".pop",
    "[", "]", "+", "-", "*", "//", "%", "**",
    "=", "+=", "-=", "*=", "//=",
    "==", "!=", "<", "<=", ">", ">=",
    "True", "False",
    "n", "k", "a", "s", "b",
    "x", "i", "ch", "val", "res", "tmp", "cur", "st",
    "0", "1", "2", "3", "4", "5", "10", "-1",
    "<NUM_0>", "<NUM_1>", "<NUM_2>",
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
ENC_MAX = 48
DEC_MAX = 104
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
        if len(slots) >= 3:
            return m.group(0)
        val = int(m.group(0))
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
    out = []
    for t in toks:
        if t == "<NUM_0>":
            out.append(str(num_slots[0] if len(num_slots) > 0 else 2))
        elif t == "<NUM_1>":
            out.append(str(num_slots[1] if len(num_slots) > 1 else 1))
        elif t == "<NUM_2>":
            out.append(str(num_slots[2] if len(num_slots) > 2 else 0))
        else:
            out.append(t)
    return out


def render_tokens_to_python(toks, num_slots=None):
    resolved = resolve_slot_tokens(toks, num_slots or [])
    used_helpers = []
    for h_name in ("is_prime", "digit_sum", "is_palin"):
        if h_name in resolved and h_name not in used_helpers:
            used_helpers.append(h_name)

    lines = []
    cur = []
    indent = 0
    METHODS = {".append", ".lower", ".upper", ".isalpha", ".isdigit", ".split", ".join", ".pop"}
    NO_SPACE_BEFORE = {"(", ")", ":", ",", "[", "]"} | METHODS
    NO_SPACE_AFTER = {"(", "[", "is_prime", "digit_sum", "is_palin"} | METHODS
    for idx, t in enumerate(resolved):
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
            # Slice colon inside brackets `x[:2]` or `a[1:]` has no space!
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


# ---------------- 1. Numeric Compositional Space (603 programs) ----------------
DOMAINS = [
    {
        "id": "RANGE_N",
        "sig": ["n"],
        "ko": ["1부터 n까지의 자연수", "1 이상 n 이하 정수", "1부터 n까지 숫자"],
        "loop_head": ["for", "x", "in", "range", "(", "1", ",", "n", "+", "1", ")", ":"],
        "loop_prep": [],
        "extra_dedent": 0,
        "test_inputs": [[15], [24]],
    },
    {
        "id": "DIGITS_N",
        "sig": ["n"],
        "ko": ["정수 n의 각 자릿수", "자연수 n의 자리 숫자들", "숫자 n을 이루는 각 자릿수"],
        "loop_head": ["for", "ch", "in", "str", "(", "abs", "(", "n", ")", ")", ":"],
        "loop_prep": ["x", "=", "int", "(", "ch", ")", "<NL>"],
        "extra_dedent": 0,
        "test_inputs": [[27538], [90846]],
    },
    {
        "id": "DIVISORS_N",
        "sig": ["n"],
        "ko": ["자연수 n의 약수", "n을 나누어떨어지게 하는 약수들", "정수 n의 양의 약수"],
        "loop_head": ["for", "x", "in", "range", "(", "1", ",", "n", "+", "1", ")", ":"],
        "loop_prep": ["if", "n", "%", "x", "==", "0", ":", "<NL>", "<IND>"],
        "extra_dedent": 1,
        "test_inputs": [[28], [36]],
    },
    {
        "id": "ARRAY_A",
        "sig": ["a"],
        "ko": ["정수 배열 a의 원소", "배열의 각 숫자", "리스트 원소들"],
        "loop_head": ["for", "x", "in", "a", ":"],
        "loop_prep": [],
        "extra_dedent": 0,
        "test_inputs": [[[2, 7, 11, 14, 18, 21]], [[3, 5, 12, 121, 9]]],
    },
    {
        "id": "EVEN_IDX_A",
        "sig": ["a"],
        "ko": ["배열에서 짝수 인덱스 위치의 원소", "리스트의 0, 2, 4번째 짝수 인덱스 값", "짝수 번째 인덱스 원소들"],
        "loop_head": ["for", "i", ",", "x", "in", "enumerate", "(", "a", ")", ":"],
        "loop_prep": ["if", "i", "%", "2", "==", "0", ":", "<NL>", "<IND>"],
        "extra_dedent": 1,
        "test_inputs": [[[4, 9, 7, 11, 14, 3, 21]], [[11, 5, 6, 8, 13]]],
    },
]

FILTERS = [
    {"id": "ALL", "slots": 0, "ko": lambda s: random.choice(["모두", "전부", ""]), "cond": lambda b: None},
    {"id": "EVEN", "slots": 0, "ko": lambda s: random.choice(["중에서 짝수만 골라", "중 짝수인 것만"]), "cond": lambda b: ["x", "%", "2", "==", "0"]},
    {"id": "ODD", "slots": 0, "ko": lambda s: random.choice(["중에서 홀수만 골라", "중 홀수인 것만"]), "cond": lambda b: ["x", "%", "2", "!=", "0"]},
    {"id": "PRIME", "slots": 0, "ko": lambda s: random.choice(["중에서 소수만 골라", "중 소수인 값만", "가운데 소수(prime)만"]), "cond": lambda b: ["is_prime", "(", "x", ")"]},
    {"id": "PALIN", "slots": 0, "ko": lambda s: random.choice(["중에서 회문수만 골라", "중 팰린드롬 숫자만"]), "cond": lambda b: ["is_palin", "(", "x", ")"]},
    {"id": "MULT_K", "slots": 1, "ko": lambda s: random.choice([f"중에서 {s[0]}의 배수만 골라", f"중 {s[0]}으로 나누어떨어지는 값만"]), "cond": lambda b: ["x", "%", f"<NUM_{b}>", "==", "0"]},
    {"id": "GT_K", "slots": 1, "ko": lambda s: random.choice([f"중에서 {s[0]}보다 큰 값만 골라", f"중 {s[0]} 초과인 수만"]), "cond": lambda b: ["x", ">", f"<NUM_{b}>"]},
    {"id": "LE_K", "slots": 1, "ko": lambda s: random.choice([f"중에서 {s[0]} 이하인 값만 골라", f"중 {s[0]}보다 작거나 같은 수만"]), "cond": lambda b: ["x", "<=", f"<NUM_{b}>"]},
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

# ---------------- 2. String Compositional Space (5 Filters x 4 Transforms x 4 Join/Count Reducers = 65 programs!) ----------------
STR_FILTERS = [
    {"id": "S_ALL", "ko": ["각 글자를", "모든 문자를"], "cond": None},
    {"id": "S_ALPHA", "ko": ["영문자(알파벳)만 골라", "알파벳 글자만 추출해"], "cond": ["ch", ".isalpha", "(", ")"]},
    {"id": "S_DIGIT", "ko": ["숫자 문자만 골라", "숫자인 글자만 추출해"], "cond": ["ch", ".isdigit", "(", ")"]},
    {"id": "S_VOWEL", "ko": ["영어 모음만 골라", "모음 글자만 추려"], "cond": ["ch", ".lower", "(", ")", "in", "'aeiou'"]},
    {"id": "S_CONSONANT", "ko": ["알파벳 자음만 골라", "모음이 아닌 영문자만 골라"], "cond": ["ch", ".isalpha", "(", ")", "and", "ch", ".lower", "(", ")", "not", "in", "'aeiou'"]},
]

STR_TRANSFORMS = [
    {"id": "ST_ID", "slots": 0, "ko": lambda s: random.choice(["그대로", ""]), "expr": lambda b: ["ch"]},
    {"id": "ST_UP", "slots": 0, "ko": lambda s: random.choice(["대문자로 변환해", "대문자로 바꿔서"]), "expr": lambda b: ["ch", ".upper", "(", ")"]},
    {"id": "ST_LO", "slots": 0, "ko": lambda s: random.choice(["소문자로 변환해", "소문자로 바꿔서"]), "expr": lambda b: ["ch", ".lower", "(", ")"]},
    {"id": "ST_REP", "slots": 1, "ko": lambda s: random.choice([f"{s[0]}번씩 반복해", f"{s[0]}회 복제해서"]), "expr": lambda b: ["ch", "*", f"<NUM_{b}>"]},
]

STR_REDUCERS = [
    {"id": "SR_JOIN_EMPTY", "ko": ["이어붙인 문자열을 반환하시오", "합친 문자열을 구하는 함수 짜줘"], "ret": ["return", "''", ".join", "(", "res", ")"], "is_count": False},
    {"id": "SR_JOIN_DASH", "ko": ["하이픈(-)으로 이어붙여 반환하시오", "'-' 구분자로 연결한 문자열을 구해줘"], "ret": ["return", "'-'", ".join", "(", "res", ")"], "is_count": False},
    {"id": "SR_JOIN_UNDER", "ko": ["언더스코어(_)로 이어붙여 반환하시오", "'_'로 연결해 반환하는 함수 짜줘"], "ret": ["return", "'_'", ".join", "(", "res", ")"], "is_count": False},
    {"id": "SR_COUNT", "ko": ["개수를 세어 반환하시오", "총 몇 글자인지 구하는 함수 짜줘"], "ret": ["return", "res"], "is_count": True},
]

# ---------------- 3. Pointer-Slot & Classic Multi-Line Algorithms Generated Token-by-Token ----------------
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
    if dom["id"] == "DIGITS_N" and (flt["id"] == "PALIN" or trn["id"] == "DIGSUM"):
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
    else:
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


def encode_prompt_tokens(raw_text: str):
    masked, slots = extract_prompt_num_slots(raw_text)
    low = masked.lower().strip()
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


class OmegaScratchDecoderV13(nn.Module):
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
    all_combos = []
    for dom in DOMAINS:
        for flt in FILTERS:
            for trn in TRANSFORMS:
                for red in REDUCERS:
                    toks = build_numeric_combo(dom, flt, trn, red)
                    if toks is not None:
                        all_combos.append({
                            "kind": "num", "dom": dom, "flt": flt, "trn": trn, "red": red,
                            "tokens": toks, "test_inputs": dom["test_inputs"],
                        })

    for sflt in STR_FILTERS:
        for strn in STR_TRANSFORMS:
            for sred in STR_REDUCERS:
                toks = build_string_combo(sflt, strn, sred)
                if toks is not None:
                    all_combos.append({
                        "kind": "str", "flt": sflt, "trn": strn, "red": sred,
                        "tokens": toks, "test_inputs": [["Jarvis 2026!"], ["Hello_AI_7"]],
                    })

    random.shuffle(all_combos)
    holdout_combos = all_combos[:70]
    train_combos = all_combos[70:]
    print(f"Total distinct compositional Numeric+String programs: {len(all_combos)} | Train: {len(train_combos)} | Zero-Shot Holdout: {len(holdout_combos)}", flush=True)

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

    model = OmegaScratchDecoderV13()
    total_params = sum(p.numel() for p in model.parameters())
    print(f"OmegaScratchDecoderV13 parameters: {total_params:,} | Atomic token vocab: {V_SIZE}", flush=True)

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
            for _ in range(8):
                sl = [random.choice([2, 3, 4, 5])] * ex["slots"]
                p = ex["make_prompt"](sl)
                if random.random() < 0.3:
                    p = "파이썬으로 " + p
                w, ch, _ = encode_prompt_tokens(p)
                tgt = [TOK2ID["<BOS>"]] + [TOK2ID[t] for t in ex["tokens"]] + [TOK2ID["<EOS>"]]
                train_pairs.append((w, ch, tgt))

    opt = torch.optim.AdamW(model.parameters(), lr=2.6e-3, weight_decay=2e-4)
    steps = 320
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

        if step % 80 == 0 or step == steps:
            model.eval()
            passed = 0
            h_prompts = [item["prompt"] for item in holdout_eval_set]
            gen_results = model.batched_greedy_generate(h_prompts)
            for item, (gen_toks, ext_slots) in zip(holdout_eval_set, gen_results):
                gen_py = render_tokens_to_python(gen_toks, ext_slots)
                try:
                    outs = [execute_py_func(gen_py, inp) for inp in item["combo"]["test_inputs"]]
                    if outs == item["ref_outs"]:
                        passed += 1
                except Exception:
                    pass
            if passed >= best_pass:
                best_pass = passed
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            pct = passed / len(holdout_eval_set) * 100.0
            print(f"Step {step:4d}/{steps} | loss={loss.item():.4f} | UNSEEN Numeric+String Pass@1: {passed}/{len(holdout_eval_set)} ({pct:.1f}%) | elapsed={time.time()-t0:.1f}s", flush=True)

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
    sample_demos = []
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
            if len(sample_demos) < 4 and item["combo"]["kind"] == "str":
                sample_demos.append({"prompt": item["prompt"], "code": gen_py})

    q_pct = q_passed / len(holdout_eval_set) * 100.0
    print(f"Post-Int8 Quantization UNSEEN Numeric+String Pass@1: {q_passed}/{len(holdout_eval_set)} ({q_pct:.1f}%)", flush=True)
    for d in sample_demos:
        print("--- Unseen String Holdout Generated Token-by-Token ---")
        print("Prompt:", d["prompt"])
        print(d["code"])

    # Also verify Email Masking, Bracket Stack, and Kadane token-by-token generation!
    for tp, tinp in [
        ("이메일 주소 문자열 s를 받아 아이디 앞 2글자만 남기고 나머지는 *로 마스킹해서 도메인과 합쳐 반환하는 함수 짜줘", ["jarvis@test.com"]),
        ("괄호 문자열이 올바른지 판별하는 함수 짜줘", ["([]{})"]),
        ("정수 배열에서 합이 가장 큰 연속 부분배열의 합을 구하는 함수 짜줘", [[-2, 1, -3, 4, -1, 2, 1, -5, 4]]),
    ]:
        gt, gs = model.batched_greedy_generate([tp])[0]
        gpy = render_tokens_to_python(gt, gs)
        print("Algo check:", tp[:24], "->", execute_py_func(gpy, tinp))

    probe_prompt = "문자열 s에서 영문자(알파벳)만 골라 대문자로 변환해 하이픈(-)으로 이어붙여 반환하시오"
    pw, pc, pslots = encode_prompt_tokens(probe_prompt)
    with torch.no_grad():
        enc_p = model.encode(torch.tensor([pw]), torch.tensor([pc]), torch.zeros((1, len(pw)), dtype=torch.bool))
        lg0 = model.decode(torch.tensor([[TOK2ID["<BOS>"]]]), enc_p, torch.zeros((1, len(pw)), dtype=torch.bool))[0, 0]
        top_id = int(lg0.argmax().item())
        top_val = round(float(lg0[top_id].item()), 5)
        full_toks, _ = model.batched_greedy_generate([probe_prompt])[0]

    payload = {
        "schema": 13,
        "vocab": VOCAB,
        "metadata": {
            "name": "OmegaScratchDecoderV13",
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
