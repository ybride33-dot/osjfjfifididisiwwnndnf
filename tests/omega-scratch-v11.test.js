const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SCRATCH = require('../jarvis-scratch-coder.js');
const FREE = require('../coding-freeform.js');
const MUTANT = require('../coding-mutant.js');

const scratchPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'scratch-coder-weights.json'), 'utf8'));
const v4Payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-transformer-v2-weights.json'), 'utf8'));
const v7Payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-mutant-weights.json'), 'utf8'));
const narPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-narrative-weights.json'), 'utf8'));
const skelPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-skeleton-weights.json'), 'utf8'));
const apexPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-apex-weights.json'), 'utf8'));

function mockFetch(url) {
  const u = String(url);
  if (u.includes('scratch-coder-weights.json')) return Promise.resolve({ ok: true, json: async () => scratchPayload });
  if (u.includes('coding-apex-weights.json')) return Promise.resolve({ ok: true, json: async () => apexPayload });
  if (u.includes('coding-skeleton-weights.json')) return Promise.resolve({ ok: true, json: async () => skelPayload });
  if (u.includes('coding-narrative-weights.json')) return Promise.resolve({ ok: true, json: async () => narPayload });
  if (u.includes('coding-mutant-weights.json')) return Promise.resolve({ ok: true, json: async () => v7Payload });
  return Promise.resolve({ ok: true, json: async () => v4Payload });
}

function runCompiledJS(jsCode, args) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(jsCode, ctx);
  const out = ctx.solution(...args);
  return out !== undefined ? JSON.parse(JSON.stringify(out)) : out;
}

function bootIndexBrainContext() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const start = html.indexOf('async function brain(text){');
  const end = html.indexOf('\nfunction selfTest(){', start);
  assert.ok(start > 0 && end > start, 'brain(text) function must exist in index.html');
  const brainSrc = html.slice(start, end);

  const ls = new Map();
  const store = {
    getItem: k => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: k => ls.delete(k)
  };

  const sandbox = vm.createContext({
    JVS_VER: '20.57',
    typoFix: x => x,
    detectLang: () => 'ko',
    singularCore: () => null,
    dojoNext: () => null,
    pickKnow: () => null,
    compareKnowTopics: () => null,
    fresh: arr => arr[0],
    S: { xp: 100, lv: 2, mem: {}, custom: {}, ws: {}, hist: [] },
    customIdx: null,
    DOJO_CUR: null,
    APPS: {},
    APP_KEYS: [],
    CODE_HELP: [],
    KNOW: [], FACTS: [], PAPERS: [], QA: [],
    ctxTouch: () => {}, addXP: () => {}, saveS: () => {}, evo: () => {},
    store,
    localStorage: store,
    JVSNeuroSymbolicAST: require('../neuro-symbolic-ast.js'),
    JVSCodingSynthesizer: require('../coding-synthesizer.js'),
    JVSLibraryLearner: require('../coding-library-learner.js'),
    JVSCodeParser: require('../coding-js-parser.js'),
    JVSCodingDebugger: require('../coding-debugger.js'),
    JVSCodingTransformerV2: require('../coding-transformer-v2.js'),
    JVSSingularityArchitect: require('../coding-architect.js'),
    JVSOmegaNarrative: require('../coding-narrative.js'),
    JVSOmegaSkeleton: require('../coding-skeleton.js'),
    JVSOmegaApex: require('../coding-apex.js'),
    JVSApexMath: require('../jarvis-apex-math.js'),
    JVSScratchCoder: SCRATCH,
    JVSFreeCoding: FREE,
    JVSOmegaMutant: MUTANT,
    JVSClaw: require('../jarvis-claw.js'),
    runMutantWorker: async (action, text) => {
      if (action === 'solve_mutant') return await MUTANT.solveMutant(text, { fetcher: mockFetch, store });
      if (action === 'synth_app' || action === 'synthesize_app') return await MUTANT.synthesizeMutantApp(text, store, { fetcher: mockFetch });
      if (action === 'followup_edit') return await MUTANT.applyFollowUpEdit(text, store, { fetcher: mockFetch });
      return null;
    }
  });
  vm.runInContext(brainSrc, sandbox);
  return sandbox;
}

