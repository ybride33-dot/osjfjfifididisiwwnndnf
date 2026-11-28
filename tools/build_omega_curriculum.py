#!/usr/bin/env python3
"""Builds the J.A.R.V.I.S Omega Neuro-Symbolic Curriculum & Frozen Held-Out Benchmark v1.
Strictly separates:
  1) 52 Supervised Foundation Task Families (train + validation paraphrases)
  2) 14 Unlabeled Self-Play Discovery Challenges (prompts + I/O oracles only; no AST labels used in training)
  3) 72 Frozen Held-Out Benchmark Cases across 3 tiers (seen-family new phrasing, self-play new phrasing, strictly novel compositions)
Validates all ground-truth test cases via Node JVSNeuroSymbolicAST.
"""
import json, pathlib, subprocess

R = pathlib.Path(__file__).resolve().parent.parent

# Helper templates to generate natural, varied Korean coding prompts without overlap across splits
SYNONYM_SWAPS = [
    ('배열', '목록'), ('배열', '리스트'), ('목록', '배열'), ('리스트', '배열'),
    ('원소', '요소'), ('원소', '숫자'), ('원소', '항목'),
    ('정수', '숫자'), ('숫자', '정수'), ('두 수', '두 숫자'), ('두 숫자', 'a와 b'),
    ('문자열', '텍스트'), ('문자열', '문장'), ('텍스트', '문자열'),
    ('거꾸로', '역순으로'), ('역순으로', '반대로'),
    ('최댓값', '가장 큰 값'), ('최솟값', '가장 작은 값'),
    ('모두 더한 합', '합산한 결과'), ('제거한', '없앤'), ('골라', '추출해')
]

def expand_prompts(core_phrases, kind='fn', forbidden=None):
    forbid = forbidden or set()
    suffixes_train = [
        '', ' 함수를 만들어줘', ' 코드를 작성해줘', ' 구현해줘',
        ' 반환하는 함수', ' 돌려줘', ' 계산해줘', ' 구해줘', ' 알려줘'
    ]
    suffixes_val = [
        ' 구하는 함수를 작성해', ' 계산해 돌려주는 코드', ' 리턴하는 함수 만들어줘'
    ]
    stems = list(core_phrases)
    for base in core_phrases:
        for src, dst in SYNONYM_SWAPS:
            if src in base:
                swapped = base.replace(src, dst, 1)
                if swapped not in stems:
                    stems.append(swapped)
    train, val = [], []
    for idx, p in enumerate(core_phrases[:3]):
        cand_v = f'{p}{suffixes_val[idx % len(suffixes_val)]}'.strip()
        if cand_v not in forbid and cand_v not in val:
            val.append(cand_v)
    for stem in stems:
        for s in suffixes_train:
            cand = f'{stem}{s}'.strip()
            if cand not in forbid and cand not in val and cand not in train:
                train.append(cand)
    u_train = train[:28]
    assert len(val) == 3, f'val shortage for {core_phrases}'
    return u_train, val

