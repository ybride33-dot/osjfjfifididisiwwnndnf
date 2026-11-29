'use strict';

/**
 * J.A.R.V.I.S Honest Before-vs-After Reality Benchmark (35 Unseen Tasks across 5 Axes)
 * - Category A (10): Stateful Simulation, Conditional Business Rules, String/Grid/Ring Implementation
 * - Category B (8):  Perturbed / Twisted Variants Requiring Execution-Guided Counterexample Repair
 * - Category C (7):  Raw Baekjoon / Codeforces Multi-Line `예제 입력 1` / `예제 출력 1` (`stdin -> stdout`)
 * - Category D (5):  Schema-Driven Multi-Field Computed Custom WebApps (beyond the 6 fixed blueprints)
 * - Category E (5):  Existing v7/v8 Core Anchors (Regression Guard)
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ARCH = require('../coding-architect.js');
globalThis.JVSSingularityArchitect = ARCH;
const NAR = require('../coding-narrative.js');
globalThis.JVSOmegaNarrative = NAR;
let SKEL = null;
try {
  SKEL = require('../coding-skeleton.js');
  globalThis.JVSOmegaSkeleton = SKEL;
} catch (_) {}
const FREE = require('../coding-freeform.js');
const MUTANT = require('../coding-mutant.js');

const narPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-narrative-weights.json'), 'utf8'));
const mutPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-mutant-weights.json'), 'utf8'));
const v4Payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-transformer-v2-weights.json'), 'utf8'));
let skelPayload = null;
if (fs.existsSync(path.join(ROOT, 'coding-skeleton-weights.json'))) {
  skelPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-skeleton-weights.json'), 'utf8'));
}

function localFetcher(url){
  const u = String(url || '');
  if (u.includes('coding-skeleton-weights.json') && skelPayload) {
    return Promise.resolve({ ok: true, json: async () => skelPayload });
  }
  if (u.includes('coding-narrative-weights.json')) {
    return Promise.resolve({ ok: true, json: async () => narPayload });
  }
  if (u.includes('coding-mutant-weights.json')) {
    return Promise.resolve({ ok: true, json: async () => mutPayload });
  }
  return Promise.resolve({ ok: true, json: async () => v4Payload });
}

function createMemStore(){
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k)
  };
}

function runFn(jsCode, args){
  const sb = {};
  vm.createContext(sb);
  vm.runInContext(jsCode + '\n;globalThis.__fn = solution;', sb, { timeout: 1200 });
  const out = sb.__fn.apply(null, args);
  return out !== undefined ? JSON.parse(JSON.stringify(out)) : out;
}

function runStdinJS(stdinJsCode, rawStdin){
  let printed = [];
  const sb = {
    require: mod => {
      if (mod === 'fs') return { readFileSync: () => String(rawStdin) };
      throw new Error('Unexpected require: ' + mod);
    },
    console: { log: (...a) => printed.push(a.join(' ')) }
  };
  vm.createContext(sb);
  vm.runInContext(stdinJsCode, sb, { timeout: 1200 });
  return printed.join('\n').trim();
}

const TASKS = [
  // ================= Category A: Stateful Simulation & Implementation (10) =================
  {
    cat: 'A_SIM',
    name: 'A1. OX 퀴즈 연속 정답 가산점 계산',
    prompt: 'OX 퀴즈 결과 문자열(예: "OOXXOXXOOO")이 주어질 때 O는 정답이고 연속으로 맞히면 1점, 2점, 3점씩 누적 증가하며 X를 만나면 0점으로 초기화될 때 총점을 구하는 함수 짜줘',
    cases: [[['OOXXOXXOOO'], 10], [['OXOXOX'], 3], [['OOOO'], 10]]
  },
  {
    cat: 'A_SIM',
    name: 'A2. 런렝스(RLE) 연속 문자 압축 구현',
    prompt: '문자열에서 연속으로 반복되는 같은 문자를 문자+개수 형태로 압축하는 런렝스 압축(예: "aaabbcccc" -> "a3b2c4", 1개여도 숫자 표기) 함수 짜줘',
    cases: [[['aaabbcccc'], 'a3b2c4'], [['abcd'], 'a1b1c1d1'], [['zzzzz'], 'z5']]
  },
  {
    cat: 'A_SIM',
    name: 'A3. 시저 암호(알파벳 k칸 밀기) 변환',
    prompt: '영문 문자열 s와 정수 k가 주어질 때 알파벳 소문자·대문자를 각각 알파벳 순환으로 k칸씩 뒤로 밀어 암호화하고 공백과 기호는 그대로 두는 시저 암호 함수 짜줘',
    cases: [[['Abc Z!', 2], 'Cde B!'], [['xyz', 3], 'abc'], [['Hello, World!', 5], 'Mjqqt, Btwqi!']]
  },
  {
    cat: 'A_SIM',
    name: 'A4. 주식 단 1회 매수·매도 최대 차익',
    prompt: '날짜별 주식 가격 배열 prices가 주어질 때 한 번 사서 이후에 한 번 팔아 얻을 수 있는 최대 이익(이익을 낼 수 없으면 0)을 구하는 함수 짜줘',
    cases: [[[[7, 1, 5, 3, 6, 4]], 5], [[[7, 6, 4, 3, 1]], 0], [[[2, 9, 1, 10]], 9]]
  },
  {
    cat: 'A_SIM',
    name: 'A5. 좌표평면 명령어(U/D/L/R) 경계 내 시뮬레이션',
    prompt: '원점 (0, 0)에서 시작해 격자 경계 -5 이상 5 이하를 벗어나지 않도록 명령어 문자열("U","D","L","R")을 순서대로 수행한 뒤 최종 좌표 [x, y]를 반환하는 시뮬레이션 함수 짜줘',
    cases: [[['UURRDDLL'], [0, 0]], [['UUUUUUUU'], [0, 5]], [['LLUUR'], [-1, 2]]]
  },
  {
    cat: 'A_SIM',
    name: 'A6. 요세푸스 원형 제거 최후 생존 번호',
    prompt: '1번부터 n번까지 원형으로 앉아 k번째 사람을 순서대로 제거할 때 마지막에 남는 사람의 번호(1-based 요세푸스 생존자)를 구하는 함수 짜줘',
    cases: [[[7, 3], 4], [[5, 2], 3], [[1, 5], 1]]
  },
  {
    cat: 'A_SIM',
    name: 'A7. 회의실 배정 그리디 최대 비충돌 개수',
    prompt: '회의 [시작시간, 종료시간] 구간 목록이 주어질 때 한 회의실에서 겹치지 않게 배정할 수 있는 최대 회의 개수(종료 직후 바로 시작 가능)를 구하는 그리디 함수 짜줘',
    cases: [[[[[1, 4], [3, 5], [0, 6], [5, 7], [3, 8], [5, 9], [6, 10], [8, 11], [8, 12], [2, 13], [12, 14]]], 4], [[[[1, 2], [2, 3], [3, 4]]], 3]]
  },
  {
    cat: 'A_SIM',
    name: 'A8. 구명보트 2인 탑승 최소 보트 개수',
    prompt: '사람들의 몸무게 배열 people과 구명보트 무게 제한 limit이 주어질 때 한 보트에 최대 2명씩 태워 모두 구출하기 위한 최소 구명보트 개수를 구하는 함수 짜줘',
    cases: [[[[70, 50, 80, 50], 100], 3], [[[70, 80, 50], 100], 3], [[[40, 60, 50, 50], 100], 2]]
  },
  {
    cat: 'A_SIM',
    name: 'A9. 연속 부분배열 최대 곱(음수 부호 반전 DP)',
    prompt: '음수와 0, 양수가 섞인 정수 배열에서 연속된 부분 배열 원소들의 곱 중 최댓값(Maximum Product Subarray)을 구하는 함수 짜줘',
    cases: [[[[2, 3, -2, 4]], 6], [[[-2, 0, -1]], 0], [[[-2, 3, -4]], 24]]
  },
  {
    cat: 'A_SIM',
    name: 'A10. 계좌 입출금 한도 방어 잔액 시뮬레이션',
    prompt: '초기 잔액 0원에서 시작해 입출금 내역 배열(양수는 입금, 음수는 출금하되 잔액이 부족해 음수가 되는 출금 요청은 무시)을 순서대로 처리한 최종 잔액을 구하는 함수 짜줘',
    cases: [[[[1000, -300, -900, 500, -800]], 400], [[[-100, 200, -200]], 0]]
  },

  // ================= Category B: Twisted / Counterexample Repair (8) =================
  {
    cat: 'B_REPAIR',
    name: 'B1. 1-Based 인덱스 두 수의 합 (0-based -> 1-based 수리)',
    prompt: `정수 배열 nums와 목표합 target이 주어질 때 합이 target이 되는 두 원소의 번호(1번부터 시작하는 1-based 인덱스)를 오름차순 배열로 반환하시오.
| nums | target | result |
| --- | --- | --- |
| [2, 7, 11, 15] | 9 | [1, 2] |
| [3, 2, 4] | 6 | [2, 3] |`,
    cases: [[[[2, 7, 11, 15], 9], [1, 2]], [[[1, 5, 3, 8], 11], [3, 4]]]
  },
  {
    cat: 'B_REPAIR',
    name: 'B2. K 이상 원소만 골라 3배 후 +1 변환 합계 (상수 계수 역추적)',
    prompt: `배열에서 기준치 이상인 값만 변환해 합산하도록 작성하시오.
| arr | result |
| --- | --- |
| [1, 5, 2, 6] | 35 |
| [4, 10, 3] | 31 |
| [0, 2, 4] | 0 |`,
    // Filter x >= 5, map 3*x + 1, sum: [5,6] -> 16+19=35; [10] -> 31; [] -> 0
    cases: [[[[1, 5, 2, 6]], 35], [[[5, 7, 2]], 38]]
  },
  {
    cat: 'B_REPAIR',
    name: 'B3. 카드 덱 버리고 맨 아래로 옮기기 최후의 카드 (1..N)',
    prompt: `1번부터 N번까지 순서대로 쌓인 카드 뭉치에서 제일 위 카드를 버리고 그다음 제일 위 카드를 맨 아래로 옮기는 동작을 카드가 1장 남을 때까지 반복할 때 마지막 남는 카드 번호를 구하시오.
| n | result |
| --- | --- |
| 6 | 4 |
| 4 | 4 |
| 7 | 6 |`,
    cases: [[[6], 4], [[7], 6], [[10], 4]]
  },
  {
    cat: 'B_REPAIR',
    name: 'B4. 미로 최단 경로 칸 수 기준 (간선 수 +1 보정)',
    prompt: `2차원 격자 미로에서 좌상단 (0,0)부터 우하단 (R-1,C-1)까지 이동할 때 출발 칸과 도착 칸을 모두 포함한 최소 방문 칸 수를 구하시오. (도달 불가 시 -1)
| grid | result |
| --- | --- |
| [[0,0,1],[1,0,0],[1,1,0]] | 5 |
| [[0,1],[1,0]] | -1 |`,
    cases: [[[[[0, 0, 1], [1, 0, 0], [1, 1, 0]]], 5], [[[[0, 0], [0, 0]]], 3]]
  },
  {
    cat: 'B_REPAIR',
    name: 'B5. 괄호 문자열 최대 중첩 깊이',
    prompt: `괄호 문자열 s가 주어질 때 소괄호 '(' 와 ')' 가 가장 깊게 중첩된 최대 깊이를 반환하시오.
| s | result |
| --- | --- |
| "(1+(2*3)+((8)/4))+1" | 3 |
| "(1)+((2))+(((3)))" | 3 |
| "1+(2*3)/(2-1)" | 1 |`,
    cases: [[['((()))()'], 3], [['abc'], 0], [['(()(()))'], 3]]
  },
  {
    cat: 'B_REPAIR',
    name: 'B6. 양수만 제곱한 뒤 내림차순 정렬 (예제 역전 보정)',
    prompt: `[문제 설명]
측정 배열에서 양수만 골라 각각 제곱한 결과 목록을 예제와 같은 순서로 반환하시오.
| nums | result |
| --- | --- |
| [-4, 1, 3, 0, 2] | [9, 4, 1] |
| [5, -1, 2] | [25, 4] |`,
    cases: [[[[-2, 4, 1, 3]], [16, 9, 1]]]
  },
  {
    cat: 'B_REPAIR',
    name: 'B7. 동전 교환 불가능 시 0 반환 변형 (기본 -1 -> 0 수리)',
    prompt: `[문제 설명]
동전 종류 배열 coins로 목표 금액 amount를 만드는 최소 동전 개수를 반환하되, 만들 수 없는 경우에는 -1 대신 0을 반환하도록 작성하시오.
| coins | amount | result |
| --- | --- | --- |
| [1, 2, 5] | 11 | 3 |
| [2] | 3 | 0 |`,
    cases: [[[[1, 2, 5], 11], 3], [[[1, 3, 4], 6], 2], [[[5], 3], 0]]
  },
  {
    cat: 'B_REPAIR',
    name: 'B8. 주차 요금 기본시간·단위시간 올림 정산',
    prompt: `총 주차 시간(분)이 주어질 때 기본 60분까지는 기본요금 2000원이고, 60분을 초과하면 초과 시간에 대해 10분마다(10분 미만 올림) 500원씩 추가되는 주차 요금 계산 함수 짜줘
| minutes | result |
| --- | --- |
| 45 | 2000 |
| 60 | 2000 |
| 61 | 2500 |
| 85 | 3500 |`,
    cases: [[[50], 2000], [[70], 2500], [[85], 3500]]
  },

  // ================= Category C: Raw Baekjoon Multi-Line Stdin/Stdout (7) =================
  {
    cat: 'C_BAEKJOON',
    name: 'C1. 백준 원문 N개 정수 배열 최대 연속 부분합 (stdin/stdout)',
    prompt: `[문제 설명]
n개의 정수로 이루어진 임의의 수열이 주어진다. 우리는 이 중 연속된 몇 개의 수를 선택해서 구할 수 있는 합 중 가장 큰 합을 구하려고 한다.
첫째 줄에 정수 n이 주어지고 둘째 줄에는 n개의 정수가 공백으로 구분되어 주어진다.

예제 입력 1
10
10 -4 3 1 5 6 -35 12 21 -1

예제 출력 1
33`,
    stdinCases: [['5\n-2 4 -1 3 -5', '6'], ['4\n1 2 3 4', '10']]
  },
  {
    cat: 'C_BAEKJOON',
    name: 'C2. 백준 원문 R×C 격자 섬(영역) 개수 (stdin/stdout)',
    prompt: `[문제 설명]
첫째 줄에 지도의 세로 크기 R과 가로 크기 C가 주어진다. 다음 R개의 줄에는 C개의 숫자가 공백으로 주어지며 1은 육지이고 0은 바다이다.
상하좌우로 인접한 육지 덩어리(섬)의 총 개수를 출력하시오.

예제 입력 1
3 4
1 1 0 0
0 1 0 1
0 0 0 1

예제 출력 1
2`,
    stdinCases: [['3 3\n1 0 1\n0 1 0\n1 0 1', '5'], ['2 3\n1 1 1\n0 1 0', '1']]
  },
  {
    cat: 'C_BAEKJOON',
    name: 'C3. 백준 원문 V E S 다익스트라 최단거리 (stdin/stdout)',
    prompt: `[문제 설명]
첫째 줄에 정점의 개수 V, 간선의 개수 E, 출발 정점 번호 S가 주어진다. (정점은 0번부터 V-1번)
다음 E개의 줄에 걸쳐 각 간선을 나타내는 세 정수 u, v, w (출발, 도착, 가중치 통행료)가 주어진다.
출발 정점 S에서 모든 정점까지의 최단 거리를 공백으로 구분해 출력하시오. (도달 불가 시 -1)

예제 입력 1
4 5 0
0 1 4
0 2 1
2 1 2
1 3 1
2 3 5

예제 출력 1
0 3 1 4`,
    stdinCases: [['3 3 0\n0 1 10\n0 2 3\n2 1 2', '0 5 3']]
  },
  {
    cat: 'C_BAEKJOON',
    name: 'C4. 백준 원문 N K 0-1 배낭 최대 가치 (stdin/stdout)',
    prompt: `[문제 설명]
첫째 줄에 물품의 수 N과 버틸 수 있는 최대 무게 K가 주어진다.
두 번째 줄부터 N개의 줄에 거쳐 각 물건의 무게 W와 해당 물건의 가치 V가 공백으로 주어진다.
배낭에 넣을 수 있는 물건들의 가치 합의 최댓값을 출력하시오.

예제 입력 1
4 7
6 13
4 8
3 6
5 12

예제 출력 1
14`,
    stdinCases: [['3 5\n1 6\n2 10\n3 12', '22']]
  },
  {
    cat: 'C_BAEKJOON',
    name: 'C5. 백준 원문 회의실 배정 그리디 (stdin/stdout)',
    prompt: `[문제 설명]
한 개의 회의실이 있는데 이를 사용하고자 하는 N개의 회의에 대하여 회의실 사용표를 만들려고 한다.
첫째 줄에 회의의 수 N이 주어지고 둘째 줄부터 N개의 줄에 각 회의의 시작시간과 끝나는 시간이 주어진다.
겹치지 않게 사용할 수 있는 회의의 최대 개수를 출력하시오.

예제 입력 1
4
1 4
3 5
0 6
5 7

예제 출력 1
2`,
    stdinCases: [['3\n1 2\n2 3\n3 4', '3']]
  },
  {
    cat: 'C_BAEKJOON',
    name: 'C6. 백준 원문 OX 퀴즈 점수 (단일 문자열 stdin/stdout)',
    prompt: `[문제 설명]
"OOXXOXXOOO"와 같은 OX퀴즈의 결과가 한 줄 문자열로 주어진다.
문제를 맞은 경우 그 문제의 점수는 그 문제까지 연속된 O의 개수가 된다. 총 점수를 출력하시오.

예제 입력 1
OOXXOXXOOO

예제 출력 1
10`,
    stdinCases: [['OOOOXOOOOXOOOOX', '30']]
  },
  {
    cat: 'C_BAEKJOON',
    name: 'C7. 백준 원문 요세푸스 최후 생존자 N K (stdin/stdout)',
    prompt: `[문제 설명]
1번부터 N번까지 N명의 사람이 원을 이루면서 앉아있고 양의 정수 K가 주어진다.
순서대로 K번째 사람을 제거할 때 최후에 남는 마지막 1명의 번호를 출력하시오.

예제 입력 1
7 3

예제 출력 1
4`,
    stdinCases: [['5 2', '3']]
  },

  // ================= Category D: Schema-Driven Compositional WebApps (5) =================
  {
    cat: 'D_WEBAPP',
    name: 'D1. 헬스 운동 중량×횟수×세트 총 볼륨 계산 기록장 앱',
    prompt: '종목명, 중량(kg), 횟수, 세트수를 입력하면 중량×횟수×세트 총 볼륨이 자동 계산되고 누적 총 볼륨과 최고 기록이 집계되는 웨이트 운동 볼륨 기록장 웹앱 만들어줘',
    appCheck: html => /type="number"/.test(html) && (html.match(/<input/g) || []).length >= 4 && /\*/.test(html) && /볼륨/.test(html) && FREE.validateBalancedScript(html).ok
  },
  {
    cat: 'D_WEBAPP',
    name: 'D2. 대학교 과목별 학점×평점 가중평균 GPA 계산기 앱',
    prompt: '과목명, 이수학점, 성적 평점을 입력하면 이수학점 합계와 가중 평균 학점(GPA)이 실시간 계산되는 대학 학점 계산기 앱 만들어줘',
    appCheck: html => /type="number"/.test(html) && (html.match(/<input|<select/g) || []).length >= 3 && /GPA|평점/i.test(html) && FREE.validateBalancedScript(html).ok
  },
  {
    cat: 'D_WEBAPP',
    name: 'D3. 매장 품목 단가·현재수량·안전재고 부족 알림 대시보드 앱',
    prompt: '품목명, 단가, 현재재고, 최소안전재고를 등록하면 재고 총액과 안전재고 미만 부족 품목 수가 자동 경고 표시되는 재고 관리 대시보드 웹앱 만들어줘',
    appCheck: html => /type="number"/.test(html) && (html.match(/<input/g) || []).length >= 4 && /재고/.test(html) && FREE.validateBalancedScript(html).ok
  },
  {
    cat: 'D_WEBAPP',
    name: 'D4. 모임 결제 항목별 금액 입력 & 인원수 더치페이 정산기 앱',
    prompt: '결제 항목과 금액, 참여 인원수를 입력하면 총액과 1인당 분담금이 자동 계산되는 모임 더치페이 정산 웹앱 만들어줘',
    appCheck: html => /type="number"/.test(html) && /1인|인원|분담/.test(html) && FREE.validateBalancedScript(html).ok
  },
  {
    cat: 'D_WEBAPP',
    name: 'D5. 일일 식단 칼로리·단백질 목표 대비 달성률 기록 앱',
    prompt: '음식명, 칼로리(kcal), 단백질(g)을 입력하면 일일 총 섭취 칼로리와 총 단백질 합계가 실시간 집계되는 식단 영양 기록 웹앱 만들어줘',
    appCheck: html => /type="number"/.test(html) && (html.match(/<input/g) || []).length >= 3 && /칼로리|단백질/.test(html) && FREE.validateBalancedScript(html).ok
  },

  // ================= Category E: Existing v7/v8 Regression Anchors (5) =================
  {
    cat: 'E_ANCHOR',
    name: 'E1. 다익스트라 최단거리 기존 앵커',
    prompt: '가중치 그래프 다익스트라 최단거리 구하는 함수 짜줘',
    cases: [[[4, [[0, 1, 4], [0, 2, 1], [2, 1, 2], [1, 3, 1]], 0], [0, 3, 1, 4]]]
  },
  {
    cat: 'E_ANCHOR',
    name: 'E2. 빗물 가두기 기존 앵커',
    prompt: '빗물 가두기 물의 양 구하는 알고리즘 짜줘',
    cases: [[[[0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]], 6]]
  },
  {
    cat: 'E_ANCHOR',
    name: 'E3. 배열 양수 제곱 합 기존 앵커',
    prompt: '정수 배열에서 양수만 골라 제곱한 뒤 합계를 구하는 함수 짜줘',
    cases: [[[[-3, 1, 2, -4, 3]], 14]]
  },
  {
    cat: 'E_ANCHOR',
    name: 'E4. 격자 섬 개수 기존 앵커',
    prompt: '격자 섬의 개수 구하는 함수 짜줘',
    cases: [[[[[1, 1, 0], [0, 1, 0], [0, 0, 1]]], 2]]
  },
  {
    cat: 'E_ANCHOR',
    name: 'E5. N-Queens 경우의 수 기존 앵커',
    prompt: 'N-Queens 배치 경우의 수 구하는 함수 짜줘',
    cases: [[[5], 10]]
  }
];

