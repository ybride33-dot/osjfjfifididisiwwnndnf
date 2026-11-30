#!/usr/bin/env python3
"""
J.A.R.V.I.S × ULTRON Omega-Apex v10 — Olympiad & Advanced Paradigm Neural Brain Trainer
Trains `OmegaApexBrainV10` (~1.56M parameters, Int8 Base64 `coding-apex-weights.json`, schema=10).

Predicts 8 major Gold/Platinum/Hard algorithmic families × 3 sub-paradigms = 24 unseen paradigms:
  - fam_head (9 classes: 0 = NONE_FALLBACK, 1..8 = Apex Families):
      1: APEX_PARAM_BSEARCH   (Wood cutter #2805, Router max-min dist #2110, Min ship capacity #1011)
      2: APEX_GRAPH_ADV       (Floyd-Warshall #11404, Bellman-Ford #11657, Multi-source Rotting BFS #7576)
      3: APEX_RANGE_WINDOW    (2D Prefix rect sums #11660, Fixed-k max window sum, Subarray product < k #713)
      4: APEX_DP_GOLD         (Coin change combinations #2293, Longest palindromic subseq #516, Equal subset partition #416)
      5: APEX_STRING_STACK    (Decode bracket string `3[a2[c]]` #394, Group anagrams #49, Min window substring #76)
      6: APEX_GREEDY_COLLIDE  (Gas station tour #134, Jump game II min jumps #45, Asteroid collision #735)
      7: APEX_MATH_BIT        (Fast mod pow `a^b mod m` #1629, Prime sieve count `<= n`, Single unique XOR #136)
      8: APEX_HEAP_INTERVAL   (Kth largest element #215, Top-k frequent elements #347, Insert & merge interval #57)
  - sub_head (3 sub-modes per family: 0, 1, 2)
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

SEED = 20261130
random.seed(SEED)
torch.manual_seed(SEED)

WORD_BUCKETS = 3584
CHAR_BUCKETS = 1792
D = 176
FF = 576
ENC_L = 3

JOSA_SET = set("은는이가을를의에로와과도만에서부터까지마저조차")

APEX_SPECS = [
    # Family 1: Parametric Binary Search
    (1, 0, "BSEARCH_WOOD_CUTTER", [
        "[[나무 높이 배열|나무들의 높이 trees|목재 길이 배열]]과 [[필요한 나무 길이|가져갈 목표 길이|최소 확보량]] M이 주어질 때 [[적어도 M만큼|M 이상]]의 나무를 얻기 위한 [[절단기 설정 최대 높이|톱날의 최댓값]]를 [[이분탐색으로|매개변수 탐색으로|구하는 함수]] [[짜줘|반환하시오]]",
        "높이 H로 [[나무를 자르면|절단하면]] H보다 큰 부분만 얻는다고 할 때 [[합이 M 이상이 되도록 하는 최대 절단 높이|나무 자르기 최대 높이]]를 [[구하시오|작성해줘]]",
    ], [
        "나무 높이 목록과 필요한 총 길이 M이 주어질 때 절단기에 설정할 수 있는 높이의 최댓값을 구하는 함수를 짜줘",
        "적어도 M미터의 나무를 집에 가져가기 위해 설정 가능한 톱날 최대 정수 높이를 이분 탐색으로 구하시오",
    ]),
    (1, 1, "BSEARCH_ROUTER_MAX_MIN_DIST", [
        "[[집들의 좌표|수직선 위 좌표 배열|설치 가능 위치]]와 [[공유기 개수|설치할 기기 수]] k가 주어질 때 [[가장 인접한 두 공유기 사이 거리|이웃한 두 지점 간 최소 거리]]를 [[최대화한 값|가장 크게 했을 때의 거리]]을 [[구하는 함수 짜줘|반환하시오]]",
        "[[공유기 설치|징검다리 배치]] 문제: 좌표 배열에 k개를 배치해 [[인접 최소 거리의 최댓값|최소 간격의 최대치]]를 [[계산하시오|구해줘]]",
    ], [
        "수직선 좌표 배열에 공유기 k개를 설치할 때 가장 가까운 두 공유기 사이의 최대 거리를 구하는 코드 짜줘",
        "좌표 목록과 배치 개수 C가 주어질 때 인접한 두 장치 간 최소 거리를 최대로 만드는 값을 반환하시오",
    ]),
    (1, 2, "BSEARCH_MIN_SHIP_CAPACITY", [
        "[[화물 무게 배열|택배 상자 무게 weights]]을 **순서대로** 실어 [[D일 이내|주어진 일수 days 안에]] 모두 운송하려 할 때 필요한 [[선박의 최소 하루 적재 용량|최소 배 용량]]을 [[구하는 함수 짜줘|반환하시오]]",
        "컨베이어 벨트 위 [[화물들을 순서 변경 없이|짐을 차례대로]] days일 안에 다 보내기 위한 [[하루 최소 적재 한도|최소 운송 용량]]를 [[계산해줘|구하시오]]",
    ], [
        "택배 무게 배열을 순서대로 실어 days일 이내에 전부 배송할 수 있는 배의 최소 적재 용량을 구하는 함수 짜줘",
        "짐 무게 목록 weights와 제한 일수 D가 주어질 때 하루 최소 운반 용량을 매개변수 이분탐색으로 구하시오",
    ]),

    # Family 2: Advanced Graph & Multi-Source BFS
    (2, 0, "GRAPH_FLOYD_WARSHALL", [
        "정점 개수 n과 [[방향 가중치 간선 목록|간선 배열 edges [u,v,w]]]이 주어질 때 [[모든 정점 쌍 사이의 최단 거리|전체 쌍 최단 경로]] 2차원 행렬(도달 불가 -1, 자기 자신 0)을 구하는 [[플로이드-워셜|Floyd-Warshall]] 함수를 [[짜줘|작성하시오]]",
        "[[플로이드 워셜 알고리즘|모든 도시 쌍 최단거리]]으로 0번부터 n-1번까지 [[전 정점 쌍 최단비용 행렬|모든 쌍 최단거리 표]]을 [[반환하시오|구해줘]]",
    ], [
        "정점 수 n과 가중치 간선 배열이 주어질 때 플로이드-워셜로 모든 정점 쌍 간 최단거리 2차원 배열을 구해줘",
        "모든 도시에서 다른 모든 도시로 가는 최단 거리를 구하되 갈 수 없으면 -1로 채운 행렬을 반환하시오",
    ]),
    (2, 1, "GRAPH_BELLMAN_FORD", [
        "[[음수 가중치 간선|음의 비용 간선]]이 포함된 그래프(정점 n개, 간선 `[u,v,w]`, 시작점 0)에서 [[벨만-포드|Bellman-Ford]]로 최단거리 배열을 구하되 [[음수 사이클이 존재하면 [-1]|무한히 작아지는 음의 순환이 있으면 [-1]]]을 [[반환하는 함수 짜줘|출력하시오]]",
        "[[벨만 포드 최단경로|타임머신 음수 간선 최단거리]]: 0번 정점 출발 최단거리(도달 불가 -1, 음수 사이클 [-1])를 [[구하시오|구현해줘]]",
    ], [
        "음수 가중치가 있는 방향 그래프에서 벨만-포드 알고리즘으로 0번 출발 최단거리 배열(음수 사이클 시 [-1])을 짜줘",
        "정점 n과 음수 비용 포함 간선들이 주어질 때 음의 사이클 여부를 판별하고 최단거리를 구하는 함수를 작성하시오",
    ]),
    (2, 2, "GRAPH_ROTTING_MULTI_BFS", [
        "2차원 상자 격자에서 [[익은 토마토(2)|썩은 오렌지(2)]]가 매일 상하좌우 인접한 [[안 익은 토마토(1)|신선한 오렌지(1)]]를 익게 할 때 [[모든 토마토가 익는 최소 일수|전부 익기까지 걸리는 최소 날짜]](불가능하면 -1)를 [[구하는 함수 짜줘|반환하시오]]",
        "격자 내 여러 개의 2에서 동시에 퍼져나가 모든 1을 변화시키는 [[다중 시작점 BFS 최소 일수|토마토 숙성 최소 시간]]를 [[구하시오|작성해줘]]",
    ], [
        "격자에 2(익은 토마토), 1(안 익은 토마토), 0(빈칸)이 주어질 때 모두 익는 최소 일수(불가능 시 -1)를 구해줘",
        "썩은 오렌지(2)가 매분 상하좌우의 신선한 오렌지(1)를 감염시킬 때 전부 썩는 최소 시간(불가 시 -1)을 반환하시오",
    ]),

    # Family 3: Range Sums & Sliding Windows
    (3, 0, "PREFIX_2D_RECT_SUMS", [
        "2차원 숫자 행렬 `grid`와 직사각형 영역 쿼리 목록 `queries` (`[r1, c1, r2, c2]` 0-based 포함)가 주어질 때 [[각 직사각형 구간의 원소 합|2차원 누적합 쿼리 결과 배열]]을 [[고속으로 구하는 함수 짜줘|반환하시오]]",
        "[[2차원 구간 합|2D Prefix Sum]]을 전처리해 여러 개의 `[r1, c1, r2, c2]` 부분 행렬 합계를 배열로 [[반환하는 코드 짜줘|구하시오]]",
    ], [
        "2차원 배열과 [r1, c1, r2, c2] 구간 쿼리 배열이 주어질 때 각 직사각형 영역의 합을 2차원 누적합으로 구해줘",
        "행렬 grid에서 여러 직사각형 범위의 합계를 O(1) 질의로 처리해 결과 배열을 반환하는 함수를 작성하시오",
    ]),
    (3, 1, "SLIDING_FIXED_K_MAX_SUM", [
        "정수 배열과 윈도우 크기 `k`가 주어질 때 [[연속된 k개 원소의 합 중 최댓값|길이 k인 고정 슬라이딩 윈도우 최대 합]]을 [[구하는 함수 짜줘|반환하시오]]",
        "배열에서 [[정확히 연속 k개|연달아 이어진 k일 동안]]의 원소 합이 가장 큰 값을 [[슬라이딩 윈도우로 구해줘|계산하시오]]",
    ], [
        "일별 매출 배열에서 연속된 k일 동안의 매출 합계의 최댓값을 슬라이딩 윈도우로 구하는 함수 짜줘",
        "정수 배열 nums와 양의 정수 k가 주어질 때 길이 k인 연속 부분배열 합의 최댓값을 반환하시오",
    ]),
    (3, 2, "SLIDING_PRODUCT_LESS_THAN_K", [
        "양의 정수 배열과 기준값 `k`가 주어질 때 원소들의 [[곱이 k보다 엄격히 작은(미만인)|부분배열 곱 < k 인]] **연속 부분배열의 개수**를 [[투 포인터로 구하는 함수 짜줘|반환하시오]]",
        "연속 구간의 모든 숫자를 [[곱한 값이 k 미만|곱셈 결과가 k보다 작은]] 경우의 총 가짓수를 [[계산하시오|짜줘]]",
    ], [
        "양수 배열 nums에서 연속 부분배열 원소들의 곱이 k 미만인 구간의 총 개수를 구하는 함수를 짜줘",
        "투 포인터 슬라이딩 윈도우를 이용해 곱이 k보다 작은 연속 부분 수열의 개수를 반환하시오",
    ]),

    # Family 4: Gold Dynamic Programming
    (4, 0, "DP_COIN_WAYS_COMBINATIONS", [
        "동전 종류 배열 `coins`와 목표 금액 `amount`가 주어질 때 동전을 무한히 사용해 금액을 만드는 **서로 다른 조합(경우의 수)**을 [[구하는 DP 함수 짜줘|반환하시오]]",
        "[[동전 1|Coin Change 2 동전 조합 가짓수]]: 순서만 다른 것은 같은 것으로 보고 `amount`원을 만드는 [[동전 조합의 총 경우의 수|방법의 수]]를 [[구하시오|작성해줘]]",
    ], [
        "여러 동전 단위가 담긴 coins 배열로 목표 금액 amount를 만들 수 있는 서로 다른 조합의 경우의 수를 구해줘",
        "동전 종류와 금액이 주어질 때 순서 무관하게 해당 금액을 완성하는 동전 조합 가짓수를 DP로 구하시오",
    ]),
    (4, 1, "DP_LONGEST_PALINDROME_SUBSEQ", [
        "문자열 `s`에서 일부 문자를 지워(순서 유지, **연속하지 않아도 됨**) 만들 수 있는 [[가장 긴 팰린드롬 부분수열(LPS)|최장 회문 부분수열]]의 길이를 [[구하는 함수 짜줘|반환하시오]]",
        "[[최장 팰린드롬 부분수열|Longest Palindromic Subsequence]]의 최대 길이를 2차원 DP로 [[계산하는 코드 짜줘|구하시오]]",
    ], [
        "주어진 문자열에서 연속일 필요 없이 순서를 유지해 뽑은 가장 긴 회문(팰린드롬) 부분수열의 길이를 구해줘",
        "문자열 s의 최장 팰린드롬 부분수열(LPS) 길이를 구하는 동적 계획법 함수를 작성하시오",
    ]),
    (4, 2, "DP_PARTITION_EQUAL_SUBSET", [
        "양의 정수 배열을 **원소 합이 정확히 같은 두 개의 부분집합**으로 [[나눌 수 있는지|분할 가능한지]] 판별해 `true`/`false`를 [[반환하는 함수 짜줘|구하시오]]",
        "[[동일 합 부분집합 분할|Partition Equal Subset Sum]]: 배열을 두 그룹으로 쪼개 양쪽 합을 똑같게 만들 수 있는지 여부를 [[구해줘|작성하시오]]",
    ], [
        "정수 배열의 원소들을 두 부분집합으로 나누어 두 집합의 합이 서로 같아질 수 있는지 불리언으로 반환하는 함수 짜줘",
        "주어진 배열을 합이 동일한 두 부분집합으로 분할 가능한지 DP로 판별하시오",
    ]),

    # Family 5: String & Bracket Stack Algorithms
    (5, 0, "STACK_DECODE_BRACKET_STR", [
        "`k[문자열]` 형태로 압축된 문자열(예: `3[a2[c]]` → `accaccacc`)의 중첩 대괄호를 풀어 [[원래 문자열로 디코딩|압축 해제]]하는 함수를 [[짜줘|작성하시오]]",
        "스택을 이용해 숫자와 대괄호로 중첩 반복 표기된 [[문자열 디코딩(Decode String)|괄호 반복 문자열 풀기]] 결과를 [[반환하시오|구현해줘]]",
    ], [
        "3[a2[c]]처럼 k[부분문자열] 규칙으로 중첩 인코딩된 문자열을 완전히 펼쳐 디코딩하는 함수를 짜줘",
        "중첩된 숫자+대괄호 압축 문자열을 스택으로 해제해 복원된 문자열을 반환하시오",
    ]),
    (5, 1, "STRING_GROUP_ANAGRAMS", [
        "단어 문자열 배열이 주어질 때 [[애너그램(철자 구성이 같은 단어)끼리 그룹으로 묶어|어구전철 단위로 분류해]] 2차원 배열로 [[반환하는 함수 짜줘|정렬해 반환하시오]]",
        "[[애너그램 그룹핑|Group Anagrams]]: 알파벳 빈도가 동일한 문자열들을 같은 리스트로 묶어 사전순 정렬된 목록을 [[구하시오|짜줘]]",
    ], [
        "문자열 배열에서 철자 조합이 같은 애너그램 단어들끼리 묶어서 2차원 배열로 반환하는 함수를 짜줘",
        "단어 목록이 주어질 때 서로 애너그램 관계인 단어들을 그룹화해 반환하시오",
    ]),
    (5, 2, "STRING_MIN_WINDOW_SUBSTR", [
        "문자열 `s`와 타겟 문자열 `t`가 주어질 때 `s` 안에서 **`t`의 모든 문자를(빈도 포함) 포함하는 가장 짧은 부분 문자열**(없으면 빈 문자열 `\"\"`)을 [[구하는 함수 짜줘|반환하시오]]",
        "[[최소 윈도우 부분 문자열|Minimum Window Substring]]: `t`의 문자들을 전부 덮는 `s`의 최소 길이 연속 구간 문자열을 [[찾아 반환하시오|구현해줘]]",
    ], [
        "문자열 s에서 문자열 t의 모든 글자(중복 개수 포함)를 포함하는 가장 짧은 연속 부분문자열을 구하는 함수 짜줘",
        "두 문자열 s, t가 주어질 때 t를 모두 포함하는 s의 최소 윈도우 부분문자열(없으면 빈 문자열)을 반환하시오",
    ]),

    # Family 6: Greedy & Stack Collision
    (6, 0, "GREEDY_GAS_STATION_START", [
        "원형 경로 위 주유소들의 주유량 배열 `gas`와 다음 주유소 이동 소모량 `cost`가 주어질 때 **시계방향으로 한 바퀴 완주할 수 있는 출발 주유소 인덱스**(불가능 시 -1)를 [[구하는 함수 짜줘|반환하시오]]",
        "[[주유소 원형 순환|Gas Station 완주 시작점]]: 연료가 바닥나지 않고 한 바퀴 도는 시작 번호(없으면 -1)를 그리디로 [[구하시오|작성해줘]]",
    ], [
        "각 주유소의 충전량 gas와 이동 비용 cost 배열이 주어질 때 원형 트랙을 한 바퀴 돌 수 있는 출발 인덱스(불가 -1)를 구해줘",
        "주유소 배열 gas, cost에서 시계방향 완주가 가능한 시작 지점 번호를 반환하는 그리디 함수를 짜줘",
    ]),
    (6, 1, "GREEDY_JUMP_GAME_MIN_JUMPS", [
        "각 칸에서 최대로 점프할 수 있는 거리 배열 `nums`가 주어질 때 0번 칸에서 **마지막 칸에 도달하기 위한 최소 점프 횟수**(도달 불가 -1)를 [[구하는 함수 짜줘|반환하시오]]",
        "[[점프 게임 최소 점프 수|Jump Game II]]: 배열 첫 인덱스에서 끝 인덱스까지 가는 최소 도약 횟수를 [[그리디로 계산해줘|구하시오]]",
    ], [
        "배열 각 위치의 최대 점프 가능 칸수가 주어질 때 맨 끝 칸까지 도달하는 최소 점프 횟수(불가 시 -1)를 구하는 함수 짜줘",
        "0번 인덱스에서 출발해 마지막 인덱스에 닿기 위한 최소 점프 수를 구하시오",
    ]),
    (6, 2, "STACK_ASTEROID_COLLISION", [
        "일렬로 놓인 소행성 배열(양수는 오른쪽 이동, 음수는 왼쪽 이동, 절댓값은 크기)이 충돌할 때 **작은 쪽은 폭발하고 같으면 둘 다 폭발**한 뒤 [[최종 살아남는 소행성 배열|충돌 후 남은 소행성 목록]]을 [[구하는 함수 짜줘|반환하시오]]",
        "[[소행성 충돌|Asteroid Collision]] 시뮬레이션을 스택으로 구현해 모든 충돌이 끝난 뒤 남은 배열을 [[반환하시오|짜줘]]",
    ], [
        "양수(우측 이동)와 음수(좌측 이동) 소행성 배열이 주어질 때 정면 충돌 규칙 후 살아남은 소행성 배열을 구해줘",
        "크기가 작은 소행성이 파괴되고 같은 크기면 동시 소멸할 때 최종 남는 소행성 상태를 스택으로 구하시오",
    ]),

    # Family 7: Fast Number Theory & Bitwise
    (7, 0, "MATH_MOD_POW", [
        "세 정수 `a`, `b`, `m`이 주어질 때 **`a`의 `b`제곱을 `m`으로 나눈 나머지 (`a^b mod m`)**를 분할정복 거듭제곱으로 오버플로 없이 [[구하는 함수 짜줘|계산하시오]]",
        "[[빠른 거듭제곱 나머지|분할정복 모듈러 거듭제곱]]: 큰 지수 `b`에 대해 `(a ** b) % m` 값을 `O(log b)`로 [[반환하시오|구현해줘]]",
    ], [
        "자연수 a, b, m이 주어질 때 a를 b번 곱한 수를 m으로 나눈 나머지를 분할정복으로 빠르게 구하는 함수 짜줘",
        "큰 수의 거듭제곱 나머지 연산 a^b mod m을 O(log b) 시간복잡도로 계산하는 코드를 작성하시오",
    ]),
    (7, 1, "MATH_SIEVE_COUNT_PRIMES", [
        "자연수 `n`이 주어질 때 **2 이상 `n` 이하인 소수(Prime)의 총 개수**를 [[에라토스테네스의 체로 빠르게 구하는 함수 짜줘|반환하시오]]",
        "[[에라토스테네스의 체 소수 개수|n 이하 소수 카운트]]를 `O(n log log n)`에 계산해 반환하는 함수를 [[작성하시오|짜줘]]",
    ], [
        "정수 n 이하에 존재하는 모든 소수의 개수를 에라토스테네스의 체 알고리즘으로 구하는 함수를 짜줘",
        "2부터 n까지의 자연수 중 소수가 총 몇 개인지 빠르게 세어 반환하시오",
    ]),
    (7, 2, "BIT_SINGLE_UNIQUE_XOR", [
        "비어 있지 않은 정수 배열에서 **단 하나의 원소만 1번 등장하고 나머지 모든 원소는 정확히 2번씩 등장**할 때 그 [[유일하게 한 번 나온 원소|단독 등장 숫자]]를 비트 XOR로 [[찾는 함수 짜줘|반환하시오]]",
        "[[Single Number 유일 원소 찾기|짝 없는 숫자 XOR 탐색]]: 두 번씩 중복된 숫자들 사이에서 혼자 한 번만 나온 값을 [[구하시오|작성해줘]]",
    ], [
        "모든 숫자가 두 번씩 나오고 딱 한 숫자만 한 번 나오는 배열에서 그 숫자를 XOR 연산으로 찾는 함수 짜줘",
        "정수 배열에서 중복 없이 단 1회만 등장하는 유일한 원소를 O(N) 시간, O(1) 공간으로 구하시오",
    ]),

    # Family 8: Heap Selection & Interval Insertion
    (8, 0, "HEAP_KTH_LARGEST", [
        "정수 배열과 `k`가 주어질 때 정렬했을 때 **뒤에서 `k`번째로 큰 원소(`k`번째 최댓값)**를 [[구하는 함수 짜줘|반환하시오]]",
        "[[k번째로 큰 수|Kth Largest Element]]: 배열에서 k번째로 큰 값을 찾아 [[반환하는 코드 짜줘|구하시오]]",
    ], [
        "주어진 정수 배열에서 k번째로 큰 원소를 찾아 반환하는 함수를 짜줘",
        "배열 nums와 정수 k가 주어질 때 크기순으로 k번째 큰 숫자를 구하시오",
    ]),
    (8, 1, "HEAP_TOP_K_FREQUENT", [
        "정수 배열과 `k`가 주어질 때 **가장 많이 등장하는 상위 `k`개의 최빈 원소**를 빈도 내림차순(빈도가 같으면 숫자 오름차순)으로 [[반환하는 함수 짜줘|구하시오]]",
        "[[상위 k개 최빈값|Top K Frequent Elements]]: 배열에서 출현 횟수가 가장 높은 원소 k개를 뽑아 [[배열로 반환하시오|짜줘]]",
    ], [
        "정수 배열에서 등장 빈도가 가장 높은 상위 k개 숫자를 빈도순으로 추출해 반환하는 함수를 짜줘",
        "배열 nums에서 가장 자주 나타나는 원소 k개를 찾아 리스트로 반환하시오",
    ]),
    (8, 2, "INTERVAL_INSERT_AND_MERGE", [
        "서로 겹치지 않게 정렬된 구간 배열 `intervals`와 **새로 추가할 구간 `newInterval` (`[s, e]`)**이 주어질 때 새 구간을 삽입하고 겹치는 구간들을 모두 병합한 배열을 [[구하는 함수 짜줘|반환하시오]]",
        "[[새 구간 삽입 후 병합|Insert Interval]]: 기존 구간 목록에 신규 구간 하나를 끼워 넣어 겹침 없이 합친 결과를 [[반환하시오|작성해줘]]",
    ], [
        "정렬된 구간 목록 intervals에 새로운 구간 newInterval을 삽입하고 겹치는 구간을 병합해 반환하는 함수 짜줘",
        "구간 배열과 추가 구간 [start, end]가 주어질 때 삽입 및 병합이 완료된 구간 배열을 구하시오",
    ]),
]

NEGATIVE_FALLBACKS = [
    "OX 퀴즈 연속 정답 누적 점수 구하는 함수 짜줘",
    "영문 문자열을 k칸 밀어 시저 암호화하는 함수 짜줘",
    "요세푸스 원형 큐 마지막 생존자 번호 구하는 함수 짜줘",
    "주차 기본요금과 단위 시간당 추가요금 정산 함수 짜줘",
    "정수 배열에서 양수만 골라 제곱한 뒤 합계를 구해줘",
    "가중치 그래프 다익스트라 최단거리 구하는 함수 짜줘",
    "크루스칼 최소 신장 트리 가중치 합 구하는 함수 짜줘",
    "0-1 배낭 문제 최대 가치 구하는 코드 짜줘",
    "두 문자열의 편집 거리 레벤슈타인 거리를 구하는 함수 짜줘",
    "2차원 행렬을 나선형 달팽이 순서로 순회하는 함수 짜줘",
    "원점에서 U D L R 명령어로 이동할 때 처음 걸어본 방문 길이를 구해줘",
    "문자열 연속 문자를 문자+개수로 런렝스 압축하는 함수 짜줘",
]

FLUFF_PREFIXES = [
    "",
    "[문제 설명] 백준 골드 / 삼성 SW 역량테스트 기출 유형입니다. ",
    "코딩 인터뷰 실전 문제입니다. 시간 복잡도에 유의하여 구현하세요: ",
    "파이썬으로 ",
]


def spin_text(tpl: str) -> str:
    def repl(m):
        opts = m.group(1).split("|")
        return random.choice(opts)
    return re.sub(r"\[\[([^\]]+)\]\]", repl, tpl)


def fnv1a_cps(cps) -> int:
    h = 2166136261
    for cp in cps:
        h = ((h ^ cp) * 16777619) & 0xFFFFFFFF
    return h


def is_word_cp(cp: int) -> bool:
    return (48 <= cp <= 57) or (97 <= cp <= 122) or (0xAC00 <= cp <= 0xD7A3)


def strip_josa_cps(w_cps):
    out = list(w_cps)
    while len(out) > 2 and chr(out[-1]) in JOSA_SET:
        out.pop()
    return out


def extract_sparse_ids(text: str):
    low = list((text or "").lower().strip())[:320]
    cps_all = [ord(ch) for ch in low]
    non_ws = [cp for cp in cps_all if cp not in (32, 9, 10, 13)]

    char_ids = []
    for w in (2, 3, 4):
        for i in range(0, len(non_ws) - w + 1):
            if len(char_ids) >= 128:
                break
            char_ids.append(fnv1a_cps([w + 37] + non_ws[i : i + w]) % CHAR_BUCKETS)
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
    for w_cps in words[:64]:
        word_ids.append(fnv1a_cps(w_cps) % WORD_BUCKETS)
        stem = strip_josa_cps(w_cps)
        stems.append(stem)
        if len(stem) != len(w_cps):
            word_ids.append(fnv1a_cps(stem) % WORD_BUCKETS)
        if len(stem) >= 3:
            word_ids.append(fnv1a_cps([89, stem[0], stem[1]]) % WORD_BUCKETS)
    for i in range(len(stems) - 1):
        word_ids.append(fnv1a_cps(stems[i] + [101] + stems[i + 1]) % WORD_BUCKETS)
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


class OmegaApexBrainV10(nn.Module):
    def __init__(self, num_fams: int = 9, num_subs: int = 3):
        super().__init__()
        self.word_emb = nn.Embedding(WORD_BUCKETS, D)
        self.char_emb = nn.Embedding(CHAR_BUCKETS, D)
        self.in_ln = nn.LayerNorm(D)
        self.blocks = nn.ModuleList([ResMLPBlock(D, FF) for _ in range(ENC_L)])
        self.final_ln = nn.LayerNorm(D)
        self.fam_head = nn.Linear(D, num_fams)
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
        return self.fam_head(vecs), self.sub_head(vecs)


def build_samples(n_samples: int, val: bool = False):
    out = []
    for i in range(n_samples):
        if i % 9 == 0:
            txt = random.choice(NEGATIVE_FALLBACKS)
            w, c = extract_sparse_ids(txt)
            out.append({"w": w, "c": c, "fam": 0, "sub": 0})
            continue
        fam_id, sub_id, _, tr_tpls, va_tpls = random.choice(APEX_SPECS)
        base = spin_text(random.choice(va_tpls if val else tr_tpls))
        txt = random.choice(FLUFF_PREFIXES) + base
        w, c = extract_sparse_ids(txt)
        out.append({"w": w, "c": c, "fam": fam_id, "sub": sub_id})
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
    model = OmegaApexBrainV10(num_fams=9, num_subs=3)
    total_params = sum(p.numel() for p in model.parameters())
    print(f"OmegaApexBrainV10 total parameters: {total_params:,}")

    train_set = build_samples(14400, val=False)
    val_set = build_samples(1440, val=True)

    opt = torch.optim.AdamW(model.parameters(), lr=2.5e-3, weight_decay=1e-4)
    steps = 520
    bs = 64
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=steps, eta_min=1e-4)

    for step in range(1, steps + 1):
        model.train()
        batch = random.sample(train_set, bs)
        fam_lg, sub_lg = model.forward_batch(batch)
        y_fam = torch.tensor([b["fam"] for b in batch], dtype=torch.long)
        y_sub = torch.tensor([b["sub"] for b in batch], dtype=torch.long)
        loss_fam = F.cross_entropy(fam_lg, y_fam)
        mask = (y_fam > 0).float()
        loss_sub = (F.cross_entropy(sub_lg, y_sub, reduction="none") * mask).sum() / mask.sum().clamp_min(1.0)
        loss = loss_fam + 0.85 * loss_sub
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        sched.step()

        if step % 130 == 0 or step == steps:
            model.eval()
            with torch.no_grad():
                v_fam_lg, v_sub_lg = model.forward_batch(val_set)
                vy_fam = torch.tensor([b["fam"] for b in val_set], dtype=torch.long)
                vy_sub = torch.tensor([b["sub"] for b in val_set], dtype=torch.long)
                fam_acc = (v_fam_lg.argmax(dim=-1) == vy_fam).float().mean().item() * 100.0
                pos_idx = vy_fam > 0
                sub_acc = (v_sub_lg[pos_idx].argmax(dim=-1) == vy_sub[pos_idx]).float().mean().item() * 100.0
            print(f"Step {step:4d}/{steps} | loss={loss.item():.4f} | Unseen Fam Acc={fam_acc:.2f}% | Unseen Sub Acc={sub_acc:.2f}%")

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
        "나무 높이 목록과 필요한 총 길이 M이 주어질 때 절단기에 설정할 수 있는 높이의 최댓값을 구하는 함수를 짜줘",
        "3[a2[c]]처럼 k[부분문자열] 규칙으로 중첩 인코딩된 문자열을 완전히 펼쳐 디코딩하는 함수를 짜줘",
        "자연수 a, b, m이 주어질 때 a를 b번 곱한 수를 m으로 나눈 나머지를 분할정복으로 빠르게 구하는 함수 짜줘",
    ]
    with torch.no_grad():
        for pt in probe_texts:
            w, c = extract_sparse_ids(pt)
            fam_lg, sub_lg = model.forward_batch([{"w": w, "c": c}])
            probes.append({
                "text": pt,
                "fam_id": int(fam_lg[0].argmax().item()),
                "fam_logit": round(float(fam_lg[0].max().item()), 6),
                "sub_id": int(sub_lg[0].argmax().item()),
                "sub_logit": round(float(sub_lg[0].max().item()), 6),
            })

    payload = {
        "schema": 10,
        "metadata": {
            "name": "OmegaApexBrainV10",
            "version": "20.47",
            "parameters": total_params,
            "word_buckets": WORD_BUCKETS,
            "char_buckets": CHAR_BUCKETS,
            "d_model": D,
            "ff_dim": FF,
            "layers": ENC_L,
            "parity_probes": probes,
        },
        "paradigms": [
            {"fam": s[0], "sub": s[1], "key": s[2]} for s in APEX_SPECS
        ],
        "weights": weights_json,
    }
    out_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "coding-apex-weights.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Saved {out_path} ({kb:.1f} KB) in {time.time() - t0:.1f}s | Probes: {probes}")


if __name__ == "__main__":
    main()
