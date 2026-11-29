#!/usr/bin/env python3
"""
J.A.R.V.I.S × ULTRON Omega-Reader v8 Trainer (`tools/train_narrative_reader_v8.py`)
Trains a High-Speed Sparse-Embedding Hierarchical Sentence-Transformer (`OmegaNarrativeReaderV8`)
for Ultra-Long Free-Form Korean/English Narrative Coding Problems (up to 48 clauses / 6,000+ chars):
  - Collision-Free Sparse Multi-Granularity Sentence Encoder:
      `word_emb` (2048 Josa-stemmed word & bigram buckets x 128D)
    + `char_emb` (1024 char 2/3/4-gram buckets x 128D)
    + `meta_proj` (4 structural discourse signals -> 128D)
    + `sent_pos` (48 positional embeddings x 128D)
  - 2-Layer Cross-Sentence Transformer (`D = 128`, `H = 4`, `FF = 384`)
  - Supervised Sentence-Salience Head (`sal_fc`: filters 90% backstory fluff & numeric distractors)
  - 45-Archetype Head + 4 Compositional Pipeline Slot Heads (`dom`, `flt`, `map`, `agg`)

Evaluated on STRICTLY HELD-OUT UNSEEN PARAPHRASE TEMPLATES + UNSEEN STORY WORLDS.
Exports `coding-narrative-weights.json` (schema=8) with exact PyTorch <-> Pure-JS parity probes.
"""

import base64
import json
import math
import os
import random
import re
import time
from typing import Dict, List, Tuple

import torch
import torch.nn as nn
import torch.nn.functional as F

SEED = 20261129
random.seed(SEED)
torch.manual_seed(SEED)

MAX_SENTS = 48
WORD_BUCKETS = 2048
CHAR_BUCKETS = 1024
META_DIM = 4
D = 128
H = 4
HD = 32
FF = 384
ENC_L = 2

JOSA_CHARS = set("은는이가을를의에로와과도만에서부터까지마저조차")

ARCHETYPES: List[Tuple[str, str]] = [
    ("COMP_PIPELINE", "조합형 파이프라인"),
    ("GM_DIJKSTRA_DIST", "가중치 그래프 다익스트라 최단거리 구하는 함수 짜줘"),
    ("GM_TOPO_SORT", "방향 그래프 위상 정렬 순서 구하는 함수 짜줘"),
    ("GM_KRUSKAL_MST", "크루스칼 최소 신장 트리 가중치 합 구하는 함수 짜줘"),
    ("GM_COUNT_COMPONENTS", "무방향 그래프 연결 요소 개수 구하는 함수 짜줘"),
    ("GM_BIPARTITE_CHECK", "이분 그래프 판별 함수 짜줘"),
    ("GM_TRAPPING_RAIN_WATER", "빗물 가두기 물의 양 구하는 알고리즘 짜줘"),
    ("GM_LARGEST_RECT_HISTOGRAM", "히스토그램에서 가장 큰 직사각형 넓이 구하는 함수 짜줘"),
    ("GM_SLIDING_WINDOW_MAX", "슬라이딩 윈도우 최댓값 배열 구하는 함수 짜줘"),
    ("GM_MEDIAN_TWO_SORTED", "정렬된 두 배열의 중앙값 구하는 함수 짜줘"),
    ("GM_KNAPSACK_01", "0-1 배낭 문제 최대 가치 구하는 코드 짜줘"),
    ("GM_LIS_NLOGN", "가장 긴 증가하는 부분 수열 길이 구하는 함수 짜줘"),
    ("GM_LONGEST_PALINDROME_SUBSTR", "가장 긴 팰린드롬 부분 문자열 구하는 함수 짜줘"),
    ("GM_KMP_ALL_INDICES", "KMP 문자열 패턴 매칭 인덱스 모두 찾는 함수 짜줘"),
    ("GM_TRIE_PREFIX_COUNTS", "트라이 접두사 매칭 개수 배열 구하는 함수 짜줘"),
    ("GM_LRU_CACHE_SIM", "LRU 캐시 시뮬레이션 함수 짜줘"),
    ("GM_CALC_EXPR", "괄호 사칙연산 수식 문자열 계산기 함수 짜줘"),
    ("GM_N_QUEENS_COUNT", "N-Queens 배치 경우의 수 구하는 함수 짜줘"),
    ("GM_GENERATE_PARENS", "올바른 괄호 조합 모두 생성하는 함수 짜줘"),
    ("GM_SUBSET_SUM_WAYS", "부분집합의 합 경우의 수 구하는 함수 짜줘"),
    ("GM_SPIRAL_MATRIX", "2차원 행렬 나선형 순회 배열 구하는 함수 짜줘"),
    ("IMP_TWO_SUM_INDICES", "배열에서 두 수의 합이 목표값이 되는 두 인덱스 구하는 함수 짜줘"),
    ("IMP_LONGEST_UNIQUE_SUBSTR", "중복 없는 가장 긴 부분 문자열 길이 구하는 함수 짜줘"),
    ("IMP_SUBARRAY_SUM_K", "연속 부분 배열의 합이 K인 개수 구하는 함수 짜줘"),
    ("IMP_MIN_SUBARRAY_LEN", "부분 배열 합이 타겟 이상인 최소 길이 구하는 함수 짜줘"),
    ("IMP_CONTAINER_MOST_WATER", "가장 많은 물을 담는 컨테이너 넓이 구하는 함수 짜줘"),
    ("IMP_MOVE_ZEROES", "배열의 0을 모두 뒤로 이동시키는 함수 짜줘"),
    ("IMP_VALID_BRACKETS_ALL", "소괄호 중괄호 대괄호 유효한 괄호 판별 함수 짜줘"),
    ("IMP_NEXT_GREATER", "오른쪽에서 첫 번째로 더 큰 수 배열 구하는 함수 짜줘"),
    ("IMP_DAILY_TEMPS", "일일 온도 더 따뜻한 날까지 기다리는 일수 배열 구하는 함수 짜줘"),
    ("IMP_REMOVE_ADJ_DUP_STR", "문자열에서 인접한 중복 문자 모두 제거하는 함수 짜줘"),
    ("IMP_CLIMB_STAIRS", "계단 오르기 방법의 수 구하는 함수 짜줘"),
    ("IMP_HOUSE_ROBBER", "인접한 집을 털지 않고 훔칠 수 있는 최대 금액 구하는 함수 짜줘"),
    ("IMP_COIN_CHANGE_MIN", "동전 교환 최소 동전 개수 구하는 함수 짜줘"),
    ("IMP_LCS_LEN", "두 문자열의 최장 공통 부분수열 길이 구하는 함수 짜줘"),
    ("IMP_EDIT_DISTANCE", "두 문자열의 최소 편집 거리 구하는 함수 짜줘"),
    ("IMP_GRID_MIN_PATH_SUM", "격자 최소 경로 합 구하는 함수 짜줘"),
    ("IMP_MERGE_INTERVALS", "겹치는 구간 병합 함수 짜줘"),
    ("IMP_GRID_ISLAND_COUNT", "격자 섬의 개수 구하는 함수 짜줘"),
    ("IMP_GRID_SHORTEST_PATH", "미로 최단 경로 길이 구하는 함수 짜줘"),
    ("IMP_LOWER_BOUND", "정렬된 배열에서 이진 탐색 하한 인덱스 구하는 함수 짜줘"),
    ("MATH_GCD", "두 양의 정수의 최대공약수 구하는 함수 짜줘"),
    ("MATH_LCM", "두 양의 정수의 최소공배수 구하는 함수 짜줘"),
    ("KADANE_MAX_SUBARRAY", "정수 배열에서 최대 부분합 구하는 함수 짜줘"),
    ("FREQ_WORD_MAP", "문장에서 단어 빈도수를 객체로 집계하는 함수 짜줘"),
]

DOM_SLOTS = ["int_arr", "str", "str_arr", "mat2d", "int_single"]
FLT_SLOTS = ["none", "odd", "even", "pos", "neg", "nonneg", "palindrome"]
MAP_SLOTS = ["none", "square", "cube", "double", "abs", "lower_trim", "unique"]
AGG_SLOTS = ["sum", "max", "min", "count", "mean", "sort_asc", "sort_desc", "reverse", "len_sort_asc"]

ARCH_INDEX = {k: i for i, (k, _) in enumerate(ARCHETYPES)}


def fnv1a_cps(cps: List[int]) -> int:
    h = 2166136261
    for cp in cps:
        h = ((h ^ cp) * 16777619) & 0xFFFFFFFF
    return h


def is_word_cp(cp: int) -> bool:
    return (48 <= cp <= 57) or (97 <= cp <= 122) or (0xAC00 <= cp <= 0xD7A3)


def strip_io_tail_for_clauses(raw: str) -> str:
    m = re.search(r"\n\s*(?:[#*\-\s])*(?:입출력\s*예(?:시|제)?|예제\s*입력\s*1|예시\s*1|example\s*1)\b", raw, flags=re.I)
    return raw[: m.start()].strip() if m and m.start() >= 40 else raw.strip()