SUPERVISED_SPECS = [
    # --- 22 Original v1 Task Types ---
    ('add', ['SIG_INT2_TO_INT','ADD','ARG0','ARG1'], [
        '두 숫자를 더한 값', '두 정수 a와 b의 합', '첫 번째 수와 두 번째 수를 덧셈한 값', '입력된 두 수를 합산한 결과'
    ]),
    ('subtract', ['SIG_INT2_TO_INT','SUB','ARG0','ARG1'], [
        '첫 번째 숫자에서 두 번째 숫자를 뺀 값', 'a에서 b를 뺄셈한 결과', '두 수의 차(a - b)', '앞 인자에서 뒤 인자를 뺀 수'
    ]),
    ('multiply', ['SIG_INT2_TO_INT','MUL','ARG0','ARG1'], [
        '두 숫자를 곱한 값', '정수 a와 b의 곱셈 결과', '두 인자를 서로 곱한 수', '입력 두 값의 곱'
    ]),
    ('square', ['SIG_INT_TO_INT','SQ','ARG0'], [
        '숫자 n의 제곱', '정수를 자기 자신과 곱한 제곱값', '입력 숫자를 제곱한 결과', '한 수의 2제곱 값'
    ]),
    ('absolute', ['SIG_INT_TO_INT','ABS','ARG0'], [
        '정수의 절댓값', '숫자의 부호를 뗀 크기', '음수를 양수로 바꾼 절댓값', '입력값 n의 절댓값'
    ]),
    ('even', ['SIG_INT_TO_BOOL','IS_EVEN','ARG0'], [
        '정수가 짝수인지 판별한 불리언', '숫자가 2로 나누어떨어지는지 여부', '짝수이면 true를 내는 판별값', '입력 정수의 짝수 여부'
    ]),
    ('maximum', ['SIG_INT2_TO_INT','MAX2','ARG0','ARG1'], [
        '두 숫자 중 더 큰 값', 'a와 b 가운데 최댓값', '두 정수 중 큰 쪽 숫자', '두 입력값 중 최대치'
    ]),
    ('minimum', ['SIG_INT2_TO_INT','MIN2','ARG0','ARG1'], [
        '두 숫자 중 더 작은 값', 'a와 b 가운데 최솟값', '두 정수 중 작은 쪽 숫자', '두 입력값 중 최소치'
    ]),
    ('array_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARG0'], [
        '숫자 배열의 모든 원소 합계', '배열 안 숫자를 전부 더한 합', '정수 리스트 전체 원소의 총합', '목록의 숫자들을 합산한 값'
    ]),
    ('reverse', ['SIG_ARR_TO_ARR','ARR_REV','ARG0'], [
        '배열 원소 순서를 거꾸로 뒤집은 배열', '정수 목록을 역순으로 배열한 결과', '입력 배열을 뒤에서부터 나열한 새 배열', '리스트 요소 순서를 반대로 뒤집은 결과'
    ]),
    ('odd', ['SIG_INT_TO_BOOL','IS_ODD','ARG0'], [
        '정수가 홀수인지 판별한 불리언', '숫자가 홀수면 참인지 여부', '2로 나누어떨어지지 않는 홀수 판별값', '입력 정수의 홀수 여부'
    ]),
    ('cube', ['SIG_INT_TO_INT','CUBE','ARG0'], [
        '정수 n의 세제곱', '숫자를 세 번 곱한 세제곱값', '입력값의 3거듭제곱 결과', '한 정수의 세제곱 수치'
    ]),
    ('array_length', ['SIG_ARR_TO_INT','ARR_LEN','ARG0'], [
        '배열에 들어 있는 원소의 개수', '정수 리스트의 길이', '배열 요소가 몇 개인지 세어 준 값', '목록의 전체 원소 수'
    ]),
    ('string_length', ['SIG_STR_TO_INT','STR_LEN','ARG0'], [
        '문자열의 글자 길이', '영문 텍스트의 문자 개수', '입력 문자열 s의 길이값', '문자열이 몇 글자인지 세어 준 수'
    ]),
    ('lower', ['SIG_STR_TO_STR','STR_LOWER','ARG0'], [
        '영문 문자열을 모두 소문자로 바꾼 문자열', '대문자를 소문자로 변환한 텍스트', '입력 글자를 전부 소문자화한 결과', '문자열의 알파벳을 소문자로 변경한 값'
    ]),
    ('upper', ['SIG_STR_TO_STR','STR_UPPER','ARG0'], [
        '영문 문자열을 모두 대문자로 바꾼 문자열', '소문자를 대문자로 변환한 텍스트', '입력 글자를 전부 대문자화한 결과', '문자열의 알파벳을 대문자로 변경한 값'
    ]),
    ('trim', ['SIG_STR_TO_STR','STR_TRIM','ARG0'], [
        '문자열 앞뒤 양끝 공백을 제거한 문자열', '문장 맨 앞과 맨 뒤 빈칸을 없앤 텍스트', '양쪽 여백을 잘라낸 문자열', '앞뒤 공백 문자를 지운 결과'
    ]),
    ('array_max', ['SIG_ARR_TO_INT','ARR_MAX','ARG0'], [
        '숫자 배열의 최댓값(비어 있으면 null)', '목록에서 가장 큰 정수(빈 배열은 null)', '배열 원소 중 최고값', '정수 리스트의 최대 원소'
    ]),
    ('array_min', ['SIG_ARR_TO_INT','ARR_MIN','ARG0'], [
        '숫자 배열의 최솟값(비어 있으면 null)', '목록에서 가장 작은 정수(빈 배열은 null)', '배열 원소 중 최저값', '정수 리스트의 최소 원소'
    ]),
    ('even_filter', ['SIG_ARR_TO_ARR','ARR_FILTER','PRED_EVEN','ARG0'], [
        '숫자 배열에서 짝수 원소만 남긴 배열', '목록에서 짝수 값만 골라낸 리스트', '입력 배열 중 짝수만 추출한 배열', '짝수 요소만 필터링한 결과'
    ]),
    ('unique', ['SIG_ARR_TO_ARR','ARR_UNIQ','ARG0'], [
        '숫자 배열에서 중복 원소를 제거한 배열', '반복되는 숫자를 한 번씩만 남긴 리스트', '목록의 중복 항목을 없앤 배열', '고유한 숫자만 순서대로 남긴 결과'
    ]),
    ('str_reverse', ['SIG_STR_TO_STR','STR_REV','ARG0'], [
        '문자열의 글자 순서를 거꾸로 뒤집은 문자열', '텍스트를 뒤에서부터 역순으로 나열한 결과', '입력 문장을 반대로 뒤집은 문자열', '글자를 역순으로 배열한 텍스트'
    ]),

    # --- 30 Extended Algorithmic & Compositional Task Types ---
    ('factorial', ['SIG_INT_TO_INT','FACTORIAL','ARG0'], [
        '0 이상 정수 n의 팩토리얼(계승)', '1부터 n까지 곱한 팩토리얼 값', '정수 n! 계산 결과', '음수면 null이고 0 이상이면 팩토리얼인 값'
    ]),
    ('gcd', ['SIG_INT2_TO_INT','GCD','ARG0','ARG1'], [
        '두 정수 a와 b의 최대공약수', '두 수의 공통 약수 중 가장 큰 최대공약수', '유클리드 호제법으로 구한 최대공약수', '양의 정수 두 개의 GCD'
    ]),
    ('lcm', ['SIG_INT2_TO_INT','LCM','ARG0','ARG1'], [
        '두 정수 a와 b의 최소공배수', '두 수의 공통 배수 중 가장 작은 최소공배수', '정수 두 개의 LCM 값', 'a와 b의 최소공배수 수치'
    ]),
    ('is_prime', ['SIG_INT_TO_BOOL','IS_PRIME','ARG0'], [
        '정수 n이 소수(prime)인지 판별한 불리언', '1보다 큰 소수인지 확인한 참거짓', '약수가 1과 자기 자신뿐인 소수 여부', '입력 숫자의 소수 판정 결과'
    ]),
    ('fib', ['SIG_INT_TO_INT','FIB','ARG0'], [
        'n번째 피보나치 수', '0번째는 0, 1번째는 1인 피보나치 수열의 n번째 값', '정수 n에 대한 피보나치 항', '피보나치 수열 F(n) 결과'
    ]),
    ('digit_sum', ['SIG_INT_TO_INT','DIGIT_SUM','ARG0'], [
        '정수의 각 자릿수 숫자를 모두 더한 합', '십진수 각 자리 숫자의 합계', '자릿수 합(digit sum) 계산값', '숫자 각 자리의 합'
    ]),
    ('sum_1_to_n', ['SIG_INT_TO_INT','SUM_1_TO_N','ARG0'], [
        '1부터 n까지의 자연수 총합', '1에서 정수 n까지 모두 더한 합', '가우스 합 공식으로 구한 1..n 합계', '양수 n 이하 자연수의 합'
    ]),
    ('divides', ['SIG_INT2_TO_BOOL','DIVIDES','ARG0','ARG1'], [
        '정수 a가 b로 나누어떨어지는지 여부', '첫 수가 두 번째 수의 배수인지 판별한 불리언', 'a를 b로 나눈 나머지가 0인지 확인한 결과', 'b가 a의 약수인지 판별한 값'
    ]),
    ('multiple_of_three', ['SIG_INT_TO_BOOL','DIVIDES','ARG0','C_3'], [
        '정수가 3의 배수인지 확인한 불리언', '숫자가 3으로 나누어떨어지는지 판별', '입력 정수의 3의 배수 여부', '3으로 나눈 나머지가 0인지 참거짓'
    ]),
    ('abs_diff', ['SIG_INT2_TO_INT','ABS_DIFF','ARG0','ARG1'], [
        '두 정수 사이의 거리(절댓값 차이)', 'a와 b의 차의 절댓값 |a - b|', '두 숫자 크기의 차이값', '두 수의 부호 없는 차'
    ]),
    ('array_product', ['SIG_ARR_TO_INT','ARR_PROD','ARG0'], [
        '숫자 배열의 모든 원소를 곱한 값', '배열 원소 전체의 곱셈 결과(빈 배열은 1)', '정수 목록의 누적 곱', '리스트 속 숫자들을 전부 곱한 수'
    ]),
    ('positive_filter', ['SIG_ARR_TO_ARR','ARR_FILTER','PRED_POS','ARG0'], [
        '배열에서 0보다 큰 양수만 남긴 배열', '숫자 목록에서 양수 원소만 추출한 리스트', '양의 정수만 골라낸 배열', '음수와 0을 제외하고 양수만 필터링한 결과'
    ]),
    ('odd_filter', ['SIG_ARR_TO_ARR','ARR_FILTER','PRED_ODD','ARG0'], [
        '배열에서 홀수 원소만 골라낸 배열', '숫자 목록 중 홀수만 남긴 리스트', '짝수를 제외하고 홀수만 추출한 배열', '입력 배열의 홀수 필터 결과'
    ]),
    ('numeric_sort_asc', ['SIG_ARR_TO_ARR','ARR_SORT_ASC','ARG0'], [
        '숫자 배열을 작은 수부터 오름차순으로 정렬한 배열', '정수 목록의 오름차순 정렬 결과', '작은 값에서 큰 값 순서로 정렬한 리스트', '숫자 크기순 오름차순 배열'
    ]),
    ('numeric_sort_desc', ['SIG_ARR_TO_ARR','ARR_SORT_DESC','ARG0'], [
        '숫자 배열을 큰 수부터 내림차순으로 정렬한 배열', '정수 목록의 내림차순 정렬 결과', '큰 값에서 작은 값 순서로 정렬한 리스트', '숫자 크기 역순 내림차순 배열'
    ]),
    ('second_max', ['SIG_ARR_TO_INT','ARR_SECOND_MAX','ARG0'], [
        '배열에서 서로 다른 값 중 두 번째로 큰 수', '고유 원소 기준 2위 최댓값(없으면 null)', '가장 큰 값을 제외한 다음 큰 정수', '정수 배열의 두 번째 최댓값'
    ]),
    ('max_subarray', ['SIG_ARR_TO_INT','ARR_MAX_SUBARRAY','ARG0'], [
        '연속된 부분배열의 최대 합(카데인 알고리즘)', '배열에서 인접 구간 합의 최댓값', '최대 구간 합(maximum subarray sum)', '연속 구간의 원소 합 중 가장 큰 값'
    ]),
    ('lis_len', ['SIG_ARR_TO_INT','ARR_LIS_LEN','ARG0'], [
        '최장 증가 부분수열(LIS)의 길이', '배열에서 엄격히 증가하는 부분수열의 최대 길이', '가장 긴 오름차순 부분수열 원소 개수', '정수 배열의 LIS 길이값'
    ]),
    ('array_mode', ['SIG_ARR_TO_INT','ARR_MODE','ARG0'], [
        '배열에서 가장 자주 등장하는 최빈값', '출현 빈도가 가장 높은 원소(빈 배열은 null)', '정수 목록의 최빈수', '가장 많이 나온 숫자 원소'
    ]),
    ('prefix_sum', ['SIG_ARR_TO_ARR','ARR_PREFIX_SUM','ARG0'], [
        '배열의 앞에서부터 차례로 더한 누적합 배열', '접두사 합(prefix sum) 리스트', '각 위치까지의 부분합을 담은 배열', '정수 목록의 누적 합계 배열'
    ]),
    ('two_sum', ['SIG_ARR_INT_TO_BOOL','ARR_TWO_SUM','ARG0','ARG1'], [
        '배열에서 서로 다른 두 원소의 합이 target이 되는 쌍이 있는지 여부', '두 수를 더해 목표값 target을 만들 수 있는지 판별', 'Two Sum 존재 여부 불리언', '목록의 두 원소 합이 목표 정수와 같은지 확인'
    ]),
    ('binary_search', ['SIG_ARR_INT_TO_INT','ARR_BIN_SEARCH','ARG0','ARG1'], [
        '오름차순 정렬된 배열에서 목표값 k의 첫 위치 인덱스(없으면 -1)', '이진 탐색으로 찾은 원소의 0-기반 인덱스', '정렬 리스트에서 값 k의 위치를 이진탐색한 결과', '배열 이진 검색 위치 반환값'
    ]),
    ('prime_list', ['SIG_INT_TO_ARR','PRIME_LIST','ARG0'], [
        '2부터 n 이하의 모든 소수를 담은 배열', 'n 이하 소수 목록(에라토스테네스 체 결과)', '정수 n까지의 소수 리스트', '0부터 n 사이 소수들을 오름차순으로 모은 배열'
    ]),
    ('palindrome', ['SIG_STR_TO_BOOL','STR_IS_PALINDROME','ARG0'], [
        '문자열이 앞에서 읽으나 뒤에서 읽으나 같은 회문인지 판별', '입력 문자열의 팰린드롬(회문) 여부', '거꾸로 뒤집어도 원래와 같은 문자열인지 확인', '텍스트 회문 검사 불리언'
    ]),
    ('join_words', ['SIG_SARR_TO_STR','SARR_JOIN_SPACE','ARG0'], [
        '단어 배열을 공백 하나로 이어 붙인 문자열', '문자열 목록을 띄어쓰기로 연결한 문장', '단어 리스트를 공백 구분자로 합친 텍스트', '문자열 배열 공백 결합 결과'
    ]),
    ('brackets_valid', ['SIG_STR_TO_BOOL','STR_BRACKETS_VALID','ARG0'], [
        '소괄호·중괄호·대괄호의 짝과 순서가 올바른지 검사한 불리언', '문자열의 괄호 짝 유효성 판별', '열린 괄호와 닫힌 괄호가 제대로 맞는지 확인', '올바른 괄호 문자열인지 판정'
    ]),
    ('anagram', ['SIG_STR2_TO_BOOL','STR_ANAGRAM','ARG0','ARG1'], [
        '두 문자열이 알파벳 구성이 같은 애너그램(철자 바꾸기)인지 판별', '대소문자와 공백을 무시하고 두 단어의 문자 빈도가 같은지 여부', '두 문자열의 애너그램 일치 여부', '글자 순서를 바꾸면 서로 같아지는 두 문자열인지 확인'
    ]),
    ('edit_distance', ['SIG_STR2_TO_INT','STR_EDIT_DIST','ARG0','ARG1'], [
        '두 문자열 사이의 레벤슈타인 편집 거리', '문자를 삽입·삭제·치환해 같게 만드는 최소 편집 횟수', '문자열 a와 b의 최소 편집 거리', '두 텍스트 간 변환 최소 연산 수'
    ]),
    ('vowel_count', ['SIG_STR_TO_INT','STR_VOWEL_COUNT','ARG0'], [
        '영문 문자열에 포함된 모음(a,e,i,o,u)의 개수', '대소문자 구분 없이 영어 모음 글자 수를 센 값', '문자열 속 모음 개수', '텍스트 안의 알파벳 모음 총수'
    ]),
    # Multi-step supervised compositions to ground compositional syntax
    ('sum_squares', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARG0'], [
        '숫자 배열의 각 원소를 제곱한 뒤 모두 더한 합', '배열 원소들의 제곱합', '모든 요소를 각각 제곱해서 합산한 값', '정수 목록 제곱의 총합'
    ]),
    ('even_square_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARR_FILTER','PRED_EVEN','ARG0'], [
        '배열에서 짝수만 골라 제곱한 뒤 모두 더한 합', '짝수 원소들의 제곱합', '짝수만 필터링해 각각 제곱하고 합산한 결과', '정수 배열 속 짝수의 제곱 총합'
    ]),
    ('pos_double_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_DBL','ARR_FILTER','PRED_POS','ARG0'], [
        '배열에서 양수만 골라 두 배로 만든 뒤 합한 값', '양수 원소를 2배 해서 모두 더한 합계', '0보다 큰 수만 두 배 하여 합산한 결과', '양수 필터 후 두 배 변환 합계'
    ]),
    ('odd_count', ['SIG_ARR_TO_INT','ARR_COUNT_IF','PRED_ODD','ARG0'], [
        '숫자 배열 안에 있는 홀수 원소의 개수', '목록에서 홀수가 몇 개인지 센 값', '정수 리스트 중 홀수 요소의 수', '배열 내 홀수 값 카운트'
    ]),
    ('unique_sort_asc', ['SIG_ARR_TO_ARR','ARR_SORT_ASC','ARR_UNIQ','ARG0'], [
        '배열의 중복을 제거한 뒤 오름차순으로 정렬한 배열', '고유한 숫자만 남겨 작은 수부터 정렬한 리스트', '중복 원소를 없애고 오름차순 정렬한 결과', '중복 제거 후 오름차순 배열'
    ]),
    ('norm_palindrome', ['SIG_STR_TO_BOOL','STR_IS_PALINDROME','STR_LOWER','STR_REMOVE_SPACE','ARG0'], [
        '공백을 제거하고 소문자로 바꾼 뒤 회문인지 판별한 불리언', '띄어쓰기와 대소문자를 무시한 문자열 회문 검사', '공백·대소문자 무시 팰린드롬 여부', '빈칸을 빼고 소문자 기준으로 거꾸로 읽어도 같은지 확인'
    ]),
    ('reverse_words_hyphen', ['SIG_STR_TO_STR','SARR_JOIN_HYPHEN','SARR_REV','STR_WORDS','STR_LOWER','ARG0'], [
        '문장을 소문자로 바꾸고 단어 순서를 뒤집어 하이픈(-)으로 연결한 문자열', '소문자 단어들을 역순으로 하이픈 결합한 텍스트', '공백 기준 단어를 소문자 역순으로 하이픈 연결한 결과', '소문자 변환 후 단어 역순 하이픈 조인'
    ]),
    ('word_count', ['SIG_STR_TO_INT','STR_WORD_COUNT','ARG0'], [
        '문자열에 들어 있는 공백 기준 단어의 개수', '문장 속 단어가 몇 개인지 세어 준 값', '앞뒤 공백을 제외하고 띄어쓰기로 나뉜 단어 수', '텍스트의 총 단어 개수'
    ]),
    ('array_take', ['SIG_ARR_INT_TO_ARR','ARR_TAKE','ARG0','ARG1'], [
        '배열의 맨 앞에서부터 k개의 원소만 잘라낸 배열', '리스트 상위 앞쪽 k개 요소를 추출한 결과', '배열 첫 부분에서 k개만 가져온 새 배열', '앞에서 k개 원소 슬라이스'
    ]),
    ('array_rotate', ['SIG_ARR_INT_TO_ARR','ARR_ROTATE','ARG0','ARG1'], [
        '배열을 오른쪽으로 k칸 회전시킨 배열', '원소들을 우측으로 k번 순환 이동한 리스트', '배열 오른쪽 순환 시프트 결과', '정수 배열을 k만큼 오른쪽 회전한 결과'
    ]),
    ('array_contains', ['SIG_ARR_INT_TO_BOOL','ARR_CONTAINS','ARG0','ARG1'], [
        '배열 안에 특정 정수 target이 포함되어 있는지 확인한 불리언', '목록에 찾는 숫자가 존재하는지 여부', '정수 배열의 원소 포함 여부 판별', '배열이 해당 값을 가지고 있는지 참거짓'
    ])
]

