'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const AST = require('../neuro-symbolic-ast');
const SYNTH = require('../coding-synthesizer');
const LIB = require('../coding-library-learner');
const PARSER = require('../coding-js-parser');
const DBG = require('../coding-debugger');
const V2 = require('../coding-transformer-v2');

// 1. Verify zero dynamic JS execution primitives inside all 7 Omega v4/v5 runtime modules
for (const file of [
  'neuro-symbolic-ast.js',
  'coding-synthesizer.js',
  'coding-library-learner.js',
  'coding-js-parser.js',
  'coding-debugger.js',
  'coding-transformer-v2.js',
  'coding-freeform.js'
]) {
  const src = fs.readFileSync(file, 'utf8');
  assert.equal(/\beval\s*\(|new\s+Function\s*\(/.test(src), false, `No eval/Function in ${file}`);
}

assert.equal(AST.SIGNATURES.length, 23);
assert.equal(AST.VOCAB_OUT, 183);
assert.equal(V2.CTX, 26);

// 2. Randomized Lexical-Scope Grammar-Constrained AST + Compiled JS VM Equivalence (600 ASTs across all 23 signatures)
let seed = 0x20261128;
function rnd(){ seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
function sampleArg(type){
  if (type === 'int') return Math.floor(rnd() * 17) - 5;
  if (type === 'bool') return rnd() < 0.5;
  if (type === 'str') return ['', 'aaabbc', '  Hello World ', 'a+(b[2])', 'swiss', 'flower'][Math.floor(rnd() * 6)];
  if (type === 'arr') return [[], [1, 2, 3], [-3, 2, 4, -1], [5, 1, 5, 0], [-4, -2]][Math.floor(rnd() * 5)];
  if (type === 'sarr') return [[], ['hello', 'world'], ['a', 'b', 'a']][Math.floor(rnd() * 3)];
  return 0;
}

let vmChecks = 0;
for (let i = 0; i < 600; i++) {
  let st = AST.initDecodeState();
  const ids = [];
  while (!st.done) {
    const valid = AST.validNextTokenIds(st, V2.CTX);
    assert.ok(valid.length > 0, `Grammar deadlock at pos ${st.pos}`);
    const pick = valid[Math.floor(rnd() * valid.length)];
    st = AST.advanceDecodeState(st, pick);
    if (pick !== AST.EOS_ID) ids.push(pick);
  }
  const parsed = AST.parseAST(ids);
  assert.ok(!parsed.error, parsed.error);
  const js = AST.compileToJS(parsed);
  const ctx = vm.createContext({});
  vm.runInContext(js, ctx, { timeout:500 });
  for (let k = 0; k < 4; k++) {
    const args = parsed.sig.params.map(sampleArg);
    let rAst, threw = false;
    try { rAst = AST.run(parsed, args); } catch (_) { threw = true; }
    if (!threw) {
      const rJs = ctx.solution(...args.map(x => Array.isArray(x) ? x.slice() : x));
      assert.ok(AST.deepEqual(rAst, rJs), `VM mismatch on ${AST.formatAST(parsed)} args=${JSON.stringify(args)}: ${JSON.stringify(rAst)} vs ${JSON.stringify(rJs)}`);
      vmChecks++;
    }
  }
}
assert.ok(vmChecks >= 2000);

// 3. Pillar ①: Stage-3 & Stage-4 Scoped Operators (LET, FOLD_ARR, LOOP_RANGE, SCAN_ARR, IF_ARR, IF_STR, STR_CONCAT)
assert.equal(AST.run(['SIG_ARR2_TO_INT','ARR_DOT','ARG0','ARG1'], [[1, 2, 3], [4, 5, 6]]), 32);
assert.deepEqual(AST.run(['SIG_ARR2_TO_ARR','ARR_INTERSECT','ARG0','ARG1'], [[1, 2, 2, 4], [2, 4, 6]]), [2, 4]);
assert.equal(AST.run(['SIG_ARR_INT_TO_INT','ARR_SLIDING_MAX','ARG0','ARG1'], [[1, 4, 2, 10, 2, 3], 3]), 16);
assert.equal(AST.run(['SIG_STR_TO_STR','STR_RLE','ARG0'], ['aaabbc']), 'a3b2c1');
assert.equal(AST.run(['SIG_STR_INT_TO_STR','STR_CAESAR','ARG0','ARG1'], ['Abc-Z!', 2]), 'Cde-B!');
assert.equal(AST.run(['SIG_ARR_TO_INT','LET_INT','ARR_SUM','ARG0','ADD','MUL','VAR0','VAR0','VAR0'], [[1, 2, 3]]), 42);
assert.equal(AST.run(['SIG_ARR_TO_INT','LET_INT_ARR','ARR_UNIQ','ARG0','ADD','ARR_SUM','VAR0','ARR_LEN','VAR0'], [[2, 2, 5]]), 9);
assert.equal(AST.run(['SIG_ARR_INT_TO_INT','FOLD_ARR','ARG0','C_0','ADD','MUL','VAR0','ARG1','VAR1'], [[2, 3, 5], 10]), 235);
assert.equal(AST.run(['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','IF_INT','EQ_INT','MOD','ARG0','VAR1','C_0','ADD','VAR0','VAR1','VAR0'], [12]), 28);
assert.deepEqual(AST.run(['SIG_ARR_TO_ARR','SCAN_ARR','ARG0','C_0','ADD','VAR0','VAR1'], [[2, 5, -1, 4]]), [2, 7, 6, 10]);
assert.deepEqual(AST.run(['SIG_ARR_TO_ARR','IF_ARR','EQ_INT','ARR_LEN','ARG0','C_0','C_EMPTY_ARR','ARR_REV','ARG0'], [[1, 2, 3]]), [3, 2, 1]);
assert.equal(AST.run(['SIG_STR2_TO_STR','IF_STR','EQ_INT','STR_LEN','ARG0','C_0','ARG1','ARG0'], ['', 'fallback']), 'fallback');
assert.equal(AST.run(['SIG_STR2_TO_STR','STR_CONCAT','ARG0','ARG1'], ['jar', 'vis']), 'jarvis');
// Unbound VAR0 at root must be rejected by lexical scope parser
assert.ok(AST.parseAST(['SIG_INT_TO_INT', 'VAR0']).error);
assert.throws(() => AST.run(['SIG_INT_TO_INT','SQ','ARG0'], [9999999]), TypeError);
assert.throws(() => AST.run(['SIG_ARR_TO_INT','ARR_PROD','ARG0'], [[10000, 10000, 10000, 10000]]), RangeError);
assert.equal(AST.parseAST(['ADD', 'ARG0', 'ARG1']).error !== undefined, true);

// 4. Multi-Phase CEGIS: MitM + Boundary-Guard STUN + Loop/Fold Synthesis (Horner & Divisor Sum)
const synthMulti = SYNTH.synthesizeFromExamples([
  { args:[[1, 2, 3, 4]], output:20 },
  { args:[[-3, -2, 5]], output:4 },
  { args:[[1, 3]], output:0 }
]);
assert.ok(synthMulti.matches.length >= 1);
assert.equal(AST.run(synthMulti.matches[0].tokens, [[2, 6, 3]]), 40);

const synthMitm = SYNTH.synthesizeFromExamples([
  { args:[6, 4], output:14 },
  { args:[12, 18], output:42 },
  { args:[5, 7], output:36 }
], { maxSize:4, maxEvals:4500 });
assert.ok(synthMitm.matches.length >= 1, 'Meet-in-the-Middle synthesizes size-7 ADD(GCD, LCM)');
assert.equal(AST.run(synthMitm.matches[0].tokens, [8, 12]), 28);

const synthStun = SYNTH.synthesizeFromExamples([
  { args:[6], output:3 },
  { args:[5], output:16 },
  { args:[10], output:5 },
  { args:[3], output:10 },
  { args:[8], output:4 }
], { maxSize:4, maxEvals:4500 });
assert.ok(synthStun.matches.length >= 1, 'STUN synthesizes piecewise Collatz 1-step IF_INT');
assert.equal(AST.run(synthStun.matches[0].tokens, [7]), 22);

const synthHorner = SYNTH.synthesizeFromExamples([
  { args:[[2, 3, 5], 10], output:235 },
  { args:[[1, -2, 1], 3], output:4 },
  { args:[[4, 0, -1], 2], output:15 },
  { args:[[], 5], output:0 }
], { maxSize:5, maxEvals:5500 });
assert.ok(synthHorner.matches.length >= 1, 'Loop/Fold CEGIS synthesizes Horner polynomial');
assert.equal(AST.run(synthHorner.matches[0].tokens, [[3, 1, 2], 4]), 54);

const synthAmbig = SYNTH.synthesizeFromExamples([{ args:[[2, 2]], output:4 }]);
assert.ok(synthAmbig.matches.length >= 2);
assert.ok(synthAmbig.disambiguation);
assert.equal(AST.deepEqual(synthAmbig.disambiguation.outA, synthAmbig.disambiguation.outB), false);

// 5. Pillar ②: Safe Zero-eval JS Reverse Parser, Real-JS Bug Repair, & Equivalence-Verified Optimizer
const buggyImperativeJS = `function solution(arr, k) {
  let s = 0;
  for (const x of arr) {
    if (x < k) s += x;
  }
  return s;
}`;
const repJS = DBG.repairJS(buggyImperativeJS, [
  { args:[[1, 5, 8, 2], 4], output:13 },
  { args:[[10, 3, 7], 5], output:17 }
]);
assert.equal(repJS.repaired, true);
assert.equal(AST.run(repJS.tokens, [[2, 6, 9, 4], 5]), 15);

const redundantChainJS = `function solution(arr) { return [...arr].reverse().reverse().filter(x => x % 2 === 0).length; }`;
const optChain = PARSER.optimizeAST(PARSER.lowerJSToAST(redundantChainJS).parsed);
assert.equal(optChain.optimized, true);
assert.equal(optChain.afterAST, 'SIG_ARR_TO_INT :: ARR_COUNT_IF(PRED_EVEN, ARG0)');

const slowGaussJS = `function solution(n) { let s = 0; for (let i = 1; i <= n; i++) s += i; return s + 0; }`;
const optGauss = PARSER.optimizeAST(PARSER.lowerJSToAST(slowGaussJS).parsed);
assert.equal(optGauss.afterAST, 'SIG_INT_TO_INT :: SUM_1_TO_N(ARG0)');

const repMut = DBG.repairAST(
  ['SIG_ARR_TO_INT','ARR_SUM','ARR_FILTER','PRED_ODD','ARG0'],
  [{ args:[[1, 2, 3, 4]], output:6 }, { args:[[2, 5, 6]], output:8 }]
);
assert.equal(repMut.repaired, true);
assert.equal(repMut.editDistance, 1);
assert.equal(AST.run(repMut.tokens, [[4, 7, 10]]), 14);

const repSwap = DBG.repairAST(
  ['SIG_ARR2_TO_ARR','ARR_DIFF_SET','ARG1','ARG0'],
  [{ args:[[1, 2, 3], [2, 4]], output:[1, 3] }, { args:[[5, 6], [5]], output:[6] }]
);
assert.equal(repSwap.repaired, true);
assert.equal(repSwap.patchKind, 'child-swap');

const stress = DBG.stressVerify(['SIG_ARR_TO_ARR','ARR_SORT_ASC','ARR_UNIQ','ARG0'], 200);
assert.equal(stress.tested, 200);
assert.equal(stress.crashFree, true);
assert.ok(stress.properties.some(p => p.includes('Idempotent')));

// 6. Pillar ③: Autonomous Challenger + DreamCoder Concept Library + Skill Memory
const evoRes = LIB.runEvolutionCycle({ count:6, seed:20261128 });
assert.equal(evoRes.challengesCount, 6);
assert.equal(evoRes.solvedCount, 6);
assert.ok(evoRes.concepts.length >= 5);

const memStoreMap = new Map();
const mockStore = {
  get: k => memStoreMap.has(k) ? JSON.parse(memStoreMap.get(k)) : null,
  set: (k, v) => memStoreMap.set(k, JSON.stringify(v))
};
assert.equal(SYNTH.saveSkill(mockStore, '테스트 제곱합 스킬', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARG0'], 3), true);
assert.equal(SYNTH.saveSkill(mockStore, '나쁜 토큰 거부', ['BAD_TOKEN'], 2), false);
const recalled = SYNTH.findSkill(mockStore, '  테스트   제곱합 스킬 ');
assert.ok(recalled && recalled.js.includes('function solution'));

// 7. Omega v4 Weights, Joint Neural-Symbolic Reranker, & 142+50 Benchmark Reproducibility
const weights = JSON.parse(fs.readFileSync('coding-transformer-v2-weights.json', 'utf8'));
const evalSaved = JSON.parse(fs.readFileSync('training/omega-evaluation.json', 'utf8'));
const omegaBench = JSON.parse(fs.readFileSync('training/omega-benchmark-v1.json', 'utf8'));
const hardBench = JSON.parse(fs.readFileSync('training/omega-benchmark-v2-hard.json', 'utf8'));
const loopsBench = JSON.parse(fs.readFileSync('training/omega-benchmark-v4-loops.json', 'utf8'));

assert.equal(V2.validate(weights), true);
const model = V2.prepare(weights);
assert.equal(model.meta.parameters, 765496);
assert.equal(model.meta.enc_layers, 2);
assert.equal(model.meta.layers, 3);
assert.ok(model.meta.selfplay.discovered_tasks >= 30);
assert.equal(model.meta.selfplay.autonomous_solved, 6);

// Verify Teacher-Forced scoreAST assigns higher Joint Score to semantically matching AST than unrelated AST
const scGood = V2.scoreAST(model, '정수 배열의 누적합 접두합 배열을 구해줘', ['SIG_ARR_TO_ARR','SCAN_ARR','ARG0','C_0','ADD','VAR0','VAR1']);
const scBad = V2.scoreAST(model, '정수 배열의 누적합 접두합 배열을 구해줘', ['SIG_ARR_TO_ARR','ARR_REV','ARG0']);
assert.ok(scGood && scBad && scGood.jointScore > scBad.jointScore, 'Joint Neural-Symbolic Reranker aligns AST with prompt semantics');

const badWeights = JSON.parse(JSON.stringify(weights));
badWeights.weights['blocks.2.fc2.weight'].s.pop();
assert.equal(V2.validate(badWeights), false);

// Check exact Pass@1 reproducibility across all 72 Omega v1 + 40 Hard + 30 Stage-4 Loops benchmark cases
for (let i = 0; i < omegaBench.cases.length; i++) {
  const c = omegaBench.cases[i];
  const top = V2.beamSearch(model, c.prompt, 8).candidates[0];
  const v = SYNTH.verifyAST(top.tokens, c.oracle_tests);
  assert.equal(!v.error && v.passed, evalSaved.omega_details[i].pass1, `Pass@1 reproducibility on ${c.prompt}`);
}
for (let i = 0; i < hardBench.cases.length; i++) {
  const c = hardBench.cases[i];
  const top = V2.beamSearch(model, c.prompt, 8).candidates[0];
  const v = SYNTH.verifyAST(top.tokens, c.oracle_tests);
  assert.equal(!v.error && v.passed, evalSaved.hard_details[i].pass1, `Hard Pass@1 reproducibility on ${c.prompt}`);
}
for (let i = 0; i < loopsBench.cases.length; i++) {
  const c = loopsBench.cases[i];
  const top = V2.beamSearch(model, c.prompt, 8).candidates[0];
  const v = SYNTH.verifyAST(top.tokens, c.oracle_tests);
  assert.equal(!v.error && v.passed, evalSaved.loop_details[i].pass1, `Loops Pass@1 reproducibility on ${c.prompt}`);
}

assert.ok(evalSaved.omega_summary.tier2_pass1 > evalSaved.omega_summary.tier2_pre_sp_pass1, 'Self-play improved Tier 2 Pass@1');
assert.equal(evalSaved.omega_summary.tier3_pass8, 20);
assert.equal(evalSaved.omega_summary.tier3_cegis, 20);
assert.ok(evalSaved.loops_summary.tier5a_pass1 >= 13, 'Scoped Cross-Attention achieves >=86% Pass@1 on Stage-4 Loops/LET');
assert.ok(evalSaved.loops_summary.tier5b_cegis >= 13, 'Loop/Joint-Rerank CEGIS solves >=86% of unseen Stage-4 recurrences');
assert.equal(evalSaved.v1_summary.cegis, 50);

// 8. Service Worker & Real index.html brain() Command Routing
const sw = fs.readFileSync('sw.js', 'utf8');
for (const modName of [
  './neuro-symbolic-ast.js',
  './coding-synthesizer.js',
  './coding-library-learner.js',
  './coding-js-parser.js',
  './coding-debugger.js',
  './coding-transformer-v2.js',
  './coding-freeform.js'
]) {
  assert.ok(sw.includes(modName), `SW precaches ${modName}`);
}
assert.ok(!sw.includes('coding-transformer-v2-weights.json'), 'Weights remain lazy-loaded');

const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf('async function brain(text){');
const end = html.indexOf('  /* 학습된 커스텀 스킬 최우선 */', start);
let fetchCount = 0;
const fetcher = async () => { fetchCount++; return { ok:true, json:async () => weights }; };

const ctx = vm.createContext({
  typoFix: x => x,
  detectLang: () => 'ko',
  store: mockStore,
  JVSNeuroSymbolicAST: AST,
  JVSCodingSynthesizer: SYNTH,
  JVSLibraryLearner: LIB,
  JVSCodeParser: PARSER,
  JVSCodingDebugger: DBG,
  JVSCodingTransformerV2: Object.assign({}, V2, {
    report: () => V2.report(fetcher),
    requestMessage: (raw, opts) => V2.requestMessage(raw, Object.assign({}, opts, { fetcher }))
  })
});
vm.runInContext(html.slice(start, end) + 'return {reply:"unhandled"}; }', ctx);

(async () => {
  assert.match((await ctx.brain('자비스 코딩 오메가')).reply, /오메가 코딩 엔진 v4/);
  assert.match((await ctx.brain('자비스 코딩 오메가 시험')).reply, /8\/8/);
  assert.match((await ctx.brain('자비스 코딩 개념')).reply, /CONCEPT_01/);
  assert.match((await ctx.brain('자비스 코딩 진화')).reply, /6\/6건 자율 해결/);
  assert.equal(fetchCount, 0, 'Help, self-test, concepts, and offline evolution do not eagerly download weights');

  // Real JS function bug repair via brain()
  const jsDbg = await ctx.brain('자비스 코딩 디버그 function solution(arr, k) { let s = 0; for (const x of arr) { if (x < k) s += x; } return s; } | [{"args":[[1,5,8,2],4],"output":13},{"args":[[10,3,7],5],"output":17}]');
  assert.match(jsDbg.reply, /JavaScript 버그 위치추적 및 최소 패치 완료/);
  assert.ok(Array.isArray(jsDbg.actions) && jsDbg.actions.length === 2);

  // Example-free real JS static refactoring via brain()
  const jsRef = await ctx.brain('자비스 코딩 리팩토링 function solution(n) { let s = 0; for (let i = 1; i <= n; i++) s += i; return s + 0; }');
  assert.match(jsRef.reply, /SUM_1_TO_N/);

  const rep = (await ctx.brain('자비스 코딩 오메가 보고')).reply;
  assert.match(rep, /765,496/);
  assert.match(rep, /Stage-4/);
  assert.equal(fetchCount, 1);

  const solved = await ctx.brain('자비스 코딩 오메가 계수 배열과 정수 x에 대해 호너 법칙으로 다항식 값을 계산해줘 | [{"args":[[2,3,5],10],"output":235},{"args":[[1,-2,1],3],"output":4}]');
  assert.match(solved.reply, /function solution/);
  assert.ok(Array.isArray(solved.actions) && solved.actions.length === 2);
  assert.equal(solved.actions[0].type, 'copy');
  assert.equal(solved.actions[1].name, 'jarvis-omega-solution.js');

  const pureSynth = await ctx.brain('자비스 코딩 오메가 합성 [{"args":[6],"output":3},{"args":[5],"output":16},{"args":[10],"output":5},{"args":[3],"output":10}]');
  assert.match(pureSynth.reply, /CEGIS 프로그램 합성/);
  assert.ok(Array.isArray(pureSynth.actions) && pureSynth.actions.length === 2);

  console.log(`PASS Omega v4: ${vmChecks} random scoped AST/VM checks, LET/FOLD/LOOP/SCAN, Zero-eval JS Reverse Parser & Refactorer, Challenger 6/6 + DreamCoder concepts, Joint Reranker, 192-case benchmarks, and brain routing`);
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
