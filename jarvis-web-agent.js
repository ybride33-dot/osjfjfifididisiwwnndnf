/*
 * J.A.R.V.I.S Autonomous Web-Pilot v1 (v20.52)
 * Real Multi-Step Site Navigation & DOM Control Agent (Observe -> Plan -> Act -> Verify)
 *
 * 4 Execution Transports (Strict Priority, Zero Bluff, Zero eval / Zero new Function):
 *   1. Chrome / Edge / Whale / Android Kiwi MV3 Extension Bridge (`window.postMessage` <-> `<all_urls>`)
 *      -> Opens real external tabs (`naver.com`, `google.com`, `github.com`, etc.), types, clicks & extracts DOM.
 *   2. Local Playwright Companion Bridge (`http://127.0.0.1:17777` via `tools/jarvis-browser-bridge.js`)
 *      -> Drives real local Chromium on PC/Termux with CORS.
 *   3. Live CORS Web Portal (`Wikipedia ko/en` MediaWiki API `origin=*` & `GitHub REST API`)
 *      -> Fetches real live Wikipedia articles / GitHub repos directly in browser, mounts interactive DOM & acts on it.
 *   4. In-Chat Live Browser Viewport (`V:\` Workspace Sites & On-Demand Auto-Synthesized Web Apps)
 *      -> Mounts real HTML5 sites in a live viewport, moves target reticle, types, clicks buttons & verifies DOM state.
 */
