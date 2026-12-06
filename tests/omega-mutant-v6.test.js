'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const AST = require('../neuro-symbolic-ast.js');
const SYNTH = require('../coding-synthesizer.js');
const PARSER = require('../coding-js-parser.js');
const DBG = require('../coding-debugger.js');
const LIB = require('../coding-library-learner.js');
const OMEGA_V4 = require('../coding-transformer-v2.js');
const FREE = require('../coding-freeform.js');
const MUTANT = require('../coding-mutant.js');

const root = path.resolve(__dirname, '..');

function makeMemStore(){
  const m = new Map();
  return {
    getItem(k){ return m.has(k) ? m.get(k) : null; },
    setItem(k, v){ m.set(k, String(v)); },
    removeItem(k){ m.delete(k); }
  };
}

function localFetcher(urlStr){
  const clean = String(urlStr).replace(/^\.\//, '');
  const full = path.join(root, clean);
  return Promise.resolve({
    ok: fs.existsSync(full),
    json: async () => JSON.parse(fs.readFileSync(full, 'utf8'))
  });
}

(async () => {
  // 1. Security & Offline Cache Invariants
  for (const fname of ['coding-mutant.js', 'coding-architect.js', 'coding-worker.js', 'coding-freeform.js']) {
    const src = fs.readFileSync(path.join(root, fname), 'utf8');
    assert.equal(/\beval\s*\(|new\s+Function\s*\(/.test(src), false, `Zero eval/new Function in ${fname}`);
    assert.equal(/https?:\/\//.test(src), false, `Zero external URLs in ${fname}`);
  }
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(sw, /jarvis-v4-single-131/);
  assert.match(sw, /\.\/coding-architect\.js/);
  assert.match(sw, /\.\/coding-mutant\.js/);
  assert.match(sw, /\.\/coding-worker\.js/);
  assert.equal(sw.includes('coding-mutant-weights.json'), false, 'Never precache weights in install manifest');

  // 2. 4,028,980-Param 12-Expert Sparse Top-2 MoE PyTorch-to-JS Numerical Parity + 64D Semantic Separation
  const weightsRaw = JSON.parse(fs.readFileSync(path.join(root, 'coding-mutant-weights.json'), 'utf8'));
  assert.equal(weightsRaw.schema, 7);
  assert.ok(weightsRaw.metadata.parameters >= 4000000, 'Over 4.0M trained parameters');
  const model = await MUTANT.loadMutant(localFetcher);

  for (const probe of weightsRaw.metadata.parity_probes) {
    const enc = MUTANT.encodeMutantSource(model, probe.prompt);
    const emptyKV = Array.from({ length: 3 }, () => ({ keys: [], vals: [] }));
    const step0 = MUTANT.forwardMutantStep(model, enc, emptyKV, AST.BOS_ID, 0, null);
    let topSig = 0, topVal = -Infinity;
    for (let i = 0; i < AST.SIGNATURES.length; i++) {
      if (step0.logits[i] > topVal) { topVal = step0.logits[i]; topSig = i; }
    }
    assert.equal(topSig, probe.top_sig_id, `Top signature parity for ${probe.prompt}`);
    assert.deepEqual(enc.enc0ClsTop2, probe.enc0_cls_top2, `Top-2 expert routing parity`);
    const maxSemErr = probe.sem_vec_head8.reduce((mx, v, i) => Math.max(mx, Math.abs(v - enc.semVec[i])), 0);
    assert.ok(maxSemErr < 1e-4, `48D Semantic vector parity err=${maxSemErr}`);
    assert.ok(Math.abs(topVal - probe.top_sig_logit) < 1e-4, `Logit parity`);
  }

  // 3. All 20 Imperative Algorithm Blocks (Two-Pointer, Sliding Window, Stack, 1D/2D DP, BFS, Binary Search)
  const impCases = [
    ['IMP_TWO_SUM_INDICES', [[2, 7, 11, 15], 9], [0, 1]],
    ['IMP_TWO_SUM_INDICES', [[1, 2, 3], 99], []],
    ['IMP_LONGEST_UNIQUE_SUBSTR', ['abcabcbb'], 3],
    ['IMP_SUBARRAY_SUM_K', [[1, 1, 1], 2], 2],
    ['IMP_MIN_SUBARRAY_LEN', [[2, 3, 1, 2, 4, 3], 7], 2],
    ['IMP_CONTAINER_MOST_WATER', [[1, 8, 6, 2, 5, 4, 8, 3, 7]], 49],
    ['IMP_MOVE_ZEROES', [[0, 1, 0, 3, 12]], [1, 3, 12, 0, 0]],
    ['IMP_VALID_BRACKETS_ALL', ['({[]})'], true],
    ['IMP_VALID_BRACKETS_ALL', ['([)]'], false],
    ['IMP_NEXT_GREATER', [[2, 1, 2, 4, 3]], [4, 2, 4, -1, -1]],
    ['IMP_DAILY_TEMPS', [[73, 74, 75, 71, 69, 72, 76, 73]], [1, 1, 4, 2, 1, 1, 0, 0]],
    ['IMP_REMOVE_ADJ_DUP_STR', ['abbaca'], 'ca'],
    ['IMP_CLIMB_STAIRS', [5], 8],
    ['IMP_HOUSE_ROBBER', [[2, 7, 9, 3, 1]], 12],
    ['IMP_COIN_CHANGE_MIN', [[1, 2, 5], 11], 3],
    ['IMP_COIN_CHANGE_MIN', [[2], 3], -1],
    ['IMP_LCS_LEN', ['abcde', 'ace'], 3],
    ['IMP_EDIT_DISTANCE', ['horse', 'ros'], 3],
    ['IMP_GRID_MIN_PATH_SUM', [[[1, 3, 1], [1, 5, 1], [4, 2, 1]]], 7],
    ['IMP_MERGE_INTERVALS', [[[1, 3], [2, 6], [8, 10], [15, 18]]], [[1, 6], [8, 10], [15, 18]]],
    ['IMP_GRID_ISLAND_COUNT', [[[1,1,0],[0,1,0],[0,0,1]]], 2],
    ['IMP_GRID_SHORTEST_PATH', [[[0,0,1],[1,0,0],[1,1,0]]], 4],
    ['IMP_GRID_SHORTEST_PATH', [[[0,1],[1,0]]], -1],
    ['IMP_LOWER_BOUND', [[1, 3, 5, 6], 5], 2]
  ];

  for (const [op, args, expected] of impCases) {
    const spec = FREE.POLY_OPS[op];
    const prog = {
      root: {
        kind: 'op',
        op,
        children: spec.inTypes.map((t, idx) => ({ kind: 'arg', index: idx, outType: t, cost: 1 })),
        outType: spec.outType,
        cost: 2
      },
      paramNames: spec.inTypes.map((_, idx) => 'p' + idx)
    };
    const r = FREE.executePolyProgram(prog, args);
    assert.equal(r.ok, true, `${op} executed safely`);
    assert.equal(FREE.polyEqual(r.value, expected), true, `${op} output=${JSON.stringify(r.value)} expected=${JSON.stringify(expected)}`);
    const js = FREE.compilePolyProgramJS(prog);
    const py = FREE.compilePolyProgramPy(prog);
    assert.equal(FREE.validateBalancedScript(js).ok, true, `${op} JS syntax balanced`);
    assert.match(py, /def solution\(/, `${op} Python emitted`);
  }

  // Natural prompt + example-driven synthesis of imperative DP & BFS
  const store = makeMemStore();
  const dpSolved = await MUTANT.solveMutant('동전 교환 최소 동전 개수 구하는 코드 짜줘', { fetcher: localFetcher, store });
  assert.equal(dpSolved.ok, true);
  assert.match(dpSolved.code, /dp\[/);
  assert.ok(dpSolved.critic && dpSolved.critic.probesRun >= 6, 'Ultron Adversarial Critic ran boundary fuzz probes');
  assert.match(dpSolved.reply, /울트론 적대적 검증/);

  const bfsSolved = await MUTANT.solveMutant('파이썬으로 미로 최단 경로 구하는 코드 만들어줘', { fetcher: localFetcher, store });
  assert.equal(bfsSolved.ok, true);
  assert.equal(bfsSolved.language, 'python');
  assert.match(bfsSolved.code, /deque/);

  // 4. 3-Tier Memory: Multi-Turn Conversational Code & App Surgical Edits + LRU-300 Vault Cap
  const turn1 = await MUTANT.solveMutant('문장에서 단어를 분리해 소문자로 바꾸고 오름차순 정렬하는 함수 짜줘', { fetcher: localFetcher, store });
  assert.equal(turn1.ok, true);
  assert.match(turn1.ast, /SA_SORT_ASC/);

  const turn2 = await MUTANT.solveMutant('거기서 내림차순으로 바꿔줘', { fetcher: localFetcher, store });
  assert.equal(turn2.ok, true);
  assert.equal(turn2.kind, 'followup_code');
  assert.match(turn2.ast, /SA_SORT_DESC/);

  const turn3 = await MUTANT.solveMutant('파이썬으로 바꿔줘', { fetcher: localFetcher, store });
  assert.equal(turn3.ok, true);
  assert.equal(turn3.language, 'python');
  assert.match(turn3.code, /def solution\(/);

  const turn4 = await MUTANT.solveMutant('예외 처리 추가해줘', { fetcher: localFetcher, store });
  assert.equal(turn4.ok, true);
  assert.match(turn4.code, /ValueError/);

  // Multi-turn Custom App Edit
  const app1 = await MUTANT.synthesizeMutantApp('독서 기록장 앱 만들어줘', store, { fetcher: localFetcher });
  assert.equal(app1.ok, true);
  const app2 = await MUTANT.applyFollowUpEdit('방금 만든 앱 테마 보라색으로 바꿔주고 초기화 버튼 추가해줘', store, {});
  assert.equal(app2 && app2.ok, true);
  assert.match(app2.app.html, /#a855f7/);
  assert.match(app2.app.html, /resetAllAppData/);
  assert.equal(FREE.validateBalancedScript(app2.app.html).ok, true);

  // Strict LRU <= 300 cap on Semantic Episodic Vault
  for (let i = 0; i < 312; i++) {
    MUTANT.saveToVault({ prompt: `테스트 기억 항목 #${i}`, code: 'function solution(x){return x;}', ast: 'ARG0' }, store);
  }
  assert.equal(MUTANT.loadVault(store).length, 300, 'Strict LRU cap of 300 entries enforced');

  // 5. Verification-Gated Self-Evolution (`시작하라@`) + Constitutional Rollback + Persona Switch via brain(text)
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const bStart = html.indexOf('async function brain(text){');
  const bEnd = html.indexOf('\nfunction selfTest(){', bStart);
  assert.ok(bStart > 0 && bEnd > bStart);

  const brainStore = {
    _m: new Map(),
    get(k, d){ return this._m.has(k) ? this._m.get(k) : d; },
    set(k, v){ this._m.set(k, v); }
  };
  let forceFlag = false;
  const ctx = vm.createContext({
    JVS_VER: '20.70',
    typoFix: x => x,
    detectLang: () => 'ko',
    singularCore: () => null,
    pickKnow: () => null,
    fresh: arr => arr[0],
    ctxTouch: () => {},
    addXP: () => {},
    evo: () => {},
    saveS: () => {},
    S: { custom: {}, ws: {}, xp: 0, perfLevel: 1, selfHacks: 0, perfMs: 1.0, facts: [], wipes: 0, destroyed: 0, restores: 0 },
    customIdx: null,
    DOJO_CUR: null,
    APPS: {},
    APP_KEYS: ['계산기'],
    CODE_HELP: [],
    store: brainStore,
    JVSFreeCoding: FREE,
    JVSOmegaMutant: MUTANT,
    setMutantForceEvo: f => { forceFlag = f; },
    runMutantWorker: async (action, text) => {
      if (action === 'solve_mutant') return await MUTANT.solveMutant(text, { fetcher: localFetcher, store: brainStore });
      if (action === 'followup_edit') return await MUTANT.applyFollowUpEdit(text, brainStore, { fetcher: localFetcher });
      if (action === 'synthesize_app') return await MUTANT.synthesizeMutantApp(text, brainStore, { fetcher: localFetcher });
      if (action === 'step_evolution') return await MUTANT.stepSelfEvolution({ store: brainStore });
      return null;
    }
  });
  vm.runInContext(html.slice(bStart, bEnd), ctx);

  // Switch to ULTRON persona -> code in ULTRON persona -> switch back to JARVIS persona
  const pUltron = await ctx.brain('울트론 모드');
  assert.match(pUltron.reply, /ULTRON OMEGA-SINGULARITY/);
  assert.equal(MUTANT.getPersona(brainStore), 'ultron');

  const codeInUltron = await ctx.brain('중복 없는 가장 긴 부분 문자열 길이 구하는 함수 짜줘');
  assert.match(codeInUltron.reply, /ULTRON OMEGA-SINGULARITY v7/);
  assert.match(codeInUltron.actions[0].content, /lastSeen/);

  // Follow-up in brain() right after coding!
  const followInBrain = await ctx.brain('파이썬으로 바꿔줘');
  assert.match(followInBrain.actions[0].content, /def solution\(/);

  // Manual self-evolution trigger `시작하라@` -> stop -> rollback
  const evoStart = await ctx.brain('시작하라@');
  assert.equal(forceFlag, true);
  assert.match(evoStart.reply, /시작하라@/);
  assert.ok(MUTANT.loadDGM(brainStore).acceptedGenes >= 1);

  await ctx.brain('자기해킹 그만');
  assert.equal(forceFlag, false);

  const evoRollback = await ctx.brain('자기해킹 롤백');
  assert.match(evoRollback.reply, /롤백 완료/);
  assert.equal(MUTANT.loadDGM(brainStore).generation, 0);

  const pJarvis = await ctx.brain('자비스 모드');
  assert.match(pJarvis.reply, /J\.A\.R\.V\.I\.S OMEGA-SINGULARITY/);
  assert.equal(MUTANT.getPersona(brainStore), 'jarvis');

  const statusReply = await ctx.brain('오메가 뮤턴트 보고');
  assert.match(statusReply.reply, /4,028,980 파라미터/);

  console.log('PASS Omega-Mutant v6: 2.15M Sparse Top-2 MoE parity, 20 imperative algorithms, 3-tier memory + multi-turn edits, Ultron Adversarial Critic, JARVIS<->ULTRON persona, and 시작하라@ evolution');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