assert len(SUPERVISED_SPECS) == 62, f'Expected 62 supervised specs, got {len(SUPERVISED_SPECS)}'

# 14 Unlabeled Self-Play Discovery Challenges (Learner sees ONLY prompts + oracle_tests, NEVER reference_tokens!)
SELFPLAY_CHALLENGES = [
    {
        'id': 'sp_pos_sum',
        'reference_tokens': ['SIG_ARR_TO_INT','ARR_SUM','ARR_FILTER','PRED_POS','ARG0'],
        'prompts': [
            '배열에서 양수 원소들만 골라 모두 더한 합계를 구해줘',
            '정수 목록 중 0보다 큰 양수만의 총합을 반환하는 함수',
            '음수를 제외하고 양수 값만 합산해 돌려줘',
            '배열 내 양수들의 합을 계산하는 코드'
        ],
        'probe_inputs': [[[-3, 2, 5, -1, 0]], [[-4, -2]], [[]], [[1, 2, 3]], [[0, 10, -5, 7]], [[-1, 8]]]
    },
    {
        'id': 'sp_odd_square_sum',
        'reference_tokens': ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARR_FILTER','PRED_ODD','ARG0'],
        'prompts': [
            '배열에서 홀수 원소만 골라 각각 제곱한 뒤 모두 더한 합을 구해줘',
            '정수 리스트 속 홀수들의 제곱합을 반환하는 함수',
            '홀수만 필터링해서 제곱하고 합산해 돌려줘',
            '목록에서 홀수 값의 제곱 총합을 계산해줘'
        ],
        'probe_inputs': [[[1, 2, 3, 4]], [[-3, 2, 5]], [[2, 4, 6]], [[]], [[1, -1, 2]], [[3, 0, 7]]]
    },
    {
        'id': 'sp_neg_abs_max',
        'reference_tokens': ['SIG_ARR_TO_INT','ARR_MAX','ARR_MAP','FN_ABS','ARR_FILTER','PRED_NEG','ARG0'],
        'prompts': [
            '배열의 음수 원소들에 절댓값을 취한 값 중 최댓값을 구해줘(없으면 null)',
            '음수만 골라 부호를 뗀 크기 가운데 가장 큰 값을 반환하는 함수',
            '목록 속 음수들의 절댓값 최댓값을 돌려줘',
            '음수 요소를 절댓값으로 바꾼 뒤 최댓값을 계산해줘'
        ],
        'probe_inputs': [[[-5, -2, 10]], [[1, 2, 3]], [[]], [[-1, -9, 4]], [[0, -3]], [[-7]]]
    },
    {
        'id': 'sp_even_double_arr',
        'reference_tokens': ['SIG_ARR_TO_ARR','ARR_MAP','FN_DBL','ARR_FILTER','PRED_EVEN','ARG0'],
        'prompts': [
            '배열에서 짝수만 골라 각각 두 배로 만든 새 배열을 반환해줘',
            '짝수 원소만 추출한 뒤 2를 곱한 리스트를 만들어줘',
            '정수 배열 중 짝수만 필터링해 두 배로 변환한 결과',
            '짝수 값만 남겨 두 배로 키운 배열을 돌려줘'
        ],
        'probe_inputs': [[[1, 2, 3, 4]], [[-2, 0, 5]], [[1, 3]], [[]], [[6, -4, 7]], [[2]]]
    },
    {
        'id': 'sp_uniq_sort_desc',
        'reference_tokens': ['SIG_ARR_TO_ARR','ARR_SORT_DESC','ARR_UNIQ','ARG0'],
        'prompts': [
            '배열에서 중복을 제거하고 큰 수부터 내림차순으로 정렬한 배열을 반환해줘',
            '중복 원소를 없앤 뒤 내림차순 정렬한 리스트를 만들어줘',
            '고유한 숫자만 남겨 큰 값부터 나열한 배열',
            '정수 목록 중복 제거 후 내림차순 정렬 결과'
        ],
        'probe_inputs': [[[3, 1, 3, 5, 2]], [[1, 1, 1]], [[]], [[-2, 4, -2, 0]], [[5, 9, 2, 9]], [[0, -1]]]
    },
    {
        'id': 'sp_top_k_desc',
        'reference_tokens': ['SIG_ARR_INT_TO_ARR','ARR_TAKE','ARR_SORT_DESC','ARG0','ARG1'],
        'prompts': [
            '배열을 큰 수부터 내림차순 정렬한 뒤 상위 k개 원소를 반환해줘',
            '정수 목록에서 가장 큰 값 순서대로 앞의 k개를 추려 돌려줘',
            '내림차순 정렬 후 상위 k개 요소를 잘라낸 배열',
            '배열에서 큰 순서로 k개만 뽑아주는 함수'
        ],
        'probe_inputs': [[ [3, 1, 5, 2, 4], 3 ], [ [10, -2, 7], 2 ], [ [1, 2], 0 ], [ [], 3 ], [ [5, 5, 1], 2 ], [ [-5, -1, -3], 1 ]]
    },
    {
        'id': 'sp_prime_filter_sum',
        'reference_tokens': ['SIG_ARR_TO_INT','ARR_SUM','ARR_FILTER','PRED_PRIME','ARG0'],
        'prompts': [
            '배열에서 소수(prime)인 원소들만 골라 모두 더한 합을 구해줘',
            '정수 목록 안의 소수 값들만 합산해 반환하는 함수',
            '소수 원소만 필터링하여 총합을 돌려줘',
            '배열 내 소수들의 합계를 계산하는 코드'
        ],
        'probe_inputs': [[[1, 2, 3, 4, 5, 6]], [[4, 6, 8, 9]], [[-3, 0, 1, 7, 11]], [[]], [[2, 2, 3]], [[10, 13, 15]]]
    },
    {
        'id': 'sp_prime_count_arr',
        'reference_tokens': ['SIG_ARR_TO_INT','ARR_COUNT_IF','PRED_PRIME','ARG0'],
        'prompts': [
            '정수 배열 안에 소수가 몇 개 들어 있는지 개수를 세어 반환해줘',
            '목록에서 소수(prime) 원소의 개수를 구하는 함수',
            '배열 요소 중 소수인 숫자의 총개수를 돌려줘',
            '리스트 내 소수 원소 카운트를 계산해줘'
        ],
        'probe_inputs': [[[2, 3, 4, 5, 9]], [[1, 4, 6, 8]], [[-2, 0, 1, 11, 13]], [[]], [[2, 2, 2]], [[7, 14, 17, 19]]]
    },
    {
        'id': 'sp_sum_squares_2',
        'reference_tokens': ['SIG_INT2_TO_INT','ADD','SQ','ARG0','SQ','ARG1'],
        'prompts': [
            '두 정수 a와 b를 각각 제곱해서 더한 값(a^2 + b^2)을 구해줘',
            '첫 수의 제곱과 두 번째 수의 제곱의 합을 반환하는 함수',
            '두 숫자의 제곱합을 계산해 돌려줘',
            '인자 a, b 각각의 제곱을 합산한 결과'
        ],
        'probe_inputs': [[3, 4], [0, 5], [-2, 3], [-4, -1], [0, 0], [6, 8]]
    },
    {
        'id': 'sp_trim_upper',
        'reference_tokens': ['SIG_STR_TO_STR','STR_UPPER','STR_TRIM','ARG0'],
        'prompts': [
            '문자열의 앞뒤 공백을 제거한 뒤 모두 대문자로 바꾼 문자열을 반환해줘',
            '양끝 빈칸을 없애고 영문을 대문자로 변환하는 함수',
            '입력 문장을 trim 하고 대문자화한 결과를 돌려줘',
            '앞뒤 여백 제거 후 대문자로 바꾼 텍스트'
        ],
        'probe_inputs': [['  hello world  '], ['abc'], ['   '], ['  AbC 12 '], ['hi\n'], ['  jarvis ']]
    },
    {
        'id': 'sp_trim_lower',
        'reference_tokens': ['SIG_STR_TO_STR','STR_LOWER','STR_TRIM','ARG0'],
        'prompts': [
            '문자열의 앞뒤 공백을 제거한 뒤 모두 소문자로 바꾼 문자열을 반환해줘',
            '양끝 빈칸을 없애고 영문을 소문자로 변환하는 함수',
            '입력 문장을 trim 하고 소문자화한 결과를 돌려줘',
            '앞뒤 여백 제거 후 소문자로 바꾼 텍스트'
        ],
        'probe_inputs': [['  HELLO World  '], ['ABC'], ['   '], ['  AbC 12 '], ['HI\n'], ['  JARVIS ']]
    },
    {
        'id': 'sp_rev_words_space',
        'reference_tokens': ['SIG_STR_TO_STR','SARR_JOIN_SPACE','SARR_REV','STR_WORDS','ARG0'],
        'prompts': [
            '문장의 단어 순서를 거꾸로 뒤집어 공백 하나로 다시 이어 붙인 문자열을 반환해줘',
            '공백 기준 단어들을 역순으로 나열해 띄어쓰기로 합치는 함수',
            '단어 순서만 반대로 뒤집어 공백으로 연결해 돌려줘',
            '입력 텍스트의 단어 배열을 뒤집어 공백 결합한 결과'
        ],
        'probe_inputs': [['hello world'], ['  one   two three '], ['single'], ['   '], ['a b c d'], ['jarvis omega ai']]
    },
    {
        'id': 'sp_uniq_len',
        'reference_tokens': ['SIG_ARR_TO_INT','ARR_LEN','ARR_UNIQ','ARG0'],
        'prompts': [
            '배열에서 중복을 제외하고 서로 다른 고유 원소가 몇 개인지 반환해줘',
            '정수 목록의 고유한 숫자 종류 개수를 구하는 함수',
            '중복을 제거한 뒤 남는 원소의 개수를 돌려줘',
            '리스트에 등장하는 서로 다른 값의 총수'
        ],
        'probe_inputs': [[[1, 2, 2, 3, 1]], [[]], [[5, 5, 5]], [[-1, 0, 1, -1]], [[10, 20, 30]], [[0, 0]]]
    },
    {
        'id': 'sp_all_pos',
        'reference_tokens': ['SIG_ARR_TO_BOOL','ARR_ALL','PRED_POS','ARG0'],
        'prompts': [
            '배열의 모든 원소가 0보다 큰 양수인지 확인해 불리언으로 반환해줘',
            '목록 안의 숫자가 전부 양수이면 true를 돌려주는 함수',
            '정수 리스트 원소 전체가 양수인지 판별해줘',
            '하나라도 0 이하가 있으면 false인 전체 양수 검사'
        ],
        'probe_inputs': [[[1, 2, 3]], [[1, 0, 3]], [[-1, 2]], [[]], [[5]], [[10, 20, -3]]]
    }
]