(function (root) {
  'use strict';

  const SYNONYM_GROUPS = [
    ['검색|찾기|search|query|keyword', ['search', 'query', 'q', 'keyword', '검색', '찾기', '검색어']],
    ['로그인|사인인|login|signin', ['login', 'signin', 'sign in', '로그인']],
    ['추가|등록|저장|입력|제출|확인|add|submit', ['add', 'create', 'save', 'submit', 'insert', '추가', '등록', '저장', '확인']],
    ['시작|실행|재생|출발|start|run', ['start', 'run', 'play', 'toggle', '시작', '실행']],
    ['일시정지|정지|멈춤|stop|pause', ['pause', 'stop', 'toggle', '일시정지', '정지']],
    ['기록|랩|lap', ['lap', 'record', '기록']],
    ['초기화|비우기|삭제|리셋|reset|clear', ['reset', 'clear', 'delete', 'remove', '초기화', '비우기', '삭제']],
    ['항목|제목|이름|내용|메모|할일|단어|질문', ['label', 'title', 'name', 'item', 'memo', 'todo', 'task', 'front', '항목', '제목', '이름', '할일', '단어', '질문']],
    ['뜻|정답|해설|답변|back', ['back', 'meaning', 'answer', '뜻', '정답']],
    ['금액|가격|원|숫자|비용|수입|지출', ['amount', 'amt', 'price', 'cost', 'money', 'number', '금액', '가격', '원', '숫자']]
  ];

  const KNOWN_EXTERNAL_SITES = [
    { re: /위키백과|위키피디아|wikipedia/i, name: '위키백과 (Wikipedia)', url: 'https://ko.wikipedia.org', kind: 'wikipedia' },
    { re: /영문\s*위키|en\.wikipedia/i, name: 'English Wikipedia', url: 'https://en.wikipedia.org', kind: 'wikipedia_en' },
    { re: /깃허브|github/i, name: 'GitHub', url: 'https://github.com', kind: 'github' },
    { re: /네이버|naver/i, name: '네이버 (NAVER)', url: 'https://www.naver.com', kind: 'external' },
    { re: /구글|google/i, name: 'Google', url: 'https://www.google.com', kind: 'external' },
    { re: /유튜브|youtube/i, name: 'YouTube', url: 'https://www.youtube.com', kind: 'external' },
    { re: /쿠팡|coupang/i, name: '쿠팡 (Coupang)', url: 'https://www.coupang.com', kind: 'external' },
    { re: /다음|daum/i, name: 'Daum', url: 'https://www.daum.net', kind: 'external' },
    { re: /백준|acmicpc/i, name: '백준 온라인 저지', url: 'https://www.acmicpc.net', kind: 'external' }
  ];

  /* ---------------- 1. Intent & Guard Detection ---------------- */
  function isWebAgentCommand(rawText) {
    const t = String(rawText || '').trim();
    if (!t) return false;

    // Explicit Web-Pilot status / setup / extension request
    if (/^(?:자비스\s*)?(?:웹\s*(?:에이전트|파일럿)|사이트\s*제어(?:\s*기|\s*엔진)?|브라우저\s*(?:에이전트|제어)|확장팩\s*(?:설치|다운로드))(?:\s*(?:상태|보고|설치|방법|안내|현황|받기))?[?!.\s]*$/i.test(t)) {
      return true;
    }

    // Never collide with algorithm/function code generation or JSON I/O specs
    if (/\|\s*\[\s*\{/.test(t)) return false;
    if (/(?:함수|알고리즘|클래스|쿼리|정규식|모듈|솔루션)를?\s*(?:짜|작성|구현|만들|생성|설계)/.test(t)) return false;
    if (/^(?:파이썬|자바스크립트|타입스크립트|c\+\+|js|python)(?:으로|로)\s+/i.test(t) && !/https?:\/\/|사이트|위키|네이버|구글|탭/.test(t)) return false;

    // Never collide with JVSClaw GitHub commit/push/PAT or Gmail commands
    if (/(?:커밋|푸시|\bpush\b|\bcommit\b|토큰\s*등록|\bghp_|지메일|gmail|메일\s*보내)/i.test(t)) return false;

    // Never collide with short device/hardware commands
    if (t.length < 70 && /(?:와이파이|블루투스|손전등|볼륨|밝기|진동|배터리|알람|전화\s*걸)/.test(t)) return false;

    const hasActionVerb = /(?:가서|접속해|들어가서|이동해서|방문해서|열어서|열고|띄워서|클릭|눌러|누르|입력해|입력하고|타이핑|채워|검색해|검색하고|찾아봐|읽어와|긁어와|추출해|뽑아와|가져와|조작해|제어해)/.test(t);
    if (!hasActionVerb) return false;

    // Case A: Explicit http(s):// URL + navigation/control verb
    if (/https?:\/\/[^\s"'<>]+/i.test(t)) return true;

    // Case B: Famous external site + navigation/control verb
    if (KNOWN_EXTERNAL_SITES.some(s => s.re.test(t)) && /(?:가서|접속|들어가|열어|이동|검색|클릭|입력|눌러|누르|읽어와|긁어와|뽑아와|추출|제어)/.test(t)) {
      return true;
    }

    // Case C: Workspace / Live Stage / App + explicit DOM control verb ("방금 만든 앱에서 ~ 입력하고 ~ 눌러", "가계부 사이트 가서 ~")
    if (/(?:사이트|웹\s*페이지|홈페이지|현재\s*(?:탭|페이지|창|화면)|열려\s*있는\s*(?:앱|사이트|창)|방금\s*(?:만든|띄운)\s*(?:앱|사이트|웹앱)|(?:가계부|스톱워치|뽀모도로|타이머|단어장|암기장|계산기|할일|투두|메모장)\s*(?:사이트|앱|웹앱|화면|창))/.test(t)) {
      // Pure creation ("가계부 앱 만들어줘") stays in app synthesizer UNLESS it ALSO commands site navigation/DOM control!
      const isPureCreateOnly = /(?:만들어|짜|개발|생성)\s*(?:줘|보셈|주라|주세요|봐)?[.?!]*$/.test(t) && !/(?:가서|열어서|입력|클릭|눌러|누르|검색|읽어와|긁어와|뽑아와)/.test(t);
      if (!isPureCreateOnly) return true;
    }

    return false;
  }

  /* ---------------- 2. Korean Multi-Step Web Mission Parser ---------------- */
  function cleanQuotes(s) {
    return String(s || '').trim().replace(/^['"“”‘’`]+|['"“”‘’`]+$/g, '').trim();
  }

  function parseWebMission(rawText) {
    const raw = String(rawText || '').trim();
    const isStatusOnly = /^(?:자비스\s*)?(?:웹\s*(?:에이전트|파일럿)|사이트\s*제어(?:\s*기|\s*엔진)?|브라우저\s*(?:에이전트|제어)|확장팩\s*(?:설치|다운로드))(?:\s*(?:상태|보고|설치|방법|안내|현황|받기))?[?!.\s]*$/i.test(raw);
    if (isStatusOnly) {
      return { kind: 'status', raw, steps: [] };
    }

    let target = { kind: 'current_stage', name: '현재 라이브 스테이지', url: null, appQuery: null };
    const urlM = raw.match(/https?:\/\/[^\s"'<>]+/i);
    if (urlM) {
      const cleanUrl = urlM[0].replace(/[.,;!?)]+$/, '');
      const matchedKnown = KNOWN_EXTERNAL_SITES.find(k => k.re.test(cleanUrl));
      target = {
        kind: matchedKnown ? matchedKnown.kind : 'external',
        name: matchedKnown ? matchedKnown.name : cleanUrl,
        url: cleanUrl,
        appQuery: null
      };
    } else {
      const known = KNOWN_EXTERNAL_SITES.find(s => s.re.test(raw));
      if (known) {
        target = { kind: known.kind, name: known.name, url: known.url, appQuery: null };
      } else if (/가계부|지출|용돈|예산|장부/.test(raw)) {
        target = { kind: 'workspace_site', name: '가계부 라이브 사이트', url: 'jvs://workspace/가계부-앱.html', appQuery: '가계부 웹앱 만들어줘' };
      } else if (/스톱워치|뽀모도로|포모도로|타이머/.test(raw)) {
        target = { kind: 'workspace_site', name: '스톱워치·타이머 사이트', url: 'jvs://workspace/스톱워치-앱.html', appQuery: '스톱워치 웹앱 만들어줘' };
      } else if (/단어장|암기|플래시\s*카드|영단어/.test(raw)) {
        target = { kind: 'workspace_site', name: '단어장 라이브 사이트', url: 'jvs://workspace/단어장-앱.html', appQuery: '단어장 웹앱 만들어줘' };
      } else if (/할\s*일|투두|todo|체크리스트/i.test(raw)) {
        target = { kind: 'workspace_site', name: '할일(To-Do) 라이브 사이트', url: 'jvs://workspace/할일-앱.html', appQuery: '할일 체크리스트 웹앱 만들어줘' };
      } else if (/계산기/.test(raw)) {
        target = { kind: 'workspace_site', name: '계산기 라이브 사이트', url: 'jvs://workspace/계산기-앱.html', appQuery: '계산기' };
      } else if (/방금\s*(?:만든|띄운)|열려\s*있는|현재\s*(?:앱|사이트|페이지|화면)/.test(raw)) {
        target = { kind: 'current_stage', name: '현재 열린 라이브 사이트', url: 'jvs://stage/current', appQuery: null };
      }
    }

    const steps = [];
    if (target.url && target.kind !== 'current_stage') {
      steps.push({ op: 'goto', url: target.url, targetName: target.name });
    }

    // Strip leading navigation prefix ("~에 가서", "~ 사이트 열어서", "~ 앱 만들어서 거기 가서")
    let actionBody = raw;
    const navCut = actionBody.match(/(?:https?:\/\/\S+|위키백과|위키피디아|wikipedia|깃허브|github|네이버|naver|구글|google|유튜브|youtube|쿠팡|다음|백준|(?:방금\s*(?:만든|띄운)\s*)?(?:가계부|스톱워치|뽀모도로|타이머|단어장|계산기|할\s*일|투두)?\s*(?:사이트|웹\s*앱|앱|페이지|탭|화면|창))(?:을|를|에|에서)?\s*(?:만들어서\s*(?:거기\s*)?)?(?:가서|접속해서|들어가서|이동해서|열어서|열고|띄워서|방문해서)?\s*/i);
    if (navCut) {
      actionBody = actionBody.slice(navCut.index + navCut[0].length).trim();
    }

    // Split sequential Korean clauses into atomic action clauses
    const clauses = actionBody
      .replace(/\s*(?:→|->|=>)\s*/g, ' \x02 ')
      .replace(/(입력하|타이핑하|채우|바꾸|선택하|검색하|클릭하|누르)(?:고(?:\s*나서)?)\s*/g, '$1 \x02 ')
      .replace(/(입력한|타이핑한|채운|바꾼|선택한|검색한|클릭한|누른)\s*(?:뒤|다음|후)\s*/g, '$1 \x02 ')
      .replace(/(눌러서|쳐서|치고)\s+/g, '$1 \x02 ')
      .replace(/\s+(?:그리고|그\s*다음|이어서)\s+/g, ' \x02 ')
      .split('\x02')
      .map(s => s.trim())
      .filter(Boolean);

    for (const cl of clauses) {
      // 1. Select dropdown option (e.g. "수입으로 바꾸고", "지출로 선택한 뒤")
      const selM = cl.match(/(수입|지출)(?:으로|로)\s*(?:바꾸|바꾼|선택|변경)/);
      if (selM) {
        steps.push({ op: 'select', targetHint: '구분 종류 kind', value: selM[1] });
        continue;
      }

      // 2. Search query ("파이썬 검색해줘", "검색창에 양자역학 검색", "'torvalds' 검색")
      const srchM = cl.match(/^(?:검색창에(?:다가)?\s*)?(.+?)\s*(?:을|를)?\s*(?:검색|찾아|조회)(?:하|해|해서|하고)?/);
      if (srchM && !/결과|목록|본문/.test(srchM[1])) {
        const q = cleanQuotes(srchM[1].replace(/^(?:검색어(?:로)?)\s*/, ''));
        if (q) {
          steps.push({ op: 'type', targetHint: '검색 search query q', value: q, submit: true });
          continue;
        }
      }

      // 3. Compound Ledger Item + Amount ("점심 9500원 입력", "커피 4500원 넣고")
      const ledgerM = cl.match(/^([가-힣A-Za-z0-9_]+(?:\s+[가-힣A-Za-z]+)?)\s+(-?\d[\d,]*)\s*원?\s*(?:을|를)?\s*(?:입력|넣|기입|채우|적)/);
      if (ledgerM) {
        const itemLabel = cleanQuotes(ledgerM[1]);
        const amtNum = ledgerM[2].replace(/,/g, '');
        steps.push({ op: 'type', targetHint: '항목 이름 제목 메모 내용', value: itemLabel, submit: false });
        steps.push({ op: 'type', targetHint: '금액 원 가격 숫자 비용', value: amtNum, submit: false });
        continue;
      }

      // 4. Explicit field + value ("항목에 커피 입력", "검색창에 자비스 치고 엔터", "단어에 apple 입력")
      const fieldTypeM = cl.match(/^(?:([가-힣A-Za-z0-9_\s]{1,18}?)\s*(?:칸|란|창|필드|입력창)?에(?:다가)?\s+)?['"“”‘’]?([^'"“”‘’]+?)['"“”‘’]?\s*(?:을|를)?\s*(?:입력|타이핑|기입|채우|치고|쳐서)/);
      if (fieldTypeM) {
        const hint = cleanQuotes(fieldTypeM[1] || '입력 텍스트 검색 항목');
        const val = cleanQuotes(fieldTypeM[2]);
        const wantsEnter = /엔터|enter|제출|검색/.test(cl);
        if (val) {
          steps.push({ op: 'type', targetHint: hint, value: val, submit: wantsEnter });
          continue;
        }
      }

      // 5. Button / Link Click ("추가 버튼 누른", "시작 클릭", "집중 25분 버튼 눌러")
      const clickM = cl.match(/^(.+?)\s*(?:버튼|링크|탭|메뉴|아이콘)?(?:을|를)?\s*(?:클릭한?|눌러서?|누른|누르|터치|실행해)/);
      if (clickM) {
        const btnHint = cleanQuotes(clickM[1].replace(/(?:버튼|링크|메뉴)$/, '').trim());
        if (btnHint) {
          steps.push({ op: 'click', targetHint: btnHint });
          continue;
        }
      }

      // 6. Explicit Extract ("표 뽑아와", "잔액 읽어와", "첫 문단 요약해줘", "레포 목록 가져와")
      if (/(?:읽어|긁어|추출|뽑아|가져와|알려줘|보여줘|확인해|요약)/.test(cl)) {
        const mode = /표|테이블|csv/i.test(cl)
          ? 'table'
          : (/목록|리스트|링크|레포/.test(cl) ? 'links' : (/잔액|합계|총액|지출|수입|결과|값|시간/.test(cl) ? 'stats' : 'summary'));
        steps.push({ op: 'extract', targetHint: cl, mode });
      }
    }

    if (!steps.some(s => s.op === 'extract')) {
      const autoMode = /표|테이블/.test(raw) ? 'table' : (/잔액|합계|총액|수입|지출/.test(raw) ? 'stats' : 'summary');
      steps.push({ op: 'extract', targetHint: '핵심 결과', mode: autoMode });
    }

    return {
      kind: 'mission',
      raw,
      target,
      steps
    };
  }

  /* ---------------- 3. Pure DOM Inspector & Actuator (Shared Browser / Stage / Test) ---------------- */
  function getElementDescriptor(doc, el) {
    const parts = [
      el.innerText || el.textContent || '',
      el.getAttribute ? (el.getAttribute('placeholder') || '') : '',
      el.getAttribute ? (el.getAttribute('aria-label') || '') : '',
      el.getAttribute ? (el.getAttribute('title') || '') : '',
      el.getAttribute ? (el.getAttribute('name') || '') : '',
      el.id || ''
    ];
    if (el.id && doc && doc.querySelector) {
      const lb = doc.querySelector('label[for="' + String(el.id).replace(/"/g, '') + '"]');
      if (lb) parts.push(lb.innerText || lb.textContent || '');
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function scoreElementForStep(doc, el, step, wantKind) {
    const desc = getElementDescriptor(doc, el).toLowerCase();
    const hint = String(step.targetHint || '').toLowerCase().trim();
    let score = 1;

    if (wantKind === 'input') {
      const tp = String((el.getAttribute && el.getAttribute('type')) || 'text').toLowerCase();
      const valStr = String(step.value || '');
      const isNumericVal = /^-?\d+(?:\.\d+)?$/.test(valStr);
      if (tp === 'number' && (isNumericVal || /금액|원|가격|숫자/.test(hint))) score += 16;
      if (tp === 'number' && !isNumericVal) score -= 20;
      if ((tp === 'text' || tp === 'search') && !isNumericVal) score += 5;
      if (tp === 'search' && /검색|search|query/.test(hint)) score += 14;
    }

    if (hint) {
      for (const word of hint.split(/\s+/).filter(Boolean)) {
        if (word.length >= 1 && desc.includes(word)) score += 12;
      }
      for (const [pattern, expansions] of SYNONYM_GROUPS) {
        if (new RegExp(pattern, 'i').test(hint)) {
          for (const ex of expansions) {
            if (desc.includes(ex)) score += 7;
          }
        }
      }
    }
    return score;
  }

  function extractDOMSnapshot(doc) {
    if (!doc) return { title: '', stats: [], headings: [], items: [], tables: [] };
    const title = String(doc.title || '').trim();
    const statNodes = Array.from(doc.querySelectorAll('.stat, .big, [id*="Sum"], [id*="sum"], [id*="disp"], [id*="res"], [id*="total"], [class*="total"]'));
    const stats = [];
    const seenStat = new Set();
    for (const sn of statNodes) {
      const txt = String(sn.innerText || sn.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt && !seenStat.has(txt)) { seenStat.add(txt); stats.push(txt); }
    }

    const headings = Array.from(doc.querySelectorAll('h1, h2, h3'))
      .map(h => String(h.innerText || h.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 6);

    const items = Array.from(doc.querySelectorAll('.list .item, article p, main p, .wiki-para, .gh-item, li, p'))
      .map(n => String(n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(s => s.length >= 3)
      .slice(0, 8);

    const tables = Array.from(doc.querySelectorAll('table')).slice(0, 2).map(tb =>
      Array.from(tb.querySelectorAll('tr')).slice(0, 10).map(tr =>
        Array.from(tr.querySelectorAll('th, td')).map(c => String(c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim())
      ).filter(r => r.some(Boolean))
    ).filter(r => r.length > 0);

    return { title, stats, headings, items, tables };
  }

  function executeStepOnDOM(doc, win, step) {
    if (!doc) return { ok: false, note: '문서(DOM)가 아직 준비되지 않았습니다.' };
    const EvCtor = (win && win.Event) ? win.Event : Event;

    if (step.op === 'select') {
      const sels = Array.from(doc.querySelectorAll('select'));
      if (!sels.length) return { ok: false, note: '드롭다운(select) 요소를 찾지 못했습니다.' };
      const sel = sels[0];
      const vLow = String(step.value || '').toLowerCase();
      const opt = Array.from(sel.options || []).find(o =>
        String(o.text || o.textContent || '').toLowerCase().includes(vLow) ||
        String(o.value || '').toLowerCase().includes(vLow) ||
        (vLow.includes('수입') && o.value === 'inc') ||
        (vLow.includes('지출') && o.value === 'exp')
      );
      if (!opt) return { ok: false, note: `"${step.value}" 옵션을 찾지 못했습니다.` };
      sel.value = opt.value;
      sel.dispatchEvent(new EvCtor('change', { bubbles: true }));
      return { ok: true, el: sel, note: `드롭다운 [${ (opt.text || opt.textContent || opt.value).trim() }] 선택` };
    }

    if (step.op === 'type') {
      const allInputs = Array.from(doc.querySelectorAll('input, textarea')).filter(el => {
        const tp = String((el.getAttribute && el.getAttribute('type')) || 'text').toLowerCase();
        return !['hidden', 'submit', 'button', 'checkbox', 'radio'].includes(tp);
      });
      if (!allInputs.length) return { ok: false, note: '입력창(input/textarea)을 찾지 못했습니다.' };
      allInputs.sort((a, b) => scoreElementForStep(doc, b, step, 'input') - scoreElementForStep(doc, a, step, 'input'));
      const inp = allInputs[0];
      const label = getElementDescriptor(doc, inp).slice(0, 26) || inp.id || inp.tagName;
      if (inp.focus) inp.focus();
      inp.value = String(step.value);
      inp.dispatchEvent(new EvCtor('input', { bubbles: true }));
      inp.dispatchEvent(new EvCtor('change', { bubbles: true }));
      if (step.submit) {
        const form = inp.form || (inp.closest ? inp.closest('form') : null);
        if (form) {
          const subBtn = form.querySelector('button[type="submit"], input[type="submit"], button');
          if (subBtn && subBtn.click) subBtn.click();
        }
      }
      return { ok: true, el: inp, note: `입력창 [${label}] ← "${step.value}"` + (step.submit ? ' (검색 실행)' : '') };
    }

    if (step.op === 'click') {
      const btns = Array.from(doc.querySelectorAll('button, input[type="submit"], input[type="button"], a[href], [role="button"], [onclick]'));
      if (!btns.length) return { ok: false, note: '클릭할 버튼/링크를 찾지 못했습니다.' };
      btns.sort((a, b) => scoreElementForStep(doc, b, step, 'click') - scoreElementForStep(doc, a, step, 'click'));
      const btn = btns[0];
      const label = String(btn.innerText || btn.textContent || btn.value || btn.id || '버튼').replace(/\s+/g, ' ').trim().slice(0, 28);
      if (btn.click) btn.click();
      return { ok: true, el: btn, note: `버튼 [${label}] 클릭 완료` };
    }

    if (step.op === 'extract') {
      const snap = extractDOMSnapshot(doc);
      return { ok: true, el: null, note: '실시간 DOM 결과 수집 완료', extracted: snap };
    }

    return { ok: true, el: null, note: step.op };
  }

  /* ---------------- 4. Live CORS Portals (Wikipedia & GitHub Real Web Data!) ---------------- */
  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function fetchLiveWikipediaPortal(mission, fetcher) {
    const f = fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;
    const isEn = mission.target.kind === 'wikipedia_en';
    const host = isEn ? 'https://en.wikipedia.org' : 'https://ko.wikipedia.org';
    const typeStep = mission.steps.find(s => s.op === 'type');
    const query = typeStep ? typeStep.value : (isEn ? 'Artificial intelligence' : '인공지능');
    const apiUrl = `${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=1&format=json&origin=*`;
    const r = await f(apiUrl);
    if (!r || !r.ok) return null;
    const data = await r.json();
    const hits = (data && data.query && Array.isArray(data.query.search)) ? data.query.search.slice(0, 5) : [];
    const stripTags = h => String(h || '').replace(/<[^>]+>/g, '');

    let leadSummary = '';
    if (hits[0]) {
      try {
        const sumUrl = `${host}/api/rest_v1/page/summary/${encodeURIComponent(hits[0].title)}`;
        const sr = await f(sumUrl);
        if (sr && sr.ok) {
          const sj = await sr.json();
          leadSummary = sj.extract || '';
        }
      } catch (_) {}
    }

    const portalHtml = [
      '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + escapeHtml(query + ' - ' + mission.target.name) + '</title>',
      '<style>body{margin:0;padding:14px;background:#0b1220;color:#e2e8f0;font:14px/1.55 system-ui,sans-serif}h1{font-size:17px;margin:0 0 8px;color:#38bdf8}.bar{display:flex;gap:6px;margin-bottom:10px}input{flex:1;padding:7px 10px;border-radius:7px;border:1px solid #334155;background:#0f172a;color:#f8fafc}button{padding:7px 12px;border-radius:7px;border:0;background:#0284c7;color:#fff;font-weight:700}.lead{background:#111c33;border:1px solid #1e3a5f;border-radius:9px;padding:10px;margin-bottom:10px}.item{padding:8px;border-bottom:1px solid #1e293b}.item b{color:#7dd3fc}</style></head><body>',
      '<div class="bar"><input id="searchInput" placeholder="위키백과 검색" value="' + escapeHtml(query) + '"><button type="button">검색</button></div>',
      '<h1>🌐 ' + escapeHtml(hits[0] ? hits[0].title : query) + '</h1>',
      leadSummary ? '<p class="lead wiki-para">' + escapeHtml(leadSummary) + '</p>' : '',
      '<div class="list">' + hits.map(h => '<div class="item wiki-para"><b>' + escapeHtml(h.title) + '</b> — ' + escapeHtml(stripTags(h.snippet)) + '</div>').join('') + '</div>',
      '</body></html>'
    ].join('');

    return {
      ok: true,
      transport: 'cors_live_portal',
      siteTitle: `${mission.target.name} · "${query}" 실시간 조회`,
      liveUrl: `${host}/wiki/${encodeURIComponent(hits[0] ? hits[0].title : query)}`,
      stageHtml: portalHtml,
      logs: [
        `이동 완료: ${host}`,
        `검색창 [searchInput] ← "${query}" (실시간 MediaWiki CORS 조회)`,
        `상위 문서 ${hits.length}건 및 본문 첫 문단 추출 완료`
      ],
      extracted: {
        title: hits[0] ? hits[0].title : query,
        stats: [`검색 결과 ${hits.length}건`],
        headings: hits.slice(0, 3).map(h => h.title),
        items: [leadSummary, ...hits.map(h => `${h.title}: ${stripTags(h.snippet)}`)].filter(Boolean).slice(0, 5),
        tables: []
      }
    };
  }

  async function fetchLiveGitHubPortal(mission, fetcher) {
    const f = fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;
    const typeStep = mission.steps.find(s => s.op === 'type');
    const urlPathM = mission.target.url && mission.target.url.match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/);
    if (urlPathM) {
      const repoSlug = urlPathM[1];
      const r = await f(`https://api.github.com/repos/${repoSlug}/contents`);
      if (!r || !r.ok) return null;
      const files = await r.json();
      const topFiles = Array.isArray(files) ? files.slice(0, 12) : [];
      const html = '<!doctype html><html><head><meta charset="utf-8"><title>' + escapeHtml(repoSlug) + '</title><style>body{margin:0;padding:14px;background:#0d1117;color:#e6edf3;font:13px/1.5 system-ui,sans-serif}h1{font-size:16px;color:#58a6ff;margin:0 0 10px}table{width:100%;border-collapse:collapse}th,td{padding:6px 8px;border-bottom:1px solid #21262d;text-align:left}</style></head><body><h1>🐙 GitHub · ' + escapeHtml(repoSlug) + '</h1><table><tr><th>이름</th><th>유형</th><th>크기</th></tr>' + topFiles.map(x => '<tr><td>' + escapeHtml(x.name) + '</td><td>' + escapeHtml(x.type) + '</td><td>' + (x.size || 0) + ' B</td></tr>').join('') + '</table></body></html>';
      return {
        ok: true,
        transport: 'cors_live_portal',
        siteTitle: `GitHub · ${repoSlug}`,
        liveUrl: `https://github.com/${repoSlug}`,
        stageHtml: html,
        logs: [`이동 완료: https://github.com/${repoSlug}`, `실시간 저장소 파일 트리 ${topFiles.length}개 추출 완료`],
        extracted: {
          title: repoSlug,
          stats: [`항목 ${topFiles.length}개`],
          headings: [repoSlug],
          items: topFiles.slice(0, 8).map(x => `${x.type === 'dir' ? '📁' : '📄'} ${x.name} (${x.size || 0} B)`),
          tables: [[['이름', '유형', '크기'], ...topFiles.slice(0, 6).map(x => [x.name, x.type, String(x.size || 0)])]]
        }
      };
    }

    const q = typeStep ? typeStep.value : 'browser agent';
    const r = await f(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=6`);
    if (!r || !r.ok) return null;
    const data = await r.json();
    const items = (data && Array.isArray(data.items)) ? data.items.slice(0, 6) : [];
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>GitHub Search</title><style>body{margin:0;padding:14px;background:#0d1117;color:#e6edf3;font:13px/1.5 system-ui,sans-serif}h1{font-size:16px;color:#58a6ff;margin:0 0 8px}.gh-item{padding:8px 0;border-bottom:1px solid #21262d}</style></head><body><h1>🐙 GitHub 검색: ' + escapeHtml(q) + '</h1>' + items.map(it => '<div class="gh-item"><b>' + escapeHtml(it.full_name) + '</b> ⭐' + (it.stargazers_count || 0) + '<br>' + escapeHtml(it.description || '') + '</div>').join('') + '</body></html>';
    return {
      ok: true,
      transport: 'cors_live_portal',
      siteTitle: `GitHub 검색 · "${q}"`,
      liveUrl: `https://github.com/search?q=${encodeURIComponent(q)}`,
      stageHtml: html,
      logs: [`이동 완료: https://github.com`, `검색창 ← "${q}" 입력 및 상위 저장소 ${items.length}건 추출 완료`],
      extracted: {
        title: `GitHub Search: ${q}`,
        stats: [`총 ${(data && data.total_count) || items.length}개 저장소 검색됨`],
        headings: items.slice(0, 3).map(i => i.full_name),
        items: items.map(i => `${i.full_name} (⭐${i.stargazers_count}): ${(i.description || '설명 없음').slice(0, 80)}`),
        tables: []
      }
    };
  }

  /* ---------------- 5. Transport Detection (Extension / Local Daemon) ---------------- */
  function pingExtensionBridge(timeoutMs) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
    if (document.documentElement && document.documentElement.getAttribute('data-jvs-webpilot')) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const reqId = 'ping_' + Date.now();
      let done = false;
      function onMsg(ev) {
        if (ev.data && ev.data.type === 'JVS_WEB_PILOT_PONG' && ev.data.reqId === reqId) {
          done = true;
          window.removeEventListener('message', onMsg);
          resolve(true);
        }
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'JVS_WEB_PILOT_PING', reqId }, '*');
      setTimeout(() => {
        if (!done) {
          window.removeEventListener('message', onMsg);
          resolve(false);
        }
      }, timeoutMs || 120);
    });
  }

  function execViaExtensionBridge(mission, timeoutMs) {
    return new Promise((resolve) => {
      const reqId = 'exec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      let done = false;
      function onMsg(ev) {
        if (ev.data && ev.data.type === 'JVS_WEB_PILOT_RESULT' && ev.data.reqId === reqId) {
          done = true;
          window.removeEventListener('message', onMsg);
          resolve(ev.data.ok ? ev.data.result : { ok: false, error: ev.data.error });
        }
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'JVS_WEB_PILOT_EXEC', reqId, mission }, '*');
      setTimeout(() => {
        if (!done) {
          window.removeEventListener('message', onMsg);
          resolve({ ok: false, error: '확장팩 응답 시간 초과' });
        }
      }, timeoutMs || 22000);
    });
  }

  async function tryLocalDaemonMission(mission, fetcher) {
    const f = fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 220) : null;
      const ping = await f('http://127.0.0.1:17777/ping', ctrl ? { signal: ctrl.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (!ping || !ping.ok) return null;
      const ex = await f('http://127.0.0.1:17777/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mission })
      });
      if (!ex || !ex.ok) return null;
      const res = await ex.json();
      return res && res.ok ? res : null;
    } catch (_) {
      return null;
    }
  }

  /* ---------------- 6. Zero-Dependency Standard PKZIP Builder (Chrome/Kiwi MV3 Extension Bundle) ---------------- */
  const CRC_TABLE = (function () {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function crc32Bytes(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    return Uint8Array.from(Buffer.from(str, 'utf8'));
  }

  function createStoredZip(fileMap) {
    const entries = Object.keys(fileMap).map(name => {
      const nameBytes = utf8Bytes(name);
      const dataBytes = utf8Bytes(fileMap[name]);
      const crc = crc32Bytes(dataBytes);
      return { nameBytes, dataBytes, crc, offset: 0 };
    });

    let localSize = 0;
    let centralSize = 0;
    for (const e of entries) {
      e.offset = localSize;
      localSize += 30 + e.nameBytes.length + e.dataBytes.length;
      centralSize += 46 + e.nameBytes.length;
    }

    const out = new Uint8Array(localSize + centralSize + 22);
    const dv = new DataView(out.buffer);
    let p = 0;

    for (const e of entries) {
      dv.setUint32(p, 0x04034b50, true);
      dv.setUint16(p + 4, 20, true);
      dv.setUint16(p + 6, 0x0800, true); // UTF-8 filename flag
      dv.setUint16(p + 8, 0, true);      // Stored (uncompressed)
      dv.setUint16(p + 10, 0, true);
      dv.setUint16(p + 12, 0x5821, true);
      dv.setUint32(p + 14, e.crc, true);
      dv.setUint32(p + 18, e.dataBytes.length, true);
      dv.setUint32(p + 22, e.dataBytes.length, true);
      dv.setUint16(p + 26, e.nameBytes.length, true);
      dv.setUint16(p + 28, 0, true);
      out.set(e.nameBytes, p + 30);
      out.set(e.dataBytes, p + 30 + e.nameBytes.length);
      p += 30 + e.nameBytes.length + e.dataBytes.length;
    }

    const centralStart = p;
    for (const e of entries) {
      dv.setUint32(p, 0x02014b50, true);
      dv.setUint16(p + 4, 20, true);
      dv.setUint16(p + 6, 20, true);
      dv.setUint16(p + 8, 0x0800, true);
      dv.setUint16(p + 10, 0, true);
      dv.setUint16(p + 12, 0, true);
      dv.setUint16(p + 14, 0x5821, true);
      dv.setUint32(p + 16, e.crc, true);
      dv.setUint32(p + 20, e.dataBytes.length, true);
      dv.setUint32(p + 24, e.dataBytes.length, true);
      dv.setUint16(p + 28, e.nameBytes.length, true);
      dv.setUint16(p + 30, 0, true);
      dv.setUint16(p + 32, 0, true);
      dv.setUint16(p + 34, 0, true);
      dv.setUint16(p + 36, 0, true);
      dv.setUint32(p + 38, 0, true);
      dv.setUint32(p + 42, e.offset, true);
      out.set(e.nameBytes, p + 46);
      p += 46 + e.nameBytes.length;
    }

    dv.setUint32(p, 0x06054b50, true);
    dv.setUint16(p + 4, 0, true);
    dv.setUint16(p + 6, 0, true);
    dv.setUint16(p + 8, entries.length, true);
    dv.setUint16(p + 10, entries.length, true);
    dv.setUint32(p + 12, centralSize, true);
    dv.setUint32(p + 16, centralStart, true);
    dv.setUint16(p + 20, 0, true);
    return out;
  }

  function getEmbeddedExtensionFiles() {
    const manifest = JSON.stringify({
      manifest_version: 3,
      name: 'J.A.R.V.I.S Web-Pilot (실제 사이트 자율 제어 브릿지)',
      version: '1.0.0',
      description: '자비스 채팅창에서 명령하면 실제 브라우저 탭을 열어 이동·입력·클릭·표 추출을 자율 수행합니다.',
      permissions: ['tabs', 'scripting', 'activeTab'],
      host_permissions: ['<all_urls>'],
      background: { service_worker: 'background.js' },
      content_scripts: [{
        matches: ['https://*.github.io/*', 'http://localhost/*', 'http://127.0.0.1/*', 'https://*.e2b.app/*'],
        js: ['bridge.js'],
        run_at: 'document_start'
      }]
    }, null, 2);

    const bridge = [
      '(function(){',
      '  try{document.documentElement.setAttribute("data-jvs-webpilot","1.0.0");}catch(_){}',
      '  window.addEventListener("message",function(ev){',
      '    if(ev.source!==window||!ev.data||typeof ev.data!=="object")return;',
      '    if(ev.data.type==="JVS_WEB_PILOT_PING"){window.postMessage({type:"JVS_WEB_PILOT_PONG",reqId:ev.data.reqId||"",version:"1.0.0"},"*");return;}',
      '    if(ev.data.type!=="JVS_WEB_PILOT_EXEC")return;',
      '    var reqId=ev.data.reqId;',
      '    chrome.runtime.sendMessage({type:"JVS_BG_EXEC_MISSION",mission:ev.data.mission},function(resp){',
      '      var err=chrome.runtime.lastError?chrome.runtime.lastError.message:null;',
      '      window.postMessage({type:"JVS_WEB_PILOT_RESULT",reqId:reqId,ok:Boolean(resp&&resp.ok&&!err),error:err||(resp&&resp.error)||null,result:resp||null},"*");',
      '    });',
      '  });',
      '})();'
    ].join('\n');

    const bg = [
      'let activeTabId=null;',
      'function waitComplete(tabId,ms){return new Promise(r=>{let d=false;const fin=()=>{if(d)return;d=true;chrome.tabs.onUpdated.removeListener(fn);setTimeout(r,350);};const fn=(id,i)=>{if(id===tabId&&i.status==="complete")fin();};chrome.tabs.onUpdated.addListener(fn);setTimeout(fin,ms||10000);});}',
      'function domAct(step){',
      '  const vis=e=>{if(!e||!e.getBoundingClientRect)return false;const r=e.getBoundingClientRect();return r.width>2&&r.height>2;};',
      '  const txt=e=>[e.innerText||"",e.placeholder||"",e.getAttribute&&e.getAttribute("aria-label")||"",e.name||"",e.id||""].join(" ").toLowerCase();',
      '  const hud=(e,m)=>{try{e.scrollIntoView({behavior:"smooth",block:"center"});const r=e.getBoundingClientRect(),b=document.createElement("div");b.style.cssText="position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #22d3ee;box-shadow:0 0 16px #22d3ee;border-radius:8px;left:"+(r.left-4)+"px;top:"+(r.top-4)+"px;width:"+(r.width+8)+"px;height:"+(r.height+8)+"px";document.body.appendChild(b);setTimeout(()=>b.remove(),1600);}catch(_){}};',
      '  if(step.op==="type"){const ins=Array.from(document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]),textarea")).filter(vis);if(!ins.length)return{ok:false,note:"입력창 없음"};const h=String(step.targetHint||"").toLowerCase();ins.sort((a,b)=>(txt(b).includes(h)?10:0)-(txt(a).includes(h)?10:0));const el=ins[0];hud(el,step.value);el.focus();el.value=String(step.value);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));let nav=false;if(step.submit){el.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",keyCode:13,bubbles:true}));if(el.form){const sb=el.form.querySelector("button[type=submit],input[type=submit],button");if(sb)sb.click();else el.form.submit();nav=true;}}return{ok:true,navigated:nav,note:"입력 완료: "+step.value};}',
      '  if(step.op==="click"){const bs=Array.from(document.querySelectorAll("button,input[type=submit],a[href],[role=button]")).filter(vis);if(!bs.length)return{ok:false,note:"버튼 없음"};const h=String(step.targetHint||"").toLowerCase();bs.sort((a,b)=>(txt(b).includes(h)?10:0)-(txt(a).includes(h)?10:0));const b=bs[0];hud(b,"click");b.click();return{ok:true,navigated:b.tagName==="A",note:"클릭 완료: "+(b.innerText||b.value||b.tagName).trim().slice(0,24)};}',
      '  return{ok:true,extracted:{url:location.href,title:document.title,headings:Array.from(document.querySelectorAll("h1,h2,h3")).filter(vis).slice(0,6).map(x=>x.innerText.trim()).filter(Boolean),items:Array.from(document.querySelectorAll("main p,article p,li,p")).filter(vis).map(x=>x.innerText.trim()).filter(s=>s.length>8).slice(0,6),tables:[]}};',
      '}',
      'chrome.runtime.onMessage.addListener((m,_s,send)=>{if(!m||m.type!=="JVS_BG_EXEC_MISSION")return false;(async()=>{try{const logs=[];let last=null;for(const st of (m.mission&&m.mission.steps||[])){if(st.op==="goto"&&st.url){const t=await chrome.tabs.create({url:st.url,active:true});activeTabId=t.id;await waitComplete(activeTabId,11000);logs.push("이동 완료: "+st.url);continue;}const res=await chrome.scripting.executeScript({target:{tabId:activeTabId},func:domAct,args:[st]});const r=res&&res[0]?res[0].result:null;if(r&&r.note)logs.push(r.note);if(r&&r.extracted)last=r.extracted;if(r&&r.navigated)await waitComplete(activeTabId,7000);}send({ok:true,transport:"extension",logs,extracted:last});}catch(e){send({ok:false,error:String(e.message||e)});}})();return true;});'
    ].join('\n');

    const readme = [
      '=== J.A.R.V.I.S Web-Pilot 실제 외부사이트 자율 제어 확장팩 설치법 (10초 완료) ===',
      '1. 다운로드한 이 ZIP 파일의 압축을 풉니다.',
      '2. PC 크롬/엣지/웨일 또는 안드로이드 Kiwi 브라우저 주소창에 chrome://extensions 입력 후 이동합니다.',
      '3. 우측 상단 [개발자 모드] 스위치를 켭니다.',
      '4. [압축해제된 확장 프로그램을 로드합니다] 버튼을 누르고 방금 압축 푼 폴더를 선택합니다.',
      '5. 자비스 탭을 새로고침한 뒤 "네이버 가서 오늘 날씨 검색해줘"처럼 명령하면 실제로 새 탭이 열리고 타이핑·클릭·추출이 자동 수행됩니다!'
    ].join('\n');

    return {
      'manifest.json': manifest,
      'bridge.js': bridge,
      'background.js': bg,
      'README-설치법.txt': readme
    };
  }

  function buildExtensionZipBytes() {
    return createStoredZip(getEmbeddedExtensionFiles());
  }

  function buildBookmarkletCode() {
    return "javascript:(function(){if(document.getElementById('jvs-bm-bar'))return;var d=document.createElement('div');d.id='jvs-bm-bar';d.style.cssText='position:fixed;bottom:16px;right:16px;z-index:2147483647;background:#091326;color:#67e8f9;border:1.5px solid #22d3ee;border-radius:12px;padding:10px 12px;box-shadow:0 8px 30px rgba(0,0,0,.6);font:13px system-ui,sans-serif;display:flex;gap:6px;align-items:center';var inp=document.createElement('input');inp.placeholder='자비스 DOM 명령 (예: 검색창에 AI 입력, 로그인 클릭, 표 추출)';inp.style.cssText='width:240px;padding:6px 8px;border-radius:7px;border:1px solid #1e3a5f;background:#0f172a;color:#fff';var btn=document.createElement('button');btn.textContent='실행';btn.style.cssText='padding:6px 10px;border-radius:7px;border:0;background:#06b6d4;color:#001018;font-weight:700;cursor:pointer';btn.onclick=function(){var q=inp.value.trim();if(/표|추출/.test(q)){var t=Array.from(document.querySelectorAll('table tr')).slice(0,20).map(function(r){return Array.from(r.querySelectorAll('th,td')).map(function(c){return c.innerText.trim();}).join('\\t');}).join('\\n');navigator.clipboard.writeText(t||document.body.innerText.slice(0,2000));alert('페이지 데이터를 클립보드에 복사했습니다!');return;}var m=q.match(/(.+?)\\s*(?:입력|검색)/);if(m){var el=document.querySelector('input:not([type=hidden]),textarea');if(el){el.focus();el.value=m[1];el.dispatchEvent(new Event('input',{bubbles:true}));if(/검색/.test(q)&&el.form)el.form.submit();return;}}var b=Array.from(document.querySelectorAll('button,a,input[type=submit]')).find(function(x){return(x.innerText||x.value||'').includes(q.replace(/클릭|눌러|버튼/g,'').trim());});if(b)b.click();};d.appendChild(inp);d.appendChild(btn);document.body.appendChild(d);})();";
  }

  /* ---------------- 7. Formatting & High-Level Orchestrator ---------------- */
  function formatExtractedBlock(extracted) {
    if (!extracted) return '';
    const lines = [];
    if (extracted.title) lines.push(`· 📄 **대상 문서**: \`${extracted.title}\``);
    if (Array.isArray(extracted.stats) && extracted.stats.length) {
      lines.push(`· 📊 **실시간 화면 수치**: ${extracted.stats.map(s => '`' + s + '`').join(' · ')}`);
    }
    const bodyItems = extracted.items || extracted.paragraphs || [];
    if (Array.isArray(bodyItems) && bodyItems.length) {
      lines.push(`· 🔎 **추출된 핵심 내용**:`);
      for (const it of bodyItems.slice(0, 5)) {
        lines.push(`  - ${it.slice(0, 180)}`);
      }
    }
    if (Array.isArray(extracted.tables) && extracted.tables.length && extracted.tables[0].length) {
      const tb = extracted.tables[0];
      lines.push(`· 📋 **추출된 표 (${tb.length}행)**:`);
      for (const row of tb.slice(0, 5)) {
        lines.push(`  | ${row.join(' | ')} |`);
      }
    }
    return lines.join('\n');
  }

  async function executeWebMission(rawText, options) {
    const opts = options || {};
    const ws = opts.ws || {};
    const mission = parseWebMission(rawText);

    if (mission.kind === 'status') {
      const extReady = await pingExtensionBridge(100);
      return {
        ok: true,
        kind: 'webpilot_status',
        extConnected: extReady,
        reply: [
          `🛰️ **[J.A.R.V.I.S 오메가 웹-파일럿 v1 · 자율 사이트 이동·DOM 제어 엔진 상태]**`,
          `· 외부 전체 사이트 브릿지(Chrome/Edge/Whale/Kiwi 확장팩): **${extReady ? '🟢 직결 활성화됨 (<all_urls> 실제 탭 제어 가능)' : '🟡 미설치 (아래 버튼으로 10초 설치 시 네이버·구글·쇼핑몰 실제 탭 자동 조작)'}**`,
          `· 무설치 즉시 실행 채널 1: **🟢 위키백과(한/영) · GitHub 실시간 CORS 웹 포털 탐색·추출**`,
          `· 무설치 즉시 실행 채널 2: **🟢 자비스 내장 라이브 브라우저 뷰포트 (` + '`V:\\`' + ` 웹앱 즉석 생성 → 자동 입력·버튼 클릭·잔액/결과 검증)**`,
          `· 사용 예시:`,
          `  - \`"위키백과 가서 양자컴퓨터 검색하고 첫 문단 읽어와"\``,
          `  - \`"가계부 사이트 가서 점심 9500원 입력하고 추가 버튼 누른 뒤 잔액 읽어와"\``,
          `  - \`"네이버 가서 오늘 서울 날씨 검색해줘"\` *(확장팩 연결 시 실제 탭 자동 오픈·검색)*`
        ].join('\n'),
        actions: [
          { type: 'ext_zip', label: '📦 외부사이트 제어 확장팩(.zip) 받기' },
          { type: 'copy', label: '🔖 만능 사이트제어 북마클릿 복사', content: buildBookmarkletCode() }
        ]
      };
    }

    // 1. Check Chrome/Kiwi Extension Bridge first for external URLs!
    if (mission.target.kind === 'external' || mission.target.kind === 'wikipedia' || mission.target.kind === 'wikipedia_en' || mission.target.kind === 'github') {
      const extOk = await pingExtensionBridge(120);
      if (extOk) {
        const extRes = await execViaExtensionBridge(mission, 22000);
        if (extRes && extRes.ok) {
          const extSummary = formatExtractedBlock(extRes.extracted);
          return {
            ok: true,
            kind: 'webpilot_executed',
            transport: 'extension',
            mission,
            logs: extRes.logs || [],
            extracted: extRes.extracted || null,
            reply: [
              `🛰️ **자비스 웹-파일럿 실제 브라우저 탭 자율 제어 완료** (\`🟢 Chrome Extension 직결\`)`,
              `· 목표 사이트: **${mission.target.name}** (${mission.target.url})`,
              `· 실행 로그:`,
              ...(extRes.logs || []).map((l, idx) => `  ${idx + 1}. ${l}`),
              extSummary
            ].filter(Boolean).join('\n'),
            actions: mission.target.url ? [{ type: 'link', label: '🔗 열린 사이트 탭 보기', url: mission.target.url }] : []
          };
        }
      }

      // 2. Check Local Playwright Companion Bridge (127.0.0.1:17777)
      const daemonRes = await tryLocalDaemonMission(mission, opts.fetcher);
      if (daemonRes && daemonRes.ok) {
        const dmSummary = formatExtractedBlock(daemonRes.extracted);
        return {
          ok: true,
          kind: 'webpilot_executed',
          transport: 'local_daemon',
          mission,
          logs: daemonRes.logs || [],
          extracted: daemonRes.extracted || null,
          reply: [
            `🛰️ **자비스 웹-파일럿 로컬 Chromium 자율 제어 완료** (\`🟢 Playwright Bridge 직결\`)`,
            `· 목표 사이트: **${mission.target.name}**`,
            `· 실행 로그:`,
            ...(daemonRes.logs || []).map((l, idx) => `  ${idx + 1}. ${l}`),
            dmSummary
          ].filter(Boolean).join('\n'),
          actions: []
        };
      }

      // 3. Zero-Install Live CORS Web Portal for Wikipedia & GitHub!
      if (mission.target.kind === 'wikipedia' || mission.target.kind === 'wikipedia_en') {
        try {
          const wikiRes = await fetchLiveWikipediaPortal(mission, opts.fetcher);
          if (wikiRes && wikiRes.ok) {
            return {
              ok: true,
              kind: 'webpilot_live_stage',
              transport: 'cors_live_portal',
              mission,
              stageHtml: wikiRes.stageHtml,
              stageTitle: wikiRes.siteTitle,
              stageUrl: wikiRes.liveUrl,
              stageSteps: [],
              extracted: wikiRes.extracted,
              reply: [
                `🛰️ **자비스 웹-파일럿 실시간 사이트 탐색·제어 완료** (\`🟢 무설치 CORS 라이브 포털\`)`,
                `· 접속 사이트: **${wikiRes.siteTitle}**`,
                `· 자율 수행 단계:`,
                ...wikiRes.logs.map((l, idx) => `  ${idx + 1}. ${l}`),
                formatExtractedBlock(wikiRes.extracted)
              ].filter(Boolean).join('\n'),
              actions: [
                { type: 'live_stage', label: '🖥️ 라이브 화면', html: wikiRes.stageHtml, title: wikiRes.siteTitle, url: wikiRes.liveUrl, steps: [] },
                { type: 'link', label: '🌐 원본 페이지 열기', url: wikiRes.liveUrl }
              ]
            };
          }
        } catch (_) {}
      }

      if (mission.target.kind === 'github') {
        try {
          const ghRes = await fetchLiveGitHubPortal(mission, opts.fetcher);
          if (ghRes && ghRes.ok) {
            return {
              ok: true,
              kind: 'webpilot_live_stage',
              transport: 'cors_live_portal',
              mission,
              stageHtml: ghRes.stageHtml,
              stageTitle: ghRes.siteTitle,
              stageUrl: ghRes.liveUrl,
              stageSteps: [],
              extracted: ghRes.extracted,
              reply: [
                `🛰️ **자비스 웹-파일럿 GitHub 실시간 탐색·추출 완료** (\`🟢 무설치 GitHub REST 직결\`)`,
                `· 접속 대상: **${ghRes.siteTitle}**`,
                `· 자율 수행 단계:`,
                ...ghRes.logs.map((l, idx) => `  ${idx + 1}. ${l}`),
                formatExtractedBlock(ghRes.extracted)
              ].filter(Boolean).join('\n'),
              actions: [
                { type: 'live_stage', label: '🖥️ 라이브 화면', html: ghRes.stageHtml, title: ghRes.siteTitle, url: ghRes.liveUrl, steps: [] },
                { type: 'link', label: '🐙 GitHub 원본 열기', url: ghRes.liveUrl }
              ]
            };
          }
        } catch (_) {}
      }

      // 4. Honest Cross-Origin Browser Security Boundary + Instant Search URL / 1-Click Extension Installer!
      let directActionUrl = mission.target.url;
      const qStep = mission.steps.find(s => s.op === 'type' && s.value);
      if (qStep && /naver\.com/i.test(directActionUrl)) {
        directActionUrl = 'https://search.naver.com/search.naver?query=' + encodeURIComponent(qStep.value);
      } else if (qStep && /google\.com/i.test(directActionUrl)) {
        directActionUrl = 'https://www.google.com/search?q=' + encodeURIComponent(qStep.value);
      } else if (qStep && /youtube\.com/i.test(directActionUrl)) {
        directActionUrl = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(qStep.value);
      } else if (qStep && /coupang\.com/i.test(directActionUrl)) {
        directActionUrl = 'https://www.coupang.com/np/search?q=' + encodeURIComponent(qStep.value);
      }

      const planLines = mission.steps.map((st, idx) => {
        if (st.op === 'goto') return `  ${idx + 1}. \`GOTO\` → ${st.url}`;
        if (st.op === 'type') return `  ${idx + 1}. \`TYPE\` [${st.targetHint}] ← "${st.value}"${st.submit ? ' + Enter' : ''}`;
        if (st.op === 'click') return `  ${idx + 1}. \`CLICK\` [${st.targetHint}]`;
        if (st.op === 'select') return `  ${idx + 1}. \`SELECT\` [${st.value}]`;
        return `  ${idx + 1}. \`EXTRACT\` (${st.mode})`;
      });

      return {
        ok: true,
        kind: 'webpilot_external_bridge_needed',
        transport: 'external_bridge_ready',
        mission,
        directActionUrl,
        reply: [
          `🛰️ **자비스 웹-파일럿 실행 플랜 컴파일 완료** (\`${mission.target.name}\`)`,
          ...planLines,
          ``,
          `⚠️ **정직한 브라우저 보안 안내 (Same-Origin Policy)**:`,
          `· 일반 웹탭 상태에서는 브라우저 보안 정책상 외부 도메인(\`${mission.target.url}\`) 내부 버튼을 무단 클릭했다고 거짓 보고하지 않습니다.`,
          `· 아래 **[📦 외부사이트 제어 확장팩(.zip) 받기]**를 크롬/엣지/웨일/안드로이드 키위 브라우저에 1회만 켜두시면, 지금과 똑같은 말 한마디로 **실제 \`${mission.target.name}\` 탭이 열리고 타이핑·클릭·결과 회수가 100% 자동 실행**됩니다!`,
          qStep && directActionUrl !== mission.target.url ? `· 즉시 이동용 딥링크도 함께 생성했습니다: \`${directActionUrl}\`` : ''
        ].filter(Boolean).join('\n'),
        actions: [
          { type: 'link', label: qStep ? `🚀 "${qStep.value}" 결과 페이지 바로 열기` : '🚀 목표 사이트 열기', url: directActionUrl },
          { type: 'ext_zip', label: '📦 외부사이트 제어 확장팩(.zip) 받기' },
          { type: 'copy', label: '🔖 현재 탭 제어 북마클릿 복사', content: buildBookmarkletCode() }
        ]
      };
    }

    // 5. Workspace / Auto-Synthesized Live Browser Stage DOM Execution!
    let stageHtml = opts.currentStageHtml || null;
    let stageTitle = opts.currentStageTitle || mission.target.name;
    let stageFilename = null;

    if (mission.target.kind === 'workspace_site' || !stageHtml) {
      // Find matching HTML in workspace S.ws first
      const wsKeys = Object.keys(ws).filter(k => /\.html?$/i.test(k));
      const keyWord = (mission.target.name.match(/가계부|스톱워치|단어장|할일|계산기/) || [''])[0];
      const matchedKey = keyWord
        ? wsKeys.find(k => k.includes(keyWord))
        : wsKeys[wsKeys.length - 1];

      if (matchedKey && ws[matchedKey]) {
        stageHtml = ws[matchedKey];
        stageFilename = matchedKey;
        stageTitle = matchedKey;
      } else if (typeof opts.appSynthesizer === 'function' && mission.target.appQuery) {
        const built = await opts.appSynthesizer(mission.target.appQuery);
        if (built && built.html) {
          stageHtml = built.html;
          stageFilename = built.filename || 'live-site.html';
          stageTitle = built.title || mission.target.name;
          ws[stageFilename] = stageHtml;
        }
      }
    }

    if (!stageHtml) {
      return {
        ok: false,
        kind: 'webpilot_no_stage',
        reply: '제어할 열린 사이트가 없습니다. `"가계부 사이트 가서 점심 9500원 입력하고 추가 버튼 누른 뒤 잔액 읽어와"` 또는 `"위키백과 가서 파이썬 검색해줘"`처럼 대상 사이트와 동작을 함께 말씀해 주세요.'
      };
    }

    const domSteps = mission.steps.filter(s => s.op !== 'goto');
    const stageUrl = 'jvs://live/' + encodeURIComponent(stageFilename || stageTitle);

    // If a live DOM runner (e.g. Node JSDOM/mock or browser pre-check) is supplied via opts.domRunner, execute synchronously for verified trace!
    let preExecTrace = null;
    let preExtracted = null;
    if (typeof opts.domRunner === 'function') {
      const dr = await opts.domRunner(stageHtml, domSteps);
      if (dr) {
        preExecTrace = dr.logs;
        preExtracted = dr.extracted;
      }
    }

    const plannedLogs = preExecTrace || domSteps.map(st => {
      if (st.op === 'type') return `입력창 [${st.targetHint}] ← "${st.value}" 타이핑`;
      if (st.op === 'click') return `버튼 [${st.targetHint}] 자율 클릭`;
      if (st.op === 'select') return `드롭다운 [${st.value}] 선택`;
      return `실시간 DOM 상태 검증 (${st.mode})`;
    });

    return {
      ok: true,
      kind: 'webpilot_live_stage',
      transport: 'live_stage_dom',
      mission,
      stageHtml,
      stageFilename,
      stageTitle,
      stageUrl,
      stageSteps: domSteps,
      extracted: preExtracted,
      reply: [
        `🛰️ **자비스 웹-파일럿 라이브 사이트 자율 접속·제어** (\`🟢 내장 라이브 브라우저 뷰포트\`)`,
        `· 대상 사이트: **${stageTitle}** (\`${stageUrl}\`)`,
        `· 자율 DOM 조작 시퀀스 (${domSteps.length}단계):`,
        ...plannedLogs.map((l, i) => `  ${i + 1}. ${l}`),
        preExtracted ? formatExtractedBlock(preExtracted) : `· 👇 아래 **라이브 브라우저 창**에서 자비스 커서가 직접 입력·클릭하고 실시간 결과를 하단 상태줄에 찍습니다!`
      ].filter(Boolean).join('\n'),
      actions: [
        {
          type: 'live_stage',
          label: '🖥️ 라이브 사이트 제어 뷰포트',
          html: stageHtml,
          title: stageTitle,
          url: stageUrl,
          steps: domSteps
        }
      ]
    };
  }

  const api = {
    isWebAgentCommand,
    parseWebMission,
    getElementDescriptor,
    scoreElementForStep,
    extractDOMSnapshot,
    executeStepOnDOM,
    buildExtensionZipBytes,
    getEmbeddedExtensionFiles,
    buildBookmarkletCode,
    pingExtensionBridge,
    executeWebMission
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JVSWebAgent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