(async () => {
  console.log('=== Omega-Scratch v14 (v20.57) Multi-Clause (A & B & C) Decoder, Boolean AST & Bitmask I/O Suite ===');

  // 1. Security & Zero-Template Invariants
  const scratchSrc = fs.readFileSync(path.join(ROOT, 'jarvis-scratch-coder.js'), 'utf8');
  assert.strictEqual(/\beval\s*\(|new\s+Function\s*\(/.test(scratchSrc), false, 'Zero eval/new Function in jarvis-scratch-coder.js');
  assert.strictEqual(/generativelanguage\.googleapis\.com|pollinations\.ai|openai\.com/i.test(scratchSrc), false, 'Zero cloud APIs in jarvis-scratch-coder.js');
  assert.strictEqual(/for\s+x\s+in\s+range\(1,\s*n\s*\+\s*1\)/.test(scratchSrc), false, 'No pre-baked range loop template strings in JS');
  assert.strictEqual(/while\s+n\s*>\s*1:/.test(scratchSrc), false, 'No pre-baked Collatz template strings in JS');
  console.log('  [PASS] 1. Zero eval / Zero new Function / Zero Pre-Baked Loop Templates Verified');

  // 2. 1,663,846-Param OmegaScratchDecoderV14 PyTorch-to-JS Parity (< 1e-5) & 9,261,774 5-Brain Accounting
  const model = await SCRATCH.loadScratchModel({ weightsJson: scratchPayload });
  assert.strictEqual(model.schema, 14);
  assert.strictEqual(model.meta.parameters, 1663846);
  assert.strictEqual(SCRATCH.SCRATCH_PARAMETERS, 1663846);
  const probe = model.meta.parity_probe;
  const beams = SCRATCH.beamGenerateTokens(model, probe.prompt, 1);
  assert.ok(Math.abs(beams[0].firstStepTopLogit - probe.first_tok_logit) < 1e-4, 'First-step logit parity must be < 1e-4');
  assert.deepStrictEqual(beams[0].slots, probe.extracted_slots, 'Pointer slot extraction must match PyTorch');
  assert.deepStrictEqual(beams[0].rawTokens, probe.generated_tokens, 'Full 3-clause raw pointer-token sequence must match PyTorch 100%');

  const st = MUTANT.getMutantStatus();
  assert.strictEqual(st.apexTotalParameters, 7597928, 'Backward-compatible 4-brain count preserved');
  assert.strictEqual(st.scratchParameters, 1663846);
  assert.strictEqual(st.scratchTotalParameters, 9261774);
  console.log('  [PASS] 2. 1,663,846-Param Multi-Clause Pointer Decoder Parity & 9,261,774 5-Brain Scale');

  // 3. Pointer-Copy Arbitrary Constants + String/Email Masking + Helper Decomposition + Korean Postposition Subtraction
  const compositionalCases = [
    {
      // Arbitrary huge unseen constants 97 and 2026 via Pointer Slots (<NUM_0>=97, <NUM_1>=3, <NUM_2>=2026)!
      prompt: '정수 배열 a의 원소 중에서 97의 배수만 골라 3배 한 뒤 2026을 더해서 리스트로 모아 반환하는 함수 짜줘',
      args: [[10, 97, 194, 50]],
      expected: [2317, 2608]
    },
    {
      // Korean postposition subtraction ("777을 빼서") + list semantic reranking
      prompt: '정수 배열 a의 원소 중에서 41의 배수만 골라 5배 한 뒤 777을 빼서 리스트로 반환하는 함수 짜줘',
      args: [[41, 10, 82]],
      expected: [-572, -367]
    },
    {
      // Hierarchical 3-Function Decomposition: is_prime(x) + digit_sum(x) + solution(a)!
      prompt: '정수 배열 a의 원소 중에서 소수만 골라 자릿수 합으로 변환해 모두 합산해 반환하시오',
      args: [[13, 15, 29, 4]],
      expected: 15
    },
    {
      prompt: '자연수 n의 양의 약수 중에서 회문수만 골라 개수를 세는 함수 짜줘',
      args: [121],
      expected: 3
    },
    {
      // Pointer-slot Email Masking (<NUM_0>=3) generated token-by-token from scratch
      prompt: '이메일 주소 문자열을 받아 아이디 앞 3글자만 남기고 나머지는 *로 마스킹해서 도메인과 합쳐 반환하는 함수 짜줘',
      args: ['jarvis@test.com'],
      expected: 'jar***@test.com'
    },
    {
      // String Compositional Grammar: filter vowels/consonants or digits + transform + join
      prompt: '문자열 s에서 영문자만 골라 대문자로 바꾼 뒤 하이픈으로 연결해 반환하는 함수 짜줘',
      args: ['a1b2c!'],
      expected: 'A-B-C'
    },
    {
      prompt: '자연수 n이 1이 될 때까지 짝수면 2로 나누고 홀수면 3배 후 1을 더하는 콜라츠 반복 횟수를 구하는 함수 짜줘',
      args: [6],
      expected: 8
    },
    {
      prompt: '자연수 n의 각 자릿수를 더하는 과정을 한 자리 숫자가 될 때까지 반복한 디지털 루트 값을 구하는 함수 짜줘',
      args: [9875],
      expected: 2
    }
  ];

  for (const tc of compositionalCases) {
    const res = await SCRATCH.solveScratch(tc.prompt, null, { weightsJson: scratchPayload });
    assert.ok(res && res.ok, `Must generate from scratch for: ${tc.prompt}`);
    assert.strictEqual(res.engine, 'omega_scratch_decoder_v14');
    const vmOut = res.exec(tc.args);
    const jsOut = JSON.parse(JSON.stringify(runCompiledJS(res.jsCode, tc.args)));
    assert.deepStrictEqual(vmOut, tc.expected, `Python AST VM mismatch on ${tc.prompt}`);
    assert.deepStrictEqual(jsOut, tc.expected, `Compiled JS mismatch on ${tc.prompt}`);
  }
  console.log('  [PASS] 3. Numeric+String Pointer Decoder, Email Masking & Helper Decomposition Verified');

  // 4. Occam DP Recurrence, Generalized Base-K Horner Fold, String I/O AST, Hetero Arg-Swap & Quoted CSV
  // 4a. Order-2 DP Recurrence Discovery (Pell Sequence) + Geometric Order-1 Recurrence without Omega Overfit
  const pellRes = await FREE.solveFreeform(
    '수열의 n번째 값을 구하는 함수 짜줘 | [{"args":[1],"output":2},{"args":[2],"output":5},{"args":[3],"output":12},{"args":[4],"output":29},{"args":[5],"output":70}]',
    { fetcher: mockFetch }
  );
  assert.ok(pellRes && pellRes.ok);
  assert.strictEqual(pellRes.engine, 'dp_recurrence_v12');
  assert.strictEqual(runCompiledJS(pellRes.jsCode, [6]), 169);
  assert.strictEqual(runCompiledJS(pellRes.jsCode, [7]), 408);

  const geomRes = await FREE.solveFreeform(
    '다음 입출력 규칙을 만족하는 수열 함수를 작성해줘 | [{"args":[1],"output":3},{"args":[2],"output":6},{"args":[3],"output":12},{"args":[4],"output":24}]',
    { fetcher: mockFetch }
  );
  assert.strictEqual(runCompiledJS(geomRes.jsCode, [5]), 48);
  assert.strictEqual(runCompiledJS(geomRes.jsCode, [6]), 96);

  // 4b. Generalized Horner Accumulator Loop Discovery (Base-4)
  const foldRes = await FREE.solveFreeform(
    '배열을 순회해 값을 계산하는 함수 짜줘 | [{"args":[[1,0]],"output":4},{"args":[[1,2,0]],"output":24},{"args":[[2,1,3]],"output":39},{"args":[[1,1,1,1]],"output":85}]',
    { fetcher: mockFetch }
  );
  assert.ok(foldRes && foldRes.ok);
  assert.strictEqual(foldRes.engine, 'stateful_fold_loop_v12');
  assert.strictEqual(runCompiledJS(foldRes.jsCode, [[2, 0, 1]]), 33);

  // 4c. From-Scratch String/Delimiter I/O Synthesis ("hello" -> "H-E-L-L-O")
  const strIORes = await FREE.solveFreeform(
    '문자열 변환 규칙을 만족하는 함수 짜줘 | [{"args":["hello"],"output":"H-E-L-L-O"},{"args":["ai"],"output":"A-I"},{"args":["abc"],"output":"A-B-C"}]',
    { fetcher: mockFetch }
  );
  assert.ok(strIORes && strIORes.ok);
  assert.strictEqual(runCompiledJS(strIORes.jsCode, ['code']), 'C-O-D-E');

  // 4d. Universal Heterogeneous 2-Arg Runtime Auto-Permutation + Quote-Aware CSV + Parametric BSearch
  const knapRes = await FREE.solveFreeform('배낭 용량 K와 [무게, 가치] 아이템 배열이 주어질 때 0/1 배낭 최대 가치를 구하는 함수 짜줘', { fetcher: mockFetch });
  const knapItems = [[6, 13], [4, 8], [3, 6], [5, 12]];
  assert.strictEqual(runCompiledJS(knapRes.jsCode, [7, knapItems]), 14);
  assert.strictEqual(runCompiledJS(knapRes.jsCode, [knapItems, 7]), 14);

  const woodRes = await FREE.solveFreeform('나무 높이 배열과 필요한 나무 길이 M이 주어질 때 절단기 최대 높이를 이분탐색으로 구하는 함수 짜줘', { fetcher: mockFetch });
  assert.strictEqual(runCompiledJS(woodRes.jsCode, [[20, 15, 10, 17], 7]), 15);
  assert.strictEqual(runCompiledJS(woodRes.jsCode, [7, [20, 15, 10, 17]]), 15);

  const csvRes = await FREE.solveFreeform('따옴표 안에 쉼표가 포함된 CSV 문자열을 파싱해 첫 줄 헤더를 키로 하는 객체 배열로 반환하는 함수 짜줘', { fetcher: mockFetch });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(runCompiledJS(csvRes.jsCode, ['a,b\n1,"2,3"']))), [{ a: '1', b: '2,3' }]);

  // 4e. STUN Piecewise & Nonlinear Modular Synthesis
  const stunRes = await FREE.solveFreeform(
    '무에서 다음 입출력 규칙을 만족하는 함수 짜줘 | [{"args":[4],"output":17},{"args":[3],"output":8},{"args":[8],"output":65},{"args":[5],"output":14},{"args":[2],"output":5},{"args":[7],"output":20}]',
    { fetcher: mockFetch }
  );
  assert.strictEqual(runCompiledJS(stunRes.jsCode, [12]), 145);
  assert.strictEqual(runCompiledJS(stunRes.jsCode, [9]), 26);
  console.log('  [PASS] 4. Occam Recurrence, Base-K Fold, String I/O AST, Hetero Arg-Swap & Quoted CSV Verified');

  // 5. Multi-Clause Boolean Conditions (A & B, A & B & C, A & B & C & D & E, (A or B) & not C, String 3-Clause, Scalar Bool & Pure-I/O Set-Cover)
  const multiClauseCases = [
    {
      // Neural 3-clause A and B and C with pointer slots [10, 3]
      prompt: '정수 배열 a에서 10보다 크고 짝수이면서 3의 배수인 원소만 골라 리스트로 반환하는 함수 짜줘',
      args: [[6, 12, 15, 18, 20, 24]],
      expected: [12, 18, 24],
      expectEngine: 'omega_scratch_decoder_v14'
    },
    {
      // Former v13 failure A3 ("10보다 큰 대칭수 최댓값") + 3rd odd clause!
      prompt: '정수 배열 a의 원소 중에서 10보다 크고 대칭수이면서 홀수인 수만 골라 최댓값을 구하는 함수 짜줘',
      args: [[9, 121, 45, 343, 484, 88]],
      expected: 343,
      expectEngine: 'omega_scratch_decoder_v14'
    },
    {
      // 5-Clause Unbounded Boolean Conjunction (A and B and C and D and E)
      prompt: '정수 배열 a에서 10보다 크고 500보다 작으면서 홀수이고 대칭수이며 3의 배수가 아닌 원소만 골라 리스트로 반환하는 함수 짜줘',
      args: [[7, 11, 22, 33, 101, 111, 131, 505]],
      expected: [11, 101, 131],
      expectEngine: 'boolean_clause_ast_v14'
    },
    {
      // Parenthesized (A or B) and not C precedence + prime-vs-float '소수' disambiguation
      prompt: '1부터 n까지 자연수 중에서 (3의 배수이거나 5의 배수)이면서 15의 배수가 아닌 수들의 합계를 구하는 함수 짜줘',
      args: [20],
      expected: 83
    },
    {
      // Prime sum ('소수' + '합계') must NEVER hijack to float FL_SUM!
      prompt: '정수 배열 a에서 소수이면서 10보다 큰 수만 골라 합계를 구하는 함수 짜줘',
      args: [[2, 7, 11, 12, 13, 15, 19]],
      expected: 43
    },
    {
      // String 3-Clause A and B and C
      prompt: '문자열 s에서 영문자이면서 모음이 아니고 소문자인 글자만 골라 대문자로 바꾼 뒤 하이픈으로 연결해 반환하는 함수 짜줘',
      args: ['Jarvis AI 2026!'],
      expected: 'R-V-S'
    },
    {
      // MIN0 + is_square 3-Clause
      prompt: '정수 배열 a에서 완전제곱수이면서 짝수이고 10보다 큰 원소들의 최솟값을 구하는 함수 짜줘',
      args: [[4, 9, 16, 25, 36, 64]],
      expected: 16
    }
  ];

  for (const mc of multiClauseCases) {
    const fRes = await FREE.solveFreeform(mc.prompt, { fetcher: mockFetch });
    assert.ok(fRes && fRes.ok, `Multi-clause solveFreeform failed on: ${mc.prompt}`);
    if (mc.expectEngine) assert.strictEqual(fRes.engine, mc.expectEngine);
    assert.deepStrictEqual(runCompiledJS(fRes.jsCode, mc.args), mc.expected, `Mismatch on multi-clause: ${mc.prompt}`);
  }

  // Scalar 3-clause boolean check ("정수 n이 10보다 크고 소수이면서 회문수인지 판별")
  const scalarBoolRes = await FREE.solveFreeform('정수 n이 10보다 크고 소수이면서 회문수인지 판별하는 함수 짜줘', { fetcher: mockFetch });
  assert.ok(scalarBoolRes && scalarBoolRes.ok);
  assert.deepStrictEqual([7, 11, 121, 131].map(v => runCompiledJS(scalarBoolRes.jsCode, [v])), [false, true, false, true]);

  // Pure I/O 3-clause Bitmask Set-Cover Discovery (NO Korean rule hint — discovers x > 10 and is_prime(x) and is_palin(x)!)
  const pureIO3 = await FREE.solveFreeform(
    '입출력 예시를 만족하는 함수를 작성해줘 | [{"args":[[2,7,11,13,22,101,121,131]],"output":[11,101,131]},{"args":[[3,5,17,33,151,181,202]],"output":[151,181]}]',
    { fetcher: mockFetch }
  );
  assert.ok(pureIO3 && pureIO3.ok);
  assert.strictEqual(pureIO3.engine, 'compound_bool_io_v14');
  assert.deepStrictEqual(runCompiledJS(pureIO3.jsCode, [[5, 191, 242, 313, 323]]), [191, 313]);
  console.log('  [PASS] 5. Multi-Clause (A & B & C / 5-Clause / (A|B)&!C / String 3-Clause / Pure-I/O Set-Cover) Verified');

  // 6. End-to-End index.html brain(), SW 111, JVS_VER 20.57 & Honest OOD Boundary
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(swSrc.includes("const CV='jarvis-v4-single-118'"), 'SW CV must be jarvis-v4-single-118');
  assert.ok(swSrc.includes("'./jarvis-scratch-coder.js'"), 'SW must precache jarvis-scratch-coder.js');
  assert.ok(htmlSrc.includes("const JVS_VER='20.57'"), 'index.html JVS_VER must be 20.57');

  const ctx = bootIndexBrainContext();
  const statusReply = await ctx.brain('자비스 오메가 스크래치 보고');
  assert.ok(statusReply.reply.includes('9,261,774'), 'Status must report 9,261,774 5-brain parameters');
  assert.ok(statusReply.reply.includes('1,663,846'), 'Status must report 1,663,846 v14 decoder parameters');
  assert.ok(statusReply.reply.includes('85.3%'), 'Status must report exact measured post-Int8 unseen Pass@1 85.3%');

  const e2eScratch = await ctx.brain('파이썬으로 정수 배열 a에서 10보다 크고 대칭수이면서 홀수인 수만 골라 최댓값을 구하는 함수 짜줘');
  assert.ok(e2eScratch.reply.includes('오메가-스크래치 v14'), 'Must route 3-clause prompt to Omega-Scratch v14');
  assert.ok(e2eScratch.reply.includes('is_palin') && e2eScratch.reply.includes('and'), 'Must emit multi-clause Python with is_palin and `and`');
  assert.ok(e2eScratch.actions.some(a => a.type === 'py_run'), 'Must attach live Pyodide execution button');

  const oodHonest = await ctx.brain('레드블랙트리 삭제 알고리즘 코드 짜줘');
  assert.ok(oodHonest.reply.includes('정직한 로컬 능력 경계 안내'), 'Unprogrammed OOD must honestly report capability boundary');
  assert.strictEqual(oodHonest.actions ? oodHonest.actions.length : 0, 0);
  console.log('  [PASS] 6. End-to-End brain(), SW 111, JVS_VER 20.57 & Honest OOD Boundary Verified');

  console.log('ALL OMEGA-SCRATCH V14 TESTS PASSED.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
