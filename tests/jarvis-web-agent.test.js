'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const JVSWebAgent = require('../jarvis-web-agent.js');

async function runTests() {
  console.log('=== [1] Mission Intent & Multi-Step Korean Parser (v2 Zero-Install) ===');
  const m1 = JVSWebAgent.parseWebMission('가계부 사이트 열어서 점심값에 12000 입력하고 추가 버튼 누른 뒤 잔액 확인해줘');
  assert(m1 && m1.target && m1.target.kind === 'workspace_site' && /가계부/.test(m1.target.name), 'Should detect ledger workspace site');
  assert(m1.steps.some(s => s.op === 'type' && s.value === '12000'), 'Should extract type 12000 step');
  assert(m1.steps.some(s => s.op === 'click' && /추가/.test(s.targetHint)), 'Should extract click 추가 step');

  const m2 = JVSWebAgent.parseWebMission('위키백과 사이트 가서 인공지능 검색해줘');
  assert(m2 && m2.target && m2.target.kind === 'wikipedia', 'Should detect Wikipedia CORS portal');
  assert(m2.steps.some(s => s.op === 'type' && s.value === '인공지능'), 'Should extract search query 인공지능');

  const m3 = JVSWebAgent.parseWebMission('네이버 가서 오늘 서울 날씨 검색해줘');
  assert(m3 && m3.target && m3.target.kind === 'naver', 'Should detect Naver external site');
  assert(m3.steps.some(s => s.op === 'type' && /서울 날씨/.test(s.value)), 'Should extract search query for Naver');

  const mHop = JVSWebAgent.parseWebMission('구글 가서 파이썬 검색하고 첫 번째 링크 들어가서 읽어와');
  assert(mHop && mHop.target && mHop.target.kind === 'google', 'Should detect Google multi-hop mission');
  assert(mHop.steps.some(s => s.op === 'click_rank' && s.rank === 1), 'Should extract ordinal 1st link click');

  const mBj = JVSWebAgent.parseWebMission('백준 1000번 가서 문제 읽어와');
  assert(mBj && mBj.target && mBj.target.kind === 'baekjoon' && /1000$/.test(mBj.target.url), 'Should resolve Baekjoon 1000 URL directly');

  // Non-navigation coding prompt must NOT be intercepted
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('파이썬으로 퀵소트 알고리즘 짜줘'), false);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('네이버 가서 코스피 검색해줘'), true);
  assert.strictEqual(JVSWebAgent.isWebAgentCommand('백준 1000번 가서 문제 읽어와'), true);

  console.log('=== [2] Zero-Install Multi-Relay Waterfall (Naver Weather — No Kiwi/Extension!) ===');
  const origFetch = global.fetch;
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('api.allorigins.win') && u.includes('naver')) {
      return {
        ok: true,
        text: async () => `<!doctype html><html><head><title>서울 날씨 : 네이버 통합검색</title></head><body>
          <h1>서울특별시 현재 날씨</h1>
          <div class="temp">현재 기온 21.4℃ 맑음</div>
          <ul><li>미세먼지 좋음 · 초미세먼지 보통</li><li>체감온도 22.0℃ · 습도 45%</li></ul>
          <a href="https://weather.naver.com/today/09140104">시간대별 서울 예보 상세보기</a>
        </body></html>`
      };
    }
    if (u.includes('html.duckduckgo.com')) {
      return {
        ok: true,
        text: async () => `<!doctype html><html><head><title>파이썬 at DuckDuckGo</title></head><body>
          <h2>검색 결과</h2>
          <a href="https://www.python.org/doc/">Welcome to Python.org Documentation</a>
          <a href="https://ko.wikipedia.org/wiki/Python">파이썬 위키백과</a>
        </body></html>`
      };
    }
    if (u.includes('www.python.org/doc')) {
      return {
        ok: true,
        text: async () => `<!doctype html><html><head><title>Our Documentation | Python.org</title></head><body>
          <h1>Python 3.13 Official Documentation</h1>
          <p>Browse the docs online or download a copy of your own. Python tutorial and library reference.</p>
          <a href="https://docs.python.org/3/tutorial/">Python Tutorial</a>
        </body></html>`
      };
    }
    if (u.includes('r.jina.ai') && u.includes('acmicpc.net/problem/1000')) {
      return {
        ok: true,
        text: async () => `Title: 1000번: A+B\n\nURL Source: https://www.acmicpc.net/problem/1000\n\nMarkdown Content:\n# A+B\n두 정수 A와 B를 입력받은 다음, A+B를 출력하는 프로그램을 작성하시오.\n- 시간 제한: 2 초\n- 메모리 제한: 128 MB\n[제출 페이지](https://www.acmicpc.net/submit/1000)`
      };
    }
    // Direct CORS fails on Naver/AcmiCPC (realistic browser behavior!)
    throw new Error('CORS blocked');
  };

  try {
    const resNaver = await JVSWebAgent.executeWebMission('네이버 가서 오늘 서울 날씨 검색해줘', {});
    assert(resNaver && resNaver.ok && resNaver.stageHtml, 'Zero-install Naver search must return live stageHtml without extension');
    assert(!/Kiwi|압축해제된 확장/.test(resNaver.reply), 'Reply MUST NOT demand Kiwi Browser or manual extension installation');
    assert(/무설치 웹-파일럿/.test(resNaver.reply) && /설치 0개/.test(resNaver.reply), 'Reply should confirm zero-install direct execution');
    assert(/21\.4℃/.test(resNaver.reply) || /21\.4℃/.test(resNaver.stageHtml), 'Should extract real temperature 21.4℃ from fetched page');
    assert(/JVS_STAGE_NAV/.test(resNaver.stageHtml), 'Rendered viewport must support interactive link navigation inside iframe');
    const naverStageAct = (resNaver.actions || []).find(a => a.type === 'live_stage');
    assert(naverStageAct && naverStageAct.html, 'Actions must include live_stage card for index.html');

    console.log('=== [3] Zero-Install Multi-Hop Search -> 1st Link Click -> Extract ===');
    const resHop = await JVSWebAgent.executeWebMission('구글 가서 파이썬 검색하고 첫 번째 링크 들어가서 읽어와', {});
    assert(resHop && resHop.ok && resHop.stageHtml, 'Multi-hop mission should succeed');
    assert(/Python\.org/i.test(resHop.reply), 'Should follow 1st link to Python.org and extract its title/content');
    assert(/python\.org\/doc/i.test(resHop.stageUrl), 'Final stage URL should be the 1st clicked result URL');

    console.log('=== [4] Zero-Install SPA / Jina Reader Fallback (Baekjoon 1000번) ===');
    const resBj = await JVSWebAgent.executeWebMission('백준 1000번 가서 문제 읽어와', {});
    assert(resBj && resBj.ok && resBj.stageHtml, 'Baekjoon 1000 mission should succeed via Jina Reader fallback');
    assert(/A\+B/.test(resBj.reply), 'Should extract A+B problem statement');

    console.log('=== [5] Interactive In-Frame URL Navigation (navigateZeroInstallUrl) ===');
    const navDirect = await JVSWebAgent.navigateZeroInstallUrl('https://www.python.org/doc/');
    assert(navDirect && navDirect.ok && /Python 3\.13/.test(navDirect.stageHtml), 'Clicking link inside LIVE PILOT should fetch and render target page');
  } finally {
    global.fetch = origFetch;
  }

  console.log('=== [6] Live DOM Execution on Synthetic DOM (Ledger Auto-Control) ===');
  function makeMockLedgerDOM() {
    const items = [];
    const totalEl = { tagName: 'DIV', id: 'sum', textContent: '₩0', style: {}, attributes: {}, getAttribute(k){ return this.attributes[k] || ''; }, getBoundingClientRect(){ return { left: 10, top: 20, width: 120, height: 32 }; } };
    const descInput = { tagName: 'INPUT', id: 'desc', type: 'text', value: '', placeholder: '내역 입력', style: {}, attributes: { placeholder: '내역 입력' }, getAttribute(k){ return this.attributes[k] || ''; }, focus(){}, dispatchEvent(){}, getBoundingClientRect(){ return { left: 10, top: 60, width: 140, height: 30 }; } };
    const amtInput = { tagName: 'INPUT', id: 'amt', type: 'number', value: '', placeholder: '금액 입력', style: {}, attributes: { placeholder: '금액 입력' }, getAttribute(k){ return this.attributes[k] || ''; }, focus(){}, dispatchEvent(){}, getBoundingClientRect(){ return { left: 160, top: 60, width: 100, height: 30 }; } };
    const addBtn = {
      tagName: 'BUTTON', id: 'addBtn', textContent: '추가', style: {}, attributes: {},
      getAttribute(k){ return this.attributes[k] || ''; },
      getBoundingClientRect(){ return { left: 270, top: 60, width: 64, height: 30 }; },
      click() {
        const v = Number(amtInput.value || 0);
        items.push({ textContent: (descInput.value || '항목') + ' · ₩' + v.toLocaleString() });
        const sum = items.reduce((a, it) => {
          const m = it.textContent.match(/([\d,]+)$/);
          return a + (m ? Number(m[1].replace(/,/g, '')) : 0);
        }, 0);
        totalEl.textContent = '잔액 ₩' + sum.toLocaleString();
      }
    };
    const h1 = { tagName: 'H1', textContent: '스마트 가계부', style: {}, attributes: {}, getAttribute(){ return ''; } };

    const doc = {
      title: '스마트 가계부',
      body: { innerText: '스마트 가계부 잔액' },
      querySelectorAll(sel) {
        if (sel.startsWith('button')) return [addBtn];
        if (sel.includes('input')) return [descInput, amtInput];
        if (sel.includes('h1')) return [h1];
        if (sel.includes('#sum')) return [totalEl];
        if (sel.includes('li')) return items;
        return [];
      }
    };
    return { doc, descInput, amtInput, totalEl };
  }

  const mock = makeMockLedgerDOM();
  for (const st of m1.steps.filter(s => s.op !== 'goto')) {
    JVSWebAgent.executeStepOnDOM(mock.doc, {}, st);
  }
  assert.strictEqual(mock.amtInput.value, '12000', 'DOM actuator should type 12000 into amount input');
  assert.strictEqual(mock.totalEl.textContent, '잔액 ₩12,000', 'Clicking 추가 should update live balance to ₩12,000');

  console.log('=== [7] Security & Wiring Checks (Zero eval / v20.53 / SW 113) ===');
  const agentSrc = fs.readFileSync(path.join(__dirname, '..', 'jarvis-web-agent.js'), 'utf8');
  assert(!/\beval\s*\(/.test(agentSrc), 'jarvis-web-agent.js must contain zero eval()');
  assert(!/\bnew\s+Function\s*\(/.test(agentSrc), 'jarvis-web-agent.js must contain zero new Function()');

  const indexSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert(indexSrc.includes("const JVS_VER='20.53'"), 'index.html JVS_VER should be 20.53');
  assert(indexSrc.includes('JVS_STAGE_NAV'), 'index.html mountLiveStageCard should handle interactive JVS_STAGE_NAV link navigation');

  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert(swSrc.includes("const CV='jarvis-v4-single-113'"), 'sw.js CV should be jarvis-v4-single-113');

  console.log('✅ ALL J.A.R.V.I.S Web-Pilot v2 Zero-Install Direct Link tests passed!');
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
