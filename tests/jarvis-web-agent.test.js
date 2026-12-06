'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const JVSWebAgent = require('../jarvis-web-agent.js');

async function runTests() {
  console.log('=== [1] Mission Intent & 10-Op Korean Site Control Parser (Web-Pilot v3) ===');
  const m1 = JVSWebAgent.parseWebMission('가계부 사이트 열어서 점심값에 12000 입력하고 추가 버튼 누른 뒤 잔액 확인해줘');
  assert(m1 && m1.target && m1.target.kind === 'workspace_site', 'Should detect ledger workspace site');
  assert(m1.steps.some(s => s.op === 'type' && s.value === '12000'), 'Should extract type 12000 step');
  assert(m1.steps.some(s => s.op === 'click' && /추가/.test(s.targetHint)), 'Should extract click 추가 step');

  // Direct follow-up UI/DOM control commands (when controlling an open external site!)
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('첫 번째 링크 클릭해줘'), true);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('검색창에 코스피 입력하고 검색 버튼 눌러줘'), true);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('아래로 스크롤해줘'), true);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('광고 팝업 닫아줘'), true);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('약관 동의 체크박스 켜줘'), true);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('검색창 비워줘'), true);

  // Must NEVER intercept coding/algorithm prompts!
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('파이썬으로 퀵소트 알고리즘 짜줘'), false);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('로그인 버튼 컴포넌트 함수를 만들어줘'), false);

  const mForm = JVSWebAgent.parseWebMission('https://httpbin.org/forms/post 가서 custname에 홍길동 입력하고 사이즈에서 medium 선택하고 토핑 체크박스 켜고 주문 버튼 눌러줘');
  assert.strictEqual(mForm.target.kind, 'external');
  assert(mForm.steps.some(s => s.op === 'type' && s.value === '홍길동'), 'Should parse form field input');
  assert(mForm.steps.some(s => s.op === 'select' && s.value === 'medium'), 'Should parse select/radio option');
  assert(mForm.steps.some(s => s.op === 'check' && s.checked === true), 'Should parse checkbox enable');
  assert(mForm.steps.some(s => s.op === 'click' && /주문/.test(s.targetHint)), 'Should parse submit button click');

  console.log('=== [2] Real External HTML DOM Mirroring & Bridge Injection ===');
  const rawExternalHtml = `<!doctype html><html><head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'">
    <title>External Pizza Order Form</title>
    <script>top.location.href="https://evil-framebuster.example";</script>
  </head><body>
    <h1>Order Form</h1>
    <form action="/post" method="POST">
      <input name="custname" placeholder="Customer name">
      <input type="radio" name="size" value="medium">
      <input type="checkbox" name="topping" value="cheese">
      <button type="submit">주문 제출</button>
    </form>
    <a href="/menu">View Full Menu</a>
  </body></html>`;

  const mirroredHtml = JVSWebAgent.buildControllableExternalDOMHtml(
    { ok: true, isMarkdown: false, relay: 'Direct CORS', body: rawExternalHtml },
    'https://httpbin.org/forms/post'
  );
  assert(mirroredHtml.includes('<base href="https://httpbin.org/forms/post">'), 'Must inject <base href> so external CSS/assets/forms resolve');
  assert(!mirroredHtml.includes('evil-framebuster'), 'Must strip frame-busting external <script> tags');
  assert(!mirroredHtml.includes('Content-Security-Policy'), 'Must strip blocking CSP meta tags');
  assert(mirroredHtml.includes('name="custname"'), 'Must preserve real external <input> DOM elements');
  assert(mirroredHtml.includes('JVS_STAGE_FORM_SUBMIT'), 'Must inject form submit interceptor bridge');
  assert(mirroredHtml.includes('JVS_STAGE_NAV'), 'Must inject link click interceptor bridge');

  console.log('=== [3] Zero-Install External Form Control + POST Submission + Multi-Hop ===');
  const origFetch = global.fetch;
  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u === 'https://httpbin.org/forms/post') {
      return { ok: true, text: async () => rawExternalHtml };
    }
    if (u === 'https://httpbin.org/post' && opts && opts.method === 'POST') {
      return {
        ok: true,
        text: async () => `<!doctype html><html><head><title>POST Success</title></head><body><h1>주문 접수 완료</h1><p>전송 데이터: ${opts.body}</p></body></html>`
      };
    }
    if (u.includes('api.allorigins.win/raw') && u.includes('naver')) {
      return {
        ok: true,
        text: async () => `<!doctype html><html><head><title>서울 날씨 : 네이버 검색</title></head><body>
          <form action="https://m.search.naver.com/search.naver" method="GET"><input name="query" value="서울 날씨"><button type="submit">검색</button></form>
          <h1>서울특별시 현재 날씨</h1>
          <div class="temp">현재 기온 21.4℃ 맑음</div>
          <a href="https://weather.naver.com/today/09140104">시간대별 서울 예보 상세보기</a>
        </body></html>`
      };
    }
    if (u.includes('html.duckduckgo.com')) {
      return {
        ok: true,
        text: async () => `<!doctype html><html><head><title>파이썬 at DuckDuckGo</title></head><body>
          <form action="/html/" method="GET"><input name="q" value="파이썬"><button type="submit">Search</button></form>
          <a href="https://www.python.org/doc/">Welcome to Python.org Documentation</a>
        </body></html>`
      };
    }
    if (u.includes('www.python.org/doc')) {
      return {
        ok: true,
        text: async () => `<!doctype html><html><head><title>Our Documentation | Python.org</title></head><body>
          <h1>Python 3.13 Official Documentation</h1>
          <p>Browse the docs online or download a copy of your own.</p>
        </body></html>`
      };
    }
    throw new Error('CORS blocked');
  };

  try {
    // External form mission returns real stageHtml + live stageSteps for animated DOM actuation!
    const formMissionRes = await JVSWebAgent.executeWebMission(
      'https://httpbin.org/forms/post 가서 custname에 홍길동 입력하고 사이즈에서 medium 선택하고 토핑 체크박스 켜고 주문 버튼 눌러줘',
      {}
    );
    assert(formMissionRes && formMissionRes.ok, 'External form control mission should succeed');
    assert(formMissionRes.stageSteps && formMissionRes.stageSteps.length >= 4, 'Must pass real DOM control steps (type, select, check, click) to LIVE PILOT');
    assert(formMissionRes.stageHtml.includes('name="custname"'), 'Stage HTML must be the real external form DOM');

    // External POST submission via submitExternalFormZeroInstall
    const postRes = await JVSWebAgent.submitExternalFormZeroInstall({
      action: 'https://httpbin.org/post',
      method: 'POST',
      fields: [['custname', '홍길동'], ['size', 'medium'], ['topping', 'cheese']]
    });
    assert(postRes && postRes.ok && /주문 접수 완료/.test(postRes.stageHtml), 'External POST form submission must return rendered response DOM');

    // Naver search preserves real Naver search <form> & <input> in DOM mirror!
    const resNaver = await JVSWebAgent.executeWebMission('네이버 가서 오늘 서울 날씨 검색해줘', {});
    assert(resNaver && resNaver.ok && resNaver.stageHtml.includes('name="query"'), 'Mirrored Naver DOM must keep real search input controllable');
    assert(/21\.4℃/.test(resNaver.reply) || /21\.4℃/.test(resNaver.stageHtml), 'Should extract real temperature 21.4℃');

    // Multi-hop search + 1st link click
    const resHop = await JVSWebAgent.executeWebMission('구글 가서 파이썬 검색하고 첫 번째 링크 들어가서 읽어와', {});
    assert(resHop && resHop.ok && /Python\.org/i.test(resHop.reply), 'Multi-hop search -> 1st link click must succeed');

    // In-Place Follow-Up Live Site Control (`liveStageExecutor`)
    let executedInPlaceSteps = null;
    const inPlaceRes = await JVSWebAgent.executeWebMission('검색창에 코스피 입력하고 검색 버튼 눌러줘', {
      hasOpenStage: true,
      liveStageExecutor: async (steps) => {
        executedInPlaceSteps = steps;
        return {
          ok: true,
          title: '코스피 : 네이버 검색',
          url: 'https://m.search.naver.com/search.naver?query=%EC%BD%94%EC%8A%A4%ED%94%BC',
          logs: ['입력창 [query] ← "코스피"', '요소 [검색] 자율 클릭 완료'],
          extracted: { title: '코스피 : 네이버 검색', stats: ['2,685.40'], headings: ['코스피 지수'], items: [], tables: [] }
        };
      }
    });
    assert.strictEqual(inPlaceRes.kind, 'webpilot_inplace_control', 'Follow-up command must control the open external site in-place');
    assert(executedInPlaceSteps && executedInPlaceSteps.some(s => s.op === 'type' && s.value === '코스피'), 'Must pass parsed type step to liveStageExecutor');
    assert(executedInPlaceSteps.some(s => s.op === 'click'), 'Must pass parsed click step to liveStageExecutor');
    assert(/2,685\.40/.test(inPlaceRes.reply), 'Reply must include live extracted stats after control');
  } finally {
    global.fetch = origFetch;
  }

  console.log('=== [4] 10-Op Live DOM Actuator Test (type, radio/select, check, scroll, hide, clear, click) ===');
  let scrolledBy = 0;
  const mockWin = { scrollBy(o) { scrolledBy += (o && o.top) || 0; }, scrollTo() {} };
  const popupBanner = { tagName: 'DIV', className: 'ad-popup-modal', style: { display: 'block' }, attributes: {}, getAttribute() { return ''; } };
  const searchInput = { tagName: 'INPUT', id: 'q', name: 'q', type: 'search', value: '기존검색어', style: {}, attributes: { name: 'q', placeholder: '검색창' }, getAttribute(k) { return this.attributes[k] || ''; }, focus() {}, dispatchEvent() {} };
  const agreeCheck = { tagName: 'INPUT', id: 'agree', name: 'agree', type: 'checkbox', checked: false, style: {}, attributes: { type: 'checkbox', name: 'agree' }, getAttribute(k) { return this.attributes[k] || ''; }, setAttribute() {}, dispatchEvent() {} };
  const medRadio = { tagName: 'INPUT', name: 'size', type: 'radio', value: 'medium', checked: false, style: {}, attributes: { type: 'radio', value: 'medium' }, getAttribute(k) { return this.attributes[k] || ''; }, dispatchEvent() {} };
  let submitClicked = false;
  const subBtn = { tagName: 'BUTTON', type: 'submit', textContent: '주문 제출', style: {}, attributes: {}, getAttribute() { return ''; }, click() { submitClicked = true; } };

  const extDoc = {
    title: '실물 외부 사이트 DOM',
    documentElement: { scrollHeight: 2000 },
    querySelectorAll(sel) {
      if (sel.includes('popup')) return [popupBanner];
      if (sel.startsWith('input[type="checkbox"]')) return [agreeCheck];
      if (sel.startsWith('input[type="radio"]')) return [medRadio];
      if (sel.startsWith('select')) return [];
      if (sel.startsWith('input, textarea')) return [searchInput];
      if (sel.startsWith('button, input[type="submit"]')) return [subBtn];
      return [];
    }
  };

  JVSWebAgent.executeStepOnDOM(extDoc, mockWin, { op: 'scroll', direction: 'down' });
  assert.strictEqual(scrolledBy, 380, 'Scroll down step must scroll live window by +380px');

  JVSWebAgent.executeStepOnDOM(extDoc, mockWin, { op: 'hide', targetHint: '광고 팝업' });
  assert.strictEqual(popupBanner.style.display, 'none', 'Hide step must hide annoying popup/banner on external site');

  JVSWebAgent.executeStepOnDOM(extDoc, mockWin, { op: 'clear', targetHint: '검색창' });
  assert.strictEqual(searchInput.value, '', 'Clear step must empty target input');

  JVSWebAgent.executeStepOnDOM(extDoc, mockWin, { op: 'type', targetHint: '검색창', value: '자비스 제어 테스트' });
  assert.strictEqual(searchInput.value, '자비스 제어 테스트', 'Type step must set value on external input');

  JVSWebAgent.executeStepOnDOM(extDoc, mockWin, { op: 'check', targetHint: '동의', checked: true });
  assert.strictEqual(agreeCheck.checked, true, 'Check step must toggle checkbox to true');

  JVSWebAgent.executeStepOnDOM(extDoc, mockWin, { op: 'select', targetHint: '사이즈', value: 'medium' });
  assert.strictEqual(medRadio.checked, true, 'Select step must also match radio option groups on external forms');

  JVSWebAgent.executeStepOnDOM(extDoc, mockWin, { op: 'click', targetHint: '주문 제출' });
  assert.strictEqual(submitClicked, true, 'Click step must click external submit button');

  console.log('=== [5] Security & Wiring Checks (Zero eval / v20.69 / SW 114) ===');
  const agentSrc = fs.readFileSync(path.join(__dirname, '..', 'jarvis-web-agent.js'), 'utf8');
  assert(!/\beval\s*\(/.test(agentSrc), 'jarvis-web-agent.js must contain zero eval()');
  assert(!/\bnew\s+Function\s*\(/.test(agentSrc), 'jarvis-web-agent.js must contain zero new Function()');

  const indexSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert(indexSrc.includes("const JVS_VER='20.69'"), 'index.html JVS_VER should be 20.69');
  assert(indexSrc.includes('JVS_STAGE_FORM_SUBMIT'), 'index.html mountLiveStageCard must handle JVS_STAGE_FORM_SUBMIT');
  assert(indexSrc.includes('__jvsActivePilot'), 'index.html must wire __jvsActivePilot for in-place follow-up site control');

  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert(swSrc.includes("const CV='jarvis-v4-single-130'"), 'sw.js CV should be jarvis-v4-single-130');

  console.log('✅ ALL J.A.R.V.I.S Web-Pilot v3 Live External Site DOM Control tests passed!');
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