# Frozen Benchmark v1 (72 cases across 3 strict tiers — NEVER used in training or self-play!)
TIER1_SEEN_BENCH = [
    ('add', ['SIG_INT2_TO_INT','ADD','ARG0','ARG1'], '전달받은 두 정수를 합쳐서 결과를 내보내 줘', [[4, 7], [-5, 2], [0, 0], [12, -12], [9, 8], [-3, -6]]),
    ('subtract', ['SIG_INT2_TO_INT','SUB','ARG0','ARG1'], '앞 숫자에서 뒤 숫자를 차감한 값을 계산해 줘', [[10, 3], [-2, 5], [0, 0], [7, 9], [-4, -4], [15, 6]]),
    ('multiply', ['SIG_INT2_TO_INT','MUL','ARG0','ARG1'], '두 정수를 서로 곱셈하여 반환하는 코드를 짜 줘', [[6, 7], [-3, 4], [0, 9], [-2, -5], [8, 1], [5, 5]]),
    ('factorial', ['SIG_INT_TO_INT','FACTORIAL','ARG0'], '음이 아닌 정수 n이 주어질 때 n! 값을 돌려줘', [[0], [1], [4], [5], [6], [-1]]),
    ('gcd', ['SIG_INT2_TO_INT','GCD','ARG0','ARG1'], '두 자연수 혹은 정수의 최대공약수를 찾아 반환해 줘', [[24, 36], [14, 15], [100, 25], [0, 7], [18, 12], [9, 6]]),
    ('lcm', ['SIG_INT2_TO_INT','LCM','ARG0','ARG1'], '주어진 두 정수의 최소공배수를 구해 돌려줘', [[4, 6], [7, 5], [12, 18], [0, 5], [3, 9], [8, 10]]),
    ('is_prime', ['SIG_INT_TO_BOOL','IS_PRIME','ARG0'], '입력된 숫자가 소수에 해당하는지 참·거짓으로 알려줘', [[2], [17], [1], [0], [-5], [15]]),
    ('fib', ['SIG_INT_TO_INT','FIB','ARG0'], '피보나치 수열에서 n번째 위치의 숫자를 구해 줘', [[0], [1], [6], [7], [10], [2]]),
    ('digit_sum', ['SIG_INT_TO_INT','DIGIT_SUM','ARG0'], '정수 각 자리의 숫자를 전부 합한 값을 반환해 줘', [[123], [0], [-405], [99], [7], [1001]]),
    ('sum_1_to_n', ['SIG_INT_TO_INT','SUM_1_TO_N','ARG0'], '1부터 입력 정수 n까지 차례대로 더한 합을 구해 줘', [[5], [10], [1], [0], [-3], [20]]),
    ('divides', ['SIG_INT2_TO_BOOL','DIVIDES','ARG0','ARG1'], '첫 번째 정수가 두 번째 정수로 나머지 없이 나누어지는지 확인해 줘', [[12, 3], [12, 5], [0, 4], [7, 0], [-10, 2], [9, 3]]),
    ('abs_diff', ['SIG_INT2_TO_INT','ABS_DIFF','ARG0','ARG1'], '두 수 a, b가 얼마나 떨어져 있는지 절댓값 차이를 구해 줘', [[3, 10], [10, 3], [-2, 4], [5, 5], [0, -7], [-3, -8]]),
    ('array_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARG0'], '정수 배열 안의 숫자를 빠짐없이 더한 합계를 알려줘', [[[1, 2, 3, 4]], [[]], [[-5, 5]], [[10]], [[-2, -3, -1]], [[7, 0, 3]]]),
    ('array_product', ['SIG_ARR_TO_INT','ARR_PROD','ARG0'], '목록에 담긴 모든 정수를 곱한 결과를 돌려줘', [[[2, 3, 4]], [[]], [[5, 0, 2]], [[-2, 3]], [[-2, -3]], [[7]]]),
    ('second_max', ['SIG_ARR_TO_INT','ARR_SECOND_MAX','ARG0'], '배열에서 중복을 제외하고 두 번째로 큰 숫자를 찾아 줘', [[[5, 1, 5, 3]], [[10, 20, 30]], [[4, 4]], [[7]], [[]], [[-5, -1, -3]]]),
    ('max_subarray', ['SIG_ARR_TO_INT','ARR_MAX_SUBARRAY','ARG0'], '정수 배열의 연속 구간들 가운데 합이 가장 큰 값을 구해 줘', [[[-2, 1, -3, 4, -1, 2, 1, -5, 4]], [[-3, -1, -2]], [[5, 4, -1, 7, 8]], [[]], [[3]], [[-2, 5, -1, 4]]]),
    ('lis_len', ['SIG_ARR_TO_INT','ARR_LIS_LEN','ARG0'], '순서를 유지하며 점차 커지는 부분수열의 최대 길이를 반환해 줘', [[[10, 9, 2, 5, 3, 7, 101, 18]], [[0, 1, 0, 3, 2, 3]], [[7, 7, 7]], [[]], [[1, 2, 3, 4]], [[5, 4, 3, 2]]]),
    ('array_mode', ['SIG_ARR_TO_INT','ARR_MODE','ARG0'], '숫자 목록에서 빈도가 제일 높은 최빈 원소를 반환해 줘', [[[1, 2, 2, 3]], [[4, 1, 4, 1, 4]], [[]], [[-2, -2, 3]], [[9]], [[3, 5, 3, 5]]]),
    ('prefix_sum', ['SIG_ARR_TO_ARR','ARR_PREFIX_SUM','ARG0'], '배열 첫 원소부터 현재 위치까지의 누적합 배열을 만들어 줘', [[[1, 2, 3, 4]], [[-1, 3, -2, 5]], [[]], [[7]], [[0, 0, 2]], [[5, -5, 5]]]),
    ('two_sum', ['SIG_ARR_INT_TO_BOOL','ARR_TWO_SUM','ARG0','ARG1'], '배열의 서로 다른 두 위치 원소를 더해 target이 되는지 알려줘', [[ [2, 7, 11, 15], 9 ], [ [3, 2, 4], 6 ], [ [3, 3], 6 ], [ [3], 6 ], [ [1, 2, 3], 7 ], [ [-2, 5, 8], 3 ]]),
    ('binary_search', ['SIG_ARR_INT_TO_INT','ARR_BIN_SEARCH','ARG0','ARG1'], '오름차순 배열에서 값 k가 처음 등장하는 인덱스를 이진탐색으로 찾아 줘', [[ [1, 3, 5, 7, 9], 5 ], [ [1, 3, 5, 7], 2 ], [ [], 1 ], [ [2, 4, 4, 6], 4 ], [ [-5, 0, 3], -5 ], [ [1, 2, 3], 3 ]]),
    ('prime_list', ['SIG_INT_TO_ARR','PRIME_LIST','ARG0'], '입력 정수 n 이하인 소수들을 모두 배열에 담아 돌려줘', [[10], [2], [1], [0], [20], [7]]),
    ('palindrome', ['SIG_STR_TO_BOOL','STR_IS_PALINDROME','ARG0'], '주어진 텍스트가 앞뒤 대칭인 회문인지 판별해 줘', [['racecar'], ['hello'], [''], ['가나가'], ['abba'], ['ab']]),
    ('brackets_valid', ['SIG_STR_TO_BOOL','STR_BRACKETS_VALID','ARG0'], '문자열 속 괄호들이 올바르게 열리고 닫혔는지 확인해 줘', [['({[]})'], ['([)]'], ['((('], [''], ['a+(b*c)-[d]'], ['}{']]),
    ('anagram', ['SIG_STR2_TO_BOOL','STR_ANAGRAM','ARG0','ARG1'], '두 단어가 글자 구성만 바꾼 애너그램 관계인지 확인해 줘', [['listen', 'silent'], ['hello', 'world'], ['Dormitory', 'Dirty room'], ['', ''], ['abc', 'ab'], ['rat', 'tar']]),
    ('edit_distance', ['SIG_STR2_TO_INT','STR_EDIT_DIST','ARG0','ARG1'], '첫 문자열을 두 번째 문자열로 바꾸는 최소 편집 거리를 구해 줘', [['kitten', 'sitting'], ['flaw', 'lawn'], ['', 'abc'], ['same', 'same'], ['ab', 'ba'], ['a', '']]),
    ('vowel_count', ['SIG_STR_TO_INT','STR_VOWEL_COUNT','ARG0'], '영어 문장 안에 들어 있는 모음 글자의 총개수를 세어 줘', [['Hello World'], ['rhythm'], ['AEIOU'], [''], ['Jarvis AI'], ['banana']]),
    ('even_square_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARR_FILTER','PRED_EVEN','ARG0'], '정수 배열에서 짝수만 추려 제곱한 값들의 총합을 반환해 줘', [[[1, 2, 3, 4]], [[-2, 3, 6]], [[1, 3, 5]], [[]], [[0, 2]], [[-4, -2, 1]]]),
    ('pos_double_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_DBL','ARR_FILTER','PRED_POS','ARG0'], '배열 속 양수 원소들을 두 배로 불린 다음 모두 합쳐 줘', [[[-3, 2, 4]], [[-5, 0]], [[1, 3, 5]], [[]], [[10, -2]], [[7]]]),
    ('unique_sort_asc', ['SIG_ARR_TO_ARR','ARR_SORT_ASC','ARR_UNIQ','ARG0'], '목록의 중복 숫자를 지우고 작은 값부터 차례로 정렬해 줘', [[[4, 1, 4, 2, 1]], [[]], [[3, 3, 3]], [[-1, -5, 0, -1]], [[9, 2, 7]], [[1, 2]]]),
    ('norm_palindrome', ['SIG_STR_TO_BOOL','STR_IS_PALINDROME','STR_LOWER','STR_REMOVE_SPACE','ARG0'], '띄어쓰기와 대소문자 차이를 무시했을 때 회문인지 검사해 줘', [['Race Car'], ['Was it a car or a cat I saw'[:11]], ['hello world'], ['A Santa at NASA'], [''], ['Ab ba']]),
    ('reverse_words_hyphen', ['SIG_STR_TO_STR','SARR_JOIN_HYPHEN','SARR_REV','STR_WORDS','STR_LOWER','ARG0'], '문장을 소문자 단어로 나눈 뒤 역순으로 하이픈 연결해 줘', [['  Hello   World  '], ['One Two Three'], ['Single'], [''], ['Alpha BETA'], ['Go Jarvis']])
]

