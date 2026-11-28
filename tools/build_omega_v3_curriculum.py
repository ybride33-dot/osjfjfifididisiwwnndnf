#!/usr/bin/env python3
"""Builds J.A.R.V.I.S Omega v3 Compositional Curriculum & Stage-3/4 Hard Benchmark (omega-benchmark-v2-hard.json).
Strict Scientific Integrity Guarantees:
  1) Preserves frozen `training/omega-benchmark-v1.json` (72 cases) 100% untouched.
  2) Zero prompt overlap across all benchmarks (`coding-benchmark-v1`, `transformer-fresh-probes`, `omega-benchmark-v1`, `omega-benchmark-v2-hard`).
  3) Zero AST-sequence leakage: EVERY AST in `tier2_selfplay`, `tier3_novel`, `sp_v3_challenges`, and `tier4b_novel` is strictly excluded from supervised + compositional pretraining!
"""
import json, pathlib, random, subprocess, sys

R = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'tools'))
import build_omega_curriculum as v2_curr  # Reuse verified v2 specs & synonym expander

STAGE3_SUPERVISED_SPECS = [
    ('int_popcount', ['SIG_INT_TO_INT','INT_POPCOUNT','ARG0'], [
        '음이 아닌 정수의 이진수 1비트 개수(팝카운트)', '숫자를 2진수로 바꿨을 때 켜진 비트(1) 개수',
        '정수 n의 이진 표현에서 1의 개수', '비트열에서 1이 몇 번 나오는지 세어 준 값'
    ]),
    ('int_collatz', ['SIG_INT_TO_INT','INT_COLLATZ','ARG0'], [
        '양의 정수가 콜라츠 규칙으로 1이 될 때까지 걸리는 단계 수', '콜라츠 추측(짝수면 /2, 홀수면 3n+1) 우박수 도달 횟수',
        '정수 n이 1에 도달하는 콜라츠 연산 횟수', '우박수 수열에서 1이 되기까지의 스텝 수'
    ]),
    ('int_reverse', ['SIG_INT_TO_INT','INT_REVERSE','ARG0'], [
        '정수의 부호는 유지하고 십진 자릿수만 거꾸로 뒤집은 정수', '숫자 자릿수를 역순으로 뒤집은 수(부호 보존)',
        '입력 정수의 각 자리 숫자를 반대로 배열한 정수', '십진수 숫자를 뒤집어 만든 정수값'
    ]),
    ('int_next_prime', ['SIG_INT_TO_INT','INT_NEXT_PRIME','ARG0'], [
        '정수 n 이상인 가장 작은 소수(next prime)', '입력값보다 크거나 같은 최소 소수',
        'n 이상 범위에서 처음으로 나타나는 소수', '주어진 수 이상의 첫 소수값'
    ]),
    ('pow_mod_10007', ['SIG_INT2_TO_INT','POW_MOD_10007','ARG0','ARG1'], [
        'a의 b제곱을 10007로 나눈 나머지(모듈러 거듭제곱)', '밑 a와 지수 b의 거듭제곱 mod 10007 결과',
        '빠른 거듭제곱으로 계산한 a^b % 10007 값', '두 정수 a, b에 대해 a의 b승을 10007로 나눈 나머지'
    ]),
    ('arr_dot', ['SIG_ARR2_TO_INT','ARR_DOT','ARG0','ARG1'], [
        '두 정수 배열의 내적(dot product, 같은 위치 원소끼리 곱한 합)', '두 벡터 배열 a와 b의 스칼라 내적값',
        '두 정수 리스트의 대응 원소 곱을 모두 더한 내적', '배열 두 개의 위치별 곱셈 합계(내적)'
    ]),
    ('arr_hamming', ['SIG_ARR2_TO_INT','ARR_HAMMING','ARG0','ARG1'], [
        '두 정수 배열의 해밍 거리(서로 다른 원소 위치 개수와 길이 차)', '두 배열 a, b에서 값이 다른 인덱스 개수(해밍 거리)',
        '두 정수 목록 간 불일치 위치 수(길이 차이 포함)', '배열 두 개를 비교해 서로 다른 자리 개수를 센 값'
    ]),
    ('arr_zip_add', ['SIG_ARR2_TO_ARR','ARR_ZIP_ADD','ARG0','ARG1'], [
        '두 정수 배열의 같은 위치 원소끼리 더한 배열', '두 벡터 배열 a와 b의 원소별 덧셈 배열',
        '두 리스트를 짝지어 위치마다 합산한 새 배열', '대응하는 인덱스 숫자를 서로 더한 결과 배열'
    ]),
    ('arr_intersect', ['SIG_ARR2_TO_ARR','ARR_INTERSECT','ARG0','ARG1'], [
        '두 정수 배열에 공통으로 들어 있는 고유 원소 교집합 배열', '배열 a와 b 모두에 존재하는 중복 없는 교집합',
        '첫 배열 순서대로 두 배열의 공통 숫자만 추린 교집합', '두 정수 목록의 공통 원소 집합 배열'
    ]),
    ('arr_union', ['SIG_ARR2_TO_ARR','ARR_UNION','ARG0','ARG1'], [
        '두 정수 배열을 합쳐 중복을 제거한 합집합 배열', '배열 a와 b의 모든 고유 원소를 모은 합집합',
        '두 정수 목록을 이어 붙이고 중복을 없앤 합집합 리스트', '두 배열에 등장하는 서로 다른 숫자 전체 합집합'
    ]),
    ('arr_diff_set', ['SIG_ARR2_TO_ARR','ARR_DIFF_SET','ARG0','ARG1'], [
        '첫 번째 정수 배열에서 두 번째 배열에 있는 값을 뺀 차집합 배열', '배열 a에는 있고 배열 b에는 없는 고유 원소 차집합',
        '첫 목록 원소 중 두 번째 목록에 포함되지 않은 차집합', 'a 차집합 b(중복 제거) 정수 배열'
    ]),
    ('arr_merge_sorted', ['SIG_ARR2_TO_ARR','ARR_MERGE_SORTED','ARG0','ARG1'], [
        '두 정수 배열을 하나로 합쳐 오름차순 정렬한 병합 배열', '배열 a와 b의 원소를 모두 모아 작은 수부터 정렬한 배열',
        '두 리스트를 합병해 오름차순으로 나열한 결과', '두 정수 목록을 연결 후 오름차순 정렬한 배열'
    ]),
    ('arr_equal', ['SIG_ARR2_TO_BOOL','ARR_EQUAL','ARG0','ARG1'], [
        '두 정수 배열의 길이와 모든 위치 원소가 완전히 같은지 여부', '배열 a와 b가 순서까지 똑같은 동일 배열인지 판별',
        '두 정수 목록이 완전히 일치하는지 불리언으로 반환', '두 리스트의 원소열 상등 여부'
    ]),
    ('arr_is_subset', ['SIG_ARR2_TO_BOOL','ARR_IS_SUBSET','ARG0','ARG1'], [
        '첫 번째 정수 배열의 모든 원소가 두 번째 배열에 포함되는 부분집합인지 여부', '배열 a가 배열 b의 부분집합(subset)인지 판별한 불리언',
        '첫 목록 숫자들이 전부 둘째 목록 안에 들어 있는지 확인', 'a의 모든 요소가 b에 속하는지 여부'
    ]),
    ('arr_sliding_max', ['SIG_ARR_INT_TO_INT','ARR_SLIDING_MAX','ARG0','ARG1'], [
        '정수 배열에서 길이 k인 연속 부분배열(슬라이딩 윈도우) 합의 최댓값', '크기 k 슬라이딩 윈도우 구간 합 가운데 가장 큰 값',
        '연속된 k개 원소 합의 최대치(불가능하면 null)', '배열에서 고정 길이 k 구간의 최대 부분합'
    ]),
    ('arr_inversions', ['SIG_ARR_TO_INT','ARR_INVERSIONS','ARG0'], [
        '정수 배열에서 앞 원소가 뒤 원소보다 큰 역전 쌍(inversion)의 개수', 'i < j 이면서 a[i] > a[j]인 순서 역전 쌍 개수',
        '배열의 정렬 어긋남 정도를 나타내는 인버전 개수', '앞쪽 숫자가 뒤쪽 숫자보다 큰 모든 쌍의 수'
    ]),
    ('arr_run_max', ['SIG_ARR_TO_ARR','ARR_RUN_MAX','ARG0'], [
        '정수 배열의 왼쪽부터 현재 위치까지의 누적 최댓값(running max) 배열', '접두 구간별 최댓값을 차례로 담은 배열',
        '맨 앞부터 각 인덱스까지 가장 큰 값을 기록한 누적 최대 배열', '배열을 순회하며 지금까지의 최대치를 모은 리스트'
    ]),
    ('arr_alt_sum', ['SIG_ARR_TO_INT','ARR_ALT_SUM','ARG0'], [
        '정수 배열 원소를 짝수 인덱스는 더하고 홀수 인덱스는 뺀 교대합', 'a[0] - a[1] + a[2] - a[3] 형태의 부호 교대 합계',
        '더하기와 빼기를 번갈아 적용한 배열 교대합', '첫 원소부터 플러스·마이너스를 교차해 합산한 값'
    ]),
    ('arr_even_first', ['SIG_ARR_TO_ARR','ARR_EVEN_FIRST','ARG0'], [
        '정수 배열에서 짝수 원소를 앞쪽에, 홀수 원소를 뒤쪽에 배치한 배열', '원래 순서를 유지하며 짝수를 먼저 홀수를 나중에 모은 배열',
        '짝수 그룹 뒤에 홀수 그룹이 오도록 안정 분할한 정수 리스트', '배열을 짝수 우선·홀수 후순위로 재배열한 결과'
    ]),
    ('str_rle', ['SIG_STR_TO_STR','STR_RLE','ARG0'], [
        '연속된 같은 문자를 문자+개수 형태로 압축한 런렝스 인코딩(RLE) 문자열', '문자열을 연속 반복 글자 수로 압축한 RLE 결과(예: aaabbc -> a3b2c1)',
        '연속 등장 문자와 반복 횟수를 이어 붙인 런렝스 압축 문자열', '같은 글자 연속 구간을 글자와 개수로 요약한 문자열'
    ]),
    ('str_max_paren_depth', ['SIG_STR_TO_INT','STR_MAX_PAREN_DEPTH','ARG0'], [
        '유효한 괄호 문자열의 최대 중첩 깊이(짝이 안 맞으면 -1)', '소·중·대괄호의 최대 중첩 단계 수(불균형이면 -1)',
        '올바른 괄호열에서 가장 깊게 열린 괄호 깊이', '괄호 짝 검사와 함께 구한 최대 내포 깊이'
    ]),
    ('str_first_uniq_idx', ['SIG_STR_TO_INT','STR_FIRST_UNIQ_IDX','ARG0'], [
        '문자열에서 한 번만 등장하는 첫 고유 문자의 인덱스(없으면 -1)', '중복되지 않는 최초 문자의 0-기준 위치(없으면 -1)',
        '텍스트에서 유일하게 한 번 나온 첫 글자의 인덱스', '반복 없는 첫 번째 문자의 위치 번호'
    ]),
    ('str_lcp', ['SIG_STR2_TO_STR','STR_LCP','ARG0','ARG1'], [
        '두 문자열의 가장 긴 공통 접두사(LCP, longest common prefix)', '앞에서부터 두 문자열이 연속으로 일치하는 최장 공통 앞부분',
        '두 텍스트가 처음부터 똑같이 시작하는 최대 공통 접두 문자열', '문자열 a와 b의 최장 공통 프리픽스'
    ]),
    ('str_is_subseq', ['SIG_STR2_TO_BOOL','STR_IS_SUBSEQ','ARG0','ARG1'], [
        '첫 번째 문자열이 두 번째 문자열의 부분수열(subsequence)인지 여부', '순서를 유지한 채 첫 문자열 글자들이 둘째 문자열에 나타나는지 판별',
        'a가 b의 부분서열인지 불리언으로 확인한 값', '두 번째 문장에서 일부 글자를 지워 첫 문자열을 만들 수 있는지 여부'
    ]),
    ('str_caesar', ['SIG_STR_INT_TO_STR','STR_CAESAR','ARG0','ARG1'], [
        '영문 알파벳을 정수 k칸만큼 밀어 암호화한 시저 암호(Caesar cipher) 문자열', '대소문자를 유지하며 알파벳을 k자리 회전 이동한 카이사르 암호문',
        '문자열 s의 영문자를 k만큼 시프트한 시저 치환 결과', '알파벳 글자를 k칸 순환 이동시킨 암호 문자열'
    ]),
]

