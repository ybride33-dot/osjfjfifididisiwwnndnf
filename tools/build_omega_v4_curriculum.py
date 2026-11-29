#!/usr/bin/env python3
"""Builds J.A.R.V.I.S Omega v4 Curriculum (`training/omega-v4-curriculum.json`)
and Frozen Stage-4 Scoped Loop/LET Benchmark (`training/omega-benchmark-v4-loops.json`).

Strict Scientific Integrity Guarantees:
  1) Preserves frozen `omega-benchmark-v1.json` (72), `omega-benchmark-v2-hard.json` (40),
     and `coding-benchmark-v1.json` (50) 100% untouched.
  2) Zero prompt overlap across all 4 benchmarks (72 + 40 + 30 + 50 = 192 benchmark cases + fresh probes).
  3) Zero AST-sequence leakage: EVERY AST in `tier2_selfplay`, `tier3_novel`, `tier4b_novel`,
     `tier5b_novel_loops`, and all `selfplay_challenges` is strictly excluded from supervised + compositional pretraining!
"""
import json, pathlib, random, subprocess, sys

R = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'tools'))
import build_omega_curriculum as v2_curr
import build_omega_v3_curriculum as v3_curr

# Stage-4 Supervised Foundation Specs (Scoped LET, FOLD_ARR, LOOP_RANGE, SCAN_ARR, IF_ARR, IF_STR, STR_CONCAT)
STAGE4_SUPERVISED_SPECS = [
    ('str_concat_ab', ['SIG_STR2_TO_STR', 'STR_CONCAT', 'ARG0', 'ARG1'], [
        '두 문자열 a와 b를 순서대로 이어 붙인 결합 문자열',
        '첫 번째 문자열 바로 뒤에 두 번째 문자열을 연결한 텍스트',
        '문자열 두 개를 빈칸 없이 하나로 합친 결과 문자열',
        '앞 문자열과 뒤 문자열을 직렬 연결한 문자열'
    ]),
    ('let_int_sq_plus_self', ['SIG_INT_TO_INT', 'LET_INT', 'DIGIT_SUM', 'ARG0', 'ADD', 'MUL', 'VAR0', 'VAR0', 'VAR0'], [
        '정수의 각 자릿수 합을 지역변수 s에 저장한 뒤 s^2 + s를 계산한 값',
        '숫자 n의 자릿수 합 s를 구해 s 곱하기 s 더하기 s를 반환하는 함수',
        '자릿수 합을 변수로 재사용하여 제곱 더하기 자기 자신을 구한 정수',
        '십진 자릿수 합 s에 대해 s*s + s 값을 돌려주는 함수'
    ]),
    ('let_arr_sum_sq', ['SIG_ARR_TO_INT', 'LET_INT', 'ARR_SUM', 'ARG0', 'MUL', 'VAR0', 'VAR0'], [
        '정수 배열의 원소 총합을 지역변수 s로 두고 s의 제곱(s*s)을 구한 값',
        '배열 합계를 한 번 구해 변수에 담은 뒤 그 합의 제곱을 반환하는 함수',
        '정수 리스트 전체 합 s를 재사용하여 s^2을 계산한 결과',
        '배열 원소 합의 제곱값을 지역변수로 계산해 돌려주는 함수'
    ]),
    ('let_arr_uniq_sum_plus_len', ['SIG_ARR_TO_INT', 'LET_INT_ARR', 'ARR_UNIQ', 'ARG0', 'ADD', 'ARR_SUM', 'VAR0', 'ARR_LEN', 'VAR0'], [
        '정수 배열에서 중복을 제거한 고유 배열 u를 지역변수에 담은 뒤 u의 합계와 u의 길이를 더한 값',
        '중복 제거 배열을 변수로 재사용하여 고유 원소 합과 고유 원소 개수를 합산한 정수',
        '배열 중복 제거 결과 u에 대해 sum(u) + len(u)를 계산해 반환하는 함수',
        '고유 숫자 배열을 한 번만 만들어 합계와 원소 수를 더한 값'
    ]),
    ('let_str_len_quad', ['SIG_STR_TO_INT', 'LET_INT', 'STR_LEN', 'ARG0', 'ADD', 'MUL', 'VAR0', 'VAR0', 'VAR0'], [
        '문자열 길이를 지역변수 k에 담아 k^2 + k를 계산한 값',
        '텍스트 글자 수 k를 구한 뒤 k 곱하기 k 더하기 k를 반환하는 함수',
        '입력 문자열의 길이 k를 재사용해 제곱과 자기 자신의 합을 구한 정수',
        '글자 길이 변수를 이용해 길이 제곱 플러스 길이를 돌려주는 함수'
    ]),
    ('fold_horner_poly', ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'ADD', 'MUL', 'VAR0', 'ARG1', 'VAR1'], [
        '계수 배열과 정수 x가 주어질 때 호너(Horner) 법칙(acc * x + c)으로 다항식 값을 누산한 결과',
        '정수 배열을 최고차항 계수부터 순회하며 acc * x + 원소로 계산한 다항식 평가값',
        '배열 계수들과 변수 x에 대해 호너 점화식으로 누적 계산한 다항식 결과',
        '초깃값 0에서 시작해 매 원소마다 이전 누산값에 x를 곱하고 현재 계수를 더한 값'
    ]),
    ('fold_kadane_nonneg', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'MAX2', 'ADD', 'VAR0', 'VAR1', 'C_0'], [
        '정수 배열을 순회하며 누적합이 음수가 되면 0으로 리셋하는 카데인 비음수 접미 최대합',
        '초깃값 0에서 원소를 더하되 0보다 작아지면 0으로 초기화하며 끝까지 누산한 값',
        '매 단계 max(누산값 + 현재원소, 0) 점화식으로 배열 끝까지 계산한 상태값',
        '배열을 왼쪽부터 접어가며 음수 구간합을 0으로 잘라낸 최종 누산값'
    ]),
    ('fold_count_gt_k', ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', 'GT_INT', 'VAR1', 'ARG1', 'INC', 'VAR0', 'VAR0'], [
        '정수 배열에서 기준값 k보다 큰 원소의 개수를 폴드 루프로 세어 반환한 값',
        '배열을 순회하며 두 번째 인자 k 초과인 숫자가 나올 때마다 카운트를 1씩 늘린 개수',
        '입력 배열 원소 중 정수 k보다 엄격히 큰 요소가 몇 개인지 누산한 값',
        '기준 정수 k보다 큰 배열 원소 수를 반복 누산으로 구한 결과'
    ]),
    ('fold_sum_gt_k', ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', 'GT_INT', 'VAR1', 'ARG1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], [
        '정수 배열에서 기준 정수 k보다 큰 원소들만 골라 모두 더한 합계',
        '배열을 순회하며 두 번째 인자 k 초과인 숫자만 누적 합산한 값',
        '리스트 원소 가운데 k보다 큰 값들의 총합을 폴드 루프로 구한 결과',
        '정수 k보다 큰 요소들만 선택해 더한 조건부 배열 합'
    ]),
    ('fold_max_abs_elem', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'MAX2', 'VAR0', 'ABS', 'VAR1'], [
        '정수 배열 원소들의 절댓값 가운데 가장 큰 최대 절댓값(빈 배열이면 0)',
        '배열을 순회하며 각 숫자의 절댓값 최댓값을 0부터 누적 갱신한 값',
        '음수 부호를 뗀 원소 크기 중 최댓값을 폴드로 구한 정수(빈 배열은 0)',
        '정수 리스트에서 |x|가 가장 큰 값을 반복 비교로 찾은 결과'
    ]),
    ('loop_divisor_sum', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'EQ_INT', 'MOD', 'ARG0', 'VAR1', 'C_0', 'ADD', 'VAR0', 'VAR1', 'VAR0'], [
        '자연수 n의 모든 양의 약수를 합산한 약수의 합(1부터 n까지 나누어떨어지는 수의 합)',
        '1부터 n까지 반복하며 n을 나누어떨어뜨리는 약수 i들을 모두 더한 값',
        '양의 정수 n에 대해 n % i == 0인 모든 약수의 총합',
        '정수 n의 약수 전체 합계를 범위 루프로 계산한 결과'
    ]),
    ('loop_divisor_count', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'EQ_INT', 'MOD', 'ARG0', 'VAR1', 'C_0', 'INC', 'VAR0', 'VAR0'], [
        '자연수 n의 양의 약수가 총 몇 개인지 세어 반환한 약수의 개수',
        '1부터 n까지 순회하며 n이 i로 나누어떨어지는 횟수를 센 약수 개수',
        '양의 정수 n의 모든 약수 개수를 범위 루프로 구한 값',
        'n % i == 0을 만족하는 1..n 사이 자연수 i의 개수'
    ]),
    ('loop_sum_squares', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'ADD', 'VAR0', 'MUL', 'VAR1', 'VAR1'], [
        '1부터 자연수 n까지 각 수의 제곱을 모두 더한 제곱합(1^2 + 2^2 + ... + n^2)',
        '1 이상 n 이하 모든 정수의 제곱을 누적 합산한 값',
        '범위 루프로 1부터 n까지 i*i를 차례로 더한 거듭제곱 합계',
        '자연수 n까지의 제곱수 총합을 구한 결과'
    ]),
    ('loop_sum_odds', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'IS_ODD', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], [
        '1부터 자연수 n까지의 수 가운데 홀수만 골라 모두 더한 합계',
        '1 이상 n 이하 범위에서 홀수인 i들만 누적 합산한 값',
        '자연수 n 이하의 모든 양의 홀수 총합을 루프로 계산한 정수',
        '1부터 n까지 순회하며 홀수만 더한 조건부 범위 합'
    ]),
    ('scan_prefix_sum', ['SIG_ARR_TO_ARR', 'SCAN_ARR', 'ARG0', 'C_0', 'ADD', 'VAR0', 'VAR1'], [
        '정수 배열의 왼쪽부터 각 위치까지의 누적합(접두합, prefix sum)을 차례로 담은 배열',
        '배열을 스캔하며 처음부터 현재 원소까지 더한 부분합 리스트',
        '초깃값 0에서 원소를 하나씩 더해 매 단계 누산값을 기록한 접두합 배열',
        '입력 배열의 누적 합계 수열을 반환하는 스캔 함수'
    ]),
    ('scan_prefix_abs_sum', ['SIG_ARR_TO_ARR', 'SCAN_ARR', 'ARG0', 'C_0', 'ADD', 'VAR0', 'ABS', 'VAR1'], [
        '정수 배열 원소들의 절댓값을 왼쪽부터 차례로 누적해 기록한 절댓값 접두합 배열',
        '각 원소의 절댓값 |x|를 누적 합산하며 매 위치 합계를 담은 스캔 배열',
        '배열의 부호를 제거한 크기들을 앞에서부터 누적한 부분합 리스트',
        '매 단계 이전 누산값에 현재 원소 절댓값을 더한 누적 배열'
    ]),
    ('if_int_safe_arr_max', ['SIG_ARR_TO_INT', 'IF_INT', 'EQ_INT', 'ARR_LEN', 'ARG0', 'C_0', 'C_0', 'ARR_MAX', 'ARG0'], [
        '정수 배열이 비어 있으면 0을 반환하고, 원소가 있으면 최댓값을 반환하는 안전 최댓값 함수',
        '빈 배열 경계 조건에서는 0을 돌려주고 아닐 때는 배열 최댓값을 구하는 함수',
        '배열 길이가 0이면 0, 그렇지 않으면 가장 큰 원소를 반환하는 방어형 최댓값',
        '빈 리스트일 때 null 대신 0을 반환하는 정수 배열 최댓값 함수'
    ]),
    ('if_arr_nonempty_or_zero', ['SIG_ARR_TO_ARR', 'IF_ARR', 'EQ_INT', 'ARR_LEN', 'ARG0', 'C_0', 'C_EMPTY_ARR', 'ARR_SORT_ASC', 'ARR_UNIQ', 'ARG0'], [
        '배열이 비어 있으면 빈 배열을 그대로 반환하고, 아니면 중복 제거 후 오름차순 정렬한 배열',
        '길이가 0인 빈 배열이면 []를 돌려주고 원소가 있으면 고유 원소를 오름차순 정렬한 리스트',
        '빈 배열 방어 분기 후 중복 없는 오름차순 배열을 반환하는 함수',
        '입력 배열이 비었을 때 빈 배열, 아닐 때 중복 제거 오름차순 정렬 결과를 주는 함수'
    ]),
    ('if_str_empty_fallback', ['SIG_STR2_TO_STR', 'IF_STR', 'EQ_INT', 'STR_LEN', 'ARG0', 'C_0', 'ARG1', 'ARG0'], [
        '첫 번째 문자열이 빈 문자열이면 두 번째 기본값 문자열을 반환하고 아니면 첫 문자열을 그대로 반환',
        '문자열 a의 길이가 0일 때 대체 문자열 b를 돌려주고 비어 있지 않으면 a를 반환하는 함수',
        '빈 문자열 여부를 검사해 비었으면 두 번째 인자, 아니면 첫 번째 인자를 선택하는 문자열 분기',
        '입력 텍스트가 비어 있을 때 폴백(fallback) 문자열로 대체해 주는 함수'
    ]),
]