TIER2_SELFPLAY_BENCH = [
    ('sp_pos_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_FILTER','PRED_POS','ARG0'], '숫자 목록에서 0보다 큰 양수 값들만 합산해 알려줘', [[[-2, 3, 7, -1]], [[-5, 0]], [[]], [[4, 6]], [[1, -1, 2]], [[10]]]),
    ('sp_pos_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_FILTER','PRED_POS','ARG0'], '입력 배열 중 양의 정수만 골라 더한 합을 구해 줘', [[[5, -3, 8, 0]], [[-1, -2]], [[2, 2, 2]], [[]], [[-9, 4]], [[3, 1]]]),
    ('sp_odd_square_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARR_FILTER','PRED_ODD','ARG0'], '정수 목록에서 홀수 값만 골라 제곱한 뒤 합계를 내 줘', [[[1, 2, 3, 5]], [[2, 4, 8]], [[-3, 2, 1]], [[]], [[7]], [[0, -5, 2]]]),
    ('sp_odd_square_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARR_FILTER','PRED_ODD','ARG0'], '배열 안의 홀수 원소들을 제곱하여 전부 합친 값을 돌려줘', [[[3, 4, 5]], [[0, 2]], [[-1, -3]], [[]], [[2, 9]], [[1, 1, 2]]]),
    ('sp_neg_abs_max', ['SIG_ARR_TO_INT','ARR_MAX','ARR_MAP','FN_ABS','ARR_FILTER','PRED_NEG','ARG0'], '배열에서 음수만 추려 절댓값으로 바꾼 뒤 가장 큰 수를 찾아 줘', [[[-8, -2, 15]], [[3, 5]], [[]], [[-1, -4, 0]], [[-12]], [[0, 2]]]),
    ('sp_even_double_arr', ['SIG_ARR_TO_ARR','ARR_MAP','FN_DBL','ARR_FILTER','PRED_EVEN','ARG0'], '숫자 리스트에서 짝수 원소만 남겨 두 배로 만든 배열을 돌려줘', [[[1, 2, 4, 5]], [[3, 7]], [[-4, 0, 3]], [[]], [[6, 8]], [[-2]]]),
    ('sp_even_double_arr', ['SIG_ARR_TO_ARR','ARR_MAP','FN_DBL','ARR_FILTER','PRED_EVEN','ARG0'], '짝수만 추출해서 2배 한 새 정수 배열을 만들어 줘', [[[2, 3, 6]], [[1]], [[]], [[0, -6, 5]], [[10, 4]], [[-1, -2]]]),
    ('sp_uniq_sort_desc', ['SIG_ARR_TO_ARR','ARR_SORT_DESC','ARR_UNIQ','ARG0'], '중복된 숫자를 한 번씩만 남기고 큰 순서대로 정렬한 배열을 구해 줘', [[[2, 5, 2, 1, 5]], [[]], [[4, 4]], [[-3, 0, -3, 2]], [[1, 9, 3]], [[7]]]),
    ('sp_uniq_sort_desc', ['SIG_ARR_TO_ARR','ARR_SORT_DESC','ARR_UNIQ','ARG0'], '배열 중복 원소를 제거한 다음 내림차순으로 정렬해 돌려줘', [[[1, 3, 2, 3]], [[5, 5, 5]], [[-1, -5, -1]], [[]], [[8, 2, 8, 10]], [[0]]]),
    ('sp_top_k_desc', ['SIG_ARR_INT_TO_ARR','ARR_TAKE','ARR_SORT_DESC','ARG0','ARG1'], '정수 배열을 큰 값부터 정렬해 앞에서 k개만 잘라 돌려줘', [[ [4, 1, 9, 2, 7], 2 ], [ [5, 3, 8], 1 ], [ [1, 2, 3], 0 ], [ [], 2 ], [ [-2, -8, -1], 2 ], [ [6, 6, 2], 2 ]]),
    ('sp_top_k_desc', ['SIG_ARR_INT_TO_ARR','ARR_TAKE','ARR_SORT_DESC','ARG0','ARG1'], '목록에서 가장 큰 숫자 순으로 상위 k개 원소를 반환해 줘', [[ [10, 30, 20, 40], 3 ], [ [2, 1], 5 ], [ [7, 3], 1 ], [ [], 1 ], [ [0, -1, 5], 2 ], [ [9], 1 ]]),
    ('sp_prime_filter_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_FILTER','PRED_PRIME','ARG0'], '숫자 배열 속 소수(prime)들만 골라 합산한 결과를 돌려줘', [[[2, 4, 5, 9, 11]], [[1, 6, 8]], [[]], [[-5, 2, 3]], [[7, 7, 4]], [[13, 15]]]),
    ('sp_prime_count_arr', ['SIG_ARR_TO_INT','ARR_COUNT_IF','PRED_PRIME','ARG0'], '배열 원소 가운데 소수가 총 몇 개인지 세어 반환해 줘', [[[2, 3, 5, 8, 10]], [[0, 1, 4, 9]], [[]], [[11, 13, 17]], [[-3, 2]], [[6, 7, 8]]]),
    ('sp_sum_squares_2', ['SIG_INT2_TO_INT','ADD','SQ','ARG0','SQ','ARG1'], '입력된 두 정수 각각의 제곱을 더해 반환해 줘', [[2, 5], [3, -4], [0, 0], [-3, -3], [1, 7], [8, 0]]),
    ('sp_sum_squares_2', ['SIG_INT2_TO_INT','ADD','SQ','ARG0','SQ','ARG1'], 'a 제곱 더하기 b 제곱 값을 계산하는 함수를 작성해 줘', [[5, 12], [0, 4], [-2, 6], [1, 1], [-5, 0], [4, 3]]),
    ('sp_trim_upper', ['SIG_STR_TO_STR','STR_UPPER','STR_TRIM','ARG0'], '문장 양끝 여백을 잘라내고 알파벳을 전부 대문자로 바꿔 줘', [['  hello  '], ['  Jarvis AI '], [''], ['   '], ['abc def'], ['  ok! ']]),
    ('sp_trim_lower', ['SIG_STR_TO_STR','STR_LOWER','STR_TRIM','ARG0'], '문장 앞뒤 빈칸을 지우고 모든 영문자를 소문자로 만들어 줘', [['  HELLO  '], ['  Jarvis AI '], [''], ['   '], ['ABC DEF'], ['  OK! ']]),
    ('sp_rev_words_space', ['SIG_STR_TO_STR','SARR_JOIN_SPACE','SARR_REV','STR_WORDS','ARG0'], '공백으로 구분된 단어들의 순서를 반대로 뒤집어 띄어쓰기로 이어 줘', [['alpha beta gamma'], ['  hi   there '], ['solo'], [''], ['1 2 3'], ['coding super ai']]),
    ('sp_uniq_len', ['SIG_ARR_TO_INT','ARR_LEN','ARR_UNIQ','ARG0'], '정수 리스트에 서로 다른 숫자가 몇 종류 있는지 개수를 구해 줘', [[[3, 1, 3, 2, 1]], [[]], [[8, 8, 8]], [[-2, 0, 2]], [[1, 2, 3, 4]], [[0, 0, 1]]]),
    ('sp_all_pos', ['SIG_ARR_TO_BOOL','ARR_ALL','PRED_POS','ARG0'], '리스트 안의 모든 정수가 양수인지 검사해서 참·거짓을 반환해 줘', [[[2, 5, 9]], [[2, 0, 5]], [[-1, 3]], [[]], [[1]], [[4, -2, 7]]])
]