(async () => {
  const byCat = {};
  let totalPass = 0;
  const t0 = Date.now();

  for (const task of TASKS) {
    if (!byCat[task.cat]) byCat[task.cat] = { pass: 0, total: 0 };
    byCat[task.cat].total++;
    const store = createMemStore();
    let ok = false;
    let reason = '';

    try {
      if (task.cat === 'D_WEBAPP') {
        const app = await MUTANT.synthesizeMutantApp(task.prompt, store, { fetcher: localFetcher });
        ok = Boolean(app && app.ok && app.blueprint !== 'tracker' && task.appCheck(app.html));
        reason = ok ? `OK (${app.blueprint})` : `FAIL (blueprint=${app && app.blueprint})`;
      } else if (task.cat === 'C_BAEKJOON') {
        const intent = FREE.detectNaturalCodingIntent(task.prompt);
        const res = await MUTANT.solveMutant(task.prompt, { fetcher: localFetcher, store });
        if (intent === 'solve_code' && res && res.ok && res.stdinJsCode) {
          ok = true;
          for (const [rawIn, expOut] of task.stdinCases) {
            const got = runStdinJS(res.stdinJsCode, rawIn);
            if (got !== expOut) { ok = false; reason = `stdin got "${got}" != "${expOut}"`; break; }
          }
          if (ok) reason = 'OK (stdin->stdout verified)';
        } else {
          reason = !res || !res.ok ? 'solve failed' : 'missing stdinJsCode';
        }
      } else {
        const intent = FREE.detectNaturalCodingIntent(task.prompt);
        const res = await MUTANT.solveMutant(task.prompt, { fetcher: localFetcher, store });
        if (intent === 'solve_code' && res && res.ok && res.jsCode) {
          ok = true;
          for (const [args, exp] of task.cases) {
            const got = runFn(res.jsCode, args);
            if (JSON.stringify(got) !== JSON.stringify(exp)) {
              ok = false;
              reason = `got ${JSON.stringify(got)} != ${JSON.stringify(exp)} (ast=${res.ast})`;
              break;
            }
          }
          if (ok) reason = `OK (${res.ast})`;
        } else {
          reason = `intent=${intent}, ok=${res && res.ok}`;
        }
      }
    } catch (e) {
      ok = false;
      reason = 'ERR: ' + e.message;
    }

    if (ok) { byCat[task.cat].pass++; totalPass++; }
    console.log(`${ok ? '✅' : '❌'} [${task.cat}] ${task.name} -> ${reason}`);
  }

  console.log('\n================ SUMMARY ================');
  for (const [cat, st] of Object.entries(byCat)) {
    console.log(`  ${cat.padEnd(12)}: ${st.pass}/${st.total} (${((st.pass / st.total) * 100).toFixed(1)}%)`);
  }
  console.log(`  TOTAL       : ${totalPass}/${TASKS.length} (${((totalPass / TASKS.length) * 100).toFixed(1)}%) in ${Date.now() - t0}ms`);
})();
