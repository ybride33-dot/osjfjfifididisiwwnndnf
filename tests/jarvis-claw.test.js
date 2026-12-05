'use strict';

const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const AST = require('../neuro-symbolic-ast.js');
const SYNTH = require('../coding-synthesizer.js');
const LIB = require('../coding-library-learner.js');
const PARSER = require('../coding-js-parser.js');
const DBG = require('../coding-debugger.js');
const V2 = require('../coding-transformer-v2.js');
const ARCH = require('../coding-architect.js');
globalThis.JVSSingularityArchitect = ARCH;
const NAR = require('../coding-narrative.js');
globalThis.JVSOmegaNarrative = NAR;
const SKEL = require('../coding-skeleton.js');
globalThis.JVSOmegaSkeleton = SKEL;
const FREE = require('../coding-freeform.js');
const MUTANT = require('../coding-mutant.js');
const CLAW = require('../jarvis-claw.js');

const skelPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-skeleton-weights.json'), 'utf8'));
const narPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-narrative-weights.json'), 'utf8'));
const mutPayload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-mutant-weights.json'), 'utf8'));
const v4Payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'coding-transformer-v2-weights.json'), 'utf8'));

function modelFetcher(url){
  const u = String(url || '');
  if (u.includes('coding-skeleton-weights.json')) return Promise.resolve({ ok: true, json: async () => skelPayload });
  if (u.includes('coding-narrative-weights.json')) return Promise.resolve({ ok: true, json: async () => narPayload });
  if (u.includes('coding-mutant-weights.json')) return Promise.resolve({ ok: true, json: async () => mutPayload });
  return Promise.resolve({ ok: true, json: async () => v4Payload });
}

function makeStore(){
  const m = new Map();
  return {
    get length(){ return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k)
  };
}

