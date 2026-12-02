const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const WEB = require('../jarvis-web-agent.js');
const FREE = require('../coding-freeform.js');
const MUTANT = require('../coding-mutant.js');
const SCRATCH = require('../jarvis-scratch-coder.js');

/* Minimal Fake DOM capable of mounting Blueprint B (Ledger App) & running its real <script> in vm! */
function mountAppHtmlInMiniDOM(html) {
  const elementsById = new Map();
  const allElements = [];

  function makeEl(tag, attrs, inner) {
    const el = {
      tagName: tag.toUpperCase(),
      id: attrs.id || '',
      value: attrs.value || '',
      textContent: inner || '',
      innerText: inner || '',
      _attrs: attrs,
      options: [],
      listeners: {},
      get innerHTML() { return this._html || ''; },
      set innerHTML(v) {
        this._html = String(v);
        const plain = String(v).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        this.textContent = plain;
        this.innerText = plain;
      },
      getAttribute(k) { return this._attrs[k] || null; },
      focus() {},
      dispatchEvent() {},
      addEventListener(tp, fn) { (this.listeners[tp] = this.listeners[tp] || []).push(fn); },
      click() {
        if (typeof this.onclick === 'function') this.onclick();
      }
    };
    if (el.id) elementsById.set(el.id, el);
    allElements.push(el);
    return el;
  }

  // Extract <select>, <input>, <button>, and stat/list containers from Blueprint HTML
  const selM = html.match(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/i);
  if (selM) {
    const sel = makeEl('select', { id: selM[1] }, '');
    const optRe = /<option\s+value="([^"]+)"[^>]*>([^<]*)<\/option>/gi;
    let om;
    while ((om = optRe.exec(selM[2])) !== null) {
      sel.options.push({ value: om[1], text: om[2], textContent: om[2] });
    }
    if (sel.options[0]) sel.value = sel.options[0].value;
  }

  const inpRe = /<input([^>]*)>/gi;
  let im;
  while ((im = inpRe.exec(html)) !== null) {
    const rawA = im[1];
    const id = (rawA.match(/id="([^"]+)"/) || [])[1] || '';
    const type = (rawA.match(/type="([^"]+)"/) || [])[1] || 'text';
    const placeholder = (rawA.match(/placeholder="([^"]+)"/) || [])[1] || '';
    makeEl('input', { id, type, placeholder }, '');
  }

  const btnRe = /<button([^>]*)>([\s\S]*?)<\/button>/gi;
  const pendingOnclicks = [];
  let bm;
  while ((bm = btnRe.exec(html)) !== null) {
    const rawA = bm[1];
    const id = (rawA.match(/id="([^"]+)"/) || [])[1] || '';
    const onclickCode = (rawA.match(/onclick="([^"]+)"/) || [])[1] || '';
    const txt = bm[2].replace(/<[^>]+>/g, '').trim();
    const bEl = makeEl('button', { id }, txt);
    if (onclickCode) pendingOnclicks.push([bEl, onclickCode]);
  }

  for (const statId of ['incSum', 'expSum', 'balSum', 'list', 'disp', 'laps']) {
    if (!elementsById.has(statId) && html.includes(`id="${statId}"`)) {
      makeEl('div', { id: statId }, '0');
    }
  }

  const doc = {
    title: ((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim(),
    getElementById(id) { return elementsById.get(id) || makeEl('div', { id }, ''); },
    querySelector(sel) {
      if (sel.startsWith('#')) return elementsById.get(sel.slice(1)) || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'select') return allElements.filter(e => e.tagName === 'SELECT');
      if (sel === 'input, textarea') return allElements.filter(e => e.tagName === 'INPUT' || e.tagName === 'TEXTAREA');
      if (sel.startsWith('button')) return allElements.filter(e => e.tagName === 'BUTTON');
      if (sel.includes('[id*="Sum"]')) return ['incSum', 'expSum', 'balSum', 'disp'].map(k => elementsById.get(k)).filter(Boolean);
      if (sel.includes('.list .item')) {
        const listEl = elementsById.get('list');
        return listEl && listEl.innerText ? [{ innerText: listEl.innerText, textContent: listEl.textContent }] : [];
      }
      return [];
    }
  };

  const memStore = new Map();
  const win = vm.createContext({
    document: doc,
    localStorage: {
      getItem: k => (memStore.has(k) ? memStore.get(k) : null),
      setItem: (k, v) => memStore.set(k, String(v)),
      removeItem: k => memStore.delete(k)
    },
    Event: class FakeEvent { constructor(tp) { this.type = tp; } },
    performance: { now: () => Date.now() },
    setInterval: () => 1,
    clearInterval: () => {},
    Date, Math, Number, String, JSON
  });

  const scriptM = html.match(/<script>([\s\S]*?)<\/script>/i);
  if (scriptM) vm.runInContext(scriptM[1], win);

  for (const [bEl, fnExpr] of pendingOnclicks) {
    const fnName = fnExpr.replace(/\(\s*\)$/, '').trim();
    if (typeof win[fnName] === 'function') {
      bEl.onclick = () => win[fnName]();
    }
  }
  return { doc, win };
}