# 8 Unlabeled Stage-4 Self-Play Challenges (trained via execution verification + CEGIS!)
STAGE4_SELFPLAY_CHALLENGES = [
    {
        'id': 'sp4_safe_arr_min_zero',
        'prompts': [
            '정수 배열이 비어 있으면 0을 반환하고, 아니면 배열의 최솟값을 반환하는 함수를 만들어줘',
            '빈 배열일 때는 0을 돌려주고 원소가 있으면 가장 작은 숫자를 반환해줘'
        ],
        'probe_inputs': [[[]], [[4, 2, 9]], [[-5, 3, -1]], [[7]], [[10, 8]], [[0, 5]]],
        'reference_tokens': ['SIG_ARR_TO_INT', 'IF_INT', 'EQ_INT', 'ARR_LEN', 'ARG0', 'C_0', 'C_0', 'ARR_MIN', 'ARG0']
    },
    {
        'id': 'sp4_fold_sum_lt_k',
        'prompts': [
            '정수 배열에서 두 번째 인자 k보다 작은 원소들만 골라 모두 더한 합계를 구해줘',
            '배열 원소 중 기준값 k 미만인 숫자들만 누적 합산해 반환해줘'
        ],
        'probe_inputs': [[[1, 5, 8, 2], 4], [[10, 3, 7], 5], [[], 3], [[-4, 2, 6], 0], [[5, 6], 2], [[1, 2, 3], 10]],
        'reference_tokens': ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', 'LT_INT', 'VAR1', 'ARG1', 'ADD', 'VAR0', 'VAR1', 'VAR0']
    },
    {
        'id': 'sp4_loop_sum_evens',
        'prompts': [
            '1부터 자연수 n까지의 수 가운데 짝수만 골라 모두 더한 합계를 구해줘',
            '1 이상 n 이하 범위에서 짝수인 자연수들의 총합을 반환해줘'
        ],
        'probe_inputs': [[1], [4], [6], [7], [10], [0]],
        'reference_tokens': ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'IS_EVEN', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'VAR0']
    },
    {
        'id': 'sp4_scan_prefix_prod',
        'prompts': [
            '정수 배열의 왼쪽부터 현재 원소까지의 누적곱(prefix product)을 차례로 기록한 배열을 구해줘',
            '초깃값 1에서 시작해 배열 원소를 차례로 곱하며 매 위치 누적곱을 담은 배열을 돌려줘'
        ],
        'probe_inputs': [[[2, 3, 4]], [[-1, 5, 2]], [[3, 0, 7]], [[]], [[4]], [[1, -2, -3]]],
        'reference_tokens': ['SIG_ARR_TO_ARR', 'SCAN_ARR', 'ARG0', 'C_1', 'MUL', 'VAR0', 'VAR1']
    },
    {
        'id': 'sp4_let_arr_span_sq',
        'prompts': [
            '비어 있지 않은 정수 배열의 범위(최댓값 - 최솟값)를 변수 d에 담아 d의 제곱을 구해줘',
            '배열 최댓값과 최솟값 차이(span)를 구해 그 값을 제곱한 정수를 반환해줘'
        ],
        'probe_inputs': [[[1, 5, 3]], [[-2, 4]], [[7, 7, 7]], [[10, 2, 8]], [[0, 6]], [[-5, -1]]],
        'reference_tokens': ['SIG_ARR_TO_INT', 'LET_INT', 'ARR_SPAN', 'ARG0', 'MUL', 'VAR0', 'VAR0']
    },
    {
        'id': 'sp4_concat_trim_both',
        'prompts': [
            '두 문자열 각각의 앞뒤 공백을 제거한 뒤 순서대로 빈칸 없이 이어 붙인 문자열을 구해줘',
            '문자열 a와 b를 각각 trim 한 다음 하나로 연결해 반환해줘'
        ],
        'probe_inputs': [['  hi ', ' there '], ['foo', 'bar'], ['  a', 'b  '], ['', ' test '], ['x ', '']],
        'reference_tokens': ['SIG_STR2_TO_STR', 'STR_CONCAT', 'STR_TRIM', 'ARG0', 'STR_TRIM', 'ARG1']
    },
    {
        'id': 'sp4_if_arr_longer_pick',
        'prompts': [
            '두 정수 배열 중 길이가 더 긴 배열을 반환하고, 길이가 같으면 두 번째 배열을 반환해줘',
            '배열 a의 원소 개수가 배열 b보다 많으면 a를, 아니면 b를 돌려주는 함수'
        ],
        'probe_inputs': [[[1, 2, 3], [4]], [[5], [6, 7]], [[1, 2], [8, 9]], [[], [1]], [[3, 4], []]],
        'reference_tokens': ['SIG_ARR2_TO_ARR', 'IF_ARR', 'GT_INT', 'ARR_LEN', 'ARG0', 'ARR_LEN', 'ARG1', 'ARG0', 'ARG1']
    },
    {
        'id': 'sp4_loop_sum_cubes',
        'prompts': [
            '1부터 자연수 n까지 각 정수의 세제곱을 모두 더한 세제곱합(1^3 + ... + n^3)을 구해줘',
            '1 이상 n 이하 자연수들의 세제곱 총합을 범위 루프로 계산해 반환해줘'
        ],
        'probe_inputs': [[0], [1], [2], [3], [4], [5]],
        'reference_tokens': ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'ADD', 'VAR0', 'CUBE', 'VAR1']
    },
]