# Tier 3: 10 Strictly Held-Out Novel Compositional Tasks (2 phrasings each = 20 cases) — NEVER in supervised OR self-play!
TIER3_NOVEL_BENCH = [
    ('novel_odd_double_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_DBL','ARR_FILTER','PRED_ODD','ARG0'],
     '배열에서 홀수 원소만 골라 두 배로 만든 뒤 모두 더한 합계를 구해줘',
     [[[1, 2, 3, 4]], [[-3, 2, 5]], [[2, 4, 6]], [[]], [[7, 0]], [[1, 1, 2]]]),
    ('novel_odd_double_sum', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_DBL','ARR_FILTER','PRED_ODD','ARG0'],
     '정수 목록 중 홀수만 2배 해서 합산한 값을 반환해줘',
     [[[3, 5, 2]], [[0, 8]], [[-1, 3, 4]], [[]], [[9]], [[2, 7, -5]]]),

    ('novel_pos_square_max', ['SIG_ARR_TO_INT','ARR_MAX','ARR_MAP','FN_SQ','ARR_FILTER','PRED_POS','ARG0'],
     '배열에서 양수 원소들만 골라 제곱한 값 중 최댓값을 반환해줘',
     [[[-10, 2, 4, -1]], [[-5, 0]], [[3]], [[]], [[1, 5, 2]], [[0, 7, -9]]]),
    ('novel_pos_square_max', ['SIG_ARR_TO_INT','ARR_MAX','ARR_MAP','FN_SQ','ARR_FILTER','PRED_POS','ARG0'],
     '양수만 필터링해 제곱한 뒤 가장 큰 값을 돌려줘(없으면 null)',
     [[[-8, 3, 6]], [[-2, -1]], [[1, 2]], [[]], [[5, -7]], [[4, 0]]]),

    ('novel_even_count', ['SIG_ARR_TO_INT','ARR_COUNT_IF','PRED_EVEN','ARG0'],
     '정수 배열 안에 들어 있는 짝수 원소의 개수를 세어 반환해줘',
     [[[1, 2, 4, 6, 7]], [[1, 3, 5]], [[0, -2, 3]], [[]], [[2, 2]], [[-4, -1, 8]]]),
    ('novel_even_count', ['SIG_ARR_TO_INT','ARR_COUNT_IF','PRED_EVEN','ARG0'],
     '숫자 목록에서 짝수가 몇 개인지 카운트해 돌려줘',
     [[[2, 5, 8, 10]], [[7, 9]], [[0]], [[]], [[-6, 1, 4]], [[3, 2]]]),

    ('novel_neg_filter_rev', ['SIG_ARR_TO_ARR','ARR_REV','ARR_FILTER','PRED_NEG','ARG0'],
     '배열에서 음수 원소만 남긴 뒤 순서를 거꾸로 뒤집은 배열을 반환해줘',
     [[[-1, 2, -3, 4, -5]], [[1, 2, 0]], [[]], [[-2, -8]], [[5, -4, -1]], [[0, -7]]]),
    ('novel_neg_filter_rev', ['SIG_ARR_TO_ARR','ARR_REV','ARR_FILTER','PRED_NEG','ARG0'],
     '음수만 추출해 역순으로 나열한 정수 리스트를 만들어줘',
     [[[-10, 3, -2, -6]], [[0, 4]], [[-5]], [[]], [[2, -1, 3, -9]], [[-3, -4]]]),

    ('novel_cube_diff', ['SIG_INT2_TO_INT','SUB','CUBE','ARG0','CUBE','ARG1'],
     '첫 번째 정수의 세제곱에서 두 번째 정수의 세제곱을 뺀 값을 구해줘',
     [[3, 2], [2, 3], [0, 0], [-2, 1], [4, 0], [5, 3]]),
    ('novel_cube_diff', ['SIG_INT2_TO_INT','SUB','CUBE','ARG0','CUBE','ARG1'],
     'a의 세제곱 빼기 b의 세제곱(a^3 - b^3) 결과를 반환해줘',
     [[4, 2], [1, 3], [-1, -2], [0, 2], [3, 3], [5, 1]]),

    ('novel_gcd_plus_lcm', ['SIG_INT2_TO_INT','ADD','GCD','ARG0','ARG1','LCM','ARG0','ARG1'],
     '두 정수의 최대공약수와 최소공배수를 더한 값을 구해줘',
     [[6, 8], [12, 18], [5, 7], [4, 4], [3, 9], [10, 15]]),
    ('novel_gcd_plus_lcm', ['SIG_INT2_TO_INT','ADD','GCD','ARG0','ARG1','LCM','ARG0','ARG1'],
     'a와 b의 GCD와 LCM의 합을 계산해 반환해줘',
     [[8, 12], [7, 14], [3, 5], [6, 9], [2, 10], [9, 12]]),

    ('novel_trim_rev', ['SIG_STR_TO_STR','STR_REV','STR_TRIM','ARG0'],
     '문자열 앞뒤 공백을 제거한 다음 글자 순서를 거꾸로 뒤집어 반환해줘',
     [['  abc  '], ['  hello world '], [''], ['   '], ['  가나다 '], ['x']]),
    ('novel_trim_rev', ['SIG_STR_TO_STR','STR_REV','STR_TRIM','ARG0'],
     '양끝 빈칸을 없앤 뒤 역순으로 뒤집은 텍스트를 돌려줘',
     [['  jarvis '], ['  ab cd  '], ['a'], ['  '], [' 12345 '], ['hi']]),

    ('novel_uniq_word_count', ['SIG_STR_TO_INT','SARR_LEN','SARR_UNIQ','STR_WORDS','STR_LOWER','ARG0'],
     '문장을 소문자로 바꾼 뒤 중복을 제외한 고유 단어의 개수를 구해줘',
     [['Hello hello world'], ['One two three two'], [''], ['   '], ['A a A b'], ['Go Jarvis go']]),
    ('novel_uniq_word_count', ['SIG_STR_TO_INT','SARR_LEN','SARR_UNIQ','STR_WORDS','STR_LOWER','ARG0'],
     '대소문자 구분 없이 문장에 등장하는 서로 다른 단어 수를 세어 돌려줘',
     [['Apple banana apple'], ['cat dog bird'], ['  test  TEST '], [''], ['hi there hi'], ['x y z x']]),

    ('novel_sort_asc_take', ['SIG_ARR_INT_TO_ARR','ARR_TAKE','ARR_SORT_ASC','ARG0','ARG1'],
     '배열을 작은 수부터 오름차순 정렬한 뒤 앞에서 k개 원소를 반환해줘',
     [[ [5, 1, 4, 2, 3], 3 ], [ [10, -2, 7], 2 ], [ [3, 1], 0 ], [ [], 2 ], [ [-1, -5, 0], 2 ], [ [4, 4, 1], 2 ]]),
    ('novel_sort_asc_take', ['SIG_ARR_INT_TO_ARR','ARR_TAKE','ARR_SORT_ASC','ARG0','ARG1'],
     '정수 목록에서 가장 작은 값 순서대로 상위 k개를 추려 돌려줘',
     [[ [9, 3, 7, 1], 2 ], [ [2, 8, 5], 1 ], [ [4, 2], 5 ], [ [], 1 ], [ [0, -3, 2], 2 ], [ [6], 1 ]]),

    ('novel_any_prime', ['SIG_ARR_TO_BOOL','ARR_ANY','PRED_PRIME','ARG0'],
     '정수 배열 안에 소수(prime)가 하나라도 포함되어 있는지 불리언으로 반환해줘',
     [[[4, 6, 7, 8]], [[1, 4, 6, 9]], [[]], [[2]], [[-3, 0, 1]], [[10, 15, 11]]]),
    ('novel_any_prime', ['SIG_ARR_TO_BOOL','ARR_ANY','PRED_PRIME','ARG0'],
     '숫자 목록 중 소수인 원소가 존재하는지 확인해 참·거짓을 돌려줘',
     [[[8, 9, 13]], [[0, 1, 4]], [[2, 4]], [[]], [[-5, 12]], [[9, 15, 21]]])
]