(async () => {
  console.log('=== J.A.R.V.I.S Autonomous Web-Pilot v1 (v20.52) Verification Suite ===');

  // 1. Security Invariants: Zero eval / Zero new Function across Web-Pilot + Extension + Local Bridge
  for (const rel of ['jarvis-web-agent.js', 'extension/background.js', 'extension/bridge.js', 'tools/jarvis-browser-bridge.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.strictEqual(/\beval\s*\(|new\s+Function\s*\(/.test(src), false, `Zero eval/new Function violated in ${rel}`);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'));
  assert.strictEqual(manifest.manifest_version, 3);
  assert.ok(manifest.host_permissions.includes('<all_urls>'));
  console.log('  [PASS] 1. Zero eval / Zero new Function & Chrome MV3 Extension Manifest Verified');

  // 2. Precision Intent Routing (Matches Site Control, Never Hijacks Coding / App Creation / Claw / Hardware)
  assert.strictEqual(WEB.isWebAgentCommand('위키백과 가서 양자컴퓨터 검색하고 첫 문단 읽어와'), true);
  assert.strictEqual(WEB.isWebAgentCommand('https://www.naver.com 가서 오늘 서울 날씨 검색해줘'), true);
  assert.strictEqual(WEB.isWebAgentCommand('가계부 사이트 가서 점심 9500원 입력하고 추가 버튼 누른 뒤 잔액 읽어와'), true);
  assert.strictEqual(WEB.isWebAgentCommand('방금 만든 앱에서 수입으로 바꾸고 급여 3000000원 입력하고 추가 눌러줘'), true);
  assert.strictEqual(WEB.isWebAgentCommand('자비스 웹파일럿 상태'), true);

  assert.strictEqual(WEB.isWebAgentCommand('파이썬으로 정수 배열 a에서 10보다 크고 대칭수이면서 홀수인 수만 골라 최댓값을 구하는 함수 짜줘'), false);
  assert.strictEqual(WEB.isWebAgentCommand('가계부 앱 만들어줘'), false);
  assert.strictEqual(WEB.isWebAgentCommand('방금 만든 앱 테마 보라색으로 바꿔줘'), false);
  assert.strictEqual(WEB.isWebAgentCommand('깃허브 토큰 등록 ghp_test12345'), false);
  assert.strictEqual(WEB.isWebAgentCommand('와이파이 켜줘'), false);
  console.log('  [PASS] 2. Intent Classifier Precision & Zero False-Positive Guards Verified');

  // 3. Multi-Step Mission Decomposition & Live DOM Execution on Real Synthesized Ledger Site
  const ledgerMission = WEB.parseWebMission('가계부 사이트 가서 점심 9500원 입력하고 추가 버튼 누른 뒤 잔액 읽어와');
  assert.strictEqual(ledgerMission.target.kind, 'workspace_site');
  assert.deepStrictEqual(
    ledgerMission.steps.map(s => s.op),
    ['goto', 'type', 'type', 'click', 'extract']
  );

  const builtLedger = await FREE.synthesizeCustomApp('가계부 앱 만들어줘');
  const { doc, win } = mountAppHtmlInMiniDOM(builtLedger.html);
  for (const st of ledgerMission.steps.filter(s => s.op !== 'goto')) {
    const r = WEB.executeStepOnDOM(doc, win, st);
    assert.ok(r.ok, `DOM step failed: ${JSON.stringify(st)}`);
  }
  assert.strictEqual(doc.getElementById('expSum').textContent, '9,500');
  assert.strictEqual(doc.getElementById('balSum').textContent, '-9,500');

  // Follow-up multi-step control on the SAME live DOM: switch to income + enter 3,000,000 + click add!
  const followMission = WEB.parseWebMission('방금 만든 앱에서 수입으로 바꾸고 급여 3000000원 입력하고 추가 버튼 누른 뒤 잔액 읽어와');
  for (const st of followMission.steps.filter(s => s.op !== 'goto')) {
    const r = WEB.executeStepOnDOM(doc, win, st);
    assert.ok(r.ok, `Follow-up DOM step failed: ${JSON.stringify(st)}`);
  }
  assert.strictEqual(doc.getElementById('incSum').textContent, '3,000,000');
  assert.strictEqual(doc.getElementById('balSum').textContent, '2,990,500');
  console.log('  [PASS] 3. Multi-Step Autonomous DOM Actuation (Select + Type + Click + Live Balance Verify) Verified');

  // 4. Live Wikipedia CORS Portal, Honest SOP External Plan & Valid PKZIP Extension Bundle
  const mockWikiFetch = async (url) => {
    if (String(url).includes('list=search')) {
      return {
        ok: true,
        json: async () => ({ query: { search: [{ title: '양자 컴퓨터', snippet: '<span>양자역학</span> 중첩과 얽힘을 이용해 연산하는 컴퓨터' }] } })
      };
    }
    return {
      ok: true,
      json: async () => ({ extract: '양자 컴퓨터는 큐비트(qubit)의 양자 중첩과 얽힘 현상을 활용하여 고전 컴퓨터보다 특정 문제를 빠르게 계산하는 장치이다.' })
    };
  };
  const wikiExec = await WEB.executeWebMission('위키백과 가서 양자컴퓨터 검색하고 첫 문단 읽어와', { fetcher: mockWikiFetch });
  assert.strictEqual(wikiExec.ok, true);
  assert.strictEqual(wikiExec.transport, 'cors_live_portal');
  assert.ok(wikiExec.reply.includes('큐비트'));
  assert.ok(wikiExec.actions.some(a => a.type === 'live_stage'));

  const naverPlan = await WEB.executeWebMission('네이버 가서 오늘 서울 날씨 검색해줘', { fetcher: async () => ({ ok: false }) });
  assert.strictEqual(naverPlan.kind, 'webpilot_external_bridge_needed');
  assert.ok(naverPlan.directActionUrl.includes('search.naver.com'));
  assert.ok(naverPlan.reply.includes('Same-Origin Policy'));
  assert.ok(naverPlan.actions.some(a => a.type === 'ext_zip'));

  // Validate PKZIP binary integrity via Python's stdlib zipfile module!
  const zipBytes = WEB.buildExtensionZipBytes();
  const tmpZip = path.join(os.tmpdir(), 'jarvis-web-pilot-test.zip');
  fs.writeFileSync(tmpZip, Buffer.from(zipBytes));
  const zipList = execFileSync('python3', ['-m', 'zipfile', '-l', tmpZip], { encoding: 'utf8' });
  assert.ok(zipList.includes('manifest.json') && zipList.includes('background.js') && zipList.includes('bridge.js'));
  execFileSync('python3', ['-c', `import zipfile, sys; z=zipfile.ZipFile(${JSON.stringify(tmpZip)}); assert z.testzip() is None`]);
  fs.unlinkSync(tmpZip);
  console.log('  [PASS] 4. Wikipedia Live Portal, Honest SOP Boundary & Valid PKZIP Extension Bundle Verified');

  // 5. End-to-End index.html brain() Integration (v20.52 & SW jarvis-v4-single-112)
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(swSrc.includes("const CV='jarvis-v4-single-112'"), 'SW CV must be jarvis-v4-single-112');
  assert.ok(swSrc.includes("'./jarvis-web-agent.js'"), 'SW must precache jarvis-web-agent.js');
  assert.ok(html.includes("const JVS_VER='20.52'"), 'index.html JVS_VER must be 20.52');
  assert.ok(html.includes('<script src="jarvis-web-agent.js"></script>'), 'index.html must load jarvis-web-agent.js');

  const start = html.indexOf('async function brain(text){');
  const end = html.indexOf('\nfunction selfTest(){', start);
  const ls = new Map();
  const store = {
    getItem: k => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: k => ls.delete(k)
  };
  const ws = {};
  const ctx = vm.createContext({
    JVS_VER: '20.52',
    typoFix: x => x,
    detectLang: () => 'ko',
    singularCore: () => null,
    dojoNext: () => null,
    pickKnow: () => null,
    compareKnowTopics: () => null,
    fresh: arr => arr[0],
    S: { xp: 100, lv: 2, mem: {}, custom: {}, ws, hist: [] },
    customIdx: null,
    DOJO_CUR: null,
    APPS: {},
    APP_KEYS: [],
    CODE_HELP: [],
    KNOW: [], FACTS: [], PAPERS: [], QA: [],
    ctxTouch: () => {}, addXP: () => {}, saveS: () => {}, evo: () => {},
    store,
    localStorage: store,
    JVSWebAgent: WEB,
    JVSClaw: require('../jarvis-claw.js'),
    JVSScratchCoder: SCRATCH,
    JVSFreeCoding: FREE,
    JVSOmegaMutant: MUTANT
  });
  vm.runInContext(html.slice(start, end), ctx);

  const e2eRes = await ctx.brain('가계부 사이트 가서 커피 4500원 입력하고 추가 버튼 누른 뒤 잔액 읽어와');
  assert.ok(e2eRes.reply.includes('자비스 웹-파일럿 라이브 사이트 자율 접속·제어'));
  assert.ok(ws['가계부-앱.html'], 'Workspace must auto-mount synthesized Ledger site');
  assert.ok(e2eRes.actions.some(a => a.type === 'live_stage'), 'Must attach interactive live_stage viewport');
  console.log('  [PASS] 5. End-to-End index.html brain() Web-Pilot Integration (v20.52 / SW 112) Verified');

  console.log('ALL J.A.R.V.I.S WEB-PILOT V1 TESTS PASSED.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