# Frozen 30-Case Stage-4 Scoped Loop / LET / Boundary Benchmark (`omega-benchmark-v4-loops.json`)
# Part A: 15 Seen-Pattern Stage-4 Loop/LET Tasks (unseen natural Korean prompt formulations!)
TIER5A_SEEN_LOOPS_BENCH = [
    ('loop5a_01', ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'ADD', 'MUL', 'VAR0', 'ARG1', 'VAR1'],
     '다항식 계수 배열과 평가 지점 x가 주어지면 호너 법칙으로 다항식 값을 계산해줘',
     [[[2, 3, 5], 10], [[1, -2, 1], 3], [[4, 0, -1], 2], [[7], 5], [[], 3], [[1, 1, 1], 2]]),
    ('loop5a_02', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'EQ_INT', 'MOD', 'ARG0', 'VAR1', 'C_0', 'ADD', 'VAR0', 'VAR1', 'VAR0'],
     '양의 정수 n의 모든 약수를 찾아 합산한 약수 총합을 구해줘',
     [[1], [6], [12], [7], [15], [20]]),
    ('loop5a_03', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'EQ_INT', 'MOD', 'ARG0', 'VAR1', 'C_0', 'INC', 'VAR0', 'VAR0'],
     '자연수 n이 몇 개의 양의 약수를 가지는지 약수의 개수를 구해줘',
     [[1], [6], [12], [7], [16], [18]]),
    ('loop5a_04', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'ADD', 'VAR0', 'MUL', 'VAR1', 'VAR1'],
     '1부터 n까지 자연수 각각의 제곱을 모두 더한 제곱합을 반환해줘',
     [[0], [1], [3], [4], [5], [6]]),
    ('loop5a_05', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'IS_ODD', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'VAR0'],
     '1부터 n 이하 자연수 중에서 홀수만 모두 더한 값을 계산해줘',
     [[1], [4], [5], [7], [8], [10]]),
    ('loop5a_06', ['SIG_ARR_TO_ARR', 'SCAN_ARR', 'ARG0', 'C_0', 'ADD', 'VAR0', 'VAR1'],
     '정수 리스트를 앞에서부터 누적 합산한 접두합(prefix sum) 배열을 만들어줘',
     [[[1, 2, 3, 4]], [[3, -1, 5]], [[]], [[10]], [[-2, -3, 6]], [[0, 4, 2]]]),
    ('loop5a_07', ['SIG_ARR_TO_ARR', 'SCAN_ARR', 'ARG0', 'C_0', 'ADD', 'VAR0', 'ABS', 'VAR1'],
     '배열 각 숫자의 절댓값을 왼쪽부터 차례로 더한 누적 절댓값 합 배열을 돌려줘',
     [[[-2, 3, -4]], [[1, 0, -5]], [[]], [[7]], [[-1, -2, -3]], [[4, -2]]]),
    ('loop5a_08', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'MAX2', 'ADD', 'VAR0', 'VAR1', 'C_0'],
     '배열을 순회하며 합이 음수로 내려가면 0으로 초기화하는 비음수 카데인 최종 누산값을 구해줘',
     [[[-2, 3, -1, 4]], [[-5, -2]], [[2, -4, 5]], [[]], [[3, 1, -6, 2]], [[1, 2, 3]]]),
    ('loop5a_09', ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', 'GT_INT', 'VAR1', 'ARG1', 'INC', 'VAR0', 'VAR0'],
     '배열 안에서 두 번째 인자 k보다 큰 숫자가 몇 개 들어 있는지 세어줘',
     [[[1, 5, 8, 3], 4], [[2, 2, 2], 2], [[], 0], [[-3, 0, 4], -1], [[10, 20, 5], 8], [[7], 3]]),
    ('loop5a_10', ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', 'GT_INT', 'VAR1', 'ARG1', 'ADD', 'VAR0', 'VAR1', 'VAR0'],
     '정수 배열에서 기준값 k 초과인 원소들만 골라 합산한 결과를 돌려줘',
     [[[1, 5, 8, 2], 4], [[10, 3, 7], 5], [[], 2], [[-1, 4, 6], 4], [[3, 9, 2], 1], [[5, 5], 5]]),
    ('loop5a_11', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'MAX2', 'VAR0', 'ABS', 'VAR1'],
     '정수 배열 원소들의 절댓값 중 최댓값을 구해줘(빈 배열이면 0)',
     [[[-9, 3, 5]], [[]], [[2, 4, 1]], [[-7]], [[0, -3, 3]], [[8, -12, 4]]]),
    ('loop5a_12', ['SIG_INT_TO_INT', 'LET_INT', 'DIGIT_SUM', 'ARG0', 'ADD', 'MUL', 'VAR0', 'VAR0', 'VAR0'],
     '입력 정수의 자릿수 합을 변수 s로 두고 s^2 + s를 계산해 반환해줘',
     [[12], [23], [0], [9], [105], [-34]]),
    ('loop5a_13', ['SIG_ARR_TO_INT', 'LET_INT', 'ARR_SUM', 'ARG0', 'MUL', 'VAR0', 'VAR0'],
     '정수 배열 원소 전체 합을 구해 그 합계의 제곱값을 돌려줘',
     [[[1, 2, 3]], [[-2, 5]], [[]], [[4]], [[2, -2, 3]], [[1, 1, 1, 1]]]),
    ('loop5a_14', ['SIG_ARR_TO_INT', 'IF_INT', 'EQ_INT', 'ARR_LEN', 'ARG0', 'C_0', 'C_0', 'ARR_MAX', 'ARG0'],
     '배열이 비어 있으면 0을 돌려주고 원소가 있으면 최댓값을 반환해줘',
     [[[]], [[3, 8, 2]], [[-5, -1]], [[0]], [[7, 4]], [[-10, 2, 6]]]),
    ('loop5a_15', ['SIG_STR2_TO_STR', 'IF_STR', 'EQ_INT', 'STR_LEN', 'ARG0', 'C_0', 'ARG1', 'ARG0'],
     '첫 문자열이 비어 있을 때만 두 번째 대체 문자열을 반환하고 아니면 첫 문자열을 돌려줘',
     [['', 'default'], ['jarvis', 'fallback'], ['', 'ok'], ['a', 'b'], ['hello', 'world']]),
]