# 14 New Stage-3/4 Unlabeled Self-Play Challenges (trained ONLY via execution reward, zero AST labels!)
STAGE3_SELFPLAY_CHALLENGES = [
    {
        'id': 'sp3_intersect_sort_asc',
        'prompts': [
            '두 정수 배열의 공통 교집합 원소를 오름차순으로 정렬한 배열을 반환해줘',
            '배열 a와 b에 모두 들어 있는 숫자를 중복 없이 작은 수부터 정렬해 돌려줘'
        ],
        'probe_inputs': [[[5, 1, 3, 5], [3, 5, 2]], [[1, 2], [3, 4]], [[], [1]], [[9, 4, 7], [7, 9, 1]], [[-1, -5, 2], [2, -5]], [[4, 4], [4]]],
        'reference_tokens': ['SIG_ARR2_TO_ARR','ARR_SORT_ASC','ARR_INTERSECT','ARG0','ARG1']
    },
    {
        'id': 'sp3_union_len',
        'prompts': [
            '두 정수 배열을 합쳤을 때 서로 다른 고유 원소가 총 몇 개인지 합집합 크기를 구해줘',
            '배열 a와 b의 합집합에 들어 있는 원소 개수를 반환해줘'
        ],
        'probe_inputs': [[[1, 2, 3], [2, 3, 4]], [[], []], [[5, 5], [5]], [[-1, 0], [0, 1, 2]], [[7], [8, 9]], [[1, 3], [1, 3]]],
        'reference_tokens': ['SIG_ARR2_TO_INT','ARR_LEN','ARR_UNION','ARG0','ARG1']
    },
    {
        'id': 'sp3_lcp_len',
        'prompts': [
            '두 문자열의 최장 공통 접두사(LCP)의 글자 길이를 구해줘',
            '두 텍스트가 앞에서부터 연속으로 같은 글자 수를 세어 반환해줘'
        ],
        'probe_inputs': [['flower', 'flow'], ['dog', 'racecar'], ['interspecies', 'interstellar'], ['', 'abc'], ['same', 'same'], ['ab', 'a']],
        'reference_tokens': ['SIG_STR2_TO_INT','STR_LEN','STR_LCP','ARG0','ARG1']
    },
    {
        'id': 'sp3_collatz_step_if',
        'prompts': [
            '정수 n이 짝수이면 2로 나눈 몫을, 홀수이면 3배 한 뒤 1을 더한 값을 반환하는 함수',
            '콜라츠 1단계 규칙처럼 짝수면 n/2, 홀수면 3n+1을 계산해 돌려줘'
        ],
        'probe_inputs': [[6], [5], [10], [3], [8], [1], [0], [7]],
        'reference_tokens': ['SIG_INT_TO_INT','IF_INT','IS_EVEN','ARG0','DIV_FLOOR','ARG0','C_2','INC','MUL','ARG0','C_3']
    },
    {
        'id': 'sp3_relu_clamp_zero',
        'prompts': [
            '정수 n이 음수이면 0을 반환하고 아니면 원래 숫자 n을 그대로 반환해줘(ReLU)',
            '입력 정수가 0보다 작으면 0으로 바꾸고 0 이상이면 그대로 돌려주는 함수'
        ],
        'probe_inputs': [[-5], [0], [7], [-1], [12], [-10]],
        'reference_tokens': ['SIG_INT_TO_INT','IF_INT','IS_NEG','ARG0','C_0','ARG0']
    },
    {
        'id': 'sp3_zip_add_max',
        'prompts': [
            '두 정수 배열의 같은 위치 원소끼리 더한 합 배열에서 최댓값을 구해줘',
            '두 배열을 원소별로 덧셈한 결과 중 가장 큰 숫자를 반환해줘'
        ],
        'probe_inputs': [[[1, 5, 2], [4, 2, 6]], [[-3, -1], [-2, -5]], [[10], [5]], [[], [1]], [[3, 3], [4, 1]], [[0, 7, 2], [8, 0, 5]]],
        'reference_tokens': ['SIG_ARR2_TO_INT','ARR_MAX','ARR_ZIP_ADD','ARG0','ARG1']
    },
    {
        'id': 'sp3_rle_len',
        'prompts': [
            '문자열을 런렝스 인코딩(RLE)으로 압축했을 때 결과 문자열의 길이를 구해줘',
            '연속 문자를 글자+개수로 RLE 압축한 뒤 그 글자 수를 반환해줘'
        ],
        'probe_inputs': [['aaabbc'], [''], ['abcd'], ['zzzzzz'], ['aabbaa'], ['x']],
        'reference_tokens': ['SIG_STR_TO_INT','STR_LEN','STR_RLE','ARG0']
    },
    {
        'id': 'sp3_diff_set_sum',
        'prompts': [
            '첫 번째 배열에는 있고 두 번째 배열에는 없는 고유 차집합 원소들의 합계를 구해줘',
            '배열 a 차집합 b의 숫자들을 모두 더한 합을 반환해줘'
        ],
        'probe_inputs': [[[1, 2, 3, 4], [2, 4]], [[5, 5, 6], [1]], [[1, 2], [1, 2, 3]], [[], [1]], [[-3, 4, 7], [4]], [[10, 20], []]],
        'reference_tokens': ['SIG_ARR2_TO_INT','ARR_SUM','ARR_DIFF_SET','ARG0','ARG1']
    },
    {
        'id': 'sp3_reverse_int_diff',
        'prompts': [
            '정수 n과 그 자릿수를 뒤집은 수의 차이 절댓값(|n - reverse(n)|)을 구해줘',
            '원래 숫자와 십진 자릿수를 역순으로 뒤집은 수 사이의 절대 차이를 반환해줘'
        ],
        'probe_inputs': [[123], [121], [40], [-23], [9], [512]],
        'reference_tokens': ['SIG_INT_TO_INT','ABS_DIFF','ARG0','INT_REVERSE','ARG0']
    },
    {
        'id': 'sp3_even_first_take',
        'prompts': [
            '정수 배열을 짝수 먼저·홀수 나중으로 재배치한 뒤 앞에서 k개 원소를 잘라 반환해줘',
            '짝수를 앞쪽으로 모은 배열에서 상위 앞 k개 숫자를 돌려줘'
        ],
        'probe_inputs': [[[1, 2, 3, 4, 6], 3], [[5, 7, 2], 2], [[2, 4], 1], [[], 2], [[9, 8, 7, 6], 2], [[1, 3], 1]],
        'reference_tokens': ['SIG_ARR_INT_TO_ARR','ARR_TAKE','ARR_EVEN_FIRST','ARG0','ARG1']
    },
]