// Real Python 3 runner mirroring jarvis-py-worker.js V:\ <-> /workspace sync
function realNodePyRunner(code, ws){
  const tmpDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'jvs-py-'));
  try {
    const before = Object.create(null);
    for (const [k, v] of Object.entries(ws || {})) {
      fs.writeFileSync(path.join(tmpDir, k), String(v), 'utf8');
      before[k] = String(v);
    }
    const proc = cp.spawnSync('python3', ['-c', code], { cwd: tmpDir, encoding: 'utf8', timeout: 5000 });
    if (proc.status !== 0) {
      return { ok: false, error: proc.stderr || 'Python exited non-zero' };
    }
    const wsDiff = Object.create(null);
    for (const name of fs.readdirSync(tmpDir)) {
      const text = fs.readFileSync(path.join(tmpDir, name), 'utf8');
      if (before[name] !== text) wsDiff[name] = text;
    }
    return { ok: true, stdout: proc.stdout.trimEnd(), stderr: proc.stderr.trimEnd(), result: null, wsDiff, elapsedMs: 12 };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

(async () => {
  console.log('=== J.A.R.V.I.S Zero-Install Android OpenClaw (v20.61) Verification Suite ===');

  // 1. Secret Exclusion in makeFullBackup() & applyBackup()
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const bBegin = html.indexOf('function makeFullBackup(){');
  const bEnd = html.indexOf('function closePanel()', bBegin);
  const bStore = makeStore();
  bStore.setItem('jvs-state', '{"xp":99}');
  bStore.setItem('jvs-gk', 'legacy-secret');
  bStore.setItem('jvs-claw-secrets', JSON.stringify({ ghToken: 'ghp_SUPER_SECRET_TOKEN', mailGasKey: 'TOP_SECRET_PW' }));
  const bCtx = vm.createContext({
    localStorage: bStore,
    toast: () => {},
    setTimeout: () => {},
    location: { reload(){} },
    store: { set: () => {} }
  });
  vm.runInContext(html.slice(bBegin, bEnd), bCtx);
  const exported = bCtx.makeFullBackup();
  assert.strictEqual(Object.prototype.hasOwnProperty.call(exported.keys, 'jvs-claw-secrets'), false);
  assert.strictEqual(JSON.stringify(exported).includes('ghp_SUPER_SECRET_TOKEN'), false);
  assert.ok(exported.excluded.includes('jvs-claw-secrets'));

  // Malicious backup must NEVER overwrite local jvs-claw-secrets
  bCtx.applyBackup(JSON.stringify({ v: 2, keys: { 'jvs-claw-secrets': '{"ghToken":"hacked"}', 'jvs-state': '{"xp":100}' } }));
  assert.ok(bStore.getItem('jvs-claw-secrets').includes('ghp_SUPER_SECRET_TOKEN'));
  console.log('  [PASS] 1. Secret Vault (`jvs-claw-secrets`) Excluded from Backup & Protected on Restore');

  // 2. Real Python 3 Execution + Two-Way V:\ Workspace Sync + Coding Brain -> Python Execution
  const store = makeStore();
  const ws = { 'input.txt': '10,20,30,40' };
  const pyDirect = await CLAW.handleChat(
    '파이썬 실행: nums = list(map(int, open("input.txt").read().split(","))); total = sum(nums); open("out.txt", "w").write(str(total)); print("SUM=", total)',
    { store, ws, pyRunner: realNodePyRunner }
  );
  assert.strictEqual(pyDirect.ok, true);
  assert.ok(pyDirect.reply.includes('SUM= 100'));
  assert.strictEqual(ws['out.txt'], '100');

  const pySynthExec = await CLAW.handleChat(
    '파이썬으로 정수 배열에서 양수만 골라 제곱한 합계를 구하는 함수 실제로 실행해줘 | [{"args":[[-2, 3, 4]],"output":25}]',
    {
      store,
      ws,
      pyRunner: realNodePyRunner,
      solveCoding: q => MUTANT.solveMutant(q, { fetcher: modelFetcher, store })
    }
  );
  assert.strictEqual(pySynthExec.ok, true);
  assert.ok(pySynthExec.reply.includes('25'), 'Synthesized Python code must execute and print 25');
  console.log('  [PASS] 2. Real Python 3 Execution + Two-Way V:\\ Sync + Neural Synthesis->Run Pipeline');

  // 3. GitHub Direct REST v3 Client + Mandatory Approval Gate (Zero Unapproved Writes!)
  const ghCalls = [];
  CLAW.saveSecrets({ ghToken: 'ghp_test123', ghDefaultRepo: 'tony/jarvis-lab', ghUser: 'tony' }, store);

  const mockGhFetcher = async (url, init) => {
    ghCalls.push({ url, method: (init && init.method) || 'GET', headers: init.headers, body: init && init.body ? JSON.parse(init.body) : null });
    if (url.includes('/user/repos?')) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ full_name: 'tony/jarvis-lab', private: true, stargazers_count: 7 }]) };
    }
    if (url.endsWith('/repos/tony/jarvis-lab/contents/README.md') && (!init || init.method === 'GET')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ path: 'README.md', sha: 'abc111', html_url: 'https://github.com/tony/jarvis-lab/blob/main/README.md', content: CLAW.utf8ToBase64('# 자비스 연구소\n한글 UTF-8 정상') }) };
    }
    if (url.endsWith('/repos/tony/jarvis-lab/contents/solve.py') && (!init || init.method === 'GET')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ path: 'solve.py', sha: 'old_sha_999' }) };
    }
    if (url.endsWith('/repos/tony/jarvis-lab/contents/solve.py') && init && init.method === 'PUT') {
      return { ok: true, status: 200, text: async () => JSON.stringify({ commit: { sha: '777888999abcdef' }, content: { html_url: 'https://github.com/tony/jarvis-lab/blob/main/solve.py' } }) };
    }
    return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'Not Found' }) };
  };

  const repoListRes = await CLAW.handleChat('내 깃헙 레포 목록 보여줘', { store, fetcher: mockGhFetcher });
  assert.strictEqual(repoListRes.ok, true);
  assert.ok(repoListRes.reply.includes('tony/jarvis-lab'));

  const readRes = await CLAW.handleChat('깃헙 tony/jarvis-lab에서 README.md 읽어줘', { store, ws, fetcher: mockGhFetcher });
  assert.strictEqual(readRes.ok, true);
  assert.ok(ws['README.md'].includes('한글 UTF-8 정상'));

  // Stage latest code on Mutant Canvas, then request push -> MUST pause at approval gate!
  await MUTANT.solveMutant('파이썬으로 배열 합계 구하는 함수 짜줘', { fetcher: modelFetcher, store });
  const pushReq = await CLAW.handleChat('방금 짠 코드 내 깃헙 solve.py로 푸시해줘', { store, ws, fetcher: mockGhFetcher });
  assert.strictEqual(pushReq.ok, true);
  assert.ok(pushReq.reply.includes('[승인 요청]'));
  assert.strictEqual(ghCalls.some(c => c.method === 'PUT'), false, 'MUST NOT PUT before explicit user approval!');

  const pushApproved = await CLAW.handleChat('클로 승인', { store, ws, fetcher: mockGhFetcher });
  assert.strictEqual(pushApproved.ok, true);
  assert.ok(pushApproved.reply.includes('커밋 & 푸시 완료'));
  const putCall = ghCalls.find(c => c.method === 'PUT');
  assert.ok(putCall && putCall.body.sha === 'old_sha_999', 'Must include existing blob sha on file update');
  assert.ok(CLAW.base64ToUtf8(putCall.body.content).includes('def solution'));
  console.log('  [PASS] 3. GitHub Direct REST v3 (UTF-8 Base64, Blob SHA Update & Mandatory Approval Gate)');

  // 4. Gmail Zero-Install Bridge (`text/plain` CORS Simple Request) + Unconfigured `mailto:` Fallback
  const unconfStore = makeStore();
  const fallbackMail = await CLAW.handleChat('boss@company.co.kr한테 제목 주간보고 내용 배포 완료했습니다 메일 보내줘', { store: unconfStore });
  assert.strictEqual(fallbackMail.ok, true);
  assert.ok(fallbackMail.actions.some(a => a.type === 'link' && a.url.startsWith('mailto:boss%40company.co.kr')));

  const mailCalls = [];
  CLAW.saveSecrets({
    mailGasUrl: 'https://script.google.com/macros/s/AKfycb_test/exec',
    mailGasKey: 'my_pw_777'
  }, store);
  const mockMailFetcher = async (url, init) => {
    mailCalls.push({ url, headers: init.headers, payload: JSON.parse(init.body) });
    const req = JSON.parse(init.body);
    if (req.action === 'list_inbox') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          unreadTotal: 2,
          items: [{ from: 'alice@example.com', subject: '견적서 전달', unread: true, snippet: '첨부 확인 부탁드립니다.' }]
        })
      };
    }
    if (req.action === 'send_mail') {
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, sentTo: req.to }) };
    }
    return { ok: false, status: 400, text: async () => '{}' };
  };

  const inboxRes = await CLAW.handleChat('안 읽은 메일 요약해줘', { store, fetcher: mockMailFetcher });
  assert.strictEqual(inboxRes.ok, true);
  assert.ok(inboxRes.reply.includes('견적서 전달'));
  assert.strictEqual(mailCalls[0].headers['Content-Type'], 'text/plain;charset=utf-8', 'Must use CORS Simple Request text/plain for GAS');

  const sendAsk = await CLAW.handleChat('partner@example.com한테 제목 미팅확인 내용 내일 2시 뵙겠습니다 메일 보내줘', { store, fetcher: mockMailFetcher });
  assert.ok(sendAsk.reply.includes('[승인 요청]'));
  assert.strictEqual(mailCalls.some(c => c.payload.action === 'send_mail'), false, 'MUST NOT send email before approval!');

  const sendCancel = await CLAW.handleChat('클로 취소', { store, fetcher: mockMailFetcher });
  assert.ok(sendCancel.reply.includes('취소'));
  assert.strictEqual(CLAW.loadPending(store), null);

  await CLAW.handleChat('partner@example.com한테 제목 미팅확인 내용 내일 2시 뵙겠습니다 메일 보내줘', { store, fetcher: mockMailFetcher });
  const sendOk = await CLAW.handleChat('클로 승인', { store, fetcher: mockMailFetcher });
  assert.strictEqual(sendOk.ok, true);
  assert.ok(sendOk.reply.includes('메일 직접 발송 완료') && sendOk.reply.includes('Gmail 우체부'));
  assert.strictEqual(mailCalls[mailCalls.length - 1].payload.to, 'partner@example.com');
  console.log('  [PASS] 4. Gmail GAS `text/plain` CORS Bridge (Inbox Read, Approval/Cancel & Direct Send)');

  // 5. Google Age-Restriction-Free Direct Email (`Brevo` API — Zero Google Apps Script Needed)
  const teenStore = makeStore();
  CLAW.saveSecrets({ brevoKey: 'xkeysib-test-999', brevoSender: 'teen@naver.com' }, teenStore);
  const brevoCalls = [];
  const mockBrevoFetcher = async (url, init) => {
    brevoCalls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return { ok: true, status: 201, json: async () => ({ messageId: '<msg-001@brevo>' }) };
  };
  const teenAsk = await CLAW.handleChat('teacher@school.kr한테 제목 과제 제출 내용 첨부 확인 부탁드립니다 메일 보내줘', { store: teenStore, fetcher: mockBrevoFetcher });
  assert.ok(teenAsk.reply.includes('Brevo 직접 발송'));
  assert.strictEqual(brevoCalls.length, 0, 'Must wait for user approval before calling Brevo');
  const teenApproved = await CLAW.handleChat('클로 승인', { store: teenStore, fetcher: mockBrevoFetcher });
  assert.strictEqual(teenApproved.ok, true);
  assert.ok(teenApproved.reply.includes('Brevo 나이제한 우회 API'));
  assert.strictEqual(brevoCalls[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.strictEqual(brevoCalls[0].headers['api-key'], 'xkeysib-test-999');
  assert.strictEqual(brevoCalls[0].body.to[0].email, 'teacher@school.kr');
  console.log('  [PASS] 5. Age-Restriction-Free Direct Email (`Brevo` API + Approval Gate) Verified');

  // 6. Separated Cold-Download Timeout vs Post-Boot Execution Watchdog (Fixes 25s Android Bug!)
  const origWorker = globalThis.Worker;
  try {
    const statusLog = [];
    globalThis.Worker = class MockSlowDownloadWorker {
      postMessage(msg){
        // Cold download takes 120ms (> exec timeoutMs of 60ms!), MUST NOT be killed before exec_started!
        setTimeout(() => {
          this.onmessage({ data: { id: msg.id, type: 'status', text: '📥 WASM 다운로드 중…' } });
        }, 30);
        setTimeout(() => {
          this.onmessage({ data: { id: msg.id, type: 'exec_started', engine: 'Fast Python 3' } });
        }, 120);
        setTimeout(() => {
          this.onmessage({ data: { id: msg.id, ok: true, engine: 'Fast Python 3', stdout: 'DOWNLOAD_SURVIVED', stderr: '', wsDiff: { 'ok.txt': '1' }, elapsedMs: 15 } });
        }, 140);
      }
      terminate(){}
    };
    const wsSlow = {};
    const survived = await CLAW.runPython('print("hi")', {
      ws: wsSlow,
      timeoutMs: 60,       // Execution budget is 60ms, while cold download takes 120ms!
      bootTimeoutMs: 2000,
      onStatus: s => statusLog.push(s)
    });
    assert.strictEqual(survived.ok, true, 'Slow initial download MUST NOT trigger execution timeout before exec_started');
    assert.strictEqual(survived.stdout, 'DOWNLOAD_SURVIVED');
    assert.strictEqual(wsSlow['ok.txt'], '1');
    assert.ok(statusLog.some(s => s.includes('다운로드 중')));
  } finally {
    globalThis.Worker = origWorker;
  }
  console.log('  [PASS] 6. Cold-Download Budget Separated from `exec_started` Watchdog (Zero False 25s Kills)');

  // 7. End-to-End index.html brain() & Service Worker Verification
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes("'./jarvis-claw.js'") && swSrc.includes("'./jarvis-py-worker.js'"));
  assert.strictEqual(swSrc.includes('pyodide'), false, 'Pyodide WASM must NEVER bloat initial SW install precache');

  const start = html.indexOf('async function brain(text){');
  const end = html.indexOf('\nfunction selfTest(){', start);
  const ctx = vm.createContext({
    JVS_VER: '20.61',
    typoFix: x => x,
    detectLang: () => 'ko',
    singularCore: () => null,
    dojoNext: () => null,
    pickKnow: () => null,
    fresh: arr => arr[0],
    S: { xp: 100, lv: 2, mem: {}, custom: {}, ws: {}, hist: [] },
    customIdx: null,
    DOJO_CUR: null,
    APPS: {},
    APP_KEYS: [],
    CODE_HELP: [],
    KNOW: [], FACTS: [], PAPERS: [], QA: [],
    ctxTouch: () => {}, addXP: () => {}, saveS: () => {}, evo: () => {},
    setTimeout: () => {},
    openPanel: () => {},
    store,
    localStorage: store,
    JVSNeuroSymbolicAST: AST,
    JVSCodingSynthesizer: SYNTH,
    JVSLibraryLearner: LIB,
    JVSCodeParser: PARSER,
    JVSCodingDebugger: DBG,
    JVSCodingTransformerV2: V2,
    JVSSingularityArchitect: ARCH,
    JVSOmegaNarrative: NAR,
    JVSOmegaSkeleton: SKEL,
    JVSFreeCoding: FREE,
    JVSOmegaMutant: MUTANT,
    JVSClaw: CLAW,
    runMutantWorker: async (action, text) => {
      if (action === 'solve_mutant') return await MUTANT.solveMutant(text, { fetcher: modelFetcher, store });
      return null;
    }
  });
  vm.runInContext(html.slice(start, end), ctx);

  const clawStatus = await ctx.brain('자비스 클로');
  assert.ok(clawStatus.reply.includes('OpenClaw 상태'));

  const pyGen = await ctx.brain('파이썬으로 배열에서 짝수만 골라 합계를 구하는 함수 짜줘');
  assert.ok(pyGen.actions.some(a => a.type === 'py_run' && a.label.includes('파이썬 실제 실행')), 'Python code reply must attach 1-tap CPython run button');
  console.log('  [PASS] 5. index.html brain() Routing, 1-Tap Python Run Action & Zero-Bloat SW Verified');

  console.log('ALL JARVIS CLAW TESTS PASSED!');
})();
