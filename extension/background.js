/* J.A.R.V.I.S Web-Pilot Background Service Worker (Manifest V3, Zero eval) */
'use strict';

let activePilotTabId = null;

function waitForTabComplete(tabId, timeoutMs) {
  const limit = timeoutMs || 12000;
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(listener);
      setTimeout(resolve, 350);
    };
    const listener = (id, info) => {
      if (id === tabId && info.status === 'complete') finish();
    };
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId, (tab) => {
      if (tab && tab.status === 'complete') finish();
    });
    setTimeout(finish, limit);
  });
}

/* Pure DOM step executor serialized safely by chrome.scripting.executeScript (Zero eval) */
function runDomStepInTab(step) {
  const SYN = [
    ['검색|찾기|search|query|keyword', 'search|query|q|keyword|검색|찾기|입력'],
    ['로그인|사인인|login|signin', 'login|sign in|signin|로그인'],
    ['추가|등록|저장|입력|제출|확인|add|submit', 'add|create|save|submit|insert|추가|등록|저장|확인|입력'],
    ['시작|실행|재생|start|run', 'start|run|play|go|시작|실행'],
    ['초기화|비우기|삭제|리셋|reset|clear', 'reset|clear|delete|remove|초기화|비우기|삭제'],
    ['항목|제목|이름|내용|단어|메모|label|title', 'label|title|name|item|memo|desc|front|항목|제목|이름|단어|질문'],
    ['금액|가격|원|숫자|비용|amount|price', 'amount|amt|price|cost|money|number|금액|가격|원|숫자']
  ];

  function getElText(el) {
    const parts = [
      el.innerText || el.textContent || '',
      el.getAttribute && (el.getAttribute('placeholder') || ''),
      el.getAttribute && (el.getAttribute('aria-label') || ''),
      el.getAttribute && (el.getAttribute('title') || ''),
      el.getAttribute && (el.getAttribute('name') || ''),
      el.id || '',
      el.value || ''
    ];
    if (el.id) {
      const lb = document.querySelector('label[for="' + el.id.replace(/"/g, '') + '"]');
      if (lb) parts.push(lb.innerText || lb.textContent || '');
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const st = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (st && (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  }

  function flashHud(el, badgeText) {
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const r = el.getBoundingClientRect();
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #22d3ee;box-shadow:0 0 18px rgba(34,211,238,.85);border-radius:8px;transition:all .2s ease;left:' + Math.max(0, r.left - 4) + 'px;top:' + Math.max(0, r.top - 4) + 'px;width:' + (r.width + 8) + 'px;height:' + (r.height + 8) + 'px;';
      const tag = document.createElement('div');
      tag.textContent = '🤖 J.A.R.V.I.S · ' + badgeText;
      tag.style.cssText = 'position:absolute;top:-24px;left:0;background:#083344;color:#67e8f9;font:700 11px/1.4 system-ui,sans-serif;padding:2px 7px;border-radius:5px;white-space:nowrap;border:1px solid #22d3ee;';
      box.appendChild(tag);
      document.body.appendChild(box);
      setTimeout(() => { try { box.remove(); } catch (_) {} }, 1800);
    } catch (_) {}
  }

  function scoreEl(el, hint, wantType) {
    const desc = getElText(el).toLowerCase();
    const h = String(hint || '').toLowerCase().trim();
    let sc = 1;
    if (wantType === 'input') {
      const tp = (el.getAttribute('type') || 'text').toLowerCase();
      if (tp === 'search' && /검색|search|찾기/.test(h)) sc += 12;
      if (tp === 'number' && (/금액|가격|숫자|\d/.test(h) || /^\d+(\.\d+)?$/.test(String(step.value || '')))) sc += 12;
      if (tp === 'text' && !/^\d+$/.test(String(step.value || ''))) sc += 4;
    }
    if (h) {
      for (const tok of h.split(/\s+/).filter(Boolean)) {
        if (tok.length >= 1 && desc.includes(tok)) sc += 10;
      }
      for (const [kRe, expand] of SYN) {
        if (new RegExp(kRe, 'i').test(h)) {
          for (const synWord of expand.split('|')) {
            if (desc.includes(synWord)) sc += 6;
          }
        }
      }
    }
    return sc;
  }

  if (step.op === 'type') {
    const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea'))
      .filter(isVisible);
    if (!inputs.length) return { ok: false, note: '입력 가능한 텍스트 칸을 찾지 못했습니다.' };
    inputs.sort((a, b) => scoreEl(b, step.targetHint, 'input') - scoreEl(a, step.targetHint, 'input'));
    const target = inputs[0];
    flashHud(target, '입력: ' + step.value);
    target.focus();
    const proto = target.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value');
    if (setter && setter.set) setter.set.call(target, String(step.value));
    else target.value = String(step.value);
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    let submitted = false;
    if (step.submit) {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
      target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
      if (target.form) {
        const subBtn = target.form.querySelector('button[type="submit"], input[type="submit"], button:not([type="button"])');
        if (subBtn) { subBtn.click(); submitted = true; }
        else { target.form.submit(); submitted = true; }
      }
    }
    return {
      ok: true,
      navigated: submitted,
      note: '입력창(' + (getElText(target).slice(0, 28) || target.tagName) + ')에 "' + step.value + '" 입력' + (step.submit ? ' + 검색 실행' : '')
    };
  }

  if (step.op === 'select') {
    const sels = Array.from(document.querySelectorAll('select')).filter(isVisible);
    if (!sels.length) return { ok: false, note: '선택 드롭다운(select)이 없습니다.' };
    const sel = sels[0];
    const opt = Array.from(sel.options).find(o => (o.text + ' ' + o.value).toLowerCase().includes(String(step.value || '').toLowerCase()));
    if (!opt) return { ok: false, note: '일치하는 선택 항목을 찾지 못했습니다.' };
    sel.value = opt.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    flashHud(sel, '선택: ' + opt.text);
    return { ok: true, note: '드롭다운 "' + opt.text + '" 선택 완료' };
  }

  if (step.op === 'click') {
    const clickables = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], a[href], [role="button"], [onclick]'))
      .filter(isVisible);
    if (!clickables.length) return { ok: false, note: '클릭 가능한 버튼/링크가 없습니다.' };
    clickables.sort((a, b) => scoreEl(b, step.targetHint, 'click') - scoreEl(a, step.targetHint, 'click'));
    const btn = clickables[0];
    const label = (btn.innerText || btn.value || btn.getAttribute('aria-label') || btn.tagName).replace(/\s+/g, ' ').trim().slice(0, 36);
    flashHud(btn, '클릭: ' + label);
    btn.click();
    return { ok: true, navigated: btn.tagName === 'A' || btn.type === 'submit', note: '요소 [' + label + '] 클릭 완료' };
  }

  // Extract page summary / tables / links
  const title = document.title || location.href;
  const tables = Array.from(document.querySelectorAll('table')).slice(0, 2).map(tb => {
    const rows = Array.from(tb.querySelectorAll('tr')).slice(0, 8).map(tr =>
      Array.from(tr.querySelectorAll('th,td')).map(c => (c.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    ).filter(r => r.length > 0);
    return rows;
  }).filter(r => r.length > 0);

  const headings = Array.from(document.querySelectorAll('h1, h2, h3, .big, .stat, [id*="Sum"], [id*="res"], [id*="total"]'))
    .filter(isVisible)
    .map(h => (h.innerText || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 8);

  const paras = Array.from(document.querySelectorAll('main p, article p, #mw-content-text p, .list .item, li, p'))
    .filter(isVisible)
    .map(p => (p.innerText || '').replace(/\s+/g, ' ').trim())
    .filter(t => t.length >= 8)
    .slice(0, 6);

  return {
    ok: true,
    note: '페이지 핵심 DOM 추출 완료',
    extracted: {
      url: location.href,
      title,
      headings,
      paragraphs: paras,
      tables
    }
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'JVS_BG_EXEC_MISSION') return false;
  (async () => {
    try {
      const mission = msg.mission || {};
      const steps = Array.isArray(mission.steps) ? mission.steps : [];
      const logs = [];
      let tabId = activePilotTabId;
      let lastExtracted = null;

      for (let i = 0; i < steps.length; i++) {
        const st = steps[i];
        if (st.op === 'goto' && st.url) {
          const tab = await chrome.tabs.create({ url: st.url, active: true });
          tabId = tab.id;
          activePilotTabId = tabId;
          await waitForTabComplete(tabId, 12000);
          logs.push('이동 완료: ' + st.url);
          continue;
        }
        if (!tabId) {
          const cur = await chrome.tabs.query({ active: true, currentWindow: true });
          if (cur && cur[0]) tabId = cur[0].id;
        }
        if (!tabId) throw new Error('제어할 대상 탭을 찾지 못했습니다.');

        const inj = await chrome.scripting.executeScript({
          target: { tabId },
          func: runDomStepInTab,
          args: [st]
        });
        const r = inj && inj[0] ? inj[0].result : null;
        if (r && r.note) logs.push(r.note);
        if (r && r.extracted) lastExtracted = r.extracted;
        if (r && r.navigated) await waitForTabComplete(tabId, 8000);
      }

      if (!lastExtracted && tabId) {
        const fin = await chrome.scripting.executeScript({
          target: { tabId },
          func: runDomStepInTab,
          args: [{ op: 'extract' }]
        });
        if (fin && fin[0] && fin[0].result) lastExtracted = fin[0].result.extracted;
      }

      sendResponse({ ok: true, transport: 'extension', logs, extracted: lastExtracted });
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  })();
  return true;
});