# Frozen Benchmark v2-Hard (40 cases: 20 Tier-4A Stage-3 Algos + 20 Tier-4B Strictly Unseen Multi-Input/Conditional Compositions)
TIER4A_ALGO_BENCH = [
    ('t4a_popcount', ['SIG_INT_TO_INT','INT_POPCOUNT','ARG0'], '정수 n을 이진수로 나타냈을 때 1인 비트의 개수를 세어 반환해줘', [[0], [7], [10], [15], [16], [-1]]),
    ('t4a_collatz', ['SIG_INT_TO_INT','INT_COLLATZ','ARG0'], '양의 정수 n이 콜라츠 규칙을 따라 1이 되기까지 몇 단계 걸리는지 구해줘', [[1], [6], [7], [12], [19], [0]]),
    ('t4a_int_rev', ['SIG_INT_TO_INT','INT_REVERSE','ARG0'], '부호는 그대로 두고 정수의 십진수 자릿수만 반대로 뒤집은 수를 돌려줘', [[123], [-450], [0], [907], [-8], [1200]]),
    ('t4a_next_prime', ['SIG_INT_TO_INT','INT_NEXT_PRIME','ARG0'], '주어진 정수 n 이상인 수 가운데 가장 작은 소수를 찾아 반환해줘', [[1], [2], [8], [14], [29], [-5]]),
    ('t4a_pow_mod', ['SIG_INT2_TO_INT','POW_MOD_10007','ARG0','ARG1'], '정수 a의 b거듭제곱을 10007로 나눈 나머지를 빠르게 계산해 돌려줘', [[2, 10], [3, 7], [5, 0], [10, 5], [7, 13], [2, -1]]),
    ('t4a_dot', ['SIG_ARR2_TO_INT','ARR_DOT','ARG0','ARG1'], '두 정수 배열 a와 b의 같은 인덱스 원소끼리 곱해 모두 더한 내적을 구해줘', [[[1, 2, 3], [4, 5, 6]], [[-1, 3], [2, 4]], [[], [1, 2]], [[5, 0], [7, 9]], [[2, -3, 1], [3, 2, 4]], [[7], [8]]]),
    ('t4a_hamming', ['SIG_ARR2_TO_INT','ARR_HAMMING','ARG0','ARG1'], '두 정수 배열을 비교해 값이 다른 위치 개수(해밍 거리)를 계산해줘', [[[1, 2, 3], [1, 4, 3]], [[1, 2], [1, 2, 3]], [[], []], [[5, 6], [7, 8]], [[0, 1, 0], [0, 1, 0]], [[3], [3, 4, 5]]]),
    ('t4a_intersect', ['SIG_ARR2_TO_ARR','ARR_INTERSECT','ARG0','ARG1'], '두 정수 배열에 모두 등장하는 공통 숫자를 중복 없이 순서대로 추려줘', [[[1, 2, 2, 3], [2, 3, 4]], [[5, 6], [7, 8]], [[], [1]], [[4, 1, 4, 2], [2, 4]], [[-1, 0, 3], [3, -1]], [[9], [9]]]),
    ('t4a_union', ['SIG_ARR2_TO_ARR','ARR_UNION','ARG0','ARG1'], '두 정수 배열의 원소를 합치고 중복을 제거한 합집합 배열을 만들어줘', [[[1, 2], [2, 3]], [[], [4, 4]], [[5, 1], [1, 5, 2]], [[-2, 0], [0, 2]], [[7], []], [[1, 1], [2, 2]]]),
    ('t4a_diff_set', ['SIG_ARR2_TO_ARR','ARR_DIFF_SET','ARG0','ARG1'], '첫 번째 정수 배열 원소 중 두 번째 배열에는 없는 고유 원소만 남겨줘', [[[1, 2, 3, 4], [2, 4]], [[5, 5, 6], [5]], [[1, 2], []], [[], [1, 2]], [[-1, 2, -3], [2]], [[7, 8], [7, 8]]]),
    ('t4a_merge_sorted', ['SIG_ARR2_TO_ARR','ARR_MERGE_SORTED','ARG0','ARG1'], '두 정수 배열을 하나로 합쳐 작은 값부터 오름차순으로 정렬해 반환해줘', [[[3, 1], [4, 2]], [[], [5, 1]], [[-2, 3], [-5, 0]], [[1, 2], [1, 2]], [[9], [3, 7]], [[], []]]),
    ('t4a_subset', ['SIG_ARR2_TO_BOOL','ARR_IS_SUBSET','ARG0','ARG1'], '첫 번째 배열의 모든 숫자가 두 번째 배열에 들어 있는지 부분집합 여부를 알려줘', [[[1, 3], [1, 2, 3, 4]], [[1, 5], [1, 2, 3]], [[], [1, 2]], [[2, 2], [2]], [[-1, 0], [0, 1]], [[4], [4]]]),
    ('t4a_sliding_max', ['SIG_ARR_INT_TO_INT','ARR_SLIDING_MAX','ARG0','ARG1'], '배열에서 연속된 k개 원소의 구간 합 중 가장 큰 값을 구해줘', [[[1, 4, 2, 10, 2, 3], 3], [[-2, 5, -1, 4], 2], [[3, 1], 3], [[7, -2, 5], 1], [[2, 2, 2], 2], [[5], 0]]),
    ('t4a_inversions', ['SIG_ARR_TO_INT','ARR_INVERSIONS','ARG0'], '배열에서 앞 숫자가 뒤 숫자보다 큰 역전 쌍(inversion)이 몇 개인지 세어줘', [[[2, 4, 1, 3, 5]], [[1, 2, 3]], [[3, 2, 1]], [[]], [[5, 1, 5, 2]], [[-1, -3, 0]]]),
    ('t4a_run_max', ['SIG_ARR_TO_ARR','ARR_RUN_MAX','ARG0'], '배열 맨 앞부터 각 위치까지의 누적 최댓값을 차례대로 담은 배열을 구해줘', [[[3, 1, 4, 2, 5]], [[-4, -2, -5, -1]], [[]], [[7]], [[2, 2, 1, 3]], [[5, 4, 3]]]),
    ('t4a_alt_sum', ['SIG_ARR_TO_INT','ARR_ALT_SUM','ARG0'], '배열 첫 원소부터 더하기와 빼기를 번갈아 계산한 교대합을 반환해줘', [[[10, 3, 5, 2]], [[4]], [[]], [[1, 2, 3, 4]], [[-2, -5, 3]], [[7, 7]]]),
    ('t4a_rle', ['SIG_STR_TO_STR','STR_RLE','ARG0'], '문자열에서 연속으로 반복되는 글자를 문자+개수 형식으로 런렝스 압축해줘', [['aaabbc'], [''], ['xyz'], ['wwww'], ['aabbaa'], ['k']]),
    ('t4a_paren_depth', ['SIG_STR_TO_INT','STR_MAX_PAREN_DEPTH','ARG0'], '괄호 문자열이 올바르면 최대 중첩 깊이를, 짝이 틀리면 -1을 반환해줘', [['((a)[b]{c})'], ['((('], [''], ['([{}])'], ['([)]'], ['()()']]),
    ('t4a_lcp', ['SIG_STR2_TO_STR','STR_LCP','ARG0','ARG1'], '두 문자열이 맨 앞에서부터 공통으로 가지는 가장 긴 접두사를 반환해줘', [['interview', 'internet'], ['apple', 'banana'], ['', 'abc'], ['jarvis', 'jarvis'], ['pre', 'prefix'], ['ab', 'ac']]),
    ('t4a_caesar', ['SIG_STR_INT_TO_STR','STR_CAESAR','ARG0','ARG1'], '문자열의 영문 알파벳을 k칸 뒤로 순환 이동한 시저 암호 문자열을 만들어줘', [['abc', 2], ['xyz', 3], ['Hello, World!', 5], ['AbC', -1], ['', 4], ['Jarvis-97', 26]]),
]