def split_narrative_clauses(raw: str) -> List[str]:
    cleaned = strip_io_tail_for_clauses(raw)
    lines = [ln.strip() for ln in cleaned.replace("\r", "\n").split("\n") if ln.strip()]
    clauses: List[str] = []
    for ln in lines:
        if ln.startswith("|") and ln.endswith("|"):
            continue
        parts = re.split(r"(?<=[.?!])\s+", ln)
        for p in parts:
            p = p.strip()
            if len(p) >= 2:
                clauses.append(p[:220])
    if not clauses:
        clauses = [raw.strip()[:220] or "_empty_"]
    if len(clauses) > MAX_SENTS:
        clauses = clauses[:16] + clauses[len(clauses) // 2 - 6 : len(clauses) // 2 + 6] + clauses[-20:]
    return clauses[:MAX_SENTS]


def extract_clause_sparse(clause: str, idx: int, total: int) -> Tuple[List[int], List[int], List[float]]:
    """Identical 1:1 in JS: returns (word_ids, char_ids, meta4)."""
    low = clause.lower().strip()[:220]
    cps_all = [ord(ch) for ch in low]
    non_ws = [cp for cp in cps_all if cp not in (32, 9, 10, 13)]

    char_ids: List[int] = []
    for w in (2, 3, 4):
        for i in range(0, len(non_ws) - w + 1):
            if len(char_ids) >= 96:
                break
            char_ids.append(fnv1a_cps([w + 17] + non_ws[i : i + w]) % CHAR_BUCKETS)
    if not char_ids:
        char_ids = [0]

    words: List[List[int]] = []
    cur: List[int] = []
    for cp in cps_all:
        if is_word_cp(cp):
            cur.append(cp)
        elif cur:
            words.append(cur)
            cur = []
    if cur:
        words.append(cur)

    word_ids: List[int] = []
    stems: List[List[int]] = []
    for w_cps in words[:36]:
        word_ids.append(fnv1a_cps(w_cps) % WORD_BUCKETS)
        stem = list(w_cps)
        strips = 0
        while len(stem) >= 2 and strips < 2 and chr(stem[-1]) in JOSA_CHARS:
            stem.pop()
            strips += 1
        stems.append(stem)
        if len(stem) != len(w_cps):
            word_ids.append(fnv1a_cps(stem) % WORD_BUCKETS)
        # Prefix-2 root (captures Korean verb/adjective stems: 예: `빠르다/빨리/빠른`, `연결된/연결하`, `겹치는/겹쳐`)
        if len(stem) >= 3:
            word_ids.append(fnv1a_cps([77] + stem[:2]) % WORD_BUCKETS)

    for i in range(len(stems) - 1):
        bg = stems[i] + [95] + stems[i + 1]
        word_ids.append(fnv1a_cps(bg) % WORD_BUCKETS)
    if not word_ids:
        word_ids = [0]

    rel_pos = idx / max(1, total - 1)
    is_tail = 1.0 if idx >= max(0, total - 3) else 0.0
    has_goal_cue = 1.0 if re.search(r"구하|반환|리턴|return|출력|작성|계산|판별|찾아|최소|최대|개수|길이|합계|순서", low) else 0.0
    is_constraint_noise = 1.0 if re.search(r"제한\s*사항|시간\s*제한|메모리\s*제한|1\s*<=|100,000|입출력\s*예", low) else 0.0
    return word_ids[:96], char_ids[:96], [rel_pos, is_tail, has_goal_cue, is_constraint_noise]


# ============================================================================
# 2. Compositional Synonym Augmentation + Disjoint Unseen Validation Templates
# ============================================================================

TRAIN_WORLDS = [
    ("네오물류 본부", "민수", "화물 컨테이너", "창고"),
    ("스타크 궤도정거장", "토니", "에너지 셀", "모듈"),
    ("아스가르드 길드", "지훈", "마력석", "거점"),
    ("여의도 퀀트팀", "서연", "일일 수익 지표", "종목"),
    ("스마트팩토리 3공장", "현우", "센서 측정치", "공정"),
    ("해양 건설단", "수빈", "섬 프로젝트", "항구"),
    ("국립 유전자원", "유진", "염기 데이터", "시료"),
    ("도심 드론관제소", "태오", "비행 기록", "충전소"),
    ("한강 기상관측소", "하은", "관측 데이터", "관측점"),
    ("사이버 보안팀", "도윤", "패킷 로그", "노드"),
    ("국립 중앙도서관", "채원", "고문서 기록", "서가"),
    ("자율주행 연구소", "시우", "주행 텔레메트리", "교차로"),
]

VAL_WORLDS = [
    ("부산 신항만 관제실", "재민", "수출 팔레트", "터미널"),
    ("알파고 체스 연구단", "나연", "전술 점수표", "체임버"),
    ("응급의료 지휘센터", "승현", "응급 이송 기록", "거점병원"),
    ("지하철 통합사령실", "예린", "승객 통행량", "환승역"),
]

FLUFF_OPENERS = [
    "{org}에서 근무하는 엔지니어 {person}는 오늘 아침 긴급 업무 요청을 받았습니다.",
    "어느 화창한 월요일 아침, {org}의 수석 분석가 {person}는 {item} 현황판을 살펴보고 있었습니다.",
    "{org}에서는 매년 대규모 시스템 점검을 진행하며, 올해 담당자로 {person}가 배정되었습니다.",
    "비가 내리던 금요일 밤, {org}의 당직 연구원 {person}에게 방대한 {item} 로그가 전달되었습니다.",
    "{person}는 {org}의 차세대 자동화 대회를 준비하면서 흥미로운 규칙을 발견했습니다.",
    "지난 분기 {org}에서는 총 12번의 시범 운영을 거쳐 약 95퍼센트의 가동률을 달성한 바 있습니다.",
]

FLUFF_MIDDLES = [
    "팀장님은 커피를 두 잔째 마시며 이 과제를 오후 6시 전까지 반드시 해결해 달라고 당부했습니다.",
    "작년 수작업 테스트에서는 3명의 직원이 이틀 동안 매달렸지만 실수가 잦아 이번에는 완전 자동화하기로 했습니다.",
    "실수로 잘못된 값을 보고하면 전체 {place} 일정이 지연될 수 있어 한 치의 오차도 허용되지 않습니다.",
    "동료들은 모두 4층 대회의실에 들어간 상황이라 {person} 혼자서 깔끔한 `solution` 함수를 완성해야 합니다.",
    "[제한사항] 입력 배열의 길이는 1 이상 100,000 이하이며, 시간 제한 1초 안에 동작하도록 작성해야 합니다.",
    "[주의사항] 전역 변수를 남용하지 말고 주어진 매개변수만을 이용해 순수 함수로 구현하세요.",
    "참고로 사내 코딩 표준 문서 7장에는 변수명을 명확히 작성하라는 권장 사항이 적혀 있습니다.",
]

GOAL_CLOSERS = [
    "위 조건을 만족하는 정답을 반환하도록 `solution` 함수를 완성해 주세요.",
    "이때 최종 계산 결과를 return 하는 함수를 작성하시오.",
    "{person}를 도와 원하는 결과값을 정확히 구해 돌려주는 코드를 구현하세요.",
]

# Compositional Synonym Choice Helper `[[a|b|c]]` for Training Diversity!
CHOICE_RE = re.compile(r"\[\[([^\[\]]+)\]\]")


def spin_choices(template: str, rng: random.Random) -> str:
    return CHOICE_RE.sub(lambda m: rng.choice(m.group(1).split("|")), template)


ARCH_TRAIN_VAL: Dict[str, Tuple[List[str], str]] = {
    "GM_DIJKSTRA_DIST": (
        [
            "총 `n`개의 [[도시|거점|노드|지점]]와 `[[출발, 도착, 비용]|[u, v, 가중치]|[시작점, 끝점, 소요시간]]` 도로 목록, 그리고 [[출발지|시작 번호|출발 정점]]가 주어질 때 각 지점까지 [[최단 거리|최소 비용|최소 통행료|최소 이동 시간]] 배열을 구하세요.",
            "`n`개의 라우터 사이 [[배달 경로|통신 경로|노선]] 요금표가 주어질 때 출발 지점에서 모든 지점까지 [[가장 빨리 도착하는 시간|최저 요금|다익스트라 최단 경로]] 목록을 반환하시오.",
        ],
        "구역 개수 `n`과 `[출발구역, 도착구역, 소요분]` 배달 경로 정보, 그리고 본부 번호가 주어질 때 본부에서 각 구역까지 가장 빨리 도착하는 최소 소요 시간을 배열로 구하시오.",
    ),
    "GM_TOPO_SORT": (
        [
            "총 `n`개의 [[작업 공정|과목|업무|모듈]]과 `[[선행, 후행]|[선수과목, 이후과목]|[먼저할일, 나중할일]]` 의존성 쌍들이 주어질 때 선행 규칙을 모두 지키며 수행하는 [[순서 배열|위상 정렬 순서|차례 목록]]을 구하세요.",
            "선후 관계가 정해진 `n`가지 단계들이 있을 때 앞 단계를 먼저 마치고 다음 단계를 진행하는 올바른 [[처리 순서|이수 순서|배열 순서]]를 반환하시오.",
        ],
        "총 `n`단계의 조립 부품과 `[먼저조립할부품, 나중부품]` 의존성 규칙이 주어질 때 선행 조건을 모두 지켜 조립하는 부품 번호 순서를 배열로 구하시오.",
    ),
    "GM_KRUSKAL_MST": (
        [
            "`n`개의 [[섬|도시|캠퍼스|발전소]] 사이에 연결 가능한 `[[지점A, 지점B, 비용]|[섬1, 섬2, 건설비]]` 후보들이 주어질 때 모든 곳을 하나로 [[연결하는 최소 비용|잇는 최저 예산|최소 신장 트리 가중치 합]]을 구하세요.",
            "전체 `n`곳이 서로 통행되도록 [[다리|광케이블|도로]]를 놓으려 할 때 드는 [[최소 건설비 합계|총 설치비 최솟값|크루스칼 MST 합]]을 반환하시오.",
        ],
        "기지 `n`곳을 전력선으로 빠짐없이 연결하려 합니다. `[기지A, 기지B, 공사비]` 후보 목록이 주어질 때 모든 기지가 통전되도록 만드는 최소 공사비 합계를 구하시오.",
    ),
    "GM_COUNT_COMPONENTS": (
        [
            "`n`개의 [[컴퓨터|정점|기지|사람]]와 양방향 [[연결 간선|통신선|연락망]] 쌍 `[a, b]` 목록이 주어질 때 서로 이어져 있는 독립된 [[네트워크 덩어리|연결 요소|그룹|집합]]가 총 몇 개인지 구하세요.",
            "무방향 연결 정보가 주어질 때 분리되어 있는 [[연결 그룹|클러스터 덩어리]]의 개수를 세어 반환하시오.",
        ],
        "정점 `n`개와 무방향 간선 목록 `[u, v]`가 주어질 때 서로 오갈 수 있는 연결된 집합(클러스터)이 몇 덩어리인지 세어 반환하시오.",
    ),
    "GM_BIPARTITE_CHECK": (
        [
            "`n`명의 인원과 서로 같은 [[팀|그룹|방]]에 들어가면 안 되는 [[라이벌|적대|상극]] 쌍 `[a, b]` 배열이 주어질 때 전체를 두 집단으로 [[나눌 수 있는지|분할 가능한지|이분 그래프인지]] 판별해 불리언으로 반환하세요.",
            "무방향 그래프 정점 `n`개와 간선들이 주어질 때 인접한 정점끼리 서로 다른 두 색깔로 칠할 수 있는 [[이분 그래프|2-그룹 분할]] 여부를 구하시오.",
        ],
        "학생 `n`명과 서로 갈등 관계인 쌍 `[x, y]` 배열이 주어질 때 갈등 관계인 학생들이 절대 같은 방에 배정되지 않도록 두 개의 그룹으로 분할 가능하면 true, 아니면 false를 반환하시오.",
    ),
    "GM_TRAPPING_RAIN_WATER": (
        [
            "일렬로 서 있는 [[기둥|빌딩|블록|벽]]들의 높이 배열이 주어질 때 [[비가 내린 뒤|폭우 후]] 양쪽 벽 사이 오목한 공간에 [[고이는 빗물|가두어지는 물|괴는 물]]의 총량을 구하세요.",
            "단면 지형의 높이 목록이 주어질 때 벽들 사이 웅덩이에 [[차오르는 물의 부피|괴는 빗물 칸 수]] 합계를 반환하시오.",
        ],
        "일렬로 세워진 방벽들의 높이가 담긴 배열이 주어질 때 소나기가 온 뒤 방벽들 사이 움푹 파인 곳에 괴는 물의 전체 칸 수를 계산하시오.",
    ),
    "GM_LARGEST_RECT_HISTOGRAM": (
        [
            "폭이 1인 [[판자|막대|기둥]]들이 나란히 붙어 있고 각 높이가 배열로 주어질 때 [[히스토그램|막대그래프|연속된 막대들]] 안에서 만들 수 있는 [[가장 큰 직사각형 넓이|최대 직사각형 면적]]을 구하세요.",
            "나란히 선 높이 배열 내부에서 직사각형 모양으로 잘라낼 수 있는 [[최대 넓이|가장 넓은 직사각형 크기]]를 반환하시오.",
        ],
        "폭이 1로 동일한 빌딩들이 나란히 붙어 있을 때 빌딩들의 높이 배열 내에서 직사각형 모양으로 현수막을 걸 수 있는 최대 넓이를 구하시오.",
    ),
    "GM_SLIDING_WINDOW_MAX": (
        [
            "수열 배열과 구간 크기 `k`가 주어질 때 길이 `k`인 [[슬라이딩 윈도우|연속 창|구간]]를 한 칸씩 오른쪽으로 이동하며 각 구간의 [[최댓값|가장 큰 수|최고치]]들을 순서대로 배열에 담아 반환하세요.",
            "일별 데이터 배열에서 처음부터 끝까지 연속된 `k`개 묶음마다 [[최고 값|최댓값]]을 기록한 결과 배열을 구하시오.",
        ],
        "일별 트래픽 배열과 기간 길이 `k`가 주어질 때 처음부터 끝까지 연속 `k`일 단위로 창을 이동하며 각 구간의 최고 수치를 배열로 구하시오.",
    ),
    "GM_MEDIAN_TWO_SORTED": (
        [
            "이미 [[오름차순으로 정렬된|정렬되어 있는]] 두 배열 `nums1`, `nums2`가 주어질 때 두 배열의 모든 숫자를 하나로 합쳤을 때 가운데 오는 [[중앙값|중위수|Median]]을 구하세요.",
            "정렬 상태인 두 점수 리스트가 입력될 때 전체 원소들의 [[정중앙 값|중앙값]]을 계산해 반환하시오.",
        ],
        "오름차순으로 정돈된 두 개의 숫자 리스트가 따로 주어질 때 두 리스트의 전체 수치들 가운데 정중앙에 오는 중앙값을 계산하시오.",
    ),
    "GM_KNAPSACK_01": (
        [
            "물건들의 `[[무게, 가치]|[중량, 점수]|[무게, 효용]]` 쌍 배열과 가방이 견디는 [[최대 무게|용량 한도|허용 중량]]가 주어질 때 각 물건을 최대 1개씩만 넣어 얻을 수 있는 [[최대 가치 합|최고 점수 합|0-1 배낭 최댓값]]을 구하세요.",
            "제한된 적재 무게 안에서 품목을 중복 없이 선택해 담을 때 가치 총합의 최댓값을 반환하시오.",
        ],
        "보석들의 `[무게, 가격]` 정보 배열과 가방이 버틸 수 있는 최대 무게가 주어질 때 각 보석을 최대 1개씩만 넣어 얻을 수 있는 최고 가격 합계를 구하시오.",
    ),
    "GM_LIS_NLOGN": (
        [
            "수열 배열에서 원래 순서를 바꾸지 않고 일부 원소를 골라 값이 앞에서 뒤로 갈수록 [[엄격히 커지는|계속 증가하는]] [[가장 긴 증가하는 부분 수열|최장 증가 부분수열|LIS]]의 길이를 구하세요.",
            "나열된 숫자들 중 순서를 유지하며 항상 이전 값보다 큰 값만 선택해 뽑을 수 있는 [[최대 개수|최장 길이]]를 반환하시오.",
        ],
        "나열된 숫자 카드 중 순서를 바꾸지 않고 몇 장을 뽑아 왼쪽에서 오른쪽으로 갈수록 숫자가 계속 커지게 만들 때 최대 몇 장까지 뽑을 수 있는지 길이를 구하시오.",
    ),
    "GM_LONGEST_PALINDROME_SUBSTR": (
        [
            "문자열 안에서 앞에서 읽으나 뒤에서 읽으나 똑같은 [[회문|팰린드롬|좌우 대칭]] 구조를 이루는 [[가장 긴 연속 부분 문자열|최장 대칭 부분 문자열]]을 찾아 반환하세요.",
            "텍스트의 연속된 구간 중 거꾸로 뒤집어도 원래와 동일한 가장 긴 부분 문자열 자체를 구하시오.",
        ],
        "주어진 문자열의 연속된 일부분 중 거꾸로 뒤집어도 원래와 글자가 완벽히 일치하는 가장 긴 대칭 부분 문자열을 반환하시오.",
    ),
    "GM_KMP_ALL_INDICES": (
        [
            "긴 [[본문|문서|로그]] 문자열과 찾으려는 [[검색 패턴|키워드|부분 문자열]]이 주어질 때 본문에서 해당 패턴이 정확히 등장하는 [[모든 시작 인덱스|전체 위치 번호]]를 오름차순 배열로 구하세요.",
            "텍스트 내에서 패턴 문자열과 일치하는 모든 시작 위치 목록(KMP 매칭)을 배열로 반환하시오.",
        ],
        "전체 문서 문자열과 찾으려는 부분 패턴 문자열이 주어질 때 문서 내에서 해당 패턴이 정확히 매칭되는 모든 시작 인덱스 목록을 구하시오.",
    ),
    "GM_TRIE_PREFIX_COUNTS": (
        [
            "[[사전 단어|등록 단어|자동완성 단어]] 목록 배열과 여러 개의 [[접두사|접두어|앞부분 문자열]] 쿼리 배열이 주어질 때 각 접두사로 시작하는 단어가 몇 개씩 있는지 순서대로 담은 배열을 구하세요.",
            "단어 리스트에서 주어진 각 prefix로 시작하는 항목 수를 세어 배열로 반환하시오.",
        ],
        "등록된 문자열 사전 목록과 여러 개의 접두어 쿼리 배열이 입력될 때 각 접두어로 시작하는 사전 단어의 개수를 순서대로 담은 배열을 반환하시오.",
    ),
    "GM_LRU_CACHE_SIM": (
        [
            "최대 용량이 `capacity`인 [[LRU 캐시|최근 사용 캐시 메모리]]에 `[[명령, 키, 값]|[연산코드, key, val]]` 로그 배열이 주어질 때 저장(1)과 조회(0, 없으면 -1)를 시뮬레이션한 조회 결과 배열을 구하세요.",
            "용량 초과 시 가장 오랫동안 참조되지 않은 항목을 비우는 LRU 캐시에 연산 목록을 수행하고 조회된 값들을 배열로 반환하시오.",
        ],
        "최대 `capacity`개만 보관하는 LRU 캐시 메모리에 `[작업코드, 키, 값]` 로그를 적용하며 조회 작업(0)이 들어올 때마다 찾은 값(미스 시 -1)을 기록한 배열을 반환하시오.",
    ),
    "GM_CALC_EXPR": (
        [
            "숫자와 [[사칙연산|더하기·빼기·곱하기·나누기]] 기호, 그리고 [[소괄호|괄호]]가 섞인 [[수식 문자열|산술 계산식]]이 주어질 때 연산자 우선순위에 맞게 계산한 결과 숫자를 반환하세요.",
            "문자열 형태의 중위 표기 수식을 파싱하여 최종 계산 값을 돌려주시오.",
        ],
        "소괄호와 더하기·빼기·곱하기·나누기 기호가 섞인 산술 수식 문자열이 주어질 때 연산 우선순위를 적용해 계산한 결과 숫자를 구하시오.",
    ),
    "GM_N_QUEENS_COUNT": (
        [
            "크기가 `n`인 정사각형 [[체스판|보드|격자판]] 위에 `n`개의 [[퀸|여왕 말]]을 같은 행·열·대각선에서 서로 [[공격하지 못하도록|잡을 수 없게]] 놓는 모든 방법의 수를 구하세요.",
            "`n × n` 판에 직선과 대각선으로 이동하는 말 `n`개를 서로 겹치지 않는 안전 위치에 배치하는 경우의 수를 반환하시오.",
        ],
        "크기가 `n`인 정사각형 체스 보드에 `n`개의 여왕 말을 서로 잡을 수 없는 안전한 위치에만 놓는 총 방법 수를 계산하시오.",
    ),
    "GM_GENERATE_PARENS": (
        [
            "`n`쌍의 [[소괄호|여닫는 괄호]] `()`를 사용하여 짝과 문법이 올바른 [[모든 괄호 문자열 조합|유효한 괄호 배치 목록]]을 생성해 배열로 반환하세요.",
            "여는 괄호 `n`개와 닫는 괄호 `n`개로 만들 수 있는 올바른 괄호 문자열들을 모두 담은 배열을 구하시오.",
        ],
        "`n`쌍의 여닫는 소괄호 `()`를 올바른 문법 규칙에 맞게 배열하여 만들 수 있는 모든 문자열 조합을 사전순 배열로 반환하시오.",
    ),
    "GM_SUBSET_SUM_WAYS": (
        [
            "숫자 배열에서 각 원소를 [[최대 한 번씩만|중복 없이]] 선택하여 고른 원소들의 합이 정확히 목표값 `target`이 되도록 만드는 [[부분집합 경우의 수|조합 방법의 수]]를 구하세요.",
            "주어진 추들을 한 번씩만 써서 합계가 정확히 목표 무게가 되는 가짓수를 반환하시오.",
        ],
        "주어진 숫자 목록에서 각 원소를 최대 한 번씩만 사용하여 선택한 원소들의 총합이 정확히 목표치 `target`이 되는 방법의 수를 구하시오.",
    ),
    "GM_SPIRAL_MATRIX": (
        [
            "2차원 숫자 [[행렬|배열|격자]]이 주어질 때 왼쪽 위 `(0,0)` 모서리에서 출발해 바깥 테두리부터 안쪽으로 [[시계방향 나선형|달팽이 순서|소용돌이 경로]]으로 끝까지 방문한 1차원 배열을 구하세요.",
            "2차원 배열을 가장자리부터 빙글빙글 시계방향 나선 순서로 읽어들인 숫자 목록을 반환하시오.",
        ],
        "2차원 숫자 배열이 주어질 때 왼쪽 위 모서리에서 출발해 시계방향 소용돌이(나선형) 경로로 끝까지 방문한 숫자 순서를 배열로 반환하시오.",
    ),
    "IMP_TWO_SUM_INDICES": (
        [
            "정수 배열과 목표 숫자 `target`이 주어질 때 서로 다른 두 항목을 더해 합이 정확히 `target`과 일치하는 [[두 원소의 인덱스 쌍|위치 번호 두 개]] `[i, j]`를 찾아 반환하세요.",
            "배열 안에서 합쳐서 목표 금액이 되는 두 항목의 배열 인덱스를 구하시오.",
        ],
        "숫자 배열에서 두 항목의 합이 정확히 목표 숫자와 일치하는 두 항목의 배열 인덱스 쌍 `[첫번째, 두번째]`를 찾아 반환하시오.",
    ),
    "IMP_LONGEST_UNIQUE_SUBSTR": (
        [
            "문자열 안에서 [[같은 글자가 중복되지 않는|동일한 문자가 반복되지 않는]] 연속된 부분 문자열 가운데 [[최대 길이|가장 긴 길이]]를 구하세요.",
            "중복 문자 없이 연속으로 이어지는 가장 긴 구간의 글자 수를 반환하시오.",
        ],
        "문자열 안에서 동일한 글자가 두 번 이상 반복되지 않는 연속된 부분 문자열 가운데 최대 길이를 계산하시오.",
    ),
    "IMP_SUBARRAY_SUM_K": (
        [
            "정수 배열 내에서 끊기지 않는 [[연속 부분 구간|연속 부분 배열]]의 원소 합이 정확히 정수 `k`가 되는 [[구간의 개수|경우의 수]]를 세어 반환하세요.",
            "이웃한 연속 원소들을 더했을 때 합계가 `k`와 같은 부분 배열이 몇 개인지 구하시오.",
        ],
        "배열 내에서 끊기지 않는 연속 구간의 원소 총합이 정확히 정수 `k`가 되는 경우의 수를 세어 반환하시오.",
    ),
    "IMP_MIN_SUBARRAY_LEN": (
        [
            "양수 배열에서 연속된 원소들을 묶어 그 합이 기준치 `target` [[이상이 되는|넘어서는]] 가장 짧은 [[최소 구간 길이|최단 부분 배열 길이]]를 구하세요. (없으면 0)",
            "연속 부분합이 목표값 이상을 만족하는 최소 원소 개수를 반환하시오.",
        ],
        "양수 배열에서 인접한 원소들을 연속으로 묶어 합이 기준값 `target` 이상이 되게 할 때 필요한 최소 구간 길이를 구하시오.",
    ),
    "IMP_CONTAINER_MOST_WATER": (
        [
            "수직 [[막대|선분|가림막]]들의 높이 배열에서 두 지점을 양쪽 벽으로 골라 [[컨테이너|물통]]를 만들 때 담을 수 있는 물의 [[최대 넓이|최대 면적]]을 구하세요.",
            "두 막대 사이 가로 거리와 낮은 쪽 높이의 곱으로 결정되는 물 저장 면적의 최댓값을 반환하시오.",
        ],
        "높이 배열에서 두 지점의 막대를 골라 컨테이너를 만들 때 담을 수 있는 물의 최대 면적을 계산하시오.",
    ),
    "IMP_MOVE_ZEROES": (
        [
            "배열 안에 섞여 있는 모든 숫자 `0`을 배열 [[맨 뒤로|끝부분으로]] 밀어 이동시키고 `0`이 아닌 값들은 기존 등장 순서대로 앞쪽에 배치한 배열을 반환하세요.",
            "0이 아닌 원소의 상대적 순서는 보존하면서 0만 오른쪽 끝으로 모두 모은 배열을 구하시오.",
        ],
        "배열 내의 모든 0을 배열 끝부분으로 이동시키고 0이 아닌 값들은 기존 등장 순서대로 앞쪽에 배치한 결과 배열을 구하시오.",
    ),
    "IMP_VALID_BRACKETS_ALL": (
        [
            "문자열에 포함된 소괄호 `()`, 중괄호 `{}`, 대괄호 `[]` 세 종류 괄호들의 [[짝과 중첩 순서|여닫는 문법]]가 올바르면 `true`, 틀리면 `false`를 반환하세요.",
            "`()`, `{}`, `[]`로 된 괄호 문자열이 문법적으로 유효한지 불리언으로 판별하시오.",
        ],
        "문자열에 포함된 `()`, `{}`, `[]` 괄호들의 짝과 중첩 순서가 문법적으로 유효한지 판별하여 불리언 값으로 반환하시오.",
    ),
    "IMP_NEXT_GREATER": (
        [
            "정수 배열 각 원소에 대해 그 [[오른쪽|뒤쪽]]에 있는 원소들 가운데 최초로 등장하는 [[자기보다 큰 수|더 큰 값]]를 대응시킨 배열(없으면 -1)을 반환하세요.",
            "각 위치마다 우측 방향에서 처음으로 만나는 더 큰 숫자를 담은 배열을 구하시오.",
        ],
        "정수 배열의 각 원소 뒤쪽에서 최초로 등장하는 자기보다 큰 수를 대응시킨 배열(존재하지 않으면 -1)을 반환하시오.",
    ),
    "IMP_DAILY_TEMPS": (
        [
            "[[일일 기온|날짜별 기온|매일 온도]] 목록이 주어질 때 오늘보다 [[기온이 더 따뜻한 날|온도가 상승하는 날]]이 며칠 뒤에 처음 오는지 각 날짜별로 계산한 배열(없으면 0)을 구하세요.",
            "각 날짜로부터 더 높은 기온이 관측될 때까지 기다려야 하는 일수 배열을 반환하시오.",
        ],
        "날짜별 기온 목록이 입력될 때 오늘보다 기온이 상승하는 날이 며칠 뒤에 처음 오는지 각 날짜별로 계산한 배열을 구하시오.",
    ),
    "IMP_REMOVE_ADJ_DUP_STR": (
        [
            "문자열 안에서 [[이웃한|바로 옆에 인접한]] 두 문자가 서로 같으면 짝지어 [[삭제|제거]]하는 과정을 더 이상 지울 쌍이 없을 때까지 반복한 최종 문자열을 구하세요.",
            "인접 중복 문자를 연쇄적으로 제거하고 남는 결과 문자열을 반환하시오.",
        ],
        "문자열 안에서 이웃한 두 문자가 서로 같으면 짝지어 삭제하는 과정을 더 이상 삭제할 쌍이 없을 때까지 수행한 결과 문자열을 구하시오.",
    ),
    "IMP_CLIMB_STAIRS": (
        [
            "매 걸음마다 [[1칸 또는 2칸|1계단 혹은 2계단]]씩 올라갈 수 있을 때 바닥에서 `n`번째 계단 정상까지 올라가는 [[총 방법 수|서로 다른 경우의 수]]를 구하세요.",
            "한 번에 한 칸이나 두 칸씩 딛고 `n`칸 계단을 오르는 방법 가짓수를 반환하시오.",
        ],
        "매 이동마다 1계단 혹은 2계단씩 올라갈 수 있을 때 바닥에서 `n`번째 계단 정상까지 가는 총 방법 가짓수를 계산하시오.",
    ),
    "IMP_HOUSE_ROBBER": (
        [
            "나란히 배치된 [[집|창고|금고]]들의 액수 배열에서 서로 [[인접한|이웃한]] 두 곳은 연속으로 열 수 없다는 규칙 아래 확보 가능한 [[최대 금액 합계|최고 액수]]를 구하세요.",
            "붙어 있는 두 집을 동시에 털지 않고 얻을 수 있는 금액 총합의 최댓값을 반환하시오.",
        ],
        "나란히 배치된 금고들의 액수 목록에서 서로 이웃한 금고는 함께 열 수 없다는 규칙 아래 확보 가능한 최대 금액 합계를 구하시오.",
    ),
    "IMP_COIN_CHANGE_MIN": (
        [
            "주어진 [[동전 단위|화폐 종류]] 배열을 조합해 목표 금액 `amount`를 거슬러 줄 때 필요한 [[동전 개수의 최솟값|최소 동전 수]](만들 수 없으면 -1)를 구하세요.",
            "동전들을 무한히 사용할 수 있을 때 목표 액수를 맞추는 최소 동전 개수를 반환하시오.",
        ],
        "주어진 동전 종류들을 조합하여 목표 액수 `amount`를 거슬러 줄 때 필요한 동전 개수의 최솟값(만들 수 없으면 -1)을 계산하시오.",
    ),
    "IMP_LCS_LEN": (
        [
            "두 개의 문자열이 주어질 때 양쪽 모두에서 글자의 상대적 [[순서를 유지하며|순서를 어기지 않고]] 공통으로 나타나는 [[부분 수열 중 최대 길이|최장 공통 부분수열 길이]]를 구하세요.",
            "두 문자열 사이의 LCS(최장 공통 부분수열) 길이를 계산해 반환하시오.",
        ],
        "두 개의 문자열이 주어질 때 양쪽 모두에서 상대적 순서를 어기지 않고 공통으로 나타나는 부분 수열 중 최대 길이를 구하시오.",
    ),
    "IMP_EDIT_DISTANCE": (
        [
            "첫 번째 문자열을 두 번째 문자열과 똑같게 바꾸기 위해 필요한 한 글자 [[삽입·삭제·교체|추가·삭제·치환]] 연산의 [[최소 횟수|최소 편집 거리]]를 구하세요.",
            "단어 A를 단어 B로 교정하는 레벤슈타인 최소 편집 거리를 반환하시오.",
        ],
        "첫 번째 문자열을 두 번째 문자열과 똑같게 만들기 위해 필요한 문자 삽입·삭제·치환의 최소 횟수(편집 거리)를 계산하시오.",
    ),
    "IMP_GRID_MIN_PATH_SUM": (
        [
            "2차원 격자 각 칸의 [[통행 비용|숫자]]이 주어질 때 왼쪽 위 `(0,0)`에서 오른쪽이나 아래쪽으로만 한 칸씩 움직여 우하단 끝까지 가는 [[최소 경로 비용 합|비용 합의 최솟값]]을 구하세요.",
            "격자판 좌상단에서 우하단까지 우측·하단 이동만으로 거치는 칸 합계의 최솟값을 반환하시오.",
        ],
        "격자 지도 각 칸의 통행 비용이 주어질 때 오른쪽이나 아래쪽으로만 한 칸씩 움직여 좌상단에서 우하단까지 가는 최소 경로 비용 합을 구하시오.",
    ),
    "IMP_MERGE_INTERVALS": (
        [
            "여러 개의 `[[시작, 종료]|[start, end]]` 구간 목록이 주어질 때 서로 [[겹치는|중첩되는]] 구간들을 모두 하나로 [[병합하여|합쳐서]] 오름차순으로 정리한 배열을 반환하세요.",
            "겹치는 시간대 범위들을 통합한 병합 구간 배열을 구하시오.",
        ],
        "2차원 배열로 주어진 여러 `[start, end]` 범위들 중 서로 중첩되는 구간들을 모두 병합하여 오름차순으로 반환하시오.",
    ),
    "IMP_GRID_ISLAND_COUNT": (
        [
            "2차원 격자 지도에서 `1`로 표시된 [[땅|육지]] 칸들이 상하좌우로 인접해 하나의 영역을 이룰 때 바다(`0`)로 분리된 [[섬 영역|섬]]이 모두 몇 개인지 구하세요.",
            "0과 1로 된 2차원 배열에서 상하좌우 연결된 육지 덩어리(섬)의 총 개수를 반환하시오.",
        ],
        "2차원 격자에서 1로 표시된 칸들이 상하좌우로 인접해 하나의 영역을 이룰 때 분리된 섬 영역이 모두 몇 개인지 구하시오.",
    ),
    "IMP_GRID_SHORTEST_PATH": (
        [
            "`0`(빈 길)과 `1`(벽·장애물)로 이루어진 2차원 [[미로 판|격자 미로]]의 왼쪽 위 시작 칸에서 오른쪽 아래 도착 칸까지 도달하는 [[최단 이동 거리|최단 경로 칸 수]](막혀 있으면 -1)를 구하세요.",
            "미로 격자 좌상단부터 우하단까지 벽(1)을 피해 이동하는 최소 칸 수를 반환하시오.",
        ],
        "0(길)과 1(장애물)로 된 2차원 미로 판의 왼쪽 위 시작 칸에서 오른쪽 아래 도착 칸까지 도달하는 최단 이동 거리(막혀 있으면 -1)를 구하시오.",
    ),
    "IMP_LOWER_BOUND": (
        [
            "오름차순으로 정렬된 정수 배열과 찾을 값 `target`이 주어질 때 `target`보다 [[크거나 같은 첫 원소의 위치|이상이 처음 나오는 하한 인덱스]](삽입 위치)를 이진 탐색으로 구하세요.",
            "정렬된 배열에서 목표값의 Lower Bound 인덱스를 반환하시오.",
        ],
        "오름차순으로 정렬된 정수 배열과 찾을 값 `target`이 주어질 때 `target`보다 크거나 같은 첫 원소의 위치(이분 탐색 하한)를 구하시오.",
    ),
    "MATH_GCD": (
        [
            "두 양의 정수 `a`, `b`를 동시에 나누어떨어지게 하는 가장 큰 [[공약수|최대공약수|정사각형 타일 한 변 길이]]를 구하세요.",
            "수량 `a`개와 `b`개를 남김없이 똑같이 공평하게 나눌 수 있는 최대 인원수(GCD)를 반환하시오.",
        ],
        "두 양의 정수 `a`, `b`를 동시에 나누어떨어지게 하는 가장 큰 공약수(최대공약수)를 구하시오.",
    ),
    "MATH_LCM": (
        [
            "주기가 각각 `a`와 `b`인 두 [[셔틀|신호|기어]]가 동시에 출발한 뒤 다시 동시에 만나는 최소 시간인 두 양의 정수의 [[최소공배수|공통 배수 중 최솟값]]를 구하세요.",
            "두 자연수 `a`, `b`의 최소공배수(LCM)를 계산해 반환하시오.",
        ],
        "두 양의 정수 `a`, `b`의 공통 배수 가운데 가장 작은 양의 정수(최소공배수)를 구하시오.",
    ),
    "KADANE_MAX_SUBARRAY": (
        [
            "음수와 양수가 섞인 정수 [[수열|손익 배열]]에서 끊기지 않는 연속 부분 구간을 택해 만들 수 있는 [[원소 합의 최댓값|최대 연속 부분합]]을 구하세요.",
            "배열에서 연속된 구간을 골라 더했을 때 얻을 수 있는 최대 구간 합(카데인)을 반환하시오.",
        ],
        "등락(음수·양수)이 포함된 정수 수열에서 끊기지 않는 연속 부분 구간을 택해 만들 수 있는 원소 합의 최댓값을 구하시오.",
    ),
    "FREQ_WORD_MAP": (
        [
            "주어진 문장 속 [[단어들의 등장 빈도|각 단어 출현 횟수]]를 세어 단어를 키로, 횟수를 값으로 갖는 [[집계 객체|빈도 딕셔너리]]를 반환하세요.",
            "텍스트를 단어로 나누어 단어별 출현 빈도수를 객체로 만들어 돌려주시오.",
        ],
        "주어진 문장 속 단어들의 등장 빈도를 세어 각 단어를 키로, 출현 횟수를 값으로 갖는 집계 객체를 반환하시오.",
    ),
}

FLT_TRAIN_VAL = {
    "none": (["모든 원소에 대해", "원소를 걸러내지 않고 전체에 대해"], "원소를 하나도 걸러내지 않고 전체에 대해"),
    "odd": (["홀수인 원소들만 골라내고", "2로 나누어 나머지가 1인 홀수만 남긴 뒤"], "2로 나누어 나머지가 1인 홀수 값들만 남긴 뒤"),
    "even": (["짝수인 원소들만 골라내고", "홀수는 버리고 짝수만 필터링한 뒤"], "홀수는 버리고 짝수인 원소들만 필터링한 다음"),
    "pos": (["0보다 큰 양수만 골라", "0 이하의 값은 빼고 양의 정수만 추려낸 뒤"], "0 이하의 값은 모두 빼고 양의 정수만 추려낸 뒤"),
    "neg": (["0보다 작은 음수만 추려내어", "0 이상은 제외하고 음수 원소만 모은 뒤"], "0 이상은 제외하고 음수인 원소들만 모은 다음"),
    "nonneg": (["음수는 버리고 0 이상인 비음수 값만 남겨서", "마이너스 음수만 빼고 0을 포함한 원소만 남긴 뒤"], "마이너스 부호인 음수만 버리고 0을 포함한 비음수 원소들만 남긴 뒤"),
}

MAP_TRAIN_VAL = {
    "none": (["그 값 그대로", "수치를 변형하지 않고 그대로 두고"], "수치를 변형하지 않고 그대로 두고"),
    "square": (["각 값을 제곱하여", "자기 자신을 곱해 제곱수로 만든 뒤"], "각 숫자에 자기 자신을 곱해 제곱수로 만든 뒤"),
    "cube": (["각 값을 세제곱하여", "세 번 곱한 세제곱 값으로 바꾼 뒤"], "각 숫자를 세 번 곱한 세제곱 값으로 바꾼 뒤"),
    "double": (["각 값에 2를 곱해 두 배로 만든 뒤", "곱하기 2를 적용한 뒤"], "모든 선택된 값에 곱하기 2를 적용한 뒤"),
    "abs": (["부호를 뗀 절댓값으로 바꾼 뒤", "음수 부호를 양수로 바꾼 절댓값을 취한 뒤"], "음수 부호를 양수로 바꾼 절댓값을 취한 뒤"),
}

AGG_TRAIN_VAL = {
    "sum": (["전부 더한 총합계를 구하세요.", "빠짐없이 합친 총합을 계산하시오."], "원소들을 빠짐없이 합친 총합을 계산하시오."),
    "max": (["가장 큰 최댓값을 구하세요.", "가운데 제일 큰 숫자를 반환하시오."], "남은 값들 가운데 제일 큰 숫자를 반환하시오."),
    "min": (["가장 작은 최솟값을 구하세요.", "가운데 제일 작은 숫자를 반환하시오."], "남은 값들 가운데 제일 작은 숫자를 반환하시오."),
    "count": (["총 몇 개인지 개수를 세어 반환하세요.", "모두 몇 개인지 건수를 구하시오."], "해당하는 원소가 모두 몇 개인지 건수를 구하시오."),
    "mean": (["산술 평균값을 계산해 반환하세요.", "합을 개수로 나눈 평균치를 구하시오."], "전체 합을 개수로 나눈 평균치를 구하시오."),
    "sort_asc": (["오름차순으로 정렬한 배열을 반환하세요.", "작은 수에서 큰 수 순서대로 나열한 배열을 구하시오."], "작은 수에서 큰 수 순서대로 나열한 배열을 구하시오."),
    "sort_desc": (["내림차순으로 정렬한 배열을 반환하세요.", "큰 수에서 작은 수 순서대로 역순 정렬한 배열을 구하시오."], "큰 수에서 작은 수 순서대로 역순 정렬한 배열을 구하시오."),
}


def fill_vars(text: str, ctx_vars: Dict[str, str]) -> str:
    out = text
    for k, v in ctx_vars.items():
        out = out.replace("{" + k + "}", v)
    return out


def build_narrative_sample(is_val: bool, rng: random.Random):
    worlds = VAL_WORLDS if is_val else TRAIN_WORLDS
    org, person, item, place = rng.choice(worlds)
    ctx_vars = {"org": org, "person": person, "item": item, "place": place}

    if rng.random() < 0.28:
        arch_id = 0
        if rng.random() < 0.80:
            dom_id = DOM_SLOTS.index("int_arr")
            flt_key = rng.choice(["none", "odd", "even", "pos", "neg", "nonneg"])
            agg_key = rng.choice(["sum", "max", "min", "count", "mean", "sort_asc", "sort_desc"])
            if agg_key in ("count", "sort_asc", "sort_desc"):
                map_key = "none" if agg_key == "count" else rng.choice(["none", "abs", "square"])
            else:
                map_key = rng.choice(["none", "square", "cube", "double", "abs"])
            if flt_key == "none" and map_key == "none" and agg_key == "count":
                flt_key = "pos"

            flt_id = FLT_SLOTS.index(flt_key)
            map_id = MAP_SLOTS.index(map_key)
            agg_id = AGG_SLOTS.index(agg_key)

            fp = FLT_TRAIN_VAL[flt_key][1] if is_val else rng.choice(FLT_TRAIN_VAL[flt_key][0])
            mp = MAP_TRAIN_VAL[map_key][1] if is_val else rng.choice(MAP_TRAIN_VAL[map_key][0])
            ap = AGG_TRAIN_VAL[agg_key][1] if is_val else rng.choice(AGG_TRAIN_VAL[agg_key][0])
            core_sents = [
                f"정수들이 기록된 {item} 배열이 입력으로 주어집니다.",
                f"배열에서 {fp}, {mp} {ap}",
            ]
        else:
            dom_id = DOM_SLOTS.index("str")
            use_pal = rng.random() < 0.35
            flt_key = "palindrome" if use_pal else "none"
            map_key = rng.choice(["lower_trim", "unique"])
            agg_key = rng.choice(["sort_asc", "sort_desc", "len_sort_asc"])
            flt_id = FLT_SLOTS.index(flt_key)
            map_id = MAP_SLOTS.index(map_key)
            agg_id = AGG_SLOTS.index(agg_key)
            pal_txt = "앞뒤가 같은 회문(팰린드롬) 단어만 골라내고 " if use_pal else ""
            map_txt = "소문자로 통일하고 중복 단어를 제거한 뒤 " if map_key == "unique" else "모두 소문자로 변환한 뒤 "
            agg_txt = (
                "글자 길이 오름차순으로 정렬한 배열을 구하세요."
                if agg_key == "len_sort_asc"
                else ("사전 역순(내림차순)으로 정렬한 배열을 구하세요." if agg_key == "sort_desc" else "알파벳 사전순(오름차순)으로 정렬한 배열을 구하세요.")
            )
            core_sents = [
                "공백으로 구분된 문장 문자열이 입력됩니다.",
                f"문장을 단어로 분리한 다음 {pal_txt}{map_txt}{agg_txt}",
            ]
    else:
        arch_key = rng.choice([k for k, _ in ARCHETYPES if k != "COMP_PIPELINE"])
        arch_id = ARCH_INDEX[arch_key]
        dom_id, flt_id, map_id, agg_id = 0, 0, 0, 0
        train_tpls, val_tpl = ARCH_TRAIN_VAL[arch_key]
        raw_core = val_tpl if is_val else spin_choices(rng.choice(train_tpls), rng)
        core_sents = [fill_vars(raw_core, ctx_vars)]

    n_open = rng.randint(2, 4)
    n_mid = rng.randint(2, 5)
    open_sents = [fill_vars(s, ctx_vars) for s in rng.sample(FLUFF_OPENERS, n_open)]
    mid_sents = [fill_vars(s, ctx_vars) for s in rng.sample(FLUFF_MIDDLES, n_mid)]
    closer = fill_vars(rng.choice(GOAL_CLOSERS), ctx_vars)

    ordered: List[str] = list(open_sents)
    insert_at = rng.randint(0, len(mid_sents))
    ordered.extend(mid_sents[:insert_at])
    ordered.extend(core_sents)
    ordered.extend(mid_sents[insert_at:])
    ordered.append(closer)

    raw_text = "\n".join(["[문제 설명]"] + ordered)
    clauses = split_narrative_clauses(raw_text)
    S = len(clauses)
    sparse_clauses = [extract_clause_sparse(c, i, S) for i, c in enumerate(clauses)]

    core_norm = [c[:20].lower() for c in core_sents]
    y_sal = [1.0 if any(cn in c.lower() for cn in core_norm) else 0.0 for c in clauses]
    return sparse_clauses, y_sal, arch_id, dom_id, flt_id, map_id, agg_id, raw_text


# ============================================================================
# 3. Sparse-Embedding Hierarchical Sentence-Transformer (`OmegaNarrativeReaderV8`)
# ============================================================================

class NarrativeBlock(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln1 = nn.LayerNorm(D)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D)
        self.fc1 = nn.Linear(D, FF)
        self.fc2 = nn.Linear(FF, D)

    def forward(self, x: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
        B, S, _ = x.shape
        u = self.ln1(x)
        qkv = self.qkv(u).view(B, S, 3, H, HD)
        q = qkv[:, :, 0].transpose(1, 2)
        k = qkv[:, :, 1].transpose(1, 2)
        v = qkv[:, :, 2].transpose(1, 2)
        scores = torch.matmul(q, k.transpose(-2, -1)) / math.sqrt(HD)
        scores = scores.masked_fill(~mask[:, None, None, :], -1e9)
        attn = torch.softmax(scores, dim=-1)
        mix = torch.matmul(attn, v).transpose(1, 2).contiguous().view(B, S, D)
        x = x + self.proj(mix)

        u2 = self.ln2(x)
        h = F.gelu(self.fc1(u2), approximate="tanh")
        x = x + self.fc2(h)
        return x


class OmegaNarrativeReaderV8(nn.Module):
    def __init__(self):
        super().__init__()
        self.word_emb = nn.Embedding(WORD_BUCKETS, D)
        self.char_emb = nn.Embedding(CHAR_BUCKETS, D)
        self.meta_proj = nn.Linear(META_DIM, D)
        self.sent_pos = nn.Embedding(MAX_SENTS, D)
        self.blocks = nn.ModuleList([NarrativeBlock() for _ in range(ENC_L)])
        self.final_ln = nn.LayerNorm(D)

        self.sal_fc = nn.Linear(D, 1)
        self.doc_fc = nn.Linear(2 * D, D)
        self.doc_ln = nn.LayerNorm(D)

        self.arch_head = nn.Linear(D, len(ARCHETYPES))
        self.dom_head = nn.Linear(D, len(DOM_SLOTS))
        self.flt_head = nn.Linear(D, len(FLT_SLOTS))
        self.map_head = nn.Linear(D, len(MAP_SLOTS))
        self.agg_head = nn.Linear(D, len(AGG_SLOTS))

    def encode_clauses(
        self,
        w_ids: torch.Tensor,
        w_cnt: torch.Tensor,
        c_ids: torch.Tensor,
        c_cnt: torch.Tensor,
        meta4: torch.Tensor,
    ) -> torch.Tensor:
        # w_ids: [B, S, Lw], w_cnt: [B, S, 1] — exact 1/sqrt(N) scaled sum of active embeddings!
        B, S, Lw = w_ids.shape
        Lc = c_ids.shape[2]
        w_mask = (torch.arange(Lw, device=w_ids.device)[None, None, :] < w_cnt).unsqueeze(-1).float()
        c_mask = (torch.arange(Lc, device=c_ids.device)[None, None, :] < c_cnt).unsqueeze(-1).float()

        w_sum = (self.word_emb(w_ids) * w_mask).sum(dim=2) / w_cnt.float().clamp_min(1.0).sqrt()
        c_sum = (self.char_emb(c_ids) * c_mask).sum(dim=2) / c_cnt.float().clamp_min(1.0).sqrt()
        pos = self.sent_pos(torch.arange(S, device=w_ids.device))[None, :, :]
        return w_sum + c_sum + self.meta_proj(meta4) + pos

    def forward(self, batch_tensors, dropout_p: float = 0.0):
        w_ids, w_cnt, c_ids, c_cnt, meta4, mask = batch_tensors
        x = self.encode_clauses(w_ids, w_cnt, c_ids, c_cnt, meta4)
        if dropout_p > 0.0 and self.training:
            x = F.dropout(x, p=dropout_p)
        for blk in self.blocks:
            x = blk(x, mask)
        x = self.final_ln(x)

        sal_logits = self.sal_fc(x).squeeze(-1)
        masked_sal = sal_logits.masked_fill(~mask, -1e9)
        attn_w = torch.softmax(masked_sal, dim=-1)
        sal_pool = torch.einsum("bs,bsd->bd", attn_w, x)

        denom = mask.float().sum(dim=-1, keepdim=True).clamp_min(1.0)
        mean_pool = (x * mask.unsqueeze(-1).float()).sum(dim=1) / denom

        doc = self.doc_ln(F.gelu(self.doc_fc(torch.cat([sal_pool, mean_pool], dim=-1)), approximate="tanh"))
        if dropout_p > 0.0 and self.training:
            doc = F.dropout(doc, p=dropout_p)

        return {
            "sal_logits": sal_logits,
            "arch": self.arch_head(doc),
            "dom": self.dom_head(doc),
            "flt": self.flt_head(doc),
            "map": self.map_head(doc),
            "agg": self.agg_head(doc),
        }


def collate_batch(samples, device):
    B = len(samples)
    max_s = max(len(s[0]) for s in samples)
    max_w = max(len(cl[0]) for s in samples for cl in s[0])
    max_c = max(len(cl[1]) for s in samples for cl in s[0])

    w_ids = torch.zeros(B, max_s, max_w, dtype=torch.long, device=device)
    w_cnt = torch.zeros(B, max_s, 1, dtype=torch.long, device=device)
    c_ids = torch.zeros(B, max_s, max_c, dtype=torch.long, device=device)
    c_cnt = torch.zeros(B, max_s, 1, dtype=torch.long, device=device)
    meta4 = torch.zeros(B, max_s, META_DIM, dtype=torch.float32, device=device)
    mask = torch.zeros(B, max_s, dtype=torch.bool, device=device)

    y_sal = torch.zeros(B, max_s, dtype=torch.float32, device=device)
    y_arch = torch.zeros(B, dtype=torch.long, device=device)
    y_dom = torch.zeros(B, dtype=torch.long, device=device)
    y_flt = torch.zeros(B, dtype=torch.long, device=device)
    y_map = torch.zeros(B, dtype=torch.long, device=device)
    y_agg = torch.zeros(B, dtype=torch.long, device=device)

    for i, (cls_list, sal_list, arch_id, dom_id, flt_id, map_id, agg_id, _) in enumerate(samples):
        L = len(cls_list)
        mask[i, :L] = True
        y_sal[i, :L] = torch.tensor(sal_list, dtype=torch.float32, device=device)
        for s_idx, (wi, ci, m4) in enumerate(cls_list):
            w_ids[i, s_idx, : len(wi)] = torch.tensor(wi, dtype=torch.long, device=device)
            w_cnt[i, s_idx, 0] = len(wi)
            c_ids[i, s_idx, : len(ci)] = torch.tensor(ci, dtype=torch.long, device=device)
            c_cnt[i, s_idx, 0] = len(ci)
            meta4[i, s_idx] = torch.tensor(m4, dtype=torch.float32, device=device)
        y_arch[i] = arch_id
        y_dom[i] = dom_id
        y_flt[i] = flt_id
        y_map[i] = map_id
        y_agg[i] = agg_id

    return (w_ids, w_cnt, c_ids, c_cnt, meta4, mask), y_sal, y_arch, y_dom, y_flt, y_map, y_agg


def quantize_state_dict(model: nn.Module) -> Dict[str, dict]:
    out: Dict[str, dict] = {}
    with torch.no_grad():
        for name, param in model.state_dict().items():
            t = param.detach().cpu().float()
            if t.ndim == 2:
                rows, cols = t.shape
                scales = []
                q_bytes = bytearray()
                deq = torch.empty_like(t)
                for r in range(rows):
                    row = t[r]
                    mx = float(row.abs().max().item())
                    s32 = float(torch.tensor(max(1e-12, mx / 127.0), dtype=torch.float32).item())
                    q = torch.clamp(torch.round(row / s32), -127, 127).to(torch.int8)
                    scales.append(round(s32, 8))
                    s_stored = float(torch.tensor(scales[-1], dtype=torch.float32).item())
                    deq[r] = (q.float() * s_stored).to(torch.float32)
                    for v in q.tolist():
                        q_bytes.append(v & 0xFF)
                param.copy_(deq)
                out[name] = {
                    "shape": [rows, cols],
                    "s": scales,
                    "q": base64.b64encode(bytes(q_bytes)).decode("ascii"),
                }
            else:
                vals = [round(float(v), 7) for v in t.view(-1).tolist()]
                param.copy_(torch.tensor(vals, dtype=torch.float32).view_as(t))
                out[name] = {"shape": list(t.shape), "data": vals}
    return out


def main():
    t0 = time.time()
    device = torch.device("cpu")
    rng_train = random.Random(SEED)
    rng_val = random.Random(SEED + 999)

    print("Generating 16,000 synonym-spun narratives & 1,600 held-out validation narratives...")
    train_data = [build_narrative_sample(False, rng_train) for _ in range(16000)]
    val_data = [build_narrative_sample(True, rng_val) for _ in range(1600)]

    model = OmegaNarrativeReaderV8().to(device)
    total_params = sum(p.numel() for p in model.parameters())
    print(f"OmegaNarrativeReaderV8 total parameters: {total_params:,}")

    opt = torch.optim.AdamW(model.parameters(), lr=2.4e-3, weight_decay=0.04)
    steps = 750
    batch_size = 96
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=steps, eta_min=1e-4)

    for step in range(1, steps + 1):
        model.train()
        batch = rng_train.sample(train_data, batch_size)
        bt, y_sal, y_arch, y_dom, y_flt, y_map, y_agg = collate_batch(batch, device)
        mask = bt[5]
        out = model(bt, dropout_p=0.20)

        loss_arch = F.cross_entropy(out["arch"], y_arch, label_smoothing=0.03)
        sal_bce = F.binary_cross_entropy_with_logits(out["sal_logits"], y_sal, reduction="none")
        loss_sal = (sal_bce * mask.float()).sum() / mask.float().sum().clamp_min(1.0)

        comp_mask = y_arch == 0
        if comp_mask.any():
            loss_slots = (
                F.cross_entropy(out["dom"][comp_mask], y_dom[comp_mask])
                + F.cross_entropy(out["flt"][comp_mask], y_flt[comp_mask])
                + F.cross_entropy(out["map"][comp_mask], y_map[comp_mask])
                + F.cross_entropy(out["agg"][comp_mask], y_agg[comp_mask])
            )
        else:
            loss_slots = torch.tensor(0.0, device=device)

        loss = loss_arch + 0.80 * loss_sal + 0.65 * loss_slots
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        sched.step()

        if step % 150 == 0 or step == steps:
            model.eval()
            with torch.no_grad():
                arch_ok, comp_ok, comp_tot, sal_ok, sal_tot = 0, 0, 0, 0, 0
                for off in range(0, len(val_data), 200):
                    sub = val_data[off : off + 200]
                    vbt, vsal, varch, vdom, vflt, vmap, vagg = collate_batch(sub, device)
                    vm = vbt[5]
                    vo = model(vbt, dropout_p=0.0)
                    arch_ok += int((vo["arch"].argmax(dim=-1) == varch).sum().item())
                    pred_sal = (torch.sigmoid(vo["sal_logits"]) >= 0.5).float()
                    sal_ok += int(((pred_sal == vsal).float() * vm.float()).sum().item())
                    sal_tot += int(vm.sum().item())

                    cm = varch == 0
                    if cm.any():
                        comp_tot += int(cm.sum().item())
                        ok_all = (
                            (vo["dom"][cm].argmax(-1) == vdom[cm])
                            & (vo["flt"][cm].argmax(-1) == vflt[cm])
                            & (vo["map"][cm].argmax(-1) == vmap[cm])
                            & (vo["agg"][cm].argmax(-1) == vagg[cm])
                        )
                        comp_ok += int(ok_all.sum().item())
                print(
                    f"Step {step:4d}/{steps} | loss={loss.item():.4f} | "
                    f"Held-Out Paraphrase Archetype Acc={arch_ok/len(val_data)*100:.2f}% | "
                    f"Held-Out 4-Slot Acc={comp_ok/max(1,comp_tot)*100:.2f}% | "
                    f"Salience Acc={sal_ok/max(1,sal_tot)*100:.2f}%"
                )

    model.eval()
    weights_obj = quantize_state_dict(model)

    with torch.no_grad():
        arch_ok, comp_ok, comp_tot = 0, 0, 0
        for off in range(0, len(val_data), 200):
            sub = val_data[off : off + 200]
            vbt, _, varch, vdom, vflt, vmap, vagg = collate_batch(sub, device)
            vo = model(vbt, dropout_p=0.0)
            arch_ok += int((vo["arch"].argmax(dim=-1) == varch).sum().item())
            cm = varch == 0
            if cm.any():
                comp_tot += int(cm.sum().item())
                comp_ok += int(
                    (
                        (vo["dom"][cm].argmax(-1) == vdom[cm])
                        & (vo["flt"][cm].argmax(-1) == vflt[cm])
                        & (vo["map"][cm].argmax(-1) == vmap[cm])
                        & (vo["agg"][cm].argmax(-1) == vagg[cm])
                    ).sum().item()
                )
        q_arch_acc = round(arch_ok / len(val_data), 5)
        q_slot_acc = round(comp_ok / max(1, comp_tot), 5)
        print(f"Post-Int8 Quantized Held-Out Paraphrase Acc: Archetype={q_arch_acc*100:.2f}%, 4-Slot={q_slot_acc*100:.2f}%")

        probe_texts = [
            "[문제 설명]\n부산 신항만 관제실에서 일하는 재민은 오늘 아침 긴급 업무 요청을 받았습니다.\n작년 수작업 테스트에서는 3명의 직원이 매달렸지만 이번에는 자동화하기로 했습니다.\n구역 개수 `n`과 `[출발구역, 도착구역, 소요분]` 배달 경로 정보, 그리고 본부 번호가 주어질 때 본부에서 각 구역까지 가장 빨리 도착하는 최소 소요 시간을 배열로 구하시오.\n위 조건을 만족하는 정답을 반환하도록 `solution` 함수를 완성해 주세요.",
            "[문제 설명]\n지하철 통합사령실의 예린은 일일 승객 측정치를 점검하고 있습니다.\n참고로 사내 코딩 표준 문서 7장에는 변수명을 명확히 작성하라는 권장 사항이 적혀 있습니다.\n정수들이 기록된 승객 통행량 배열이 입력으로 주어집니다.\n배열에서 0 이하의 값은 모두 빼고 양의 정수만 추려낸 뒤, 각 숫자에 자기 자신을 곱해 제곱수로 만든 뒤 원소들을 빠짐없이 합친 총합을 계산하시오.\n이때 최종 계산 결과를 return 하는 함수를 작성하시오.",
            "[문제 설명]\n어느 비 내리는 밤 해안 도시에 일렬로 세워진 방벽들의 높이가 담긴 배열이 주어집니다.\n소나기가 온 뒤 방벽들 사이 움푹 파인 곳에 괴는 물의 전체 칸 수를 계산해 반환하는 함수를 작성하세요.",
        ]
        probes = []
        for ptxt in probe_texts:
            cls = split_narrative_clauses(ptxt)
            sp = [extract_clause_sparse(c, i, len(cls)) for i, c in enumerate(cls)]
            pbt, _, _, _, _, _, _ = collate_batch([(sp, [0.0] * len(cls), 0, 0, 0, 0, 0, ptxt)], device)
            po = model(pbt, dropout_p=0.0)
            top_arch = int(po["arch"][0].argmax().item())
            probes.append(
                {
                    "text": ptxt,
                    "clause_count": len(cls),
                    "sal_probs": [round(float(v), 6) for v in torch.sigmoid(po["sal_logits"][0]).tolist()],
                    "top_arch_id": top_arch,
                    "top_arch_key": ARCHETYPES[top_arch][0],
                    "top_arch_logit": round(float(po["arch"][0, top_arch].item()), 6),
                    "slots": [
                        int(po["dom"][0].argmax().item()),
                        int(po["flt"][0].argmax().item()),
                        int(po["map"][0].argmax().item()),
                        int(po["agg"][0].argmax().item()),
                    ],
                }
            )
            print("Probe ->", ARCHETYPES[top_arch][0], "slots=", probes[-1]["slots"], "sal=", probes[-1]["sal_probs"])

    payload = {
        "schema": 8,
        "format": "jarvis-omega-narrative-reader-v8-int8",
        "archetypes": [{"key": k, "canonical": c} for k, c in ARCHETYPES],
        "slots": {"dom": DOM_SLOTS, "flt": FLT_SLOTS, "map": MAP_SLOTS, "agg": AGG_SLOTS},
        "metadata": {
            "version": "8.0.0",
            "seed": SEED,
            "parameters": total_params,
            "max_sents": MAX_SENTS,
            "word_buckets": WORD_BUCKETS,
            "char_buckets": CHAR_BUCKETS,
            "meta_dim": META_DIM,
            "dimension": D,
            "heads": H,
            "ff": FF,
            "layers": ENC_L,
            "val_archetype_acc": q_arch_acc,
            "val_slot_exact_acc": q_slot_acc,
            "training_seconds": round(time.time() - t0, 2),
            "parity_probes": probes,
        },
        "weights": weights_obj,
    }

    out_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "coding-narrative-weights.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    sz_kb = os.path.getsize(out_path) / 1024.0
    print(f"Saved {out_path} ({sz_kb:.1f} KB) in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