def eval_cases_via_node(items):
    payload = json.dumps(items, ensure_ascii=False)
    script = """
    const AST = require('./neuro-symbolic-ast');
    const items = JSON.parse(process.argv[1]);
    const out = items.map(item => {
      const parsed = AST.parseAST(item.tokens);
      if (parsed.error) throw new Error(item.id + ': ' + parsed.error);
      return item.inputs.map(args => ({ args, output: AST.run(parsed, args) }));
    });
    process.stdout.write(JSON.stringify(out));
    """
    res = subprocess.run(['node', '-e', script, payload], cwd=R, check=True, capture_output=True, text=True)
    return json.loads(res.stdout)

def main():
    v1_bench = json.loads((R / 'training/coding-benchmark-v1.json').read_text())
    v1_fresh = json.loads((R / 'training/transformer-fresh-probes.json').read_text())
    all_bench_prompts = (
        {x[2] for x in TIER1_SEEN_BENCH} |
        {x[2] for x in TIER2_SELFPLAY_BENCH} |
        {x[2] for x in TIER3_NOVEL_BENCH} |
        {c['prompt'] for c in v1_bench['cases']} |
        {c['prompt'] for c in v1_fresh['cases']}
    )

    supervised_tasks = []
    for tid, toks, cores in SUPERVISED_SPECS:
        tr, va = expand_prompts(cores, forbidden=all_bench_prompts)
        supervised_tasks.append({
            'id': tid,
            'tokens': toks,
            'train': tr,
            'validation': va
        })

    sp_eval_req = [{'id': c['id'], 'tokens': c['reference_tokens'], 'inputs': c['probe_inputs']} for c in SELFPLAY_CHALLENGES]
    sp_oracles = eval_cases_via_node(sp_eval_req)
    selfplay_out = []
    for c, oracle in zip(SELFPLAY_CHALLENGES, sp_oracles):
        selfplay_out.append({
            'id': c['id'],
            'prompts': c['prompts'],
            'oracle_tests': oracle,
            'audit_only_reference_tokens': c['reference_tokens']
        })

    all_bench_raw = (
        [('tier1_seen', x) for x in TIER1_SEEN_BENCH] +
        [('tier2_selfplay', x) for x in TIER2_SELFPLAY_BENCH] +
        [('tier3_novel', x) for x in TIER3_NOVEL_BENCH]
    )
    bench_req = [{'id': b[0], 'tokens': b[1], 'inputs': b[3]} for _, b in all_bench_raw]
    bench_oracles = eval_cases_via_node(bench_req)

    # Verify zero prompt overlap between train/val/selfplay and frozen benchmark!
    seen_prompts = set()
    for t in supervised_tasks:
        seen_prompts.update(t['train'])
        seen_prompts.update(t['validation'])
    for c in selfplay_out:
        seen_prompts.update(c['prompts'])

    bench_cases = []
    for (tier, (tid, toks, prompt, _)), oracle in zip(all_bench_raw, bench_oracles):
        assert prompt not in seen_prompts, f'Benchmark prompt leaked: {prompt}'
        bench_cases.append({
            'id': tid,
            'tier': tier,
            'prompt': prompt,
            'reference_tokens': toks,
            'examples': oracle[:3],        # 3 user-facing examples for Pass@8 / CEGIS
            'oracle_tests': oracle         # Full 6-case oracle suite for strict semantic evaluation!
        })

    curriculum = {
        'schema': 1,
        'note': 'Foundation supervised tasks (52) + Unlabeled Self-Play challenges (14). Self-play trainer only reads prompts and oracle_tests.',
        'supervised_tasks': supervised_tasks,
        'selfplay_challenges': selfplay_out
    }
    benchmark = {
        'schema': 1,
        'note': 'Frozen 72-case Omega benchmark across 3 strict tiers: 32 seen-family new phrasings, 20 self-play-family new phrasings, 20 strictly novel unseen compositions.',
        'cases': bench_cases
    }

    (R / 'training/omega-curriculum.json').write_text(json.dumps(curriculum, ensure_ascii=False, indent=2) + '\n')
    (R / 'training/omega-benchmark-v1.json').write_text(json.dumps(benchmark, ensure_ascii=False, indent=2) + '\n')
    total_tr = sum(len(t['train']) for t in supervised_tasks)
    total_va = sum(len(t['validation']) for t in supervised_tasks)
    print(f'BUILT omega-curriculum.json: {len(supervised_tasks)} supervised tasks ({total_tr} train, {total_va} val prompts), {len(selfplay_out)} self-play challenges')
    print(f'BUILT omega-benchmark-v1.json: {len(bench_cases)} frozen cases (32 tier1, 20 tier2, 20 tier3)')

if __name__ == '__main__':
    main()
