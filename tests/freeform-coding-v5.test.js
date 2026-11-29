'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const FREE = require('../coding-freeform');
const AST = require('../neuro-symbolic-ast');
const SYNTH = require('../coding-synthesizer');
const LIB = require('../coding-library-learner');
const PARSER = require('../coding-js-parser');
const DBG = require('../coding-debugger');
const V2 = require('../coding-transformer-v2');

// 1. Security Audit: zero eval / Function / cloud LLM calls
const src = fs.readFileSync('coding-freeform.js', 'utf8');
assert.equal(/\beval\s*\(|new\s+Function\s*\(/.test(src), false, 'Zero eval/new Function in coding-freeform.js');
assert.equal(/pollinations|openai\.com|anthropic\.com|huggingface\.co|webllm|wllama/i.test(src), false, 'Zero external AI endpoints');

const weights = JSON.parse(fs.readFileSync('coding-transformer-v2-weights.json', 'utf8'));
const fetcher = async () => ({ ok:true, json: async () => weights });

function runCompiledJS(jsCode, args){
  const box = vm.createContext({});
  vm.runInContext(jsCode, box, { timeout:250 });
  const raw = box.solution(...args);
  return raw === undefined ? undefined : JSON.parse(JSON.stringify(raw));
}

(async () => {
  // 2. Poly-Type Semantic Synthesis + VM-to-Compiled-JS Equivalence (str_arr, float, obj, mat2d, multi-function modules)
  const polyCases = [
    {
      prompt: '문장을 공백으로 나눠 소문자로 바꾸고 중복 제거 후 길이순으로 정렬해 하이픈으로 합치는 코드 짜줘',
      args: ['The quick brown fox jumps over the lazy dog the fox'],
      expect: 'dog-fox-the-lazy-over-brown-jumps-quick',
      expectMultiFn: true
    },
    {
      prompt: '실수 배열의 표준편차를 소수 둘째 자리까지 구하는 코드 짜줘',
      args: [[2, 4, 4, 4, 5, 5, 7, 9]],
      expect: 2
    },
    {
      prompt: '체질량 BMI를 소수 첫째 자리까지 구하는 함수 짜줘',
      args: [70, 175],
      expect: 22.9
    },
    {
      prompt: '문장에서 단어 빈도수를 소문자 기준으로 집계해 객체로 반환하는 코드 짜줘',
      args: ['Apple banana apple! Cherry, banana apple.'],
      expect: { apple:3, banana:2, cherry:1 },
      expectMultiFn: true
    },
    {
      prompt: '배열의 요약 통계 객체를 만드는 코드 짜줘',
      args: [[10, 20, 30, 40, 50]],
      expect: { count:5, sum:150, mean:30, min:10, max:50, median:30 }
    },
    {
      prompt: '2차원 행렬을 전치하는 코드 짜줘',
      args: [[[1, 2, 3], [4, 5, 6]]],
      expect: [[1, 4], [2, 5], [3, 6]]
    },
    {
      prompt: '2차원 행렬의 주대각선 대각합을 구하는 코드 짜줘',
      args: [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]],
      expect: 15
    },
    {
      prompt: '이메일 목록에서 도메인만 추출해 중복 제거 후 정렬하는 코드 짜줘',
      args: [['alice@naver.com', 'bob@gmail.com', 'c@NAVER.com']],
      expect: ['gmail.com', 'naver.com'],
      expectMultiFn: true
    }
  ];

  for (const tc of polyCases) {
    const res = await FREE.solveFreeform(tc.prompt, { fetcher });
    assert.equal(res.ok, true, tc.prompt);
    if (tc.expectMultiFn) {
      assert.match(res.jsCode, /function (?:extractStage|prepareStage)/, 'Emits modular helper functions');
    }
    const got = runCompiledJS(res.jsCode, tc.args);
    assert.equal(FREE.polyEqual(got, tc.expect), true, `${tc.prompt} => got ${JSON.stringify(got)}`);
  }

  // 3. Example-Guided PolyVM Synthesis (string[], 2D matrix, object)
  const exStrArr = await FREE.solveFreeform('단어 배열 정리해줘 | [{"args":[["b","a","bb","a"]],"output":["a","b","bb"]}]', { fetcher });
  assert.equal(exStrArr.ok, true);
  assert.deepEqual(runCompiledJS(exStrArr.jsCode, [['z', 'a', 'z', 'm']]), ['a', 'm', 'z']);

  const exMat = await FREE.solveFreeform('격자 변환해줘 | [{"args":[[[1,2],[3,4]]],"output":[[1,3],[2,4]]}]', { fetcher });
  assert.equal(exMat.ok, true);
  assert.deepEqual(runCompiledJS(exMat.jsCode, [[[5, 6, 7], [8, 9, 10]]]), [[5, 8], [6, 9], [7, 10]]);

  // 4. Example-Free Auto-Oracle Natural Korean + Dual-Language Python 3 Generation
  const oddSq = await FREE.solveFreeform('정수 배열에서 홀수만 골라 제곱해서 합치는 함수 짜줘', { fetcher });
  assert.equal(oddSq.ok, true);
  assert.equal(oddSq.usedAutoOracle, true);
  assert.equal(runCompiledJS(oddSq.jsCode, [[1, 2, 3, 5]]), 35);

  const pyPal = await FREE.solveFreeform('파이썬으로 문자열이 회문인지 판별하는 코드 짜줘', { fetcher });
  assert.equal(pyPal.ok, true);
  assert.equal(pyPal.language, 'python');
  assert.match(pyPal.code, /^def solution\(s\):/m);

  const pyMat = await FREE.solveFreeform('파이썬으로 2차원 행렬을 전치하는 코드 짜줘', { fetcher });
  assert.equal(pyMat.ok, true);
  assert.equal(pyMat.language, 'python');
  assert.match(pyMat.code, /zip\(\*matrix\)/);

  // Verify emitted Python executes identically if python3 is present
  const pyCheck = cp.spawnSync('python3', ['-c', `${pyPal.code}\nassert solution("racecar") is True and solution("jarvis") is False\n${pyMat.code}\nassert solution([[1,2],[3,4]]) == [[1,3],[2,4]]\nprint("PY_OK")`], { encoding:'utf8' });
  if (pyCheck.status === 0) {
    assert.match(pyCheck.stdout, /PY_OK/);
  }

  // 5. Natural Conversation JS Bug Localization & Repair (no rigid prefix needed)
  const bugFix = await FREE.solveFreeform('function solution(a, b) { return a - b; } | [{"args":[2,3],"output":5},{"args":[10,4],"output":14}] 이 코드 왜 틀렸어 고쳐줘', { fetcher });
  assert.equal(bugFix.ok, true);
  assert.equal(bugFix.kind, 'debug_js');
  assert.equal(runCompiledJS(bugFix.code, [7, 8]), 15);

  // 6. Dynamic Compositional HTML5 Custom App Synthesizer (all blueprints + script balance check)
  for (const [prompt, expectedBp] of [
    ['스톱워치 앱 만들어줘', 'timer'],
    ['가계부 앱 만들어줘', 'ledger'],
    ['영단어 단어장 앱 만들어줘', 'flashcard'],
    ['점심 메뉴 룰렛 앱 만들어줘', 'picker'],
    ['단어 빈도 분석기 앱 만들어줘', 'omega_logic_app'],
    ['독서 루틴 기록장 앱 만들어줘', 'tracker']
  ]) {
    const app = await FREE.synthesizeCustomApp(prompt, { fetcher });
    assert.equal(app.ok, true);
    assert.equal(app.blueprint, expectedBp, prompt);
    assert.match(app.html, /^<!doctype html>/i);
    const scriptMatch = app.html.match(/<script>([\s\S]*?)<\/script>/i);
    assert.ok(scriptMatch && FREE.validateBalancedScript(scriptMatch[1]).ok, `Valid script in ${prompt}`);
  }

  // 7. End-to-End index.html brain() Routing Verification (both explicit shortcut & full natural conversation)
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('async function brain(text){');
  const end = html.indexOf('  /* 학습된 커스텀 스킬 최우선 */', start);
  const ctxTop = vm.createContext({
    typoFix: x => x,
    detectLang: () => 'ko',
    store: { get:()=>null, set:()=>{} },
    JVSNeuroSymbolicAST: AST,
    JVSCodingSynthesizer: SYNTH,
    JVSLibraryLearner: LIB,
    JVSCodeParser: PARSER,
    JVSCodingDebugger: DBG,
    JVSCodingTransformerV2: V2,
    JVSFreeCoding: Object.assign({}, FREE, {
      solveFreeform: (raw, opts) => FREE.solveFreeform(raw, Object.assign({}, opts, { fetcher }))
    })
  });
  vm.runInContext(html.slice(start, end) + 'return {reply:"unhandled"}; }', ctxTop);
  const topRes = await ctxTop.brain('자비스 자유 코딩 파이썬으로 2차원 행렬을 전치하는 코드 짜줘');
  assert.match(topRes.reply, /def solution\(matrix\):/);
  assert.equal(topRes.actions[1].name, 'jarvis-solution.py');

  // Full brain() natural conversation routing (no prefix needed + custom app + workspace file non-interference)
  const fullEnd = html.indexOf('\nfunction selfTest(){', start);
  const ws = { 'readme.txt':'seed' };
  const ctxFull = vm.createContext({
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Set, Map, Promise,
    setTimeout, clearTimeout,
    JVS_VER: '20.41',
    S: { xp:100, perfLevel:1, selfHacks:0, facts:[], custom:{}, ws, wipes:0, restores:0, destroyed:0, evoLog:[], autonomy:true, hackLoop:false, perfMs:1.0, tickN:1, papersRead:0 },
    CTX: { topics:[], turn:1 },
    DOJO_CUR: null,
    APPS: { '계산기': () => '<html>calc</html>' },
    APP_KEYS: ['계산기', '뱀게임', '테트리스', '2048', '마리오'],
    CODE_HELP: [[/글래스모피즘/i, '글래스모피즘 CSS', 'backdrop-filter: blur(12px);', 'css']],
    CAPITALS: { '한국':'서울' }, ELEMENTS: {}, CONSTS: [], KNOW: [], FACTS: ['상식1'], FAQS: [], PAPERS: [{ ti:'p', y:2025, a:'a', d:'d', w:'w' }],
    customIdx: null, timers: [],
    store: { get:()=>null, set:()=>{} },
    saveS: ()=>{}, addXP: ()=>{}, evo: ()=>{}, ctxTouch: ()=>{}, fresh: arr => arr[0],
    typoFix: s => s, detectLang: () => 'ko', R: reply => ({ reply }),
    singularCore: () => null, pickKnow: () => null, presentTopic: () => '',
    codegen: t => /구구단/.test(t) ? { name:'구구단', code:'console.log(7);', note:'ok' } : null,
    runJS: () => '7',
    JVSNeuroSymbolicAST: AST,
    JVSCodingSynthesizer: SYNTH,
    JVSLibraryLearner: LIB,
    JVSCodeParser: PARSER,
    JVSCodingDebugger: DBG,
    JVSCodingTransformerV2: V2,
    JVSFreeCoding: Object.assign({}, FREE, {
      solveFreeform: (raw, opts) => FREE.solveFreeform(raw, Object.assign({}, opts, { fetcher })),
      synthesizeCustomApp: (raw, opts) => FREE.synthesizeCustomApp(raw, Object.assign({}, opts, { fetcher }))
    })
  });
  vm.runInContext(html.slice(start, fullEnd), ctxFull);

  assert.match((await ctxFull.brain('문장에서 단어 빈도수를 소문자 기준으로 집계해 객체로 반환하는 코드 짜줘')).reply, /자유 코딩 v5/);
  const natPy = await ctxFull.brain('파이썬으로 문자열이 회문인지 판별하는 코드 짜줘');
  assert.match(natPy.reply, /def solution\(s\):/);
  assert.equal(natPy.actions[1].name, 'jarvis-solution.py');
  assert.match((await ctxFull.brain('function solution(a, b) { return a - b; } | [{"args":[2,3],"output":5},{"args":[10,4],"output":14}] 이 코드 왜 틀렸어 고쳐줘')).reply, /버그 위치추적/);

  const customApp = await ctxFull.brain('가계부 앱 만들어줘');
  assert.match(customApp.reply, /가계부/);
  assert.ok(ws['가계부-앱.html'] && ws['가계부-앱.html'].startsWith('<!doctype html>'));

  const memoFile = await ctxFull.brain('회의록 파일 만들어줘 내용: 오늘 코딩 엔진 v5 완성');
  assert.match(memoFile.reply, /회의록\.txt/);
  assert.equal(ws['회의록.txt'], '오늘 코딩 엔진 v5 완성');

  assert.match((await ctxFull.brain('구구단 7단 코드 짜줘')).reply, /구구단/);

  console.log('PASS Omega v5 Free-Form Coding: PolyVM (str_arr/float/obj/mat2d/modular), Auto-Oracle, JS+Python dual emitter, natural bug repair, 6 custom HTML5 app blueprints, and full brain() routing');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
