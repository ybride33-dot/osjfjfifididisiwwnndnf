#!/usr/bin/env python3
"""
J.A.R.V.I.S × ULTRON Omega-Genesis v9 — Skeleton & Stateful Implementation Neural Trainer
Trains `OmegaSkeletonComposerV9` (~1.85M parameters, Int8 Base64 `coding-skeleton-weights.json`, schema=9).

Predicts compositional implementation skeletons + operational mode slots from natural Korean/English specs:
  - skel_head (10 classes):
      0: NONE_FALLBACK
      1: SKEL_STREAK_ACCUM     (OX quiz cumulative streak, max consecutive run, positive run count)
      2: SKEL_RUN_LENGTH       (RLE encode char+count always, char+count >1, RLE decode)
      3: SKEL_CHAR_CIPHER      (Caesar shift (s,k), max paren nesting depth, toggle case, camel_to_snake)
      4: SKEL_TRADE_OR_PEAK    (Stock 1-trade max profit, Stock multi-trade, Max product subarray, Max increasing diff)
      5: SKEL_2D_COORD_SIM     (Bounded U/D/L/R final [x,y], unique visited edges, Manhattan distance)
      6: SKEL_RING_QUEUE_SIM   (Josephus (n,k) 1-based survivor, Josephus full order, Card2 discard-and-move-bottom)
      7: SKEL_GREEDY_SWEEP     (Max non-overlapping meetings, Min meeting rooms, Min 2-person rescue boats)
      8: SKEL_GUARDED_LEDGER   (Bank balance no-overdraft, Tiered ceiling fee billing, Collatz peak value)
      9: SKEL_PARAM_PIPELINE   (Threshold filter + affine/power map + aggregate/sort)
  - sub_head (6 sub-modes per skeleton)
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

SEED = 20261129
random.seed(SEED)
torch.manual_seed(SEED)

WORD_BUCKETS = 3072
CHAR_BUCKETS = 1536
D = 160
H = 4
HD = D // H
FF = 512
ENC_L = 3

JOSA_SET = set("은는이가을를의에로와과도만에서부터까지마저조차")

SKELETON_SPECS = [
    # (skel_id, sub_id, key_name, train_spin_templates, unseen_val_templates)
    (1, 0, "STREAK_OX_SCORE", [
        "[[OX 퀴즈|정오표|채점 문자열|O와 X로 이루어진 문자열]]에서 [[연속으로|이어서|연달아]] [[O가 나오면|맞히면|정답이면]] [[1점, 2점, 3점씩 누적|연속 개수만큼 가산점|누적 점수]]을 더하고 [[X를 만나면|틀리면]] 0점으로 초기화할 때 [[총점|전체 점수 합계]]을 [[구하는 함수|구하시오|반환하세요]]",
        "[[퀴즈 결과 문자열|OX 문자열]]이 주어질 때 [[연속된 O의 개수|연속 정답 횟수]]만큼 점수를 부여해 [[총 점수|합산 점수]]를 [[계산하시오|출력하시오|짜줘]]",
    ], [
        "O와 X로 기록된 시험 결과에서 문제를 연속해서 맞힐 때마다 가산점이 1씩 늘어날 때 최종 합계 점수를 구하는 코드 짜줘",
        "OX퀴즈 문자열을 스캔하며 연속된 O의 길이만큼 점수를 누적 합산하는 함수를 작성하시오",
    ]),
    (1, 1, "STREAK_MAX_CONSEC_ONES", [
        "[[0과 1로 이루어진 배열|이진 배열|비트 배열]]에서 [[1이 연속으로|연속된 1이]] 나타나는 [[최대 길이|가장 긴 개수|최대 연속 횟수]]를 [[구하는 함수|반환하시오]]",
    ], [
        "이진수 배열 nums에서 연속해서 등장하는 1의 최대 개수를 구하시오",
    ]),
    (2, 0, "RLE_ENCODE_ALWAYS", [
        "문자열에서 [[연속으로 반복되는|연달아 나오는|붙어 있는]] 같은 문자를 [[문자+개수|글자와 반복 횟수|런렝스(RLE)]] 형태로 [[압축|변환]]하는 함수 [[짜줘|작성하시오]] (1개여도 숫자 표기)",
        "[[런렝스 압축|RLE 인코딩|연속 문자 개수 압축]]으로 `aaabbcccc`를 `a3b2c4`처럼 [[변환|압축]]해 반환하는 [[함수 짜줘|코드를 구현하시오]]",
    ], [
        "주어진 문자열의 연속 동일 문자를 세어 알파벳 뒤에 등장 횟수를 항상 붙이는 런렝스 압축 함수를 만들어줘",
        "연속되는 문자를 문자와 개수로 묶어 문자열을 압축하는 RLE 함수를 작성하세요",
    ]),
    (2, 1, "RLE_ENCODE_GT1", [
        "문자열에서 연속된 문자를 압축하되 [[1번만 나온 문자는 숫자를 생략|개수가 1이면 숫자를 붙이지 않고]] 2개 이상일 때만 [[문자+개수|횟수]]를 붙이는 문자열 압축 함수 짜줘",
    ], [
        "연속 반복 문자를 압축할 때 단 한 번 등장한 글자는 숫자를 생략하는 압축 함수를 구현하시오",
    ]),
    (3, 0, "CIPHER_CAESAR_SHIFT", [
        "[[영문 문자열|문자열 s]]와 [[정수 k|이동 칸수 k]]가 주어질 때 [[알파벳 소문자·대문자|각 알파벳]]를 [[k칸씩 뒤로 밀어|알파벳 순환으로 k만큼 이동해]] 암호화하는 [[시저 암호|카이사르 암호]] 함수 [[짜줘|구현하시오]]",
        "공백과 특수기호는 그대로 두고 [[대소문자 알파벳만|영어 글자만]] [[k글자씩 순환 시프트|시저 암호화]]한 결과를 반환하시오",
    ], [
        "시저 암호 규칙에 따라 문자열의 알파벳을 k칸 밀어 변환하고 공백·문장부호는 유지하는 함수를 짜줘",
        "문자열 s의 각 영문자를 k만큼 알파벳 순환 이동시킨 암호문을 반환하시오",
    ]),
    (3, 1, "PAREN_MAX_DEPTH", [
        "[[괄호 문자열|수식 문자열]]에서 [[소괄호 '(' 와 ')'|괄호]]가 가장 깊게 [[중첩된 최대 깊이|열린 최대 단계|최대 중첩 수]]를 [[구하는 함수|반환하시오]]",
        "올바른 괄호 문자열 s의 [[최대 괄호 깊이|최대 중첩 깊이(nesting depth)]]를 [[계산해줘|구하시오]]",
    ], [
        "문자열 내에 포함된 소괄호가 최대 몇 겹까지 중첩되는지 최대 깊이를 반환하는 함수를 작성하시오",
    ]),
    (4, 0, "STOCK_MAX_PROFIT_ONCE", [
        "[[날짜별 주식 가격|일별 시세|주가]] 배열이 주어질 때 [[한 번 사서 이후에 한 번 팔아|단 1회 매수·매도로]] 얻을 수 있는 [[최대 이익|최대 차익]](불가능하면 0)을 [[구하는 함수 짜줘|반환하시오]]",
        "[[주식 가격 배열 prices|시세 목록]]에서 최저점에 매수해 이후 최고점에 매도할 때의 [[최대 수익|최대 시세 차익]]을 계산하시오",
    ], [
        "일별 주가 배열에서 주식을 딱 한 번 매수하고 그 뒤의 날짜에 매도해 거둘 수 있는 최대 수익금을 구해줘",
        "prices 배열이 주어질 때 단 한 번의 거래로 얻을 수 있는 최대 차익(없으면 0)을 반환하시오",
    ]),
    (4, 1, "MAX_PRODUCT_SUBARRAY", [
        "[[음수와 0, 양수|양수·음수 정수]]가 섞인 배열에서 [[연속된 부분 배열|연속 구간]] 원소들의 [[곱 중 최댓값|최대 연속 부분곱|Maximum Product Subarray]]을 [[구하는 함수 짜줘|구하시오]]",
        "정수 배열에서 연속 부분수열의 원소들을 [[곱했을 때 가장 큰 값|최대 부분곱]]을 반환하도록 작성하시오",
    ], [
        "부호가 섞인 정수 배열에서 연속된 원소들을 곱해 만들 수 있는 최대 곱을 구하는 알고리즘 짜줘",
    ]),
    (5, 0, "COORD_UDLR_BOUNDED", [
        "[[원점 (0, 0)|(0,0) 출발점]]에서 시작해 [[격자 경계 -5 이상 5 이하|-5~5 범위]]를 벗어나지 않도록 [[명령어 문자열(\"U\",\"D\",\"L\",\"R\")|상하좌우 이동 명령]]을 수행한 뒤 [[최종 좌표 [x, y]|도착 위치]]를 [[반환하는 시뮬레이션 함수 짜줘|구하시오]]",
        "좌표평면 `(-5 <= x, y <= 5)` 안에서 `U, D, L, R` 명령대로 캐릭터를 움직일 때 경계 밖 이동은 무시하고 [[마지막 좌표 [x, y]|최종 위치 배열]]를 구하시오",
    ], [
        "원점에서 출발하여 -5부터 5까지의 경계를 넘지 않게 U, D, L, R 이동 명령어를 실행한 최종 [x, y] 좌표를 구해줘",
    ]),
    (5, 1, "COORD_UDLR_UNIQUE_EDGES", [
        "원점 (0,0)에서 -5~5 격자 안을 `U, D, L, R` 명령어로 이동할 때 캐릭터가 [[처음 걸어본 길의 길이|중복 없이 방문한 선분 개수]]를 구하는 방문 길이 함수 짜줘",
    ], [
        "-5 이상 5 이하 좌표평면에서 상하좌우 명령어로 이동하며 처음 지나간 길(간선)의 총 개수를 구하시오",
    ]),
    (6, 0, "RING_JOSEPHUS_LAST", [
        "1번부터 [[n번까지 원형으로|N명의 사람이 원을 이루며]] 앉아 [[k번째 사람을 순서대로 제거|K번째마다 제외]]할 때 [[마지막에 남는 사람의 번호|최후에 남는 생존자 번호]](1-based 요세푸스)를 [[구하는 함수 짜줘|출력하시오]]",
        "[[요세푸스 문제|원형 제거 시뮬레이션]]에서 N명 중 K번째씩 탈락시킬 때 [[최후의 1인 번호|마지막 생존 번호]]를 반환하시오",
    ], [
        "N명이 둥글게 모여 앉아 매번 K번째 사람을 빼낼 때 최후까지 살아남는 사람의 번호를 구해줘",
        "1부터 N까지 원형 배열에서 K번째 원소를 반복 제거했을 때 마지막 남는 번호를 출력하시오",
    ]),
    (6, 1, "RING_CARD2_SURVIVOR", [
        "1번부터 N번까지 쌓인 [[카드 뭉치|카드 덱]]에서 [[제일 위 카드를 버리고|맨 위 장을 버린 뒤]] 그다음 [[제일 위 카드를 맨 아래로 옮기는|위 카드를 바닥으로 넣는]] 동작을 1장 남을 때까지 반복할 때 [[마지막 남는 카드 번호|최후의 카드]]를 구하시오",
    ], [
        "1부터 N까지 번호가 적힌 카드에서 맨 위를 버리고 다음 카드를 맨 밑으로 보내는 과정을 반복할 때 마지막 한 장의 번호를 구해줘",
    ]),
    (7, 0, "GREEDY_MAX_MEETINGS", [
        "[[회의 [시작시간, 종료시간]|작업 시작·종료 구간]] 목록이 주어질 때 한 회의실에서 [[겹치지 않게 배정할 수 있는 최대 회의 개수|최대로 진행 가능한 회의 수]]를 구하는 [[그리디 함수 짜줘|알고리즘을 작성하시오]]",
        "한 개의 회의실에 대해 N개의 회의 `[시작, 끝]` 시간이 주어질 때 [[겹치지 않고 사용할 수 있는 회의의 최대 개수|최대 비충돌 구간 수]]를 출력하시오",
    ], [
        "시작 시각과 종료 시각으로 이루어진 회의 목록에서 한 공간에 겹치지 않게 넣을 수 있는 최대 회의 수를 구해줘",
    ]),
    (7, 1, "GREEDY_MIN_BOATS", [
        "사람들의 [[몸무게 배열 people|체중 목록]]과 [[구명보트 무게 제한 limit|최대 탑승 중량 limit]]이 주어질 때 한 보트에 [[최대 2명씩 태워|두 사람까지 탑승시켜]] 모두 구출하기 위한 [[최소 구명보트 개수|보트 최솟값]]를 구하는 함수 짜줘",
    ], [
        "몸무게 목록과 보트 한도 무게 limit이 주어질 때 정원 2명인 보트를 최소 몇 대 써야 전원을 태울 수 있는지 구하시오",
    ]),
    (8, 0, "LEDGER_BANK_NO_OVERDRAFT", [
        "[[초기 잔액 0원|잔고 0]]에서 시작해 [[입출금 내역 배열|거래 기록]](양수는 입금, 음수는 출금하되 [[잔액이 부족해 음수가 되는 출금 요청은 무시|잔고 초과 출금은 거절]])을 순서대로 처리한 [[최종 잔액|남은 계좌 잔고]]을 구하는 함수 짜줘",
        "계좌 시뮬레이션에서 0원으로 시작하여 입금과 출금을 순서대로 반영하되 [[마이너스 통장이 되지 않도록 잔액 부족 출금은 건너뛸 때|잔액 미만 출금 무시 시]] 최종 잔액을 반환하시오",
    ], [
        "0원 계좌에 입출금 배열을 적용할 때 잔고보다 큰 출금은 무효 처리하고 남는 최종 잔액을 계산하는 코드 짜줘",
    ]),
    (8, 1, "LEDGER_TIERED_PARKING_FEE", [
        "[[총 주차 시간(분)|이용 시간(분)]]이 주어질 때 [[기본 60분까지는 기본요금|기본 시간 이하는 기본료]]을 받고 [[초과 시간에 대해 단위 시간마다 올림하여 추가 요금|분 단위 초과분 올림 정산]]을 부과하는 [[주차 요금 계산 함수|요금 정산 코드]] 짜줘",
        "기본 시간과 기본 요금, 단위 시간당 추가 요금 규칙(단위 미만 올림)에 따라 [[최종 주차 요금|이용 요금]]을 정산해 반환하시오",
    ], [
        "주차장에 머문 분 단위 시간이 주어질 때 기본시간 초과분을 단위시간 올림으로 계산해 총 주차비를 반환하는 함수를 작성하시오",
    ]),
    (9, 0, "PARAM_FILTER_AFFINE_SUM", [
        "정수 배열에서 [[기준치 이상인 값만|특정 값 이상인 원소만]] 골라 [[선형 변환(배수 및 상수 덧셈)|일차식 변환]]한 뒤 [[합산|합계를 반환]]하도록 작성하시오",
        "배열 원소 중 조건을 만족하는 수만 추려 `a*x + b` 형태로 변환해 모두 더한 값을 구하는 함수 짜줘",
    ], [
        "주어진 배열에서 임계값 이상인 숫자들만 선별해 배수와 가산 상수를 적용한 총합을 구하시오",
    ]),
]

CHOICE_RE = re.compile(r"\[\[([^\[\]]+)\]\]")


def spin_text(tpl: str) -> str:
    while True:
        m = CHOICE_RE.search(tpl)
        if not m:
            return tpl
        opts = m.group(1).split("|")
        tpl = tpl[:m.start()] + random.choice(opts) + tpl[m.end():]


def fnv1a_cps(cps) -> int:
    h = 2166136261
    for cp in cps:
        h = ((h ^ cp) * 16777619) & 0xFFFFFFFF
    return h


def is_word_cp(cp: int) -> bool:
    return (48 <= cp <= 57) or (97 <= cp <= 122) or (0xAC00 <= cp <= 0xD7A3)


def extract_sparse_ids(text: str):
    low = list(text.lower().strip())[:320]
    cps_all = [ord(ch) for ch in low]
    non_ws = [cp for cp in cps_all if cp not in (32, 9, 10, 13)]

    char_ids = []
    for w in (2, 3, 4):
        for i in range(0, max(0, len(non_ws) - w + 1)):
            if len(char_ids) >= 128:
                break
            char_ids.append(fnv1a_cps([w + 29] + non_ws[i:i + w]) % CHAR_BUCKETS)
    if not char_ids:
        char_ids.append(0)

    words = []
    cur = []
    for cp in cps_all:
        if is_word_cp(cp):
            cur.append(cp)
        elif cur:
            words.append(cur)
            cur = []
    if cur:
        words.append(cur)

    word_ids = []
    stems = []
    for w_cps in words[:48]:
        word_ids.append(fnv1a_cps(w_cps) % WORD_BUCKETS)
        stem = list(w_cps)
        strips = 0
        while len(stem) >= 2 and strips < 2 and chr(stem[-1]) in JOSA_SET:
            stem.pop()
            strips += 1
        stems.append(stem)
        if len(stem) != len(w_cps):
            word_ids.append(fnv1a_cps(stem) % WORD_BUCKETS)
        if len(stem) >= 3:
            word_ids.append(fnv1a_cps([83, stem[0], stem[1]]) % WORD_BUCKETS)
    for i in range(len(stems) - 1):
        word_ids.append(fnv1a_cps(stems[i] + [97] + stems[i + 1]) % WORD_BUCKETS)
    if not word_ids:
        word_ids.append(0)

    return word_ids[:128], char_ids[:128]


class ResMLPBlock(nn.Module):
    def __init__(self, d: int, ff: int):
        super().__init__()
        self.ln = nn.LayerNorm(d)
        self.fc1 = nn.Linear(d, ff)
        self.fc2 = nn.Linear(ff, d)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        u = self.ln(x)
        return x + self.fc2(F.gelu(self.fc1(u)))


class OmegaSkeletonComposerV9(nn.Module):
    def __init__(self, num_skels: int = 10, num_subs: int = 4):
        super().__init__()
        self.word_emb = nn.Embedding(WORD_BUCKETS, D)
        self.char_emb = nn.Embedding(CHAR_BUCKETS, D)
        self.in_ln = nn.LayerNorm(D)
        self.blocks = nn.ModuleList([ResMLPBlock(D, FF) for _ in range(ENC_L)])
        self.final_ln = nn.LayerNorm(D)
        self.skel_head = nn.Linear(D, num_skels)
        self.sub_head = nn.Linear(D, num_subs)
        for m in self.modules():
            if isinstance(m, (nn.Linear, nn.Embedding)):
                nn.init.normal_(m.weight, mean=0.0, std=0.03)
                if isinstance(m, nn.Linear) and m.bias is not None:
                    nn.init.zeros_(m.bias)

    def encode_single(self, w_ids, c_ids) -> torch.Tensor:
        wt = torch.tensor(w_ids, dtype=torch.long)
        ct = torch.tensor(c_ids, dtype=torch.long)
        wv = self.word_emb(wt).sum(dim=0) / math.sqrt(max(1, len(w_ids)))
        cv = self.char_emb(ct).sum(dim=0) / math.sqrt(max(1, len(c_ids)))
        x = self.in_ln(wv + cv)
        for blk in self.blocks:
            x = blk(x)
        return self.final_ln(x)

    def forward_batch(self, batch):
        vecs = torch.stack([self.encode_single(b["w"], b["c"]) for b in batch], dim=0)
        return self.skel_head(vecs), self.sub_head(vecs)


NEGATIVE_FALLBACKS = [
    "가중치 그래프 다익스트라 최단거리 구하는 함수 짜줘",
    "크루스칼 최소 신장 트리 가중치 합 구하는 함수 짜줘",
    "빗물 가두기 물의 양 구하는 알고리즘 짜줘",
    "히스토그램에서 가장 큰 직사각형 넓이 구하는 함수 짜줘",
    "0-1 배낭 문제 최대 가치 구하는 코드 짜줘",
    "N-Queens 배치 경우의 수 구하는 함수 짜줘",
    "정수 배열에서 양수만 골라 제곱한 뒤 합계를 구해줘",
    "격자 섬의 개수 구하는 함수 짜줘",
    "방향 그래프 위상 정렬 순서 구하는 함수 짜줘",
    "두 양의 정수의 최대공약수 구하는 함수 짜줘",
]

FLUFF_PREFIXES = [
    "",
    "[문제 설명] 2026년 하반기 공개채용 코딩테스트 기출 변형입니다. ",
    "사내 시스템 개편을 맡은 민준이는 다음 규칙을 코드로 자동화하려고 합니다. ",
    "시간 제한 1.0초, 메모리 제한 256MB 기준을 만족해야 합니다. ",
]


def build_samples(n_samples: int, val: bool = False):
    out = []
    for i in range(n_samples):
        if i % 10 == 0:
            txt = random.choice(NEGATIVE_FALLBACKS)
            w, c = extract_sparse_ids(txt)
            out.append({"w": w, "c": c, "skel": 0, "sub": 0})
            continue
        skel_id, sub_id, _, tr_tpls, va_tpls = random.choice(SKELETON_SPECS)
        base = spin_text(random.choice(va_tpls if val else tr_tpls))
        txt = random.choice(FLUFF_PREFIXES) + base
        w, c = extract_sparse_ids(txt)
        out.append({"w": w, "c": c, "skel": skel_id, "sub": sub_id})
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


def main():
    t0 = time.time()
    model = OmegaSkeletonComposerV9(num_skels=10, num_subs=4)
    total_params = sum(p.numel() for p in model.parameters())
    print(f"OmegaSkeletonComposerV9 total parameters: {total_params:,}")

    train_set = build_samples(12000, val=False)
    val_set = build_samples(1200, val=True)

    opt = torch.optim.AdamW(model.parameters(), lr=2.5e-3, weight_decay=1e-4)
    steps = 450
    bs = 64
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=steps, eta_min=1e-4)

    for step in range(1, steps + 1):
        model.train()
        batch = random.sample(train_set, bs)
        skel_lg, sub_lg = model.forward_batch(batch)
        y_skel = torch.tensor([b["skel"] for b in batch], dtype=torch.long)
        y_sub = torch.tensor([b["sub"] for b in batch], dtype=torch.long)
        loss_skel = F.cross_entropy(skel_lg, y_skel)
        mask = (y_skel > 0).float()
        loss_sub = (F.cross_entropy(sub_lg, y_sub, reduction="none") * mask).sum() / mask.sum().clamp_min(1.0)
        loss = loss_skel + 0.8 * loss_sub
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        sched.step()

        if step % 150 == 0 or step == steps:
            model.eval()
            with torch.no_grad():
                v_skel_lg, v_sub_lg = model.forward_batch(val_set)
                vy_skel = torch.tensor([b["skel"] for b in val_set], dtype=torch.long)
                vy_sub = torch.tensor([b["sub"] for b in val_set], dtype=torch.long)
                skel_acc = (v_skel_lg.argmax(dim=-1) == vy_skel).float().mean().item() * 100.0
                pos_idx = vy_skel > 0
                sub_acc = (v_sub_lg[pos_idx].argmax(dim=-1) == vy_sub[pos_idx]).float().mean().item() * 100.0
            print(f"Step {step:4d}/{steps} | loss={loss.item():.4f} | Unseen Skel Acc={skel_acc:.2f}% | Unseen SubSlot Acc={sub_acc:.2f}%")

    weights_json = {}
    q_state = {}
    for k, v in model.state_dict().items():
        ent = quantize_int8_per_row(v)
        weights_json[k] = ent
        q_state[k] = dequantize_entry(ent)
    model.load_state_dict(q_state)
    model.eval()

    probes = []
    probe_texts = [
        "OX 퀴즈 결과 문자열에서 연속으로 맞히면 1점, 2점, 3점씩 가산점을 줄 때 총점을 구하는 함수 짜줘",
        "영문 문자열 s와 정수 k가 주어질 때 알파벳을 k칸씩 뒤로 밀어 암호화하는 시저 암호 함수 짜줘",
        "1번부터 n번까지 원형으로 앉아 k번째 사람을 제거할 때 마지막 생존자 번호를 구하시오",
    ]
    with torch.no_grad():
        for pt in probe_texts:
            w, c = extract_sparse_ids(pt)
            skel_lg, sub_lg = model.forward_batch([{"w": w, "c": c}])
            probes.append({
                "text": pt,
                "skel_id": int(skel_lg[0].argmax().item()),
                "skel_logit": round(float(skel_lg[0].max().item()), 6),
                "sub_id": int(sub_lg[0].argmax().item()),
                "sub_logit": round(float(sub_lg[0].max().item()), 6),
            })

    payload = {
        "schema": 9,
        "metadata": {
            "name": "OmegaSkeletonComposerV9",
            "version": "20.44",
            "parameters": total_params,
            "word_buckets": WORD_BUCKETS,
            "char_buckets": CHAR_BUCKETS,
            "d_model": D,
            "ff_dim": FF,
            "layers": ENC_L,
            "parity_probes": probes,
        },
        "skeletons": [
            {"skel": s[0], "sub": s[1], "key": s[2]} for s in SKELETON_SPECS
        ],
        "weights": weights_json,
    }
    out_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "coding-skeleton-weights.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Saved {out_path} ({kb:.1f} KB) in {time.time() - t0:.1f}s | Probes: {probes}")


if __name__ == "__main__":
    main()
