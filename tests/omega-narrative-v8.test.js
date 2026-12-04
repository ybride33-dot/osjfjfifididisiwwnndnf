'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const AST = require('../neuro-symbolic-ast.js');
const FREE = require('../coding-freeform.js');
const ARCH = require('../coding-architect.js');
globalThis.JVSSingularityArchitect = ARCH;
const NAR = require('../coding-narrative.js');
globalThis.JVSOmegaNarrative = NAR;
const MUTANT = require('../coding-mutant.js');

const narPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-narrative-weights.json'), 'utf8'));
const mutPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-mutant-weights.json'), 'utf8'));
const v4Payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-transformer-v2-weights.json'), 'utf8'));

function localFetcher(url){
  const u = String(url || '');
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

function evalGeneratedJS(jsCode, args){
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(jsCode + '\n;globalThis.__fn = solution;', sandbox, { timeout: 1500 });
  const raw = sandbox.__fn.apply(null, args);
  return raw !== undefined ? JSON.parse(JSON.stringify(raw)) : raw;
}

(async () => {
  console.log('=== Omega-Reader v8 (v20.43) Long-Narrative Comprehension & Verification Suite ===');

  // 1. Architecture & PyTorch-to-JS < 1e-5 Numerical Parity
  assert.strictEqual(narPayload.schema, 8, 'Narrative weights schema must be 8');
  assert.strictEqual(narPayload.metadata.parameters, 773706, 'OmegaNarrativeReaderV8 must have 773,706 trained params');
  const narModel = NAR.prepareNarrativeModel(narPayload);

  for (const probe of narPayload.metadata.parity_probes) {
    const out = NAR.forwardNarrativeReader(narModel, probe.text);
    assert.strictEqual(out.clauses.length, probe.clause_count);
    assert.strictEqual(out.topArch.id, probe.top_arch_id);
    assert.deepStrictEqual(out.slotIds, probe.slots);
    for (let i = 0; i < probe.sal_probs.length; i++) {
      assert.ok(Math.abs(out.salProbs[i] - probe.sal_probs[i]) < 1e-5, 'Salience parity < 1e-5');
    }
    assert.ok(Math.abs(out.topArch.logit - probe.top_arch_logit) < 1e-5, 'Logit parity < 1e-5');
  }
  console.log('  [PASS] 1. 773,706-Param OmegaNarrativeReaderV8 PyTorch-to-JS Parity (< 1e-5)');

  // 2. Multi-Format Free-Form I/O Extractor (Programmers Markdown Table, Baekjoon, Inline)
  const mdEx = NAR.extractNarrativeExamples(`
[문제 설명]
긴 지문입니다.
| heights | result |
| --- | --- |
| [0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1] | 6 |
| [4, 2, 0, 3, 2, 5] | 9 |
`);
  assert.strictEqual(mdEx.length, 2);
  assert.strictEqual(mdEx[0].output, 6);
  assert.strictEqual(mdEx[1].output, 9);

  const bjEx = NAR.extractNarrativeExamples(`
예제 입력 1: 4, [[0,1,4],[0,2,1],[2,1,2],[1,3,1],[2,3,5]], 0
예제 출력 1: [0, 3, 1, 4]
`);
  assert.strictEqual(bjEx.length, 1);
  assert.deepStrictEqual(bjEx[0].output, [0, 3, 1, 4]);
  console.log('  [PASS] 2. Multi-Format Narrative I/O Extractor (Markdown Table + Baekjoon Labeled Blocks)');

  // 3. 16-Problem Multi-Paragraph Unseen Storytelling Benchmark (Zero "함수 짜줘" prompt suffix required!)
  const benchmark = [
    {
      name: '1) [Programmers Table] 옥상 방벽 빗물 저류량 (Trapping Rain Water)',
      prompt: `
[문제 설명]
2026년 서울 도심 친환경 건축 프로젝트에 참여한 수석 엔지니어 민서는 옥상에 설치된 서로 다른 높이의 태양광 방벽들 사이에 폭우가 내릴 때 얼마나 많은 빗물을 저장할 수 있는지 시뮬레이션하고 있습니다.
사내 건축 안전 지침 제7조에 따르면 각 방벽의 너비는 모두 1m로 동일하며, 총 12명의 안전 요원이 3교대로 시설을 점검합니다.
바닥부터의 방벽 높이를 차례대로 담은 정수 배열 heights가 주어질 때, 폭우가 내린 뒤 방벽들 사이에 고이는 빗물의 총량을 계산하여 return 하도록 solution을 완성해 주세요.

[제한사항]
- 1 <= heights의 길이 <= 100,000
- 시간 제한 1.0초, 메모리 제한 256MB

[입출력 예]
| heights | result |
| --- | --- |
| [0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1] | 6 |
| [4, 2, 0, 3, 2, 5] | 9 |
`,
      verifyArgs: [[3, 0, 2, 0, 4]],
      expected: 7
    },
    {
      name: '2) [Baekjoon Style] 자율주행 드론 물류 거점 최소 통행료 (Dijkstra)',
      prompt: `
미래형 스마트 시티 관제 본부에서는 총 n개의 드론 물류 터미널(0번부터 n-1번까지)을 운영하고 있습니다.
어제 오후 6시 정기 점검에서 5대의 예비 드론이 추가 배치되었으며, 각 항공 회랑마다 기상 상태에 따라 서로 다른 전력 통행료가 부과됩니다.
항공 회랑 정보는 [출발 터미널, 도착 터미널, 소요 통행료] 형태의 2차원 배열 edges로 주어집니다.
출발 본부 start에서 출발하여 모든 터미널(0번 ~ n-1번)까지 도달하는 최소 통행료를 배열로 구하시오. (도달할 수 없는 터미널은 -1로 표기합니다.)

예제 입력 1: 4, [[0,1,4],[0,2,1],[2,1,2],[1,3,1],[2,3,5]], 0
예제 출력 1: [0, 3, 1, 4]
`,
      verifyArgs: [3, [[0, 1, 10], [0, 2, 3], [2, 1, 2]], 0],
      expected: [0, 5, 3]
    },
    {
      name: '3) [No-Example Pure Story] 남태평양 해저 광케이블 최소 건설비 (Kruskal MST)',
      prompt: `
남태평양 심해 해양 연구소에서는 총 n개의 산호초 관측 기지를 하나의 초고속 통신망으로 묶는 프로젝트를 추진하고 있습니다.
이번 탐사에는 14명의 해양학자가 3척의 탐사선을 타고 참가했으며, 수심 2,000m 아래 지형을 정밀 스캔했습니다.
후보 해저 광케이블 노선 목록이 [기지A, 기지B, 설치 공사비] 형태의 배열로 주어질 때, 모든 관측 기지를 하나로 연결하기 위한 최소 공사비 합계를 반환하도록 작성하시오.
`,
      verifyArgs: [4, [[0, 1, 1], [1, 2, 2], [2, 3, 3], [0, 3, 10], [0, 2, 5]]],
      expected: 6
    },
    {
      name: '4) [No-Example Pure Story] 반도체 클린룸 공정 선행 조건 순서 (Topological Sort)',
      prompt: `
차세대 2나노 반도체 패키징 라인에는 0번부터 n-1번까지 총 n개의 정밀 조립 공정이 존재합니다.
공장장 현우는 8년 차 베테랑 엔지니어들과 함께 수율 99% 달성을 목표로 라인을 재설계하고 있습니다.
일부 공정은 특정 선행 공정이 먼저 끝내져야만 후행 공정을 시작할 수 있는 규칙 [선행 공정, 후행 공정] 목록을 따릅니다.
모든 선행 규칙을 위반하지 않고 전체 공정을 차례대로 수행하는 올바른 작업 순서 배열을 구하시오.
`,
      verifyArgs: [4, [[0, 1], [0, 2], [1, 3], [2, 3]]],
      checkFn: res => Array.isArray(res) && res.length === 4 && res[0] === 0 && res[3] === 3
    },
    {
      name: '5) [No-Example Pure Story] 이스포츠 대회 라이벌 선수 두 팀 분할 (Bipartite Check)',
      prompt: `
글로벌 이스포츠 올스타전에 초청된 n명의 프로게이머들을 블루팀과 레드팀 두 그룹으로 배정하려고 합니다.
대회 운영위원회 5명은 3일간의 리허설 일정을 조율하던 중, 과거 결승전 악연으로 서로 라이벌 갈등 관계에 있는 선수 쌍 목록을 전달받았습니다.
갈등 관계에 있는 두 선수는 절대로 같은 팀에 배정될 수 없을 때, 모든 선수를 충돌 없이 두 그룹으로 나눌 수 있는지 여부(true/false)를 판별하시오.
`,
      verifyArgs: [3, [[0, 1], [1, 2], [2, 0]]],
      expected: false
    },
    {
      name: '6) [Programmers Table] 화성 탐사선 적재 한도 내 최대 연구 가치 (0-1 Knapsack)',
      prompt: `
[문제 설명]
2026년 11월 발사 예정인 화성 무인 착륙선 아레스 9호에는 각기 다른 중량과 과학적 효용 점수를 지닌 탐사 장비 후보들이 대기 중입니다.
각 장비는 오직 한 개씩만 존재하므로 쪼개어 실을 수 없으며, 착륙선의 화물칸 최대 무게 한도 capacity를 초과하면 궤도 진입이 불가능합니다.
장비별 [무게, 가치] 목록 items와 최대 무게 한도 capacity가 주어질 때, 적재 한도 안에서 달성할 수 있는 가치 합의 최댓값을 return 하도록 작성하세요.

| items | capacity | result |
| --- | --- | --- |
| [[2, 3], [3, 4], [4, 5], [5, 8]] | 5 | 8 |
`,
      verifyArgs: [[[1, 6], [2, 10], [3, 12]], 5],
      expected: 22
    },
    {
      name: '7) [No-Example Pure Story] 정사각형 방어 격자 레이저 포탑 무간섭 배치 (N-Queens)',
      prompt: `
궤도 방어 위성의 정사각형 보드(크기 n x n) 위에 n개의 고출력 레이저 퀸 포탑을 배치하려고 합니다.
위성 관제실의 4번째 매뉴얼에 따르면, 어느 두 퀸 포탑도 같은 가로줄, 세로줄, 또는 대각선 상에 놓이면 에너지 간섭으로 과열이 발생합니다.
서로 공격하거나 간섭하지 않도록 n개의 퀸을 안전하게 배치하는 전체 경우의 수를 구하시오.
`,
      verifyArgs: [5],
      expected: 10
    },
    {
      name: '8) [No-Example Pure Story] 목재 창고 판자 울타리 최대 직사각형 광고판 넓이 (Histogram)',
      prompt: `
항만 물류 창고 외벽을 따라 너비가 1로 일정한 나무 판자 막대들이 빈틈없이 나란히 세워져 히스토그램 형태를 이루고 있습니다.
마케팅 팀의 수진이는 창고 개관 10주년을 기념하여 이 판자 영역 내부에 꼭 들어맞는 직사각형 모양의 대형 현수막을 걸기로 했습니다.
각 막대의 높이 배열이 주어질 때, 내부에서 만들 수 있는 가장 큰 직사각형의 최대 넓이를 계산하시오.
`,
      verifyArgs: [[2, 1, 5, 6, 2, 3]],
      expected: 10
    },
    {
      name: '9) [No-Example Pure Story] 정렬된 두 관측소 센서 배열의 통합 중앙값 (Median of 2 Sorted)',
      prompt: `
백두산 기상 관측소와 한라산 기상 관측소에서 각각 수집한 대기압 측정치들이 이미 오름차순으로 정렬된 두 배열로 전송되었습니다.
기상청 슈퍼컴퓨터 3호기는 매일 자정 두 배열의 데이터를 병합하여 전체 분포의 중심 경향을 보고합니다.
오름차순 정렬된 두 배열을 하나로 합쳤을 때 정중앙에 위치하는 중앙값을 구하시오.
`,
      verifyArgs: [[1, 2], [3, 4]],
      expected: 2.5
    },
    {
      name: '10) [No-Example Pure Story] 지하 벙커 2차원 미로 최단 탈출 경로 (Grid BFS)',
      prompt: `
재난 구조 로봇 알파가 지하 벙커의 2차원 미로 격자 좌상단 (0, 0) 입구에 투입되었습니다.
격자에서 0은 이동 가능한 통로이고 1은 무너진 콘크리트 벽이며, 로봇은 상하좌우 네 방향으로만 한 칸씩 이동할 수 있습니다.
좌상단 출발점에서 우하단 (R-1, C-1) 비상 탈출구까지 도달하는 최단 이동 거리(최소 칸 수)를 구하시오.
`,
      verifyArgs: [[[0, 0, 1], [1, 0, 0], [1, 1, 0]]],
      expected: 4
    },
    {
      name: '11) [No-Example Pure Story] 위성 열화상 격자 산불 구역 개수 (Grid Island Count)',
      prompt: `
산림청 정찰 위성이 촬영한 2차원 격자 지도에서 1은 활성 열원이 감지된 육지(산불 구역)이고 0은 안전 수역입니다.
관제 요원 6명은 15분 주기로 전송되는 위성 영상을 판독하며 진화 헬기 투입 우선순위를 결정합니다.
상하좌우로 서로 인접해 연결된 1들의 집합을 하나의 독립된 섬(영역)으로 간주할 때, 전체 영역이 총 몇 개인지 개수를 구하시오.
`,
      verifyArgs: [[[1, 1, 0], [0, 1, 0], [0, 0, 1]]],
      expected: 2
    },
    {
      name: '12) [No-Example Pure Story] 경보 회피 인접 창고 최대 회수 금액 (House Robber DP)',
      prompt: `
일직선 복도를 따라 일렬로 배치된 보안 금고들마다 보관된 현금 액수가 배열로 주어집니다.
보안 시스템 설계상 서로 이웃한 인접한 두 금고를 연속으로 동시에 열면 즉시 레이저 경보가 울려 작전이 실패합니다.
인접한 두 금고를 동시에 선택하지 않으면서 회수할 수 있는 최대 금액을 구하시오.
`,
      verifyArgs: [[2, 7, 9, 3, 1]],
      expected: 12
    },
    {
      name: '13) [No-Example Pure Story] 회의실 예약 시간표 중복 구간 통합 (Merge Intervals)',
      prompt: `
판교 사옥 12층 대회의실에는 오늘 하루 동안 여러 부서가 신청한 예약 시간대 [시작, 종료] 목록이 무작위 순서로 등록되어 있습니다.
총무팀은 시설 냉난방 가동 시간을 계산하기 위해 서로 겹치는 구간들을 빈틈없이 하나로 병합한 시간표를 만들려고 합니다.
겹치는 구간을 모두 합쳐 정리한 결과 배열을 반환하도록 작성하시오.
`,
      verifyArgs: [[[1, 3], [2, 6], [8, 10], [15, 18]]],
      expected: [[1, 6], [8, 10], [15, 18]]
    },
    {
      name: '14) [4-Slot Neural Compositional] 재무 감사 양수 거래 제곱 총합 (Pos -> Square -> Sum)',
      prompt: `
분기별 회계 감사 시스템에서는 수천 건의 입출금 변동 기록이 담긴 정수 배열을 전수 조사하고 있습니다.
재무팀 규정 제19조 4항에 따라 환불을 뜻하는 음수 데이터와 변동이 없는 0원 기록은 이번 가중치 지표 산정에서 완전히 배제합니다.
배열에서 오직 양수인 값들만 골라낸 뒤, 각 수치를 제곱하여 모두 더한 합계를 반환하도록 작성하세요.
`,
      verifyArgs: [[-3, 0, 2, -5, 4]],
      expected: 20
    },
    {
      name: '15) [4-Slot String Compositional] 고문서 회문 단어 정제 및 길이순 정렬',
      prompt: `
국립 도서관 디지털 아카이브 팀에서는 고문서 문장 속에 숨겨진 대칭 구조 어휘들을 색인화하는 작업을 진행 중입니다.
먼저 주어진 문장에서 공백 기준으로 단어를 분리해 앞뒤로 읽어도 똑같은 회문 단어만 골라내야 합니다.
그 다음 대소문자 표기를 통일하기 위해 모두 소문자로 바꾸고 중복을 제거한 뒤 길이순으로 오름차순 정렬하여 반환하시오.
`,
      verifyArgs: ['Level civic radar Noon apple kayak level'],
      expected: ['noon', 'civic', 'kayak', 'level', 'radar']
    },
    {
      name: '16) [Ground-Truth Table CEGIS] 스토리 변칙 규칙 입출력 표 검증 (Even -> Cube -> Sum)',
      prompt: `
[문제 설명]
양자 공명 실험실의 연구원들은 센서 배열 data에서 짝수 진동수 신호만 추출한 뒤, 각 신호를 세제곱(3제곱)하여 합산한 공명 에너지를 측정합니다.
실험실의 9번 장비는 초당 500회 샘플링을 수행하며 모든 연산은 정수로 기록됩니다.
아래 입출력 예를 정확히 만족하도록 solution을 완성해 주세요.

| data | result |
| --- | --- |
| [1, 2, 3, 4] | 72 |
| [-2, 1, 3, 2] | 0 |
`,
      verifyArgs: [[2, 3, 6]],
      expected: 224
    }
  ];

  const store = createMemStore();
  const t0 = Date.now();
  let passed = 0;

  for (const item of benchmark) {
    // Must be automatically detected as a natural coding request WITHOUT typing "함수 짜줘"!
    const intent = FREE.detectNaturalCodingIntent(item.prompt);
    assert.strictEqual(intent, 'solve_code', `Intent detection failed on: ${item.name}`);

    const res = await MUTANT.solveMutant(item.prompt, { fetcher: localFetcher, store });
    assert.ok(res && res.ok && res.jsCode, `Synthesis failed on: ${item.name}`);
    assert.ok(res.narrativeReport && res.narrativeReport.clauseCount >= 3, `Missing narrativeReport on: ${item.name}`);

    const actual = evalGeneratedJS(res.jsCode, item.verifyArgs);
    if (item.checkFn) {
      assert.ok(item.checkFn(actual), `Predicate failed on ${item.name}: got ${JSON.stringify(actual)}`);
    } else {
      assert.deepStrictEqual(actual, item.expected, `Wrong output on ${item.name}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(item.expected)}`);
    }
    passed++;
  }
  const elapsed = Date.now() - t0;
  console.log(`  [PASS] 3. ${passed}/${benchmark.length} Multi-Paragraph Unseen Narrative Benchmark 100% Verified (${elapsed}ms total, ${(elapsed / benchmark.length).toFixed(1)}ms/problem)`);

  // 4. Multi-Turn Follow-Up Canvas on Solved Long-Narrative Problem (JS -> C++17 & Python 3)
  assert.strictEqual(MUTANT.detectFollowUpIntent('그거 C++로 바꿔줘', store), 'edit_code');
  const cppFollow = await MUTANT.solveMutant('그거 C++로 바꿔줘', { fetcher: localFetcher, store });
  assert.ok(cppFollow.ok && cppFollow.language === 'cpp' && cppFollow.code.includes('#include'));

  const pyFollow = await MUTANT.solveMutant('파이썬으로 바꿔줘', { fetcher: localFetcher, store });
  assert.ok(pyFollow.ok && pyFollow.language === 'python' && pyFollow.code.includes('def solution'));
  console.log('  [PASS] 4. Multi-Turn Canvas Transpilation (Long Narrative -> C++17 & Python 3)');

  // 5. Dual-Brain Status, PWA Wiring, Worker Load Order, & Zero-eval Security Invariants
  const status = MUTANT.getMutantStatus(store);
  assert.strictEqual(status.parameters, 4028980);
  assert.strictEqual(status.narrativeParameters, 773706);
  assert.strictEqual(status.combinedParameters, 4802686);

  const narSrc = fs.readFileSync(path.join(ROOT, 'coding-narrative.js'), 'utf8');
  assert.ok(!/\beval\s*\(/.test(narSrc) && !/\bnew\s+Function\b/.test(narSrc), 'coding-narrative.js must be 100% Zero-eval');

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes("const CV='jarvis-v4-single-120'"), 'sw.js CV must be jarvis-v4-single-120');
  assert.ok(swSrc.includes("'./coding-narrative.js'"), 'sw.js must precache coding-narrative.js');
  assert.ok(!swSrc.includes('coding-narrative-weights.json'), 'sw.js must NEVER precache weights json');

  const workerSrc = fs.readFileSync(path.join(ROOT, 'coding-worker.js'), 'utf8');
  assert.ok(workerSrc.indexOf('coding-narrative.js') > workerSrc.indexOf('coding-architect.js'));
  assert.ok(workerSrc.indexOf('coding-mutant.js') > workerSrc.indexOf('coding-narrative.js'));

  const indexSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(indexSrc.includes("const JVS_VER='20.59'"), 'index.html JVS_VER must be 20.43');
  assert.ok(indexSrc.includes('<script src="coding-narrative.js"></script>'), 'index.html must load coding-narrative.js');
  console.log('  [PASS] 5. 4.80M Combined Brain Status, Zero-eval Audit, Worker & PWA Wiring Verified');

  // 6. Live index.html `brain(text)` End-to-End Long-Narrative Routing (resists singularCore & dojoNext traps!)
  const bStart = indexSrc.indexOf('async function brain(text){');
  const bEnd = indexSrc.indexOf('\nfunction selfTest(){', bStart);
  assert.ok(bStart > 0 && bEnd > bStart, 'index.html brain() boundary must remain intact');
  const brainStore = createMemStore();
  const brainCtx = vm.createContext({
    JVS_VER: '20.59',
    typoFix: x => x,
    detectLang: () => 'ko',
    singularCore: s => /평균|29/.test(s) ? 'TRAP_CALCULATOR_HIJACK' : null,
    dojoNext: () => 'TRAP_DOJO_HIJACK',
    pickKnow: () => null,
    fresh: arr => arr[0],
    ctxTouch: () => {},
    addXP: () => {},
    evo: () => {},
    saveS: () => {},
    S: { custom: {}, ws: {}, xp: 0, perfLevel: 1 },
    customIdx: null,
    DOJO_CUR: null,
    APPS: {},
    APP_KEYS: ['계산기'],
    CODE_HELP: [],
    store: brainStore,
    JVSFreeCoding: FREE,
    JVSSingularityArchitect: ARCH,
    JVSOmegaNarrative: NAR,
    JVSOmegaMutant: MUTANT,
    runMutantWorker: async (action, text) => {
      if (action === 'solve_mutant') return await MUTANT.solveMutant(text, { fetcher: localFetcher, store: brainStore });
      if (action === 'followup_edit') return await MUTANT.applyFollowUpEdit(text, brainStore, { fetcher: localFetcher });
      return null;
    }
  });
  vm.runInContext(indexSrc.slice(bStart, bEnd), brainCtx);

  const trapStory = `
[문제 설명]
사내 알고리즘 문제 경진대회에서 평균 연령 29세의 엔지니어 5명이 옥상 방벽 구조를 분석하고 있습니다.
방벽 높이를 담은 정수 배열 heights가 주어질 때 폭우가 내린 뒤 방벽 사이에 고이는 빗물의 양을 구하시오.
| heights | result |
| --- | --- |
| [3, 0, 2, 0, 4] | 7 |
`;
  const brainOut = await brainCtx.brain(trapStory);
  assert.ok(brainOut && brainOut.reply.includes('Omega-Reader v8') && !brainOut.reply.includes('TRAP_'), 'brain() must route trap-laden narrative directly to Omega-Reader v8');
  const statusOut = await brainCtx.brain('오메가 리더 보고');
  assert.ok(statusOut && statusOut.reply.includes('4,802,686'), '오메가 리더 보고 must display combined 4,802,686 parameters');
  console.log('  [PASS] 6. index.html brain() End-to-End Narrative Routing & Status Verified');

  console.log('ALL OMEGA-READER V8 NARRATIVE TESTS PASSED!');
})();