# Strictly Novel Stage-3/4 Multi-Step & Piecewise-Conditional Tasks (ZERO AST overlap with pretraining OR self-play!)
TIER4B_NOVEL_BENCH = [
    ('t4b_dot_abs', ['SIG_ARR2_TO_INT','ABS','ARR_DOT','ARG0','ARG1'],
     '두 정수 배열의 내적(dot product)을 구한 뒤 그 절댓값을 반환해줘',
     [[[1, -4], [3, 2]], [[2, 3], [4, 1]], [[-5, -2], [3, 4]], [[], [1]], [[0, 3], [-2, -3]], [[1, 2], [-3, 1]]]),
    ('t4b_intersect_sum', ['SIG_ARR2_TO_INT','ARR_SUM','ARR_INTERSECT','ARG0','ARG1'],
     '두 정수 배열에 공통으로 존재하는 교집합 고유 원소들의 합계를 구해줘',
     [[[1, 2, 2, 4], [2, 4, 6]], [[3, 5], [1, 2]], [[], [4]], [[-2, 5, 7], [7, -2]], [[4, 4], [4]], [[1, 3, 5], [3, 5, 8]]]),
    ('t4b_union_sort_desc', ['SIG_ARR2_TO_ARR','ARR_SORT_DESC','ARR_UNION','ARG0','ARG1'],
     '두 정수 배열의 합집합(중복 제거)을 구해 큰 수부터 내림차순 정렬해줘',
     [[[1, 4, 2], [2, 5, 3]], [[], [3, 1]], [[-1, 5], [5, -3]], [[2, 2], [2]], [[7, 1], [9, 4]], [[0], [-2, 3]]]),
    ('t4b_diff_set_len', ['SIG_ARR2_TO_INT','ARR_LEN','ARR_DIFF_SET','ARG0','ARG1'],
     '첫 번째 배열에만 있고 두 번째 배열에는 없는 고유 숫자의 개수를 세어줘',
     [[[1, 2, 3, 4], [2, 4]], [[5, 5, 6], [5, 6]], [[1, 2, 3], []], [[], [1]], [[-1, 0, 2], [0]], [[7, 8, 9], [1, 9]]]),
    ('t4b_zip_add_sum', ['SIG_ARR2_TO_INT','ARR_SUM','ARR_ZIP_ADD','ARG0','ARG1'],
     '두 배열의 같은 인덱스 원소끼리 더한 배열의 전체 원소 합계를 구해줘',
     [[[1, 2, 3], [4, 5, 6]], [[10, 20], [1]], [[], [3, 4]], [[-2, 5], [2, -1]], [[3, 3], [4, 4]], [[7], [8, 9]]]),
    ('t4b_merge_uniq', ['SIG_ARR2_TO_ARR','ARR_UNIQ','ARR_MERGE_SORTED','ARG0','ARG1'],
     '두 정수 배열을 오름차순으로 병합한 뒤 중복 원소를 제거한 배열을 돌려줘',
     [[[3, 1, 2], [2, 4, 1]], [[], [2, 2, 1]], [[-1, 3], [-1, -4]], [[5], [5]], [[8, 2], [6, 2]], [[], []]]),
    ('t4b_caesar_upper', ['SIG_STR_INT_TO_STR','STR_UPPER','STR_CAESAR','ARG0','ARG1'],
     '문자열을 k칸 시저 암호로 변환한 다음 모든 영문자를 대문자로 바꿔줘',
     [['abc', 2], ['Hello!', 3], ['xyz', 1], ['', 5], ['Jarvis', 4], ['a-b-c', 2]]),
    ('t4b_trim_rle', ['SIG_STR_TO_STR','STR_RLE','STR_TRIM','ARG0'],
     '문자열 앞뒤 공백을 제거한 뒤 런렝스 인코딩(RLE)으로 압축한 문자열을 반환해줘',
     [['  aaabb  '], ['   '], ['  xyz '], [''], [' aaaa '], ['  abbc  ']]),
    ('t4b_lower_first_uniq', ['SIG_STR_TO_INT','STR_FIRST_UNIQ_IDX','STR_LOWER','ARG0'],
     '대소문자 구분 없이(소문자 변환 후) 한 번만 등장하는 첫 고유 문자의 인덱스를 구해줘',
     [['Swiss'], ['AaBb'], ['Stress'], [''], ['Jarvis'], ['aAbBc']]),
    ('t4b_lower_lcp', ['SIG_STR2_TO_STR','STR_LCP','STR_LOWER','ARG0','STR_LOWER','ARG1'],
     '두 문자열을 모두 소문자로 바꾼 뒤 최장 공통 접두사(LCP)를 구해줘',
     [['Flower', 'flow'], ['InTer', 'internet'], ['ABC', 'abd'], ['Dog', 'cat'], ['', 'hi'], ['Same', 'sAME']]),
    ('t4b_even_square_else_dbl', ['SIG_INT_TO_INT','IF_INT','IS_EVEN','ARG0','SQ','ARG0','DBL','ARG0'],
     '정수 n이 짝수이면 제곱(n^2)을, 홀수이면 두 배(2n)를 반환하는 함수를 작성해줘',
     [[4], [3], [0], [-2], [5], [-3]]),
    ('t4b_pos_sum1n_else_zero', ['SIG_INT_TO_INT','IF_INT','IS_POS','ARG0','SUM_1_TO_N','ARG0','C_0'],
     '정수 n이 양수이면 1부터 n까지의 합을 반환하고, 0 이하이면 0을 반환해줘',
     [[5], [1], [0], [-4], [10], [-1]]),
    ('t4b_empty_neg1_else_max', ['SIG_ARR_TO_INT','IF_INT','EQ_INT','ARR_LEN','ARG0','C_0','C_NEG1','ARR_MAX','ARG0'],
     '정수 배열이 비어 있으면 -1을 반환하고, 원소가 있으면 최댓값을 반환해줘',
     [[[]], [[3, 7, 2]], [[-5, -2]], [[0]], [[10, 4, 10]], [[-8]]]),
    ('t4b_popcount_even', ['SIG_INT_TO_BOOL','IS_EVEN','INT_POPCOUNT','ARG0'],
     '음이 아닌 정수 n의 이진수 1비트 개수(팝카운트)가 짝수인지 판별해줘(짝수 패리티)',
     [[0], [3], [7], [5], [1], [15]]),
    ('t4b_next_prime_diff', ['SIG_INT_TO_INT','SUB','INT_NEXT_PRIME','ARG0','ARG0'],
     '양의 정수 n에서 n 이상인 최소 소수까지 얼마를 더해야 하는지(nextPrime(n) - n) 구해줘',
     [[2], [8], [14], [17], [20], [24]]),
    ('t4b_run_max_uniq', ['SIG_ARR_TO_ARR','ARR_UNIQ','ARR_RUN_MAX','ARG0'],
     '배열의 왼쪽 누적 최댓값 배열을 구한 뒤 중복을 제거해 최댓값 갱신 기록만 남겨줘',
     [[[3, 1, 4, 4, 2, 6]], [[5, 4, 3]], [[]], [[-3, -1, -2, 0]], [[2, 2, 2]], [[1, 3, 2, 5]]]),
    ('t4b_even_first_rev', ['SIG_ARR_TO_ARR','ARR_REV','ARR_EVEN_FIRST','ARG0'],
     '짝수를 앞쪽, 홀수를 뒤쪽에 모은 배열을 다시 역순으로 뒤집은 배열을 반환해줘',
     [[[1, 2, 3, 4]], [[2, 4, 6]], [[1, 3]], [[]], [[5, 2, 7, 8]], [[0, -1, -2]]]),
    ('t4b_inversions_zero', ['SIG_ARR_TO_BOOL','EQ_INT','ARR_INVERSIONS','ARG0','C_0'],
     '정수 배열에 역전 쌍(inversion)이 0개인지(즉 비내림차순 정렬 상태인지) 판별해줘',
     [[[1, 2, 2, 5]], [[1, 3, 2]], [[]], [[4]], [[-3, -1, 0]], [[2, 1]]]),
    ('t4b_abs_diff_sum_alt', ['SIG_ARR_TO_INT','SUB','ARR_SUM','ARG0','ARR_ALT_SUM','ARG0'],
     '정수 배열의 전체 합계에서 부호 교대합을 뺀 값을 구해줘',
     [[[10, 3, 5, 2]], [[4, 1]], [[]], [[7]], [[-2, 5, 3]], [[1, 2, 3, 4]]]),
    ('t4b_gcd_lcm_diff', ['SIG_INT2_TO_INT','SUB','LCM','ARG0','ARG1','GCD','ARG0','ARG1'],
     '두 정수의 최소공배수(LCM)에서 최대공약수(GCD)를 뺀 차이를 반환해줘',
     [[6, 8], [4, 4], [5, 7], [12, 18], [3, 9], [10, 15]]),
]