# Part B: 15 Strictly Held-Out Novel Loop / LET / Conditional Benchmark Tasks (0% AST overlap with ALL training!)
TIER5B_NOVEL_LOOPS_BENCH = [
    ('loop5b_01', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'ADD', 'MUL', 'VAR0', 'C_2', 'VAR1'],
     '이진 자릿수 배열을 왼쪽부터 순회하며 acc * 2 + 원소 점화식으로 십진 정수를 계산해줘',
     [[[1, 0, 1, 1]], [[1, 1, 0]], [[0]], [[]], [[1, 0, 0, 0]], [[1, 1, 1]]]),
    ('loop5b_02', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'ADD', 'MUL', 'VAR0', 'C_10', 'VAR1'],
     '십진 숫자 배열을 앞에서부터 acc * 10 + d로 이어 붙여 하나의 정수로 변환해줘',
     [[[2, 0, 2, 6]], [[4, 2]], [[7]], [[]], [[1, 3, 5]], [[9, 0, 1]]]),
    ('loop5b_03', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'SUB', 'VAR1', 'VAR0'],
     '배열을 왼쪽부터 순회하며 매 단계 (현재 원소 - 이전 누산값) 점화식을 계산해줘',
     [[[3, 7, 2]], [[10, 4]], [[5]], [[]], [[1, 2, 3, 4]], [[-2, 6]]]),
    ('loop5b_04', ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', 'EQ_INT', 'VAR1', 'ARG1', 'INC', 'VAR0', 'VAR0'],
     '정수 배열 안에서 목표값 k와 정확히 같은 숫자가 몇 번 등장하는지 빈도수를 구해줘',
     [[[1, 3, 2, 3, 3], 3], [[4, 5, 6], 1], [[], 0], [[0, 0, 1], 0], [[-2, 5, -2], -2], [[7], 7]]),
    ('loop5b_05', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'ADD', 'VAR0', 'DIGIT_SUM', 'VAR1'],
     '1부터 자연수 n까지 모든 수 각각의 자릿수 합을 전부 더한 누적 자릿수 총합을 구해줘',
     [[1], [5], [10], [12], [15], [20]]),
    ('loop5b_06', ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'ADD', 'VAR0', 'INT_POPCOUNT', 'VAR1'],
     '1부터 자연수 n까지 모든 정수의 이진수 1비트 개수(팝카운트) 총합을 구해줘',
     [[0], [1], [3], [4], [6], [8]]),
    ('loop5b_07', ['SIG_INT2_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'IF_INT', 'EQ_INT', 'MOD', 'VAR1', 'ARG1', 'C_0', 'ADD', 'VAR0', 'VAR1', 'VAR0'],
     '1부터 n까지의 자연수 중 k로 나누어떨어지는 k의 배수들만 모두 더한 합계를 구해줘',
     [[10, 3], [12, 4], [7, 5], [15, 5], [6, 2], [9, 10]]),
    ('loop5b_08', ['SIG_ARR_TO_ARR', 'SCAN_ARR', 'ARG0', 'C_0', 'MAX2', 'ADD', 'VAR0', 'VAR1', 'C_0'],
     '정수 배열을 순회하며 매 위치에서의 비음수 카데인 부분합(음수면 0)을 차례로 기록한 배열을 구해줘',
     [[[-2, 3, -1, 4]], [[-3, -1, 2]], [[2, -5, 3]], [[]], [[1, 2, -1]], [[-4]]]),
    ('loop5b_09', ['SIG_ARR_TO_INT', 'LET_INT', 'ARR_LEN', 'ARG0', 'DIV_FLOOR', 'MUL', 'VAR0', 'DEC', 'VAR0', 'C_2'],
     '배열의 원소 개수 k에 대해 서로 다른 두 인덱스를 고르는 쌍의 수 k*(k-1)/2를 구해줘',
     [[[10, 20, 30, 40]], [[5]], [[]], [[1, 2]], [[7, 8, 9]], [[1, 2, 3, 4, 5]]]),
    ('loop5b_10', ['SIG_INT_TO_INT', 'LET_INT', 'INT_POPCOUNT', 'ARG0', 'MUL', 'VAR0', 'VAR0'],
     '음이 아닌 정수 n의 이진수 1비트 개수(팝카운트)를 구해 그 제곱값을 반환해줘',
     [[0], [3], [7], [8], [15], [5]]),
    ('loop5b_11', ['SIG_ARR_TO_INT', 'IF_INT', 'EQ_INT', 'ARR_LEN', 'ARG0', 'C_0', 'C_NEG1', 'ARR_MODE', 'ARG0'],
     '정수 배열이 비어 있으면 -1을 반환하고, 원소가 있으면 가장 자주 등장하는 최빈값을 반환해줘',
     [[[]], [[9, 2, 9, 5]], [[-4, 1, -4]], [[0, 3, 3]], [[7]], [[12, 8, 8]]]),
    ('loop5b_12', ['SIG_ARR_TO_ARR', 'IF_ARR', 'EQ_INT', 'ARR_LEN', 'ARG0', 'C_0', 'C_EMPTY_ARR', 'ARR_REV', 'ARG0'],
     '배열이 비어 있으면 빈 배열을, 원소가 있으면 순서를 거꾸로 뒤집은 배열을 반환해줘',
     [[[]], [[1, 2, 3]], [[5]], [[-1, 4, 2]], [[9, 0]], [[3, 3, 1]]]),
    ('loop5b_13', ['SIG_STR_TO_STR', 'STR_CONCAT', 'ARG0', 'STR_REV', 'ARG0'],
     '문자열 s 뒤에 s를 거꾸로 뒤집은 문자열을 바로 이어 붙인 거울 대칭 문자열을 만들어줘',
     [['abc'], ['a'], [''], ['12'], ['kor']]),
    ('loop5b_14', ['SIG_STR2_TO_STR', 'IF_STR', 'GT_INT', 'STR_LEN', 'ARG0', 'STR_LEN', 'ARG1', 'ARG0', 'ARG1'],
     '두 문자열 중 글자 길이가 더 긴 문자열을 반환하고, 길이가 같거나 둘째가 길면 두 번째 문자열을 돌려줘',
     [['hello', 'hi'], ['cat', 'tiger'], ['ab', 'cd'], ['', 'x'], ['jarvis', 'ai']]),
    ('loop5b_15', ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'ADD', 'VAR0', 'SQ', 'VAR1'],
     '정수 배열을 초깃값 0부터 폴드하며 각 원소의 제곱을 차례로 누적 합산한 값을 구해줘',
     [[[1, 2, 3]], [[-3, 4]], [[]], [[5]], [[-2, -1, 2]], [[0, 6]]]),
]


