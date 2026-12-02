/*
 * J.A.R.V.I.S Autonomous Web-Pilot v2 (v20.53 — Zero-Install Direct Link Edition)
 * Works 100% on the existing GitHub Pages link in normal Mobile Chrome / Safari / PC (No Kiwi, No Extension Required!)
 *
 * Execution Architecture (Zero eval / Zero new Function):
 *   1. Built-In Zero-Install Multi-Relay Browser Engine (`fetchExternalPageZeroInstall`):
 *      - Waterfall: Direct CORS -> AllOrigins Raw Relay -> CodeTabs Relay -> Jina Reader SPA Engine.
 *      - Parses live external HTML/Markdown safely, resolves forms & links, executes multi-hop `GOTO -> SEARCH/TYPE -> CLICK LINK -> EXTRACT`,
 *        and mounts an interactive browsable viewport right inside J.A.R.V.I.S chat!
 *   2. Live CORS Portals (`Wikipedia ko/en` MediaWiki API & `GitHub REST API`) for ultra-fast structured browsing.
 *   3. In-Chat Live DOM Viewport (`V:\` Workspace & Auto-Synthesized HTML5 Web Apps) with animated cursor & real DOM events.
 *   4. Optional Chrome MV3 Extension / Local Bridge auto-upgrade if present (never required for public web browsing!).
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
    { re: /네이버|naver/i, name: '네이버 (NAVER)', url: 'https://www.naver.com', kind: 'naver' },
    { re: /구글|google/i, name: 'Google 검색', url: 'https://www.google.com', kind: 'google' },
    { re: /덕덕고|duckduckgo/i, name: 'DuckDuckGo', url: 'https://html.duckduckgo.com/html/', kind: 'ddg' },
    { re: /유튜브|youtube/i, name: 'YouTube', url: 'https://www.youtube.com', kind: 'youtube' },
    { re: /쿠팡|coupang/i, name: '쿠팡 (Coupang)', url: 'https://www.coupang.com', kind: 'coupang' },
    { re: /다음|daum/i, name: 'Daum', url: 'https://www.daum.net', kind: 'daum' },
    { re: /해커\s*뉴스|hacker\s*news|news\.ycombinator/i, name: 'Hacker News', url: 'https://news.ycombinator.com', kind: 'external' },
    { re: /백준|acmicpc/i, name: '백준 온라인 저지', url: 'https://www.acmicpc.net', kind: 'baekjoon' }
  ];

  /* ---------------- 1. Intent & Guard Detection ---------------- */
  function isWebAgentCommand(rawText) {
    const t = String(rawText || '').trim();
    if (!t) return false;

    if (/^(?:자비스\s*)?(?:웹\s*(?:에이전트|파일럿)|사이트\s*제어(?:\s*기|\s*엔진)?|브라우저\s*(?:에이전트|제어))(?:\s*(?:상태|보고|방법|안내|현황))?[?!.\s]*$/i.test(t)) {
      return true;
    }

    if (/\|\s*\[\s*\{/.test(t)) return false;
    if (/(?:함수|알고리즘|클래스|쿼리|정규식|모듈|솔루션)를?\s*(?:짜|작성|구현|만들|생성|설계)/.test(t)) return false;
    if (/^(?:파이썬|자바스크립트|타입스크립트|c\+\+|js|python)(?:으로|로)\s+/i.test(t) && !/https?:\/\/|사이트|위키|네이버|구글|탭/.test(t)) return false;
    if (/(?:커밋|푸시|\bpush\b|\bcommit\b|토큰\s*등록|\bghp_|지메일|gmail|메일\s*보내)/i.test(t)) return false;
    if (t.length < 70 && /(?:와이파이|블루투스|손전등|볼륨|밝기|진동|배터리|알람|전화\s*걸)/.test(t)) return false;

    const hasActionVerb = /(?:가서|접속해|들어가서|들어가|이동해서|방문해서|열어서|열고|띄워서|클릭|눌러|누르|누른|입력해|입력하고|입력한|타이핑|채워|검색해|검색하고|검색한|찾아봐|읽어와|읽어줘|긁어와|추출해|뽑아와|가져와|요약해|조작해|제어해)/.test(t);
    if (!hasActionVerb) return false;

    if (/https?:\/\/[^\s"'<>]+/i.test(t)) return true;

    if (KNOWN_EXTERNAL_SITES.some(s => s.re.test(t)) && /(?:가서|접속|들어가|열어|이동|검색|클릭|입력|눌러|누르|누른|읽어|긁어|뽑아|추출|제어|찾아)/.test(t)) {
      return true;
    }

    if (/(?:사이트|웹\s*페이지|홈페이지|현재\s*(?:탭|페이지|창|화면)|열려\s*있는\s*(?:앱|사이트|창)|방금\s*(?:만든|띄운|연)\s*(?:앱|사이트|웹앱|창)|(?:가계부|스톱워치|뽀모도로|타이머|단어장|암기장|계산기|할일|투두|메모장)\s*(?:사이트|앱|웹앱|화면|창))/.test(t)) {
      const isPureCreateOnly = /(?:만들어|짜|개발|생성)\s*(?:줘|보셈|주라|주세요|봐)?[.?!]*$/.test(t) && !/(?:가서|열어서|입력|클릭|눌러|누르|누른|검색|읽어와|긁어와|뽑아와)/.test(t);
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
    const isStatusOnly = /^(?:자비스\s*)?(?:웹\s*(?:에이전트|파일럿)|사이트\s*제어(?:\s*기|\s*엔진)?|브라우저\s*(?:에이전트|제어))(?:\s*(?:상태|보고|방법|안내|현황))?[?!.\s]*$/i.test(raw);
    if (isStatusOnly) return { kind: 'status', raw, steps: [] };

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
      const probM = raw.match(/백준\s*(\d{4,6})\s*번/);
      if (probM) {
        target = { kind: 'baekjoon', name: `백준 ${probM[1]}번`, url: `https://www.acmicpc.net/problem/${probM[1]}`, appQuery: null };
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
        } else if (/방금\s*(?:만든|띄운|연)|열려\s*있는|현재\s*(?:앱|사이트|페이지|화면|창)/.test(raw)) {
          target = { kind: 'current_stage', name: '현재 열린 라이브 사이트', url: 'jvs://stage/current', appQuery: null };
        }
      }
    }

    const steps = [];
    if (target.url && target.kind !== 'current_stage') {
      steps.push({ op: 'goto', url: target.url, targetName: target.name });
    }

    let actionBody = raw;
    const navCut = actionBody.match(/(?:https?:\/\/\S+|백준\s*\d{4,6}\s*번(?:\s*사이트|\s*페이지)?|(?:위키백과|위키피디아|wikipedia|깃허브|github|네이버|naver|구글|google|덕덕고|유튜브|youtube|쿠팡|다음|해커\s*뉴스|백준)(?:\s*(?:사이트|웹\s*사이트|페이지|홈페이지|창|앱))?|(?:방금\s*(?:만든|띄운|연)\s*)?(?:가계부|스톱워치|뽀모도로|타이머|단어장|계산기|할\s*일|투두)?\s*(?:사이트|웹\s*앱|앱|페이지|탭|화면|창))(?:을|를|에|에서|으로|로)?\s*(?:만들어서\s*(?:거기\s*)?)?(?:가서|접속해서|들어가서|이동해서|열어서|열고|띄워서|방문해서|켜서)?\s*/i);
    if (navCut) {
      actionBody = actionBody.slice(navCut.index + navCut[0].length).trim();
    }

    const clauses = actionBody
      .replace(/\s*(?:→|->|=>)\s*/g, ' \x02 ')
      .replace(/(입력하|타이핑하|채우|바꾸|선택하|검색하|클릭하|누르|들어가)(?:고(?:\s*나서)?)\s*/g, '$1 \x02 ')
      .replace(/(입력한|타이핑한|채운|바꾼|선택한|검색한|클릭한|누른|들어간)\s*(?:뒤|다음|후)\s*/g, '$1 \x02 ')
      .replace(/(눌러서|들어가서|쳐서|치고)\s+/g, '$1 \x02 ')
      .replace(/\s+(?:그리고|그\s*다음|이어서)\s+/g, ' \x02 ')
      .split('\x02')
      .map(s => s.trim())
      .filter(Boolean);

    for (const cl of clauses) {
      const selM = cl.match(/(수입|지출)(?:으로|로)\s*(?:바꾸|바꾼|선택|변경)/);
      if (selM) {
        steps.push({ op: 'select', targetHint: '구분 종류 kind', value: selM[1] });
        continue;
      }

      const srchM = cl.match(/^(?:검색창에(?:다가)?\s*)?(.+?)\s*(?:을|를)?\s*(?:검색|찾아|조회)(?:하|한|해|해서|하고)?/);
      if (srchM && !/결과|목록|본문/.test(srchM[1])) {
        const q = cleanQuotes(srchM[1].replace(/^(?:검색어(?:로)?)\s*/, ''));
        if (q) {
          steps.push({ op: 'type', targetHint: '검색 search query q', value: q, submit: true });
          continue;
        }
      }

      const ledgerM = cl.match(/^([가-힣A-Za-z0-9_]+(?:\s+[가-힣A-Za-z]+)?)\s+(-?\d[\d,]*)\s*원?\s*(?:을|를)?\s*(?:입력|넣|기입|채우|적)/);
      if (ledgerM) {
        const itemLabel = cleanQuotes(ledgerM[1]);
        const amtNum = ledgerM[2].replace(/,/g, '');
        steps.push({ op: 'type', targetHint: '항목 이름 제목 메모 내용', value: itemLabel, submit: false });
        steps.push({ op: 'type', targetHint: '금액 원 가격 숫자 비용', value: amtNum, submit: false });
        continue;
      }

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

      // Ordinal link navigation ("첫 번째 링크 들어가서", "1번째 결과 클릭", "두 번째 문서 눌러")
      const ordM = cl.match(/(첫\s*번째|두\s*번째|세\s*번째|1\s*번째|2\s*번째|3\s*번째|1\s*위|맨\s*위)\s*(?:검색\s*)?(?:결과|링크|사이트|글|문서|항목)?(?:을|를|에)?\s*(?:클릭|눌러|누른|누르|들어가|열어)/);
      if (ordM) {
        const ordTxt = ordM[1].replace(/\s+/g, '');
        const rank = /두번째|2번째/.test(ordTxt) ? 2 : (/세번째|3번째/.test(ordTxt) ? 3 : 1);
        steps.push({ op: 'click_rank', rank, targetHint: `${rank}번째 링크` });
        continue;
      }

      const clickM = cl.match(/^(.+?)\s*(?:버튼|링크|탭|메뉴|아이콘|글|문서)?(?:을|를|에)?\s*(?:클릭한?|눌러서?|누른|누르|들어가서?|터치|실행해)/);
      if (clickM) {
        const btnHint = cleanQuotes(clickM[1].replace(/(?:버튼|링크|메뉴)$/, '').trim());
        if (btnHint) {
          steps.push({ op: 'click', targetHint: btnHint });
          continue;
        }
      }

      if (/(?:읽어|긁어|추출|뽑아|가져와|알려줘|보여줘|확인해|요약)/.test(cl)) {
        const mode = /표|테이블|csv/i.test(cl)
          ? 'table'
          : (/목록|리스트|링크|레포|인기글/.test(cl) ? 'links' : (/잔액|합계|총액|지출|수입|결과|값|시간/.test(cl) ? 'stats' : 'summary'));
        steps.push({ op: 'extract', targetHint: cl, mode });
      }
    }

    if (!steps.some(s => s.op === 'extract')) {
      const autoMode = /표|테이블/.test(raw) ? 'table' : (/잔액|합계|총액|수입|지출/.test(raw) ? 'stats' : 'summary');
      steps.push({ op: 'extract', targetHint: '핵심 결과', mode: autoMode });
    }

    return { kind: 'mission', raw, target, steps };
  }

  /* ---------------- 3. Pure DOM Inspector & Actuator (Live Stage Apps) ---------------- */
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
      return { ok: true, el: sel, note: `드롭다운 [${(opt.text || opt.textContent || opt.value).trim()}] 선택` };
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

    if (step.op === 'click' || step.op === 'click_rank') {
      const btns = Array.from(doc.querySelectorAll('button, input[type="submit"], input[type="button"], a[href], [role="button"], [onclick]'));
      if (!btns.length) return { ok: false, note: '클릭할 버튼/링크를 찾지 못했습니다.' };
      let btn = btns[0];
      if (step.op === 'click_rank') {
        const linksOnly = btns.filter(b => b.tagName === 'A');
        btn = linksOnly[Math.max(0, (step.rank || 1) - 1)] || btns[0];
      } else {
        btns.sort((a, b) => scoreElementForStep(doc, b, step, 'click') - scoreElementForStep(doc, a, step, 'click'));
        btn = btns[0];
      }
      const label = String(btn.innerText || btn.textContent || btn.value || btn.id || '버튼').replace(/\s+/g, ' ').trim().slice(0, 28);
      if (btn.click) btn.click();
      return { ok: true, el: btn, note: `요소 [${label}] 클릭 완료` };
    }

    if (step.op === 'extract') {
      const snap = extractDOMSnapshot(doc);
      return { ok: true, el: null, note: '실시간 DOM 결과 수집 완료', extracted: snap };
    }

    return { ok: true, el: null, note: step.op };
  }

  /* ---------------- 4. ZERO-INSTALL BUILT-IN MULTI-RELAY BROWSER ENGINE ---------------- */
  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function decodeHtmlEntities(str) {
    return String(str || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  }

  function resolveHref(href, baseUrl) {
    const h = String(href || '').trim();
    if (!h || h.startsWith('javascript:') || h.startsWith('#') || h.startsWith('mailto:')) return null;
    try {
      // Unwrap DuckDuckGo redirect links (?uddg=...)
      if (h.includes('uddg=')) {
        const um = h.match(/[?&]uddg=([^&]+)/);
        if (um) return decodeURIComponent(um[1]);
      }
      return new URL(h, baseUrl).href;
    } catch (_) {
      return h.startsWith('http') ? h : null;
    }
  }

  function buildSearchUrlForSite(target, query) {
    const q = encodeURIComponent(query);
    if (target.kind === 'naver' || /naver\.com/i.test(target.url || '')) {
      return `https://search.naver.com/search.naver?query=${q}`;
    }
    if (target.kind === 'google' || /google\.com/i.test(target.url || '')) {
      return `https://html.duckduckgo.com/html/?q=${q}`;
    }
    if (target.kind === 'ddg') {
      return `https://html.duckduckgo.com/html/?q=${q}`;
    }
    if (target.kind === 'daum' || /daum\.net/i.test(target.url || '')) {
      return `https://search.daum.net/search?w=tot&q=${q}`;
    }
    if (target.kind === 'youtube' || /youtube\.com/i.test(target.url || '')) {
      return `https://www.youtube.com/results?search_query=${q}`;
    }
    if (target.kind === 'coupang' || /coupang\.com/i.test(target.url || '')) {
      return `https://www.coupang.com/np/search?q=${q}`;
    }
    if (target.kind === 'baekjoon' || /acmicpc\.net/i.test(target.url || '')) {
      if (/^\d{4,6}$/.test(query.trim())) return `https://www.acmicpc.net/problem/${query.trim()}`;
      return `https://www.acmicpc.net/search#q=${q}`;
    }
    return null;
  }

  async function fetchWithTimeout(f, url, timeoutMs, headers) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 4500) : null;
    try {
      const opts = {};
      if (ctrl) opts.signal = ctrl.signal;
      if (headers) opts.headers = headers;
      const res = await f(url, opts);
      if (timer) clearTimeout(timer);
      if (!res || !res.ok) return null;
      const text = await res.text();
      if (!text || text.length < 24) return null;
      return text;
    } catch (_) {
      if (timer) clearTimeout(timer);
      return null;
    }
  }

  /* 4-Stage Zero-Install CORS Fetch Waterfall (Works directly on GitHub Pages in Mobile Chrome/Safari!) */
  async function fetchExternalPageZeroInstall(targetUrl, options) {
    const opts = options || {};
    const f = opts.fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;

    const attempts = [
      { name: 'Direct CORS', buildUrl: u => u, timeout: 2200, isMarkdown: false },
      { name: 'AllOrigins Relay', buildUrl: u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`, timeout: 5500, isMarkdown: false },
      { name: 'CodeTabs Relay', buildUrl: u => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`, timeout: 5500, isMarkdown: false },
      { name: 'Jina Reader Engine', buildUrl: u => `https://r.jina.ai/${u}`, timeout: 6500, isMarkdown: true }
    ];

    for (const strat of attempts) {
      const relayUrl = strat.buildUrl(targetUrl);
      const rawText = await fetchWithTimeout(f, relayUrl, strat.timeout, strat.isMarkdown ? { Accept: 'text/plain' } : undefined);
      if (rawText && rawText.trim().length >= 30) {
        return {
          ok: true,
          url: targetUrl,
          relay: strat.name,
          isMarkdown: strat.isMarkdown || (!/<html|<body|<div|<p|<h1/i.test(rawText) && /Title:|Markdown Content:/i.test(rawText)),
          body: rawText
        };
      }
    }
    return null;
  }

  /* Universal HTML & Reader-Markdown Parser (Works identically in Browser DOMParser AND Node!) */
  function parseExternalPageContent(fetched, baseUrl) {
    const raw = String(fetched.body || '');
    if (fetched.isMarkdown) {
      const titleM = raw.match(/^Title:\s*(.+)$/m);
      const title = titleM ? titleM[1].trim() : baseUrl;
      const links = [];
      const linkRe = /\[([^\]]{2,90})\]\((https?:\/\/[^\s)]+)\)/g;
      let lm;
      while ((lm = linkRe.exec(raw)) !== null && links.length < 18) {
        const txt = lm[1].replace(/\s+/g, ' ').trim();
        if (txt && !txt.startsWith('![')) links.push({ text: txt, href: lm[2] });
      }
      const lines = raw
        .replace(/^Title:.*$/m, '')
        .replace(/^URL Source:.*$/m, '')
        .replace(/^Markdown Content:\s*/m, '')
        .split(/\r?\n/)
        .map(l => l.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#>*_`]+/g, '').trim())
        .filter(l => l.length >= 12 && !/^(?:http|!\[\[|===|---)/.test(l));
      return {
        title,
        url: baseUrl,
        relay: fetched.relay,
        stats: [],
        headings: lines.slice(0, 3),
        items: lines.slice(0, 8),
        links,
        tables: [],
        forms: []
      };
    }

    // Use browser DOMParser when available (100% inert — scripts inside DOMParser NEVER execute!)
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      doc.querySelectorAll('script, style, noscript, svg, iframe').forEach(n => n.remove());
      const title = String(doc.title || '').replace(/\s+/g, ' ').trim() || baseUrl;

      // Site-specific high-signal selectors + universal metric scanner (℃, °C, 원, 달러, %)
      const stats = [];
      doc.querySelectorAll('.temperature_text, .weather_main, .temp, .spt_con strong, #problem-info td, strong, em, span, div').forEach(el => {
        if (stats.length >= 5) return;
        const s = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (s && s.length <= 42 && /(?:-?\d+(?:\.\d+)?\s*(?:℃|°C|도|%|원|달러|USD|KRW))/.test(s) && !stats.includes(s)) stats.push(s);
      });

      const headings = Array.from(doc.querySelectorAll('h1, h2, h3, .total_tit, .news_tit, .result__a, .titleline > a'))
        .map(el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(s => s.length >= 2)
        .slice(0, 8);

      const items = [];
      const itemSelectors = '#problem_description p, #problem_input p, #problem_output p, .api_txt_lines, .dsc_txt, .result__snippet, article p, main p, #mw-content-text p, p, li';
      for (const el of Array.from(doc.querySelectorAll(itemSelectors))) {
        const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length >= 12 && !items.includes(txt)) {
          items.push(txt);
          if (items.length >= 8) break;
        }
      }

      const links = [];
      const seenHref = new Set();
      for (const a of Array.from(doc.querySelectorAll('.result__a, .total_tit, .news_tit, .titleline > a, main a[href], article a[href], a[href]'))) {
        const abs = resolveHref(a.getAttribute('href'), baseUrl);
        const txt = (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim();
        if (abs && txt.length >= 2 && !seenHref.has(abs)) {
          seenHref.add(abs);
          links.push({ text: txt.slice(0, 90), href: abs });
          if (links.length >= 16) break;
        }
      }

      const tables = Array.from(doc.querySelectorAll('table')).slice(0, 2).map(tb =>
        Array.from(tb.querySelectorAll('tr')).slice(0, 8).map(tr =>
          Array.from(tr.querySelectorAll('th, td')).map(c => (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim())
        ).filter(r => r.some(Boolean))
      ).filter(r => r.length > 0);

      const forms = Array.from(doc.querySelectorAll('form')).slice(0, 4).map(fm => {
        const action = resolveHref(fm.getAttribute('action') || baseUrl, baseUrl) || baseUrl;
        const method = String(fm.getAttribute('method') || 'GET').toUpperCase();
        const inputs = Array.from(fm.querySelectorAll('input[name], textarea[name]')).map(inp => ({
          name: inp.getAttribute('name'),
          type: String(inp.getAttribute('type') || 'text').toLowerCase(),
          value: inp.getAttribute('value') || '',
          placeholder: inp.getAttribute('placeholder') || ''
        }));
        return { action, method, inputs };
      });

      return { title, url: baseUrl, relay: fetched.relay, stats, headings, items, links, tables, forms };
    }

    // Pure Regex/Tag Fallback for Node.js Unit Tests (when DOMParser is absent)
    const cleaned = raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
    const strip = h => decodeHtmlEntities(String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

    const title = strip(((cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]) || baseUrl);
    const headings = [];
    const hRe = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
    let hm;
    while ((hm = hRe.exec(cleaned)) !== null && headings.length < 6) {
      const t = strip(hm[1]);
      if (t.length >= 2) headings.push(t);
    }

    const links = [];
    const seenHref = new Set();
    const aRe = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let am;
    while ((am = aRe.exec(cleaned)) !== null && links.length < 16) {
      const abs = resolveHref(decodeHtmlEntities(am[1]), baseUrl);
      const txt = strip(am[2]);
      if (abs && txt.length >= 2 && !seenHref.has(abs)) {
        seenHref.add(abs);
        links.push({ text: txt.slice(0, 90), href: abs });
      }
    }

    const items = [];
    const pRe = /<(?:p|li|div\s+class=["'][^"']*(?:dsc_txt|api_txt_lines|result__snippet)[^"']*["'])[^>]*>([\s\S]*?)<\/(?:p|li|div)>/gi;
    let pm;
    while ((pm = pRe.exec(cleaned)) !== null && items.length < 8) {
      const txt = strip(pm[1]);
      if (txt.length >= 12 && !items.includes(txt)) items.push(txt);
    }

    const tables = [];
    const tbRe = /<table[^>]*>([\s\S]*?)<\/table>/gi;
    let tm;
    while ((tm = tbRe.exec(cleaned)) !== null && tables.length < 2) {
      const rows = [];
      const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let trm;
      while ((trm = trRe.exec(tm[1])) !== null && rows.length < 8) {
        const cells = [];
        const tdRe = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi;
        let tdm;
        while ((tdm = tdRe.exec(trm[1])) !== null) cells.push(strip(tdm[1]));
        if (cells.some(Boolean)) rows.push(cells);
      }
      if (rows.length > 0) tables.push(rows);
    }

    const forms = [];
    const fmRe = /<form([^>]*)>([\s\S]*?)<\/form>/gi;
    let fmm;
    while ((fmm = fmRe.exec(cleaned)) !== null && forms.length < 4) {
      const actRaw = (fmm[1].match(/action=["']([^"']+)["']/i) || [])[1] || baseUrl;
      const action = resolveHref(decodeHtmlEntities(actRaw), baseUrl) || baseUrl;
      const inputs = [];
      const inpRe = /<input([^>]*)>/gi;
      let im;
      while ((im = inpRe.exec(fmm[2])) !== null) {
        const nm = (im[1].match(/name=["']([^"']+)["']/i) || [])[1];
        const tp = ((im[1].match(/type=["']([^"']+)["']/i) || [])[1] || 'text').toLowerCase();
        const vl = (im[1].match(/value=["']([^"']*)["']/i) || [])[1] || '';
        if (nm) inputs.push({ name: nm, type: tp, value: decodeHtmlEntities(vl) });
      }
      forms.push({ action, method: 'GET', inputs });
    }

    const stats = [];
    const plainBody = strip(cleaned);
    const metricRe = /([가-힣A-Za-z0-9\s]{0,14}?-?\d[\d,.]*\s*(?:℃|°C|%|원|달러|USD|KRW)(?:\s*[가-힣]{1,6})?)/g;
    let mm;
    while ((mm = metricRe.exec(plainBody)) !== null && stats.length < 5) {
      const st = mm[1].trim();
      if (st.length >= 2 && !stats.includes(st)) stats.push(st);
    }

    return { title, url: baseUrl, relay: fetched.relay, stats, headings, items, links, tables, forms };
  }

  /* Renders an Interactive Browsable Viewport where clicking ANY link or searching navigates inside J.A.R.V.I.S! */
  function renderInteractiveExternalViewportHTML(page) {
    const statBadges = (page.stats || []).map(s => `<span class="pill">${escapeHtml(s)}</span>`).join(' ');
    const headingCards = (page.headings || []).slice(0, 4).map(h => `<div class="hd">📌 ${escapeHtml(h)}</div>`).join('');
    const itemCards = (page.items || []).map(it => `<div class="para">${escapeHtml(it)}</div>`).join('');
    const tableBlock = (page.tables && page.tables[0])
      ? `<table>${page.tables[0].map((r, ri) => `<tr>${r.map(c => ri === 0 ? `<th>${escapeHtml(c)}</th>` : `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</table>`
      : '';
    const linkCards = (page.links || []).slice(0, 12).map((lk, idx) =>
      `<a class="lk" href="${escapeHtml(lk.href)}" data-jvs-nav="${escapeHtml(lk.href)}"><b>[${idx + 1}] ${escapeHtml(lk.text)}</b><span>${escapeHtml(lk.href)}</span></a>`
    ).join('');

    return [
      '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + escapeHtml(page.title) + '</title>',
      '<style>',
      'body{margin:0;padding:12px 14px;background:#0b1220;color:#e2e8f0;font:13.5px/1.55 system-ui,-apple-system,sans-serif}',
      '.top-search{display:flex;gap:6px;margin-bottom:10px}',
      '.top-search input{flex:1;padding:7px 10px;border-radius:8px;border:1px solid #1e3a5f;background:#0f172a;color:#f8fafc;font-size:13px}',
      '.top-search button{padding:7px 12px;border-radius:8px;border:0;background:#06b6d4;color:#02131d;font-weight:700;cursor:pointer}',
      'h1{font-size:16px;margin:0 0 8px;color:#38bdf8;line-height:1.35}',
      '.pills{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}',
      '.pill{background:#083344;border:1px solid #22d3ee;color:#67e8f9;padding:3px 8px;border-radius:999px;font-size:12px;font-weight:700}',
      '.hd{font-weight:700;color:#bae6fd;margin:4px 0 6px;font-size:13.5px}',
      '.para{background:#111c33;border:1px solid #1e293b;border-radius:8px;padding:8px 10px;margin-bottom:7px;color:#cbd5e1}',
      'table{width:100%;border-collapse:collapse;margin:8px 0;font-size:12.5px}',
      'th,td{padding:6px 8px;border:1px solid #1e293b;text-align:left}',
      'th{background:#0f172a;color:#7dd3fc}',
      '.sec{font-size:12px;color:#94a3b8;margin:10px 0 6px;font-weight:700}',
      '.lk{display:block;padding:8px 10px;border-radius:8px;background:#0f172a;border:1px solid #1e293b;margin-bottom:6px;color:#7dd3fc;text-decoration:none;cursor:pointer}',
      '.lk:hover{border-color:#22d3ee;background:#13203a}',
      '.lk span{display:block;font-size:11px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}',
      '</style></head><body>',
      '<form class="top-search" id="jvsProxySearchForm"><input id="jvsProxyQuery" placeholder="이 창에서 바로 재검색 또는 https:// 주소 입력"><button type="submit">이동·검색</button></form>',
      '<h1>🌐 ' + escapeHtml(page.title) + '</h1>',
      statBadges ? `<div class="pills">${statBadges}</div>` : '',
      headingCards,
      itemCards || '<div class="para">페이지 요소를 불러왔습니다. 아래 링크를 눌러 다음 페이지로 계속 이동할 수 있습니다.</div>',
      tableBlock,
      linkCards ? `<div class="sec">🔗 페이지 내 클릭 이동 가능한 링크 (${(page.links || []).slice(0, 12).length}개)</div>${linkCards}` : '',
      '<script>',
      'document.querySelectorAll("[data-jvs-nav]").forEach(function(a){a.addEventListener("click",function(ev){ev.preventDefault();parent.postMessage({type:"JVS_STAGE_NAV",url:a.getAttribute("data-jvs-nav")},"*");});});',
      'document.getElementById("jvsProxySearchForm").addEventListener("submit",function(ev){ev.preventDefault();var v=document.getElementById("jvsProxyQuery").value.trim();if(!v)return;var u=/^https?:\\/\\//i.test(v)?v:("https://html.duckduckgo.com/html/?q="+encodeURIComponent(v));parent.postMessage({type:"JVS_STAGE_NAV",url:u},"*");});',
      '</script></body></html>'
    ].join('');
  }

  /* Public single-URL zero-install navigator called when clicking links inside LIVE PILOT viewport! */
  async function navigateZeroInstallUrl(url, options) {
    const fetched = await fetchExternalPageZeroInstall(url, options);
    if (!fetched) return null;
    const parsed = parseExternalPageContent(fetched, url);
    return {
      ok: true,
      url,
      relay: fetched.relay,
      parsed,
      stageHtml: renderInteractiveExternalViewportHTML(parsed)
    };
  }

  /* Executes a full Multi-Step External Mission (`GOTO -> SEARCH/FORM -> CLICK LINK -> EXTRACT`) with ZERO extensions! */
  async function executeZeroInstallExternalMission(mission, options) {
    const logs = [];
    let currentUrl = mission.target.url;
    const steps = mission.steps.slice();

    // Fold initial `goto` + immediate search `type(submit:true)` on known search engines into direct search URL!
    const firstTypeIdx = steps.findIndex(s => s.op === 'type');
    let consumedTypeIdx = -1;
    if (firstTypeIdx !== -1) {
      const directSearch = buildSearchUrlForSite(mission.target, steps[firstTypeIdx].value);
      if (directSearch) {
        currentUrl = directSearch;
        consumedTypeIdx = firstTypeIdx;
        logs.push(`${mission.target.name} 검색 실행: "${steps[firstTypeIdx].value}"`);
      }
    }

    let currentFetch = await fetchExternalPageZeroInstall(currentUrl, options);
    if (!currentFetch) return null;
    let page = parseExternalPageContent(currentFetch, currentUrl);
    logs.push(`실시간 접속 성공 (${currentFetch.relay}): ${page.title}`);

    // Execute remaining multi-hop steps (`type` form submit on arbitrary site, `click` / `click_rank` link follow!)
    for (let i = 0; i < steps.length; i++) {
      if (i === consumedTypeIdx) continue;
      const st = steps[i];

      if (st.op === 'type') {
        // Submit the first matching <form> on the fetched external page!
        const form = page.forms && page.forms[0];
        if (form) {
          const textInput = form.inputs.find(inp => !['hidden', 'submit', 'button'].includes(inp.type)) || { name: 'q' };
          const params = new URLSearchParams();
          for (const inp of form.inputs) {
            if (inp.type === 'hidden' && inp.name) params.set(inp.name, inp.value || '');
          }
          params.set(textInput.name || 'q', st.value);
          const submitUrl = form.action + (form.action.includes('?') ? '&' : '?') + params.toString();
          const nextFetch = await fetchExternalPageZeroInstall(submitUrl, options);
          if (nextFetch) {
            currentUrl = submitUrl;
            page = parseExternalPageContent(nextFetch, currentUrl);
            logs.push(`폼 입력·제출 완료 [${textInput.name}] ← "${st.value}" → ${page.title}`);
          }
        } else {
          // Fallback: search site query via DuckDuckGo `site:domain`
          let host = '';
          try { host = new URL(currentUrl).hostname; } catch (_) {}
          const fallbackUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent((host ? `site:${host} ` : '') + st.value)}`;
          const nextFetch = await fetchExternalPageZeroInstall(fallbackUrl, options);
          if (nextFetch) {
            currentUrl = fallbackUrl;
            page = parseExternalPageContent(nextFetch, currentUrl);
            logs.push(`사이트 내 검색 실행 ← "${st.value}"`);
          }
        }
      } else if (st.op === 'click_rank' && page.links && page.links.length) {
        const chosen = page.links[Math.max(0, (st.rank || 1) - 1)] || page.links[0];
        const nextFetch = await fetchExternalPageZeroInstall(chosen.href, options);
        if (nextFetch) {
          currentUrl = chosen.href;
          page = parseExternalPageContent(nextFetch, currentUrl);
          logs.push(`[${st.rank}번째 링크 클릭 이동] "${chosen.text.slice(0, 34)}" → ${page.title}`);
        }
      } else if (st.op === 'click' && page.links && page.links.length) {
        const hLow = String(st.targetHint || '').toLowerCase();
        const ranked = page.links.slice().sort((a, b) => {
          const sa = a.text.toLowerCase().includes(hLow) ? 10 : 0;
          const sb = b.text.toLowerCase().includes(hLow) ? 10 : 0;
          return sb - sa;
        });
        const bestLink = ranked[0];
        if (bestLink) {
          const nextFetch = await fetchExternalPageZeroInstall(bestLink.href, options);
          if (nextFetch) {
            currentUrl = bestLink.href;
            page = parseExternalPageContent(nextFetch, currentUrl);
            logs.push(`[링크 클릭 이동] "${bestLink.text.slice(0, 34)}" → ${page.title}`);
          }
        }
      }
    }

    const stageHtml = renderInteractiveExternalViewportHTML(page);
    return {
      ok: true,
      transport: 'zero_install_relay_browser',
      siteTitle: page.title,
      liveUrl: currentUrl,
      relay: page.relay,
      stageHtml,
      logs,
      extracted: {
        title: page.title,
        stats: page.stats,
        headings: page.headings,
        items: page.items.length ? page.items : page.links.slice(0, 6).map(l => `${l.text} (${l.href})`),
        tables: page.tables
      }
    };
  }

  /* ---------------- 5. Dedicated Fast Portals (Wikipedia & GitHub) ---------------- */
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

    // Support clicking N-th result on Wikipedia too!
    const rankStep = mission.steps.find(s => s.op === 'click_rank');
    const pickIdx = rankStep ? Math.min(hits.length - 1, Math.max(0, (rankStep.rank || 1) - 1)) : 0;
    const chosenHit = hits[pickIdx] || hits[0];

    let leadSummary = '';
    if (chosenHit) {
      try {
        const sumUrl = `${host}/api/rest_v1/page/summary/${encodeURIComponent(chosenHit.title)}`;
        const sr = await f(sumUrl);
        if (sr && sr.ok) {
          const sj = await sr.json();
          leadSummary = sj.extract || '';
        }
      } catch (_) {}
    }

    const pageObj = {
      title: chosenHit ? `${chosenHit.title} - ${mission.target.name}` : query,
      stats: [`검색 결과 ${hits.length}건`],
      items: [leadSummary, ...hits.map(h => `${h.title} — ${stripTags(h.snippet)}`)].filter(Boolean),
      links: hits.map(h => ({ text: h.title, href: `${host}/wiki/${encodeURIComponent(h.title)}` })),
      tables: []
    };

    const liveUrl = `${host}/wiki/${encodeURIComponent(chosenHit ? chosenHit.title : query)}`;
    return {
      ok: true,
      transport: 'cors_live_portal',
      siteTitle: pageObj.title,
      liveUrl,
      stageHtml: renderInteractiveExternalViewportHTML(pageObj),
      logs: [
        `이동 완료: ${host}`,
        `검색창 ← "${query}" 입력 및 실행`,
        ...(rankStep && chosenHit ? [`[${rankStep.rank}번째 문서 클릭] "${chosenHit.title}" 열람`] : []),
        `본문 요약 및 상위 문서 ${hits.length}건 추출 완료`
      ],
      extracted: {
        title: pageObj.title,
        stats: pageObj.stats,
        headings: hits.slice(0, 3).map(h => h.title),
        items: pageObj.items.slice(0, 5),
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
      const pageObj = {
        title: `GitHub · ${repoSlug}`,
        stats: [`파일·폴더 ${topFiles.length}개`],
        items: topFiles.slice(0, 8).map(x => `${x.type === 'dir' ? '📁' : '📄'} ${x.name} (${x.size || 0} B)`),
        links: topFiles.slice(0, 10).map(x => ({ text: x.name, href: x.html_url || `https://github.com/${repoSlug}` })),
        tables: [[['이름', '유형', '크기'], ...topFiles.slice(0, 6).map(x => [x.name, x.type, String(x.size || 0)])]]
      };
      return {
        ok: true,
        transport: 'cors_live_portal',
        siteTitle: pageObj.title,
        liveUrl: `https://github.com/${repoSlug}`,
        stageHtml: renderInteractiveExternalViewportHTML(pageObj),
        logs: [`이동 완료: https://github.com/${repoSlug}`, `실시간 저장소 파일 트리 ${topFiles.length}개 추출 완료`],
        extracted: pageObj
      };
    }

    const q = typeStep ? typeStep.value : 'browser agent';
    const r = await f(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=6`);
    if (!r || !r.ok) return null;
    const data = await r.json();
    const items = (data && Array.isArray(data.items)) ? data.items.slice(0, 6) : [];
    const pageObj = {
      title: `GitHub 검색 · "${q}"`,
      stats: [`총 ${(data && data.total_count) || items.length}개 저장소`],
      items: items.map(i => `${i.full_name} (⭐${i.stargazers_count}): ${(i.description || '설명 없음').slice(0, 90)}`),
      links: items.map(i => ({ text: `${i.full_name} ⭐${i.stargazers_count}`, href: i.html_url })),
      tables: []
    };
    return {
      ok: true,
      transport: 'cors_live_portal',
      siteTitle: pageObj.title,
      liveUrl: `https://github.com/search?q=${encodeURIComponent(q)}`,
      stageHtml: renderInteractiveExternalViewportHTML(pageObj),
      logs: [`이동 완료: https://github.com`, `검색창 ← "${q}" 입력 및 상위 저장소 ${items.length}건 추출 완료`],
      extracted: pageObj
    };
  }

  /* ---------------- 6. Optional Extension / PKZIP Helpers (Kept for Logged-In Private Sites) ---------------- */
  function pingExtensionBridge(timeoutMs) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
    if (document.documentElement && document.documentElement.getAttribute('data-jvs-webpilot')) return Promise.resolve(true);
    return new Promise((resolve) => {
      const reqId = 'ping_' + Date.now();
      let done = false;
      function onMsg(ev) {
        if (ev.data && ev.data.type === 'JVS_WEB_PILOT_PONG' && ev.data.reqId === reqId) {
          done = true; window.removeEventListener('message', onMsg); resolve(true);
        }
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'JVS_WEB_PILOT_PING', reqId }, '*');
      setTimeout(() => { if (!done) { window.removeEventListener('message', onMsg); resolve(false); } }, timeoutMs || 80);
    });
  }

  function execViaExtensionBridge(mission, timeoutMs) {
    return new Promise((resolve) => {
      const reqId = 'exec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      let done = false;
      function onMsg(ev) {
        if (ev.data && ev.data.type === 'JVS_WEB_PILOT_RESULT' && ev.data.reqId === reqId) {
          done = true; window.removeEventListener('message', onMsg);
          resolve(ev.data.ok ? ev.data.result : { ok: false, error: ev.data.error });
        }
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'JVS_WEB_PILOT_EXEC', reqId, mission }, '*');
      setTimeout(() => { if (!done) { window.removeEventListener('message', onMsg); resolve({ ok: false, error: 'timeout' }); } }, timeoutMs || 18000);
    });
  }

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
      return { nameBytes, dataBytes, crc: crc32Bytes(dataBytes), offset: 0 };
    });
    let localSize = 0, centralSize = 0;
    for (const e of entries) {
      e.offset = localSize;
      localSize += 30 + e.nameBytes.length + e.dataBytes.length;
      centralSize += 46 + e.nameBytes.length;
    }
    const out = new Uint8Array(localSize + centralSize + 22);
    const dv = new DataView(out.buffer);
    let p = 0;
    for (const e of entries) {
      dv.setUint32(p, 0x04034b50, true); dv.setUint16(p + 4, 20, true); dv.setUint16(p + 6, 0x0800, true);
      dv.setUint16(p + 8, 0, true); dv.setUint16(p + 10, 0, true); dv.setUint16(p + 12, 0x5821, true);
      dv.setUint32(p + 14, e.crc, true); dv.setUint32(p + 18, e.dataBytes.length, true); dv.setUint32(p + 22, e.dataBytes.length, true);
      dv.setUint16(p + 26, e.nameBytes.length, true); dv.setUint16(p + 28, 0, true);
      out.set(e.nameBytes, p + 30); out.set(e.dataBytes, p + 30 + e.nameBytes.length);
      p += 30 + e.nameBytes.length + e.dataBytes.length;
    }
    const centralStart = p;
    for (const e of entries) {
      dv.setUint32(p, 0x02014b50, true); dv.setUint16(p + 4, 20, true); dv.setUint16(p + 6, 20, true);
      dv.setUint16(p + 8, 0x0800, true); dv.setUint16(p + 10, 0, true); dv.setUint16(p + 12, 0, true); dv.setUint16(p + 14, 0x5821, true);
      dv.setUint32(p + 16, e.crc, true); dv.setUint32(p + 20, e.dataBytes.length, true); dv.setUint32(p + 24, e.dataBytes.length, true);
      dv.setUint16(p + 28, e.nameBytes.length, true); dv.setUint16(p + 30, 0, true); dv.setUint16(p + 32, 0, true);
      dv.setUint16(p + 34, 0, true); dv.setUint16(p + 36, 0, true); dv.setUint32(p + 38, 0, true); dv.setUint32(p + 42, e.offset, true);
      out.set(e.nameBytes, p + 46);
      p += 46 + e.nameBytes.length;
    }
    dv.setUint32(p, 0x06054b50, true); dv.setUint16(p + 4, 0, true); dv.setUint16(p + 6, 0, true);
    dv.setUint16(p + 8, entries.length, true); dv.setUint16(p + 10, entries.length, true);
    dv.setUint32(p + 12, centralSize, true); dv.setUint32(p + 16, centralStart, true); dv.setUint16(p + 20, 0, true);
    return out;
  }

  function buildExtensionZipBytes() {
    return createStoredZip({
      'manifest.json': JSON.stringify({
        manifest_version: 3, name: 'J.A.R.V.I.S Web-Pilot', version: '1.0.0',
        permissions: ['tabs', 'scripting', 'activeTab'], host_permissions: ['<all_urls>'],
        background: { service_worker: 'background.js' },
        content_scripts: [{ matches: ['https://*.github.io/*', 'http://localhost/*', 'http://127.0.0.1/*', 'https://*.e2b.app/*'], js: ['bridge.js'], run_at: 'document_start' }]
      }, null, 2),
      'bridge.js': '(function(){try{document.documentElement.setAttribute("data-jvs-webpilot","1.0.0");}catch(_){}window.addEventListener("message",function(ev){if(ev.source!==window||!ev.data)return;if(ev.data.type==="JVS_WEB_PILOT_PING"){window.postMessage({type:"JVS_WEB_PILOT_PONG",reqId:ev.data.reqId||""},"*");return;}if(ev.data.type==="JVS_WEB_PILOT_EXEC"){chrome.runtime.sendMessage({type:"JVS_BG_EXEC_MISSION",mission:ev.data.mission},function(r){window.postMessage({type:"JVS_WEB_PILOT_RESULT",reqId:ev.data.reqId,ok:Boolean(r&&r.ok),result:r},"*");});}});})();',
      'background.js': 'chrome.runtime.onMessage.addListener(()=>false);'
    });
  }

  /* ---------------- 7. Main Zero-Install Orchestrator ---------------- */
  function formatExtractedBlock(extracted) {
    if (!extracted) return '';
    const lines = [];
    if (extracted.title) lines.push(`· 📄 **열람 문서**: \`${extracted.title}\``);
    if (Array.isArray(extracted.stats) && extracted.stats.length) {
      lines.push(`· 📊 **핵심 수치**: ${extracted.stats.map(s => '`' + s + '`').join(' · ')}`);
    }
    const bodyItems = extracted.items || extracted.paragraphs || [];
    if (Array.isArray(bodyItems) && bodyItems.length) {
      lines.push(`· 🔎 **실시간 본문·결과 추출**:`);
      for (const it of bodyItems.slice(0, 5)) lines.push(`  - ${it.slice(0, 190)}`);
    }
    if (Array.isArray(extracted.tables) && extracted.tables.length && extracted.tables[0].length) {
      const tb = extracted.tables[0];
      lines.push(`· 📋 **추출된 표 (${tb.length}행)**:`);
      for (const row of tb.slice(0, 5)) lines.push(`  | ${row.join(' | ')} |`);
    }
    return lines.join('\n');
  }

  async function executeWebMission(rawText, options) {
    const opts = options || {};
    const ws = opts.ws || {};
    const mission = parseWebMission(rawText);

    if (mission.kind === 'status') {
      return {
        ok: true,
        kind: 'webpilot_status',
        reply: [
          `🛰️ **[J.A.R.V.I.S 무설치 직결 웹-파일럿 v2 — 기존 링크 그대로 즉시 작동!]**`,
          `· 별도 앱(키위 등)이나 확장팩 설치 **0개** — 지금 보고 계신 기존 링크 그대로 일반 모바일 크롬·사파리·PC에서 바로 외부 사이트에 접속합니다!`,
          `· **작동 원리**: 4단 무설치 CORS 릴레이 브라우저 엔진(\`Direct CORS → AllOrigins → CodeTabs → Jina Reader\`) + 채팅창 내장 **양방향 라이브 브라우저 뷰포트**`,
          `· **지금 바로 시켜보실 수 있는 명령**:`,
          `  - \`"네이버 가서 서울 날씨 검색하고 읽어와"\``,
          `  - \`"구글 가서 파이썬 3.13 검색하고 첫 번째 링크 들어가서 요약해줘"\``,
          `  - \`"백준 1000번 가서 문제 내용 읽어와"\``,
          `  - \`"가계부 사이트 가서 점심 9500원 입력하고 추가 버튼 누른 뒤 잔액 읽어와"\``,
          `· *(정직 고지: 내 계정 로그인이 필요한 비공개 결제·메일쓰기는 보안상 외부 릴레이에 쿠키를 넘기지 않으며, 로그인 없는 모든 공개 사이트 이동·검색·링크 클릭·본문/표 추출은 무설치 100% 직결됩니다)*`
        ].join('\n'),
        actions: []
      };
    }

    const isExternalTarget = mission.target.kind !== 'workspace_site' && mission.target.kind !== 'current_stage';
    if (isExternalTarget) {
      // Optional Extension if user happens to have it
      const extOk = await pingExtensionBridge(60);
      if (extOk) {
        const extRes = await execViaExtensionBridge(mission, 18000);
        if (extRes && extRes.ok) {
          return {
            ok: true,
            kind: 'webpilot_executed',
            transport: 'extension',
            mission,
            extracted: extRes.extracted || null,
            reply: [
              `🛰️ **자비스 웹-파일럿 사이트 제어 완료**`,
              ...(extRes.logs || []).map((l, idx) => `  ${idx + 1}. ${l}`),
              formatExtractedBlock(extRes.extracted)
            ].filter(Boolean).join('\n'),
            actions: mission.target.url ? [{ type: 'link', label: '🔗 원본 사이트 열기', url: mission.target.url }] : []
          };
        }
      }

      // Dedicated ultra-fast Wikipedia / GitHub portals first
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
                `🛰️ **자비스 무설치 웹-파일럿 접속·제어 완료** (\`🟢 기존 링크 직결\`)`,
                ...wikiRes.logs.map((l, idx) => `  ${idx + 1}. ${l}`),
                formatExtractedBlock(wikiRes.extracted)
              ].filter(Boolean).join('\n'),
              actions: [
                { type: 'live_stage', label: '🖥️ 내장 브라우저', html: wikiRes.stageHtml, title: wikiRes.siteTitle, url: wikiRes.liveUrl, steps: [] },
                { type: 'link', label: '🌐 새 탭으로 열기', url: wikiRes.liveUrl }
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
                `🛰️ **자비스 무설치 웹-파일럿 GitHub 탐색 완료** (\`🟢 기존 링크 직결\`)`,
                ...ghRes.logs.map((l, idx) => `  ${idx + 1}. ${l}`),
                formatExtractedBlock(ghRes.extracted)
              ].filter(Boolean).join('\n'),
              actions: [
                { type: 'live_stage', label: '🖥️ 내장 브라우저', html: ghRes.stageHtml, title: ghRes.siteTitle, url: ghRes.liveUrl, steps: [] },
                { type: 'link', label: '🐙 GitHub 새 탭 열기', url: ghRes.liveUrl }
              ]
            };
          }
        } catch (_) {}
      }

      // ZERO-INSTALL MULTI-RELAY EXTERNAL BROWSER ENGINE (Naver, Google, Baekjoon, HackerNews, Blogs, Any https:// URL!)
      const zeroRes = await executeZeroInstallExternalMission(mission, opts);
      if (zeroRes && zeroRes.ok) {
        return {
          ok: true,
          kind: 'webpilot_live_stage',
          transport: 'zero_install_relay_browser',
          mission,
          stageHtml: zeroRes.stageHtml,
          stageTitle: zeroRes.siteTitle,
          stageUrl: zeroRes.liveUrl,
          stageSteps: [],
          extracted: zeroRes.extracted,
          reply: [
            `🛰️ **자비스 무설치 웹-파일럿 외부 사이트 자율 접속·제어 완료** (\`🟢 ${zeroRes.relay} 직결 · 설치 0개\`)`,
            `· 접속 주소: \`${zeroRes.liveUrl}\``,
            `· 자율 수행 단계:`,
            ...zeroRes.logs.map((l, idx) => `  ${idx + 1}. ${l}`),
            formatExtractedBlock(zeroRes.extracted),
            `· 💡 아래 **내장 브라우저 창**에서 링크를 직접 터치하거나 검색어를 치면 이 창 안에서 다음 페이지로 계속 이동합니다!`
          ].filter(Boolean).join('\n'),
          actions: [
            { type: 'live_stage', label: '🖥️ 내장 브라우저', html: zeroRes.stageHtml, title: zeroRes.siteTitle, url: zeroRes.liveUrl, steps: [] },
            { type: 'link', label: '🌐 원본 탭 열기', url: zeroRes.liveUrl }
          ]
        };
      }

      // Offline / No-Internet Honest Fallback
      const qStep = mission.steps.find(s => s.op === 'type' && s.value);
      const fallbackUrl = (qStep && buildSearchUrlForSite(mission.target, qStep.value)) || mission.target.url;
      return {
        ok: true,
        kind: 'webpilot_offline_fallback',
        transport: 'offline_deeplink',
        mission,
        directActionUrl: fallbackUrl,
        reply: [
          `⚠️ 현재 오프라인 상태이거나 대상 사이트가 외부 응답을 지연하고 있습니다 (\`${mission.target.name}\`).`,
          `· 즉시 열람 가능한 직통 링크를 준비했습니다: \`${fallbackUrl}\``
        ].join('\n'),
        actions: [{ type: 'link', label: '🚀 사이트 바로 열기', url: fallbackUrl }]
      };
    }

    // Workspace / Auto-Synthesized Stateful HTML5 Site Control!
    let stageHtml = opts.currentStageHtml || null;
    let stageTitle = opts.currentStageTitle || mission.target.name;
    let stageFilename = null;

    if (mission.target.kind === 'workspace_site' || !stageHtml) {
      const wsKeys = Object.keys(ws).filter(k => /\.html?$/i.test(k));
      const keyWord = (mission.target.name.match(/가계부|스톱워치|단어장|할일|계산기/) || [''])[0];
      const matchedKey = keyWord ? wsKeys.find(k => k.includes(keyWord)) : wsKeys[wsKeys.length - 1];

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
        reply: '제어할 사이트를 함께 말씀해 주세요 (예: `"네이버 가서 서울 날씨 검색해줘"`, `"가계부 사이트 가서 점심 9500원 입력하고 추가 버튼 누른 뒤 잔액 읽어와"`).'
      };
    }

    const domSteps = mission.steps.filter(s => s.op !== 'goto');
    const stageUrl = 'jvs://live/' + encodeURIComponent(stageFilename || stageTitle);
    const plannedLogs = domSteps.map(st => {
      if (st.op === 'type') return `입력창 [${st.targetHint}] ← "${st.value}" 타이핑`;
      if (st.op === 'click' || st.op === 'click_rank') return `버튼 [${st.targetHint}] 자율 클릭`;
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
      reply: [
        `🛰️ **자비스 무설치 웹-파일럿 라이브 사이트 자율 제어** (\`🟢 기존 링크 내장 뷰포트\`)`,
        `· 대상 사이트: **${stageTitle}**`,
        `· 자율 DOM 조작 (${domSteps.length}단계):`,
        ...plannedLogs.map((l, i) => `  ${i + 1}. ${l}`)
      ].join('\n'),
      actions: [
        { type: 'live_stage', label: '🖥️ 라이브 뷰포트', html: stageHtml, title: stageTitle, url: stageUrl, steps: domSteps }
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
    fetchExternalPageZeroInstall,
    parseExternalPageContent,
    navigateZeroInstallUrl,
    executeZeroInstallExternalMission,
    buildExtensionZipBytes,
    pingExtensionBridge,
    executeWebMission
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JVSWebAgent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