def generate_compositional_dataset(heldout_asts, forbidden_prompts, rng):
    """Programmatically synthesizes diverse compositional Korean -> AST tasks while strictly excluding ALL held-out benchmark ASTs."""
    tasks = []
    seen_asts = set()

    def add_comp(cid, toks, prompts):
        key = tuple(toks)
        if key in heldout_asts or key in seen_asts:
            return
        clean = [p.strip() for p in prompts if p.strip() not in forbidden_prompts]
        if len(clean) < 2:
            return
        seen_asts.add(key)
        tasks.append({'id': cid, 'tokens': toks, 'train': clean[:-1], 'validation': [clean[-1]]})

    # 1. Compositional Array Filter / Map / Transform -> Reducer / Transform / Predicate
    preds = [
        ('PRED_EVEN', ['짝수 원소만 골라', '짝수만 필터링해', '짝수 숫자만 추려']),
        ('PRED_ODD', ['홀수 원소만 골라', '홀수만 필터링해', '홀수 숫자만 추려']),
        ('PRED_POS', ['양수 원소만 골라', '양수만 필터링해', '0보다 큰 양수만 남긴 뒤']),
        ('PRED_NEG', ['음수 원소만 골라', '음수만 필터링해', '0보다 작은 음수만 남긴 뒤']),
        ('PRED_NONZERO', ['0이 아닌 원소만 골라', '0을 제외한 숫자만 남긴 뒤', '비영(non-zero) 원소만 추려']),
        ('PRED_PRIME', ['소수(prime) 원소만 골라', '소수인 숫자만 필터링해', '소수만 추출해']),
    ]
    maps = [
        ('FN_SQ', ['제곱한', '각각 제곱한', '2제곱으로 바꾼']),
        ('FN_DBL', ['두 배로 만든', '2배 한', '각각 2를 곱한']),
        ('FN_ABS', ['절댓값으로 바꾼', '부호를 뗀 절댓값으로 만든', '모두 양수 크기로 바꾼']),
        ('FN_INC', ['1씩 더한', '각각 1 증가시킨', '1을 보탠']),
        ('FN_DEC', ['1씩 뺀', '각각 1 감소시킨', '1을 줄인']),
        ('FN_NEG', ['부호를 반전한', '음양 부호를 뒤집은', '-1을 곱한']),
    ]
    arr_reducers = [
        ('SIG_ARR_TO_INT', 'ARR_SUM', ['모두 더한 합계를 반환해줘', '합산한 값을 구해줘', '총합을 돌려줘', '합계를 계산하는 함수']),
        ('SIG_ARR_TO_INT', 'ARR_MAX', ['중 최댓값을 반환해줘', '가운데 가장 큰 값을 돌려줘(없으면 null)', '중 최고값을 구해줘', '최댓값을 찾는 함수']),
        ('SIG_ARR_TO_INT', 'ARR_MIN', ['중 최솟값을 반환해줘', '가운데 가장 작은 값을 돌려줘(없으면 null)', '중 최저값을 구해줘', '최솟값을 찾는 함수']),
        ('SIG_ARR_TO_INT', 'ARR_LEN', ['개수를 세어 반환해줘', '길이를 구해줘', '원소가 몇 개인지 돌려줘', '개수를 계산하는 함수']),
        ('SIG_ARR_TO_INT', 'ARR_PROD', ['모두 곱한 곱셈 결과를 반환해줘', '전부 곱한 값을 구해줘', '누적 곱을 돌려줘', '원소 곱을 구하는 함수']),
        ('SIG_ARR_TO_INT', 'ARR_SPAN', ['최댓값과 최솟값의 차이를 구해줘', '최대-최소 범위(span)를 반환해줘', '가장 큰 값과 작은 값의 차를 돌려줘', '범위 폭을 구하는 함수']),
        ('SIG_ARR_TO_ARR', 'ARR_REV', ['순서를 거꾸로 뒤집은 배열을 반환해줘', '역순으로 나열한 리스트를 만들어줘', '반대로 뒤집어 돌려줘', '역순 배열을 구하는 함수']),
        ('SIG_ARR_TO_ARR', 'ARR_SORT_ASC', ['작은 수부터 오름차순 정렬한 배열을 반환해줘', '오름차순으로 나열한 리스트를 돌려줘', '오름차순 정렬 결과를 구해줘', '작은 순서로 정렬하는 함수']),
        ('SIG_ARR_TO_ARR', 'ARR_SORT_DESC', ['큰 수부터 내림차순 정렬한 배열을 반환해줘', '내림차순으로 나열한 리스트를 돌려줘', '큰 순서대로 정렬해 돌려줘', '내림차순 정렬하는 함수']),
        ('SIG_ARR_TO_ARR', 'ARR_UNIQ', ['중복을 제거한 배열을 반환해줘', '고유한 값만 한 번씩 남긴 리스트를 돌려줘', '중복 원소를 없앤 배열을 구해줘', '중복 제거 함수']),
    ]

    # Filter -> Reducer & Filter -> Map -> Reducer
    for p_tok, p_phr in preds:
        # ARR_COUNT_IF / ARR_ANY / ARR_ALL generalizations
        p_noun = p_phr[0].split(' ')[0]
        add_comp(f'comp_cnt_{p_tok.lower()}', ['SIG_ARR_TO_INT', 'ARR_COUNT_IF', p_tok, 'ARG0'], [
            f'정수 배열 안에 {p_noun} 원소가 몇 개인지 개수를 세어 반환해줘',
            f'숫자 목록에서 {p_noun} 숫자의 개수를 카운트해 돌려줘',
            f'배열 원소 가운데 {p_noun}인 항목 수를 구해줘',
            f'리스트에서 {p_noun} 개수를 반환하는 함수'
        ])
        add_comp(f'comp_any_{p_tok.lower()}', ['SIG_ARR_TO_BOOL', 'ARR_ANY', p_tok, 'ARG0'], [
            f'정수 배열 안에 {p_noun} 원소가 하나라도 포함되어 있는지 불리언으로 반환해줘',
            f'숫자 목록 중 {p_noun}인 원소가 존재하는지 확인해 참·거짓을 돌려줘',
            f'배열에 {p_noun} 값이 있는지 여부를 판별해줘',
            f'리스트 중 {p_noun} 존재 여부를 반환하는 함수'
        ])
        add_comp(f'comp_all_{p_tok.lower()}', ['SIG_ARR_TO_BOOL', 'ARR_ALL', p_tok, 'ARG0'], [
            f'정수 배열의 모든 원소가 {p_noun}인지 불리언으로 판별해줘',
            f'숫자 목록 전체가 {p_noun} 조건을 만족하는지 참·거짓을 돌려줘',
            f'배열 안 숫자들이 전부 {p_noun}인지 확인해줘',
            f'리스트 원소 전부가 {p_noun}인지 검사하는 함수'
        ])
        for sig_name, red_tok, r_phr in arr_reducers:
            add_comp(f'comp_flt_{p_tok.lower()}_{red_tok.lower()}', [sig_name, red_tok, 'ARR_FILTER', p_tok, 'ARG0'], [
                f'정수 배열에서 {p_phr[0]} {r_phr[0]}',
                f'숫자 목록 중 {p_phr[1]} {r_phr[1]}',
                f'배열에서 {p_phr[2]} {r_phr[2]}',
                f'리스트에서 {p_phr[0]} {r_phr[3]}'
            ])
        for m_tok, m_phr in maps[:4]:
            for sig_name, red_tok, r_phr in arr_reducers[:5]:
                add_comp(f'comp_fm_{p_tok.lower()}_{m_tok.lower()}_{red_tok.lower()}',
                         [sig_name, red_tok, 'ARR_MAP', m_tok, 'ARR_FILTER', p_tok, 'ARG0'], [
                    f'배열에서 {p_phr[0]} {m_phr[0]} 뒤 {r_phr[0]}',
                    f'정수 목록 중 {p_phr[1]} {m_phr[1]} 값들을 {r_phr[1]}',
                    f'{p_phr[2]} {m_phr[2]} 다음 {r_phr[2]}',
                    f'리스트에서 {p_phr[0]} {m_phr[1]} 결과를 {r_phr[3]}'
                ])

    # Map -> Reducer & Transform -> Take/Drop
    for m_tok, m_phr in maps:
        for sig_name, red_tok, r_phr in arr_reducers[:8]:
            add_comp(f'comp_map_{m_tok.lower()}_{red_tok.lower()}', [sig_name, red_tok, 'ARR_MAP', m_tok, 'ARG0'], [
                f'정수 배열의 각 원소를 {m_phr[0]} 뒤 {r_phr[0]}',
                f'숫자 목록을 {m_phr[1]} 결과에서 {r_phr[1]}',
                f'배열 원소들을 {m_phr[2]} 다음 {r_phr[2]}',
                f'리스트 숫자를 {m_phr[0]} 뒤 {r_phr[3]}'
            ])

    arr_transforms = [
        ('ARR_SORT_ASC', ['작은 수부터 오름차순 정렬한 뒤', '오름차순으로 정렬해서', '가장 작은 값 순서대로 정렬해']),
        ('ARR_SORT_DESC', ['큰 수부터 내림차순 정렬한 뒤', '내림차순으로 정렬해서', '가장 큰 값 순서대로 정렬해']),
        ('ARR_UNIQ', ['중복 원소를 제거한 뒤', '중복을 없애고', '고유한 숫자만 남긴 다음']),
        ('ARR_REV', ['배열 순서를 거꾸로 뒤집은 뒤', '역순으로 뒤집어서', '원소 순서를 반대로 바꾼 다음']),
        ('ARR_EVEN_FIRST', ['짝수를 앞쪽·홀수를 뒤쪽으로 모은 뒤', '짝수 우선 배치한 다음', '짝수를 먼저 나열한 뒤']),
        ('ARR_RUN_MAX', ['왼쪽 누적 최댓값 배열을 구한 뒤', '접두 최댓값 리스트를 만든 다음', '누적 최대 배열에서']),
    ]
    for tr_tok, tr_phr in arr_transforms:
        add_comp(f'comp_take_{tr_tok.lower()}', ['SIG_ARR_INT_TO_ARR', 'ARR_TAKE', tr_tok, 'ARG0', 'ARG1'], [
            f'정수 배열을 {tr_phr[0]} 앞에서 k개 원소를 반환해줘',
            f'정수 목록에서 {tr_phr[1]} 상위 앞 k개를 추려 돌려줘',
            f'배열을 {tr_phr[2]} 앞쪽 k개만 잘라 반환해줘',
            f'리스트를 {tr_phr[0]} 앞 k개 요소를 구하는 함수'
        ])
        add_comp(f'comp_drop_{tr_tok.lower()}', ['SIG_ARR_INT_TO_ARR', 'ARR_DROP', tr_tok, 'ARG0', 'ARG1'], [
            f'정수 배열을 {tr_phr[0]} 앞 k개를 건너뛴 나머지 배열을 반환해줘',
            f'정수 목록을 {tr_phr[1]} 앞쪽 k개를 버린 뒷부분을 돌려줘',
            f'배열을 {tr_phr[2]} k개 이후 원소들을 반환해줘',
            f'리스트를 {tr_phr[0]} 앞 k개를 제외한 배열 함수'
        ])

    # 2. Compositional Two-Int & Unary-Int Algebraic Schemas: JOIN(f(a), f(b)) and JOIN(g(a,b), h(a,b))
    int_unaries = [
        ('SQ', ['제곱', '2제곱']),
        ('CUBE', ['세제곱', '3제곱']),
        ('ABS', ['절댓값', '부호 뗀 크기']),
        ('DBL', ['두 배', '2배 값']),
        ('FACTORIAL', ['팩토리얼', '계승값']),
        ('FIB', ['피보나치 수', '피보나치 값']),
        ('DIGIT_SUM', ['자릿수 합', '각 자리 숫자의 합']),
        ('INT_POPCOUNT', ['이진수 1비트 개수', '팝카운트']),
        ('INT_REVERSE', ['뒤집은 숫자', '역순 자릿수 정수']),
    ]
    int_joins = [
        ('ADD', ['더한 값', '합산한 결과', '덧셈한 수']),
        ('SUB', ['뺀 값', '뺄셈한 차이', '차(앞 - 뒤)']),
        ('ABS_DIFF', ['차이의 절댓값', '절대 차이', '거리(|앞 - 뒤|)']),
        ('MAX2', ['중 더 큰 값', '가운데 최댓값', '중 큰 수']),
    ]
    for u_tok, u_phr in int_unaries:
        for j_tok, j_phr in int_joins:
            add_comp(f'comp_i2_{j_tok.lower()}_{u_tok.lower()}', ['SIG_INT2_TO_INT', j_tok, u_tok, 'ARG0', u_tok, 'ARG1'], [
                f'첫 번째 정수의 {u_phr[0]}과 두 번째 정수의 {u_phr[0]}을 {j_phr[0]}을 구해줘',
                f'a의 {u_phr[0]}과 b의 {u_phr[0]}에 대해 {j_phr[1]}를 반환해줘',
                f'두 정수 각각의 {u_phr[1]}을 구해 {j_phr[2]}를 돌려줘',
                f'입력 a, b의 {u_phr[0]}끼리 {j_phr[0]}을 계산하는 함수'
            ])

    bin_pairs = [
        ('GCD', '최대공약수', 'GCD'),
        ('LCM', '최소공배수', 'LCM'),
        ('MAX2', '최댓값', '큰 수'),
        ('MIN2', '최솟값', '작은 수'),
        ('ADD', '합', '덧셈값'),
        ('MUL', '곱', '곱셈값'),
    ]
    for b1, k1, s1 in bin_pairs:
        for b2, k2, s2 in bin_pairs:
            if b1 == b2:
                continue
            add_comp(f'comp_binadd_{b1.lower()}_{b2.lower()}', ['SIG_INT2_TO_INT', 'ADD', b1, 'ARG0', 'ARG1', b2, 'ARG0', 'ARG1'], [
                f'두 정수의 {k1}와 {k2}를 더한 값을 구해줘',
                f'a와 b의 {s1}와 {s2}의 합을 계산해 반환해줘',
                f'입력 두 수의 {k1} 및 {k2}를 합산해 돌려줘',
                f'두 숫자의 {k1} 더하기 {k2} 함수'
            ])
            add_comp(f'comp_binsub_{b1.lower()}_{b2.lower()}', ['SIG_INT2_TO_INT', 'SUB', b1, 'ARG0', 'ARG1', b2, 'ARG0', 'ARG1'], [
                f'두 정수의 {k1}에서 {k2}를 뺀 차이를 구해줘',
                f'a와 b의 {s1} 빼기 {s2} 결과를 반환해줘',
                f'입력 두 수의 {k1}에서 {k2}를 뺄셈해 돌려줘',
                f'두 숫자의 {k1} 마이너스 {k2} 함수'
            ])

    # 3. Compositional String & Word-Array Pipelines
    str_steps = [
        ('STR_TRIM', ['앞뒤 공백을 제거한 다음', '양끝 빈칸을 없앤 뒤', '여백을 잘라내고']),
        ('STR_LOWER', ['소문자로 바꾼 뒤', '대소문자 구분 없이 소문자화한 다음', '영문자를 모두 소문자로 만들고']),
        ('STR_UPPER', ['대문자로 바꾼 뒤', '영문자를 모두 대문자화한 다음', '전부 대문자로 변환해']),
        ('STR_REMOVE_SPACE', ['모든 공백을 제거한 뒤', '띄어쓰기를 전부 없앤 다음', '빈칸을 모두 지우고']),
        ('STR_COMPACT_SPACE', ['연속 공백을 한 칸으로 줄인 뒤', '중복 빈칸을 하나로 합친 다음', '다중 띄어쓰기를 정리하고']),
    ]
    str_ends = [
        ('SIG_STR_TO_STR', ['STR_REV'], ['글자 순서를 거꾸로 뒤집어 반환해줘', '역순으로 뒤집은 텍스트를 돌려줘', '반대로 뒤집은 문자열을 구해줘']),
        ('SIG_STR_TO_INT', ['STR_LEN'], ['글자 길이를 구해줘', '문자 개수를 세어 반환해줘', '최종 문자열 길이를 돌려줘']),
        ('SIG_STR_TO_BOOL', ['STR_IS_PALINDROME'], ['회문(팰린드롬)인지 판별해줘', '앞뒤가 같은 팰린드롬인지 불리언으로 돌려줘', '대칭 문자열인지 확인해줘']),
        ('SIG_STR_TO_STR', ['STR_RLE'], ['런렝스 인코딩(RLE)으로 압축한 문자열을 반환해줘', '연속 문자+개수 형태로 RLE 압축해 돌려줘', 'RLE 압축 결과를 구해줘']),
        ('SIG_STR_TO_INT', ['STR_FIRST_UNIQ_IDX'], ['한 번만 등장하는 첫 고유 문자의 인덱스를 구해줘', '중복 없는 첫 글자 위치를 반환해줘', '유일 등장 첫 문자 인덱스를 돌려줘']),
        ('SIG_STR_TO_INT', ['SARR_LEN', 'STR_WORDS'], ['공백 기준 단어 개수를 구해줘', '몇 개의 단어로 이루어져 있는지 세어줘', '단어 수를 반환해줘']),
        ('SIG_STR_TO_INT', ['SARR_LEN', 'SARR_UNIQ', 'STR_WORDS'], ['중복을 제외한 고유 단어의 개수를 구해줘', '서로 다른 단어 수를 세어 돌려줘', '유일한 단어가 몇 종류인지 반환해줘']),
        ('SIG_STR_TO_STR', ['SARR_JOIN_HYPHEN', 'STR_WORDS'], ['단어들을 하이픈(-)으로 이어 붙인 문자열을 반환해줘', '공백 단어 사이를 하이픈으로 연결해 돌려줘', '하이픈 결합 문자열을 만들어줘']),
        ('SIG_STR_TO_STR', ['SARR_JOIN_SPACE', 'SARR_REV', 'STR_WORDS'], ['단어 순서를 반대로 뒤집어 공백으로 이어 반환해줘', '어절 순서를 역순으로 나열해 띄어쓰기로 합쳐줘', '단어 역순 문장을 돌려줘']),
    ]
    for st_tok, st_phr in str_steps:
        for sig_name, end_toks, end_phr in str_ends:
            add_comp(f'comp_str_{st_tok.lower()}_{"_".join(t.lower() for t in end_toks)}',
                     [sig_name, *end_toks, st_tok, 'ARG0'], [
                f'문자열을 {st_phr[0]} {end_phr[0]}',
                f'문장에서 {st_phr[1]} {end_phr[1]}',
                f'입력 텍스트의 {st_phr[2]} {end_phr[2]}',
                f'문자열 {st_phr[0]} {end_phr[0]} 함수'
            ])

    # 4. Compositional Two-Array Set / Vector Chains
    arr2_ops = [
        ('ARR_INTERSECT', ['공통 교집합 원소를', '두 배열에 모두 있는 교집합을']),
        ('ARR_UNION', ['합집합(중복 제거) 원소를', '두 배열의 고유 합집합을']),
        ('ARR_DIFF_SET', ['첫 배열 차집합 원소를', '첫 배열에만 있고 둘째 배열엔 없는 원소를']),
        ('ARR_ZIP_ADD', ['같은 위치끼리 더한 배열을', '원소별 덧셈 결과 배열을']),
        ('ARR_MERGE_SORTED', ['오름차순 병합 배열을', '두 배열을 합쳐 정렬한 리스트를']),
    ]
    for a2_tok, a2_phr in arr2_ops:
        for sig_base, red_tok, r_phr in arr_reducers[:8]:
            sig2 = 'SIG_ARR2_TO_INT' if sig_base == 'SIG_ARR_TO_INT' else 'SIG_ARR2_TO_ARR'
            add_comp(f'comp_arr2_{a2_tok.lower()}_{red_tok.lower()}', [sig2, red_tok, a2_tok, 'ARG0', 'ARG1'], [
                f'두 정수 배열의 {a2_phr[0]} 구한 뒤 {r_phr[0]}',
                f'배열 a와 b에서 {a2_phr[1]} 구해 {r_phr[1]}',
                f'두 정수 목록의 {a2_phr[0]} 계산해 {r_phr[2]}',
                f'두 배열 {a2_phr[1]} {r_phr[3]}'
            ])

    # 5. Compositional IF_INT Piecewise-Conditionals
    int_conds = [
        (['IS_EVEN', 'ARG0'], '정수 n이 짝수이면', '홀수이면'),
        (['IS_ODD', 'ARG0'], '정수 n이 홀수이면', '짝수이면'),
        (['IS_POS', 'ARG0'], '정수 n이 양수이면', '0 이하이면'),
        (['IS_NEG', 'ARG0'], '정수 n이 음수이면', '0 이상이면'),
    ]
    int_branches = [
        (['C_0'], '0'),
        (['C_1'], '1'),
        (['ARG0'], '원래 숫자 n'),
        (['NEG', 'ARG0'], '부호를 바꾼 -n'),
        (['SQ', 'ARG0'], '제곱(n^2)'),
        (['DBL', 'ARG0'], '두 배(2n)'),
        (['SUM_1_TO_N', 'ARG0'], '1부터 n까지의 합'),
        (['DIV_FLOOR', 'ARG0', 'C_2'], '2로 나눈 몫'),
    ]
    for c_toks, c_then, c_else in int_conds:
        for b1_toks, b1_txt in int_branches:
            for b2_toks, b2_txt in int_branches:
                if b1_toks == b2_toks:
                    continue
                if rng.random() > 0.42:
                    continue
                add_comp(f'comp_if_{"_".join(c_toks)}_{"_".join(b1_toks)}_{"_".join(b2_toks)}'.lower(),
                         ['SIG_INT_TO_INT', 'IF_INT', *c_toks, *b1_toks, *b2_toks], [
                    f'{c_then} {b1_txt}을 반환하고, {c_else} {b2_txt}을 반환하는 함수를 작성해줘',
                    f'입력 {c_then} {b1_txt}, 아니면({c_else}) {b2_txt}을 돌려줘',
                    f'{c_then} {b1_txt}로 계산하고 그 외에는 {b2_txt}를 반환해줘',
                ])

    return tasks