def generate_stage4_compositional(heldout_asts, forbidden_prompts, rng):
    """Generates rich Stage-4 compositional tasks for LET_*, FOLD_ARR, LOOP_RANGE, SCAN_ARR, IF_ARR, IF_STR, STR_CONCAT."""
    tasks = []
    seen_asts = set()

    def add_comp(tid, toks, prompts):
        key = tuple(toks)
        if key in heldout_asts or key in seen_asts:
            return
        clean = [p for p in prompts if p not in forbidden_prompts]
        if len(clean) < 2:
            return
        seen_asts.add(key)
        tasks.append({
            'id': tid,
            'tokens': toks,
            'train': clean[:-1],
            'validation': [clean[-1]],
        })

    # 1. LET_INT / LET_ARR_INT / LET_STR_INT local variable binding compositions
    let_int_exprs = [
        ('DIGIT_SUM', '자릿수 합'),
        ('INT_POPCOUNT', '이진수 1비트 개수'),
        ('SUM_1_TO_N', '1부터 n까지의 합'),
        ('ABS', '절댓값'),
        ('INT_REVERSE', '뒤집은 숫자'),
    ]
    let_bodies = [
        (['MUL', 'VAR0', 'VAR0'], '제곱(v * v)'),
        (['ADD', 'MUL', 'VAR0', 'VAR0', 'VAR0'], '제곱 더하기 자기 자신(v^2 + v)'),
        (['SUB', 'MUL', 'VAR0', 'VAR0', 'C_1'], '제곱 빼기 1(v^2 - 1)'),
        (['ADD', 'MUL', 'VAR0', 'C_2', 'C_1'], '두 배 더하기 1(2v + 1)'),
    ]
    for e_tok, e_kr in let_int_exprs:
        for b_toks, b_kr in let_bodies:
            add_comp(f'comp4_let_int_{e_tok.lower()}_{"_".join(b_toks).lower()}',
                     ['SIG_INT_TO_INT', 'LET_INT', e_tok, 'ARG0', *b_toks], [
                f'정수 n의 {e_kr}을 지역변수 v에 저장한 뒤 {b_kr}을 계산해줘',
                f'입력 숫자의 {e_kr} v를 구해 {b_kr} 값을 반환하는 함수',
                f'n의 {e_kr}을 변수로 재사용하여 {b_kr}을 돌려줘',
                f'{e_kr} v에 대한 {b_kr} 계산 함수'
            ])

    let_arr_exprs = [
        ('ARR_SUM', '원소 합계'),
        ('ARR_LEN', '원소 개수'),
        ('ARR_SPAN', '최대·최소 범위(span)'),
    ]
    for e_tok, e_kr in let_arr_exprs:
        for b_toks, b_kr in let_bodies:
            add_comp(f'comp4_let_arr_{e_tok.lower()}_{"_".join(b_toks).lower()}',
                     ['SIG_ARR_TO_INT', 'LET_INT', e_tok, 'ARG0', *b_toks], [
                f'정수 배열의 {e_kr}를 지역변수 v로 두고 {b_kr}을 구해줘',
                f'배열 {e_kr} v를 한 번 계산해 {b_kr} 결과를 반환해줘',
                f'리스트의 {e_kr} 변수를 재사용해 {b_kr}을 돌려주는 함수',
                f'배열 {e_kr} v에 대해 {b_kr}을 구하는 함수'
            ])

    let_arr_bind_exprs = [
        (['ARR_FILTER', 'PRED_EVEN', 'ARG0'], '짝수만 추린 배열'),
        (['ARR_FILTER', 'PRED_POS', 'ARG0'], '양수만 추린 배열'),
        (['ARR_UNIQ', 'ARG0'], '중복 제거 고유 배열'),
    ]
    for bind_toks, bind_kr in let_arr_bind_exprs:
        add_comp(f'comp4_let_int_arr_{"_".join(bind_toks).lower()}',
                 ['SIG_ARR_TO_INT', 'LET_INT_ARR', *bind_toks, 'ADD', 'ARR_SUM', 'VAR0', 'ARR_LEN', 'VAR0'], [
            f'정수 배열에서 {bind_kr} u를 지역변수에 담은 뒤 u의 원소 합과 u의 길이를 더한 값을 구해줘',
            f'{bind_kr}을 변수로 재사용하여 합계 더하기 개수를 반환하는 함수',
            f'배열의 {bind_kr} u에 대해 sum(u) + len(u)를 계산해 돌려줘',
            f'{bind_kr} 변수의 합과 길이 합산 함수'
        ])

    # 2. FOLD_ARR accumulator families
    fold_unaries = [
        (['ABS', 'VAR1'], '절댓값'),
        (['DBL', 'VAR1'], '두 배 값'),
        (['CUBE', 'VAR1'], '세제곱'),
        (['DIGIT_SUM', 'VAR1'], '자릿수 합'),
    ]
    for u_toks, u_kr in fold_unaries:
        add_comp(f'comp4_fold_add_{"_".join(u_toks).lower()}',
                 ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'ADD', 'VAR0', *u_toks], [
            f'정수 배열을 순회하며 각 원소의 {u_kr}을 차례로 누적 합산한 값을 구해줘',
            f'초깃값 0부터 폴드 루프로 배열 숫자들의 {u_kr} 총합을 반환해줘',
            f'배열 각 요소의 {u_kr}을 모두 더한 누산 결과를 돌려줘',
            f'리스트 원소별 {u_kr} 누적합 함수'
        ])
        add_comp(f'comp4_fold_max_{"_".join(u_toks).lower()}',
                 ['SIG_ARR_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'MAX2', 'VAR0', *u_toks], [
            f'정수 배열 원소들의 {u_kr} 가운데 0 이상 최댓값을 폴드로 구해줘(빈 배열이면 0)',
            f'초깃값 0과 각 원소의 {u_kr}을 비교하며 최대치를 누산해 반환해줘',
            f'배열을 순회하며 {u_kr}의 최댓값을 구하는 함수(빈 배열은 0)',
            f'원소별 {u_kr} 최대 누산 함수'
        ])

    fold_cmp_ops = [
        ('GT_INT', '보다 큰'),
        ('LT_INT', '보다 작은'),
        ('GTE_INT', '이상인'),
        ('LTE_INT', '이하인'),
    ]
    for cmp_tok, cmp_kr in fold_cmp_ops:
        add_comp(f'comp4_fold_cnt_{cmp_tok.lower()}',
                 ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', cmp_tok, 'VAR1', 'ARG1', 'INC', 'VAR0', 'VAR0'], [
            f'정수 배열에서 기준 정수 k {cmp_kr} 원소의 개수를 세어 반환해줘',
            f'배열을 순회하며 두 번째 인자 k {cmp_kr} 숫자가 몇 개인지 카운트해줘',
            f'리스트 원소 중 k {cmp_kr} 요소 수를 폴드로 구해 돌려줘',
            f'배열 내 k {cmp_kr} 값 개수 함수'
        ])
        add_comp(f'comp4_fold_sum_{cmp_tok.lower()}',
                 ['SIG_ARR_INT_TO_INT', 'FOLD_ARR', 'ARG0', 'C_0', 'IF_INT', cmp_tok, 'VAR1', 'ARG1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], [
            f'정수 배열에서 기준 정수 k {cmp_kr} 원소들만 골라 모두 더한 합계를 구해줘',
            f'배열을 순회하며 k {cmp_kr} 숫자만 누적 합산해 반환해줘',
            f'리스트에서 두 번째 인자 k {cmp_kr} 값들의 총합을 돌려줘',
            f'배열 내 k {cmp_kr} 원소 조건부 합산 함수'
        ])

    # 3. LOOP_RANGE 1..n families
    loop_terms = [
        (['MUL', 'VAR1', 'VAR1'], '제곱(i^2)'),
        (['CUBE', 'VAR1'], '세제곱(i^3)'),
        (['DBL', 'VAR1'], '두 배(2i)'),
        (['SUM_1_TO_N', 'VAR1'], '삼각수(1..i 합)'),
    ]
    for t_toks, t_kr in loop_terms:
        add_comp(f'comp4_loop_sum_{"_".join(t_toks).lower()}',
                 ['SIG_INT_TO_INT', 'LOOP_RANGE', 'ARG0', 'C_0', 'ADD', 'VAR0', *t_toks], [
            f'1부터 자연수 n까지 각 정수 i의 {t_kr}을 모두 더한 합계를 구해줘',
            f'범위 루프로 1 이상 n 이하 i에 대해 {t_kr}을 누적 합산해 반환해줘',
            f'1부터 n까지 순회하며 {t_kr} 총합을 계산해 돌려줘',
            f'자연수 n까지의 {t_kr} 누적합 함수'
        ])

    # 4. SCAN_ARR prefix families
    scan_steps = [
        ('C_0', ['ADD', 'VAR0', 'VAR1'], '왼쪽부터 누적합(접두합)'),
        ('C_0', ['ADD', 'VAR0', 'ABS', 'VAR1'], '원소 절댓값의 누적합'),
        ('C_0', ['ADD', 'VAR0', 'SQ', 'VAR1'], '원소 제곱의 누적합'),
        ('C_1', ['MUL', 'VAR0', 'VAR1'], '초깃값 1 기준 왼쪽 누적곱'),
        ('C_0', ['MAX2', 'VAR0', 'VAR1'], '0 이상 기준 왼쪽 누적 최댓값'),
    ]
    for init_tok, st_toks, st_kr in scan_steps:
        add_comp(f'comp4_scan_{init_tok.lower()}_{"_".join(st_toks).lower()}',
                 ['SIG_ARR_TO_ARR', 'SCAN_ARR', 'ARG0', init_tok, *st_toks], [
            f'정수 배열의 {st_kr}을 매 인덱스마다 기록한 스캔 배열을 구해줘',
            f'배열을 왼쪽부터 스캔하며 {st_kr} 수열을 만들어 반환해줘',
            f'입력 리스트에 대해 {st_kr} 배열을 돌려주는 함수',
            f'{st_kr} 리스트 생성 함수'
        ])

    # 5. Boundary-Guarded IF_INT / IF_ARR / IF_STR + STR_CONCAT families
    safe_arr_ops = [
        ('ARR_MAX', '최댓값', 'C_0', '0'),
        ('ARR_MIN', '최솟값', 'C_0', '0'),
        ('ARR_SECOND_MAX', '두 번째로 큰 고유값', 'C_0', '0'),
        ('ARR_MAX_SUBARRAY', '연속 부분배열 최대합', 'C_0', '0'),
        ('ARR_SPAN', '최대·최소 차이(span)', 'C_0', '0'),
    ]
    for op_tok, op_kr, def_tok, def_kr in safe_arr_ops:
        add_comp(f'comp4_safe_{op_tok.lower()}_{def_tok.lower()}',
                 ['SIG_ARR_TO_INT', 'IF_INT', 'EQ_INT', 'ARR_LEN', 'ARG0', 'C_0', def_tok, op_tok, 'ARG0'], [
            f'정수 배열이 비어 있으면 {def_kr}을 반환하고, 원소가 있으면 {op_kr}을 반환해줘',
            f'빈 배열일 때 {def_kr}을 돌려주고 아닐 때 배열의 {op_kr}을 구하는 안전 함수',
            f'배열 길이가 0이면 {def_kr}, 그렇지 않으면 {op_kr}을 반환해줘',
            f'빈 리스트 방어({def_kr})가 포함된 배열 {op_kr} 함수'
        ])

    str_transforms = [
        ('STR_UPPER', '대문자로 바꾼'),
        ('STR_LOWER', '소문자로 바꾼'),
        ('STR_TRIM', '앞뒤 공백을 제거한'),
        ('STR_REV', '거꾸로 뒤집은'),
    ]
    for s_tok, s_kr in str_transforms:
        add_comp(f'comp4_strcat_{s_tok.lower()}_both',
                 ['SIG_STR2_TO_STR', 'STR_CONCAT', s_tok, 'ARG0', s_tok, 'ARG1'], [
            f'두 문자열을 각각 {s_kr} 뒤 순서대로 빈칸 없이 이어 붙인 문자열을 구해줘',
            f'문자열 a와 b를 모두 {s_kr} 다음 하나로 연결해 반환해줘',
            f'앞 문자열과 뒤 문자열을 각각 {s_kr} 후 직렬 결합해 돌려줘',
            f'두 텍스트를 {s_kr} 뒤 합치는 함수'
        ])

    return tasks


def main():
    rng = random.Random(20261128)
    v1_bench = json.loads((R / 'training/coding-benchmark-v1.json').read_text())
    v1_fresh = json.loads((R / 'training/transformer-fresh-probes.json').read_text())
    omega_b1 = json.loads((R / 'training/omega-benchmark-v1.json').read_text())
    omega_b2_hard = json.loads((R / 'training/omega-benchmark-v2-hard.json').read_text())

    all_bench_prompts = (
        {c['prompt'] for c in v1_bench['cases']} |
        {c['prompt'] for c in v1_fresh['cases']} |
        {c['prompt'] for c in omega_b1['cases']} |
        {c['prompt'] for c in omega_b2_hard['cases']} |
        {x[2] for x in TIER5A_SEEN_LOOPS_BENCH} |
        {x[2] for x in TIER5B_NOVEL_LOOPS_BENCH}
    )

    # Strictly hold out ALL Self-Play & Novel Benchmark ASTs across v1, v2-hard, AND v4-loops!
    all_selfplay_raw = (
        list(v2_curr.SELFPLAY_CHALLENGES) +
        list(v3_curr.STAGE3_SELFPLAY_CHALLENGES) +
        STAGE4_SELFPLAY_CHALLENGES
    )
    heldout_asts = set()
    for c in omega_b1['cases']:
        if c['tier'] in ('tier2_selfplay', 'tier3_novel'):
            heldout_asts.add(tuple(c['reference_tokens']))
    for c in omega_b2_hard['cases']:
        if c['tier'] == 'tier4b_novel':
            heldout_asts.add(tuple(c['reference_tokens']))
    for c in all_selfplay_raw:
        heldout_asts.add(tuple(c['reference_tokens']))
    for _, toks, _, _ in TIER5B_NOVEL_LOOPS_BENCH:
        heldout_asts.add(tuple(toks))

    all_supervised_specs = (
        list(v2_curr.SUPERVISED_SPECS) +
        list(v3_curr.STAGE3_SUPERVISED_SPECS) +
        STAGE4_SUPERVISED_SPECS
    )
    supervised_tasks = []
    for tid, toks, cores in all_supervised_specs:
        assert tuple(toks) not in heldout_asts, f'Foundation collided with heldout AST: {tid}'
        tr, va = v2_curr.expand_prompts(cores, forbidden=all_bench_prompts)
        supervised_tasks.append({'id': tid, 'tokens': toks, 'train': tr, 'validation': va})

    comp_v3 = v3_curr.generate_compositional_dataset(heldout_asts, all_bench_prompts, rng)
    comp_v4 = generate_stage4_compositional(heldout_asts, all_bench_prompts, rng)

    seen_comp = {tuple(t['tokens']) for t in supervised_tasks}
    comp_tasks = []
    for t in comp_v3 + comp_v4:
        k = tuple(t['tokens'])
        if k in seen_comp or k in heldout_asts:
            continue
        seen_comp.add(k)
        comp_tasks.append(t)

    # Verify EVERY supervised & compositional AST parses cleanly in Node (including lexical scopes & CTX=26!)
    all_check = [{'id': t['id'], 'tokens': t['tokens'], 'inputs': []} for t in (supervised_tasks + comp_tasks)]
    v3_curr.eval_cases_via_node(all_check)

    # Evaluate Self-Play challenges via Node VM (zero reference_tokens stored in unlabeled training challenge!)
    sp_eval_in = [{'id': c['id'], 'tokens': c['reference_tokens'], 'inputs': c['probe_inputs']} for c in all_selfplay_raw]
    sp_eval_out = v3_curr.eval_cases_via_node(sp_eval_in)
    selfplay_challenges = []
    for c, pairs in zip(all_selfplay_raw, sp_eval_out):
        prompts = [p for p in c['prompts'] if p not in all_bench_prompts]
        selfplay_challenges.append({
            'id': c['id'],
            'prompts': prompts,
            'oracle_tests': pairs,
            'audit_only_reference_tokens': c['reference_tokens']
        })

    # Build Frozen 30-case Stage-4 Scoped Loop/LET Benchmark (`omega-benchmark-v4-loops.json`)
    raw_b4 = (
        [('tier5a_seen_loops', *x) for x in TIER5A_SEEN_LOOPS_BENCH] +
        [('tier5b_novel_loops', *x) for x in TIER5B_NOVEL_LOOPS_BENCH]
    )
    b4_eval_in = [{'id': cid, 'tokens': toks, 'inputs': inps} for _, cid, toks, _, inps in raw_b4]
    b4_eval_out = v3_curr.eval_cases_via_node(b4_eval_in)
    b4_cases = []
    for (tier, cid, toks, prompt, _), pairs in zip(raw_b4, b4_eval_out):
        split_k = min(4, max(3, len(pairs) - 2))
        b4_cases.append({
            'id': cid,
            'tier': tier,
            'prompt': prompt,
            'reference_tokens': toks,
            'examples': pairs[:split_k],
            'oracle_tests': pairs
        })

    # Final Ironclad Zero-Leakage Audit
    all_pretrain_asts = {tuple(t['tokens']) for t in (supervised_tasks + comp_tasks)}
    for c in omega_b1['cases']:
        if c['tier'] in ('tier2_selfplay', 'tier3_novel'):
            assert tuple(c['reference_tokens']) not in all_pretrain_asts, f'Leak in omega_b1 {c["id"]}'
    for c in omega_b2_hard['cases']:
        if c['tier'] == 'tier4b_novel':
            assert tuple(c['reference_tokens']) not in all_pretrain_asts, f'Leak in omega_b2 {c["id"]}'
    for c in b4_cases:
        if c['tier'] == 'tier5b_novel_loops':
            assert tuple(c['reference_tokens']) not in all_pretrain_asts, f'Leak in omega_b4 {c["id"]}'

    all_train_prompts = {p for t in (supervised_tasks + comp_tasks) for p in (t['train'] + t['validation'])}
    assert not (all_train_prompts & all_bench_prompts), 'Prompt leakage detected!'

    curriculum_out = {
        'schema': 4,
        'generator': 'tools/build_omega_v4_curriculum.py',
        'supervised_tasks': supervised_tasks,
        'compositional_tasks': comp_tasks,
        'selfplay_challenges': selfplay_challenges,
    }
    bench_loops_out = {
        'schema': 4,
        'description': 'J.A.R.V.I.S Omega v4 Stage-4 Scoped LET + Bounded Loop/Fold/Scan + Boundary Guard Benchmark (15 seen-pattern + 15 strictly unseen novel)',
        'cases': b4_cases
    }

    (R / 'training/omega-v4-curriculum.json').write_text(json.dumps(curriculum_out, ensure_ascii=False, indent=2))
    (R / 'training/omega-benchmark-v4-loops.json').write_text(json.dumps(bench_loops_out, ensure_ascii=False, indent=2))

    sup_p = sum(len(t['train']) + len(t['validation']) for t in supervised_tasks)
    comp_p = sum(len(t['train']) + len(t['validation']) for t in comp_tasks)
    print(f'Saved training/omega-v4-curriculum.json:')
    print(f'  Foundation supervised tasks: {len(supervised_tasks)} ({sup_p} prompts)')
    print(f'  Compositional + Loop/LET tasks: {len(comp_tasks)} ({comp_p} prompts)')
    print(f'  Total pretraining AST tasks: {len(supervised_tasks) + len(comp_tasks)} ({sup_p + comp_p} prompts)')
    print(f'  Self-Play unlabeled challenges: {len(selfplay_challenges)}')
    print(f'Saved training/omega-benchmark-v4-loops.json: {len(b4_cases)} cases (15 tier5a_seen_loops + 15 tier5b_novel_loops)')


if __name__ == '__main__':
    main()