def eval_cases_via_node(items):
    payload = json.dumps(items, ensure_ascii=False)
    script = """
    const fs = require('fs');
    const AST = require('./neuro-symbolic-ast');
    const items = JSON.parse(fs.readFileSync(0, 'utf8'));
    const out = items.map(item => {
      const parsed = AST.parseAST(item.tokens);
      if (parsed.error) throw new Error(item.id + ': ' + parsed.error);
      return item.inputs.map(args => ({ args, output: AST.run(parsed, args) }));
    });
    process.stdout.write(JSON.stringify(out));
    """
    res = subprocess.run(['node', '-e', script], input=payload, cwd=R, check=True, capture_output=True, text=True)
    return json.loads(res.stdout)


def main():
    rng = random.Random(20261128)
    v1_bench = json.loads((R / 'training/coding-benchmark-v1.json').read_text())
    v1_fresh = json.loads((R / 'training/transformer-fresh-probes.json').read_text())
    omega_b1 = json.loads((R / 'training/omega-benchmark-v1.json').read_text())

    all_bench_prompts = (
        {c['prompt'] for c in v1_bench['cases']} |
        {c['prompt'] for c in v1_fresh['cases']} |
        {c['prompt'] for c in omega_b1['cases']} |
        {x[2] for x in TIER4A_ALGO_BENCH} |
        {x[2] for x in TIER4B_NOVEL_BENCH}
    )

    # Strictly hold out ALL Self-Play & Novel Benchmark ASTs so pretraining NEVER sees their exact AST sequence!
    all_selfplay_raw = list(v2_curr.SELFPLAY_CHALLENGES) + STAGE3_SELFPLAY_CHALLENGES
    heldout_asts = set()
    for c in omega_b1['cases']:
        if c['tier'] in ('tier2_selfplay', 'tier3_novel'):
            heldout_asts.add(tuple(c['reference_tokens']))
    for c in all_selfplay_raw:
        heldout_asts.add(tuple(c['reference_tokens']))
    for _, toks, _, _ in TIER4B_NOVEL_BENCH:
        heldout_asts.add(tuple(toks))

    all_supervised_specs = list(v2_curr.SUPERVISED_SPECS) + STAGE3_SUPERVISED_SPECS
    supervised_tasks = []
    for tid, toks, cores in all_supervised_specs:
        assert tuple(toks) not in heldout_asts, f'Foundation collided with heldout AST: {tid}'
        tr, va = v2_curr.expand_prompts(cores, forbidden=all_bench_prompts)
        supervised_tasks.append({'id': tid, 'tokens': toks, 'train': tr, 'validation': va})

    comp_tasks = generate_compositional_dataset(heldout_asts, all_bench_prompts, rng)

    # Verify all supervised + compositional ASTs parse cleanly in Node
    check_payload = json.dumps([t['tokens'] for t in (supervised_tasks + comp_tasks)])
    subprocess.run([
        'node', '-e',
        'const fs=require("fs"), AST=require("./neuro-symbolic-ast");'
        'for (const t of JSON.parse(fs.readFileSync(0,"utf8"))) {'
        '  const p = AST.parseAST(t); if (p.error) throw new Error(t.join(" ") + ": " + p.error);'
        '}'
    ], input=check_payload, cwd=R, check=True, text=True)

    # Evaluate Self-Play oracles
    sp_oracles = eval_cases_via_node([
        {'id': c['id'], 'tokens': c['reference_tokens'], 'inputs': c['probe_inputs']}
        for c in all_selfplay_raw
    ])
    selfplay_out = []
    for c, oracle in zip(all_selfplay_raw, sp_oracles):
        clean_p = [p for p in c['prompts'] if p not in all_bench_prompts]
        selfplay_out.append({
            'id': c['id'],
            'prompts': clean_p,
            'oracle_tests': oracle,
            'audit_only_reference_tokens': c['reference_tokens']
        })

    # Build omega-benchmark-v2-hard.json (40 cases)
    raw_b2 = [('tier4a_algos', x) for x in TIER4A_ALGO_BENCH] + [('tier4b_novel', x) for x in TIER4B_NOVEL_BENCH]
    b2_oracles = eval_cases_via_node([
        {'id': x[0], 'tokens': x[1], 'inputs': x[3]} for _, x in raw_b2
    ])

    seen_train_prompts = set()
    for t in supervised_tasks + comp_tasks:
        seen_train_prompts.update(t['train'])
        seen_train_prompts.update(t['validation'])
        assert tuple(t['tokens']) not in heldout_asts, f'Leak detected: {t["id"]}'
    for c in selfplay_out:
        seen_train_prompts.update(c['prompts'])

    for bc in omega_b1['cases']:
        assert bc['prompt'] not in seen_train_prompts, f'Omega-v1 prompt leaked: {bc["prompt"]}'

    b2_cases = []
    for (tier, (tid, toks, prompt, _)), oracle in zip(raw_b2, b2_oracles):
        assert prompt not in seen_train_prompts, f'Omega-v2-hard prompt leaked: {prompt}'
        b2_cases.append({
            'id': tid,
            'tier': tier,
            'prompt': prompt,
            'reference_tokens': toks,
            'examples': oracle[:3],
            'oracle_tests': oracle
        })

    curriculum_v3 = {
        'schema': 3,
        'note': 'Omega v3 curriculum: 77 foundation families + compositional grammar tasks (with strict AST holdout of tier2/tier3/tier4b) + 24 unlabeled Self-Play challenges.',
        'supervised_tasks': supervised_tasks,
        'compositional_tasks': comp_tasks,
        'selfplay_challenges': selfplay_out
    }
    bench_v2_hard = {
        'schema': 2,
        'note': 'Frozen 40-case Stage-3/4 Algorithmic, Two-Array, Loop, Cipher & Conditional Benchmark (20 tier4a_algos + 20 strictly novel tier4b_novel).',
        'cases': b2_cases
    }

    (R / 'training/omega-v3-curriculum.json').write_text(json.dumps(curriculum_v3, ensure_ascii=False, indent=2) + '\n')
    (R / 'training/omega-benchmark-v2-hard.json').write_text(json.dumps(bench_v2_hard, ensure_ascii=False, indent=2) + '\n')

    sup_tr = sum(len(t['train']) for t in supervised_tasks)
    comp_tr = sum(len(t['train']) for t in comp_tasks)
    print(f'BUILT omega-v3-curriculum.json:')
    print(f'  - Foundation families : {len(supervised_tasks)} ({sup_tr} train prompts)')
    print(f'  - Compositional tasks : {len(comp_tasks)} ({comp_tr} train prompts, 0 AST overlap with {len(heldout_asts)} held-out benchmark ASTs!)')
    print(f'  - Self-Play challenges: {len(selfplay_out)} unlabeled I/O discovery tasks')
    print(f'BUILT omega-benchmark-v2-hard.json: {len(b2_cases)} frozen cases (20 tier4a_algos + 20 tier4b_novel)')


if __name__ == '__main__':
    main()
