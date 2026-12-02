/*
 * J.A.R.V.I.S Autonomous Web-Pilot v3 (v20.54 — Zero-Install Live External Site DOM Control Edition)
 * Works 100% on the existing GitHub Pages link in plain Mobile Chrome / Safari / PC (No Kiwi, No Extension Required!)
 *
 * Core Capabilities (Zero eval / Zero new Function):
 *   1. Real External HTML DOM Mirror (`buildControllableExternalDOMHtml`):
 *      - Fetches real external site HTML via 5-stage CORS Relay Waterfall (Direct CORS -> AllOrigins Raw -> AllOrigins JSON -> CodeTabs -> Jina SPA Reader).
 *      - Preserves real <form>, <input>, <textarea>, <select>, <input type="checkbox|radio">, <button>, <a href>, tables, and CSS (<base href>),
 *        while injecting `jvs-dom-bridge` to intercept every link click and GET/POST form submission inside the live iframe!
 *   2. Full 10-Op Live DOM Actuator (`executeStepOnDOM`):
 *      - `type`, `click`, `click_rank`, `select`, `check`, `scroll`, `clear`, `hide` (popup/banner closer), `back`, `extract`.
 *      - Animates the glowing cyan cursor over real external site controls and triggers real DOM events & multi-page navigation.
 *   3. In-Place Conversational Site Control (`current_stage`):
 *      - Follow-up chat commands ("검색창에 코스피 치고 검색 눌러", "첫 번째 링크 클릭해", "아래로 스크롤해", "체크박스 켜고 제출 눌러", "팝업 닫아줘")
 *        directly manipulate the currently open external site in real time!
 */
(function (root) {
  'use strict';

  const SYNONYM_GROUPS = [
    ['검색|찾기|조회|search|query|keyword', ['search', 'query', 'q', 'keyword', 'sch', '검색', '찾기', '검색어', '통합검색']],
    ['로그인|사인인|login|signin', ['login', 'signin', 'sign in', 'log in', '로그인']],
    ['추가|등록|저장|입력|제출|확인|전송|주문|add|submit|send|order', ['add', 'create', 'save', 'submit', 'send', 'order', 'insert', 'ok', 'confirm', '추가', '등록', '저장', '제출', '확인', '전송', '주문']],
    ['시작|실행|재생|출발|start|run|play', ['start', 'run', 'play', 'toggle', '시작', '실행', '재생']],
    ['일시정지|정지|멈춤|중지|stop|pause', ['pause', 'stop', 'toggle', '일시정지', '정지', '중지']],
    ['기록|랩|lap', ['lap', 'record', '기록']],
    ['닫기|취소|숨기기|꺼|close|cancel|dismiss', ['close', 'cancel', 'dismiss', 'hide', '닫기', '취소', '오늘 하루 보지 않기', '×', '✕']],
    ['초기화|비우기|삭제|리셋|지우기|reset|clear', ['reset', 'clear', 'delete', 'remove', '초기화', '비우기', '삭제']],
    ['항목|제목|이름|성명|고객|내용|메모|할일|단어|질문|name|custname', ['label', 'title', 'name', 'custname', 'username', 'user', 'item', 'memo', 'todo', 'task', 'front', '항목', '제목', '이름', '성명', '내용', '할일', '단어', '질문']],
    ['전화|연락처|휴대폰|폰|tel|phone', ['tel', 'phone', 'mobile', '전화', '연락처', '휴대폰']],
    ['이메일|메일|email|mail', ['email', 'e-mail', 'mail', '이메일', '메일']],
    ['뜻|정답|해설|답변|요청사항|코멘트|comments|back', ['back', 'meaning', 'answer', 'comments', 'comment', 'message', '뜻', '정답', '요청', '메시지']],
    ['금액|가격|원|숫자|비용|수입|지출|수량', ['amount', 'amt', 'price', 'cost', 'money', 'number', 'qty', '금액', '가격', '원', '숫자', '수량']]
  ];

  const KNOWN_EXTERNAL_SITES = [
    { re: /위키백과|위키피디아|wikipedia/i, name: '위키백과 (Wikipedia)', url: 'https://ko.wikipedia.org/wiki/%EC%9C%84%ED%82%A4%EB%B0%B1%EA%B3%BC:%EB%8C%80%EB%AC%B8', kind: 'wikipedia' },
    { re: /영문\s*위키|en\.wikipedia/i, name: 'English Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page', kind: 'wikipedia_en' },
    { re: /깃허브|github/i, name: 'GitHub', url: 'https://github.com', kind: 'github' },
    { re: /네이버|naver/i, name: '네이버 (NAVER)', url: 'https://m.naver.com', kind: 'naver' },
    { re: /구글|google/i, name: 'Google / 웹 검색', url: 'https://html.duckduckgo.com/html/', kind: 'google' },
    { re: /덕덕고|duckduckgo/i, name: 'DuckDuckGo', url: 'https://html.duckduckgo.com/html/', kind: 'ddg' },
    { re: /유튜브|youtube/i, name: 'YouTube', url: 'https://www.youtube.com', kind: 'youtube' },
    { re: /쿠팡|coupang/i, name: '쿠팡 (Coupang)', url: 'https://www.coupang.com', kind: 'coupang' },
    { re: /다음|daum/i, name: 'Daum', url: 'https://m.daum.net', kind: 'daum' },
    { re: /해커\s*뉴스|hacker\s*news|news\.ycombinator/i, name: 'Hacker News', url: 'https://news.ycombinator.com', kind: 'external' },
    { re: /백준|acmicpc/i, name: '백준 온라인 저지', url: 'https://www.acmicpc.net', kind: 'baekjoon' }
  ];

  /* ---------------- 1. Intent & Guard Detection ---------------- */
  function isDirectDomControlPhrase(t) {
    // Explicit UI/DOM manipulation phrases that apply to an open site (or standalone site control)
    if (/(?:첫\s*번째|두\s*번째|세\s*번째|네\s*번째|\d+\s*번째|맨\s*위)\s*(?:검색\s*)?(?:링크|결과|글|문서|항목|버튼|탭|카드)\s*(?:을|를|에)?\s*(?:클릭|눌러|누르|누른|들어가|열어|터치)/.test(t)) return true;
    if (/(?:검색창|입력창|아이디\s*칸|비밀번호\s*칸|이름\s*칸|댓글\s*창|텍스트\s*창|필드|input)\s*에(?:다가)?\s*.+(?:입력|타이핑|치|쳐|넣|채우|적)/i.test(t)) return true;
    if (/(?:검색창|입력창)\s*(?:을|를)?\s*(?:비워|지워|초기화)/.test(t)) return true;
    if (/.+\s*(?:버튼|탭|링크|메뉴)\s*(?:을|를)?\s*(?:클릭|눌러|누르|터치)(?:해|줘|봐|라|보셈)?/.test(t) && !/(?:만들|짜|구현|생성|설계|디자인|코드|함수|컴포넌트|css|html)/i.test(t)) return true;
    if (/(?:체크박스|라디오\s*버튼|약관\s*동의|동의\s*체크|토글\s*스위치)\s*(?:을|를)?\s*(?:체크|선택|켜|꺼|해제|클릭|눌러)/.test(t)) return true;
    if (/(?:드롭다운|셀렉트\s*박스|정렬\s*옵션)\s*(?:을|를|에서)?\s*.+(?:선택|변경|바꿔|골라)/.test(t)) return true;
    if (/(?:아래로|위로|맨\s*아래로|맨\s*위로|밑으로|하단으로|상단으로)\s*(?:스크롤|내려|올려)(?:해|줘|봐)?/.test(t)) return true;
    if (/(?:팝업|배너|광고\s*창|모달\s*창|공지\s*창)\s*(?:을|를)?\s*(?:닫아|숨겨|지워|없애)(?:줘|봐)?/.test(t)) return true;
    if (/^(?:이전\s*페이지로\s*돌아가|뒤로\s*가기\s*눌러|뒤로\s*돌아가)(?:줘|봐)?[.?!]*$/.test(t)) return true;
    return false;
  }

  function isWebAgentCommand(rawText, opts) {
    const t = String(rawText || '').trim();
    if (!t) return false;

    if (/^(?:자비스\s*)?(?:웹\s*(?:에이전트|파일럿)|사이트\s*제어(?:\s*기|\s*엔진)?|브라우저\s*(?:에이전트|제어))(?:\s*(?:상태|보고|방법|안내|현황))?[?!.\s]*$/i.test(t)) {
      return true;
    }

    // Never intercept pure algorithm/code generation, git/mail Claw commands, or short Android hardware toggles
    if (/\|\s*\[\s*\{/.test(t)) return false;
    if (/(?:함수|알고리즘|클래스|쿼리|정규식|모듈|솔루션|스크립트|컴포넌트)를?\s*(?:짜|작성|구현|만들|생성|설계)/.test(t)) return false;
    if (/^(?:파이썬|자바스크립트|타입스크립트|c\+\+|js|python|자바|러스트|고언어)(?:으로|로)\s+/i.test(t) && !/https?:\/\/|사이트|위키|네이버|구글|탭/.test(t)) return false;
    if (/(?:커밋|푸시|\bpush\b|\bcommit\b|토큰\s*등록|\bghp_|지메일|gmail|메일\s*보내)/i.test(t)) return false;
    if (t.length < 70 && /(?:와이파이|블루투스|손전등|볼륨|밝기|진동|배터리|알람|전화\s*걸)/.test(t) && !/사이트|페이지|창/.test(t)) return false;

    // Direct DOM manipulation commands (especially when a site stage is already open or explicitly targeting UI controls!)
    if (isDirectDomControlPhrase(t)) return true;

    // If a LIVE PILOT stage is currently open and the user explicitly refers to "거기서 / 이 페이지에서 / 여기에서"
    const hasOpenStage = !!(opts && opts.hasOpenStage) || (typeof window !== 'undefined' && !!(window.__jvsActivePilot || window.__jvsLastStage));
    if (hasOpenStage && /^(?:거기서|거기|여기에서|여기서|이\s*(?:창|화면|페이지|사이트)에서|지금\s*(?:창|화면|사이트)에서)\s+/.test(t)) {
      if (/(?:클릭|눌러|누르|입력|타이핑|치|쳐|검색|선택|바꿔|체크|스크롤|내려|올려|닫아|숨겨|지워|읽어|뽑아|추출|확인)/.test(t)) return true;
    }

    const hasActionVerb = /(?:가서|가줘|접속해|들어가서|들어가줘|들어가|이동해서|방문해서|열어서|열어줘|열고|띄워서|띄워줘|클릭|눌러|누르|누른|입력해|입력하고|입력한|타이핑|채워|검색해|검색하고|검색한|찾아봐|읽어와|읽어줘|긁어와|추출해|뽑아와|가져와|요약해|조작해|제어해|스크롤)/.test(t);
    if (!hasActionVerb) return false;

    if (/https?:\/\/[^\s"'<>]+/i.test(t)) return true;

    if (KNOWN_EXTERNAL_SITES.some(s => s.re.test(t)) && /(?:가서|가줘|접속|들어가|열어|띄워|이동|검색|클릭|입력|눌러|누르|누른|읽어|긁어|뽑아|추출|제어|조작|찾아)/.test(t)) {
      return true;
    }

    if (/(?:사이트|웹\s*페이지|홈페이지|현재\s*(?:탭|페이지|창|화면)|열려\s*있는\s*(?:앱|사이트|창|페이지)|방금\s*(?:만든|띄운|연)\s*(?:앱|사이트|웹앱|창)|(?:가계부|스톱워치|뽀모도로|타이머|단어장|암기장|계산기|할일|투두|메모장)\s*(?:사이트|앱|웹앱|화면|창))/.test(t)) {
      const isPureCreateOnly = /(?:만들어|짜|개발|생성)\s*(?:줘|보셈|주라|주세요|봐)?[.?!]*$/.test(t) && !/(?:가서|열어서|입력|클릭|눌러|누르|누른|검색|읽어와|긁어와|뽑아와|제어|조작)/.test(t);
      if (!isPureCreateOnly) return true;
    }

    return false;
  }

  /* ---------------- 2. Korean Multi-Step Web & DOM Control Parser ---------------- */
  function cleanQuotes(s) {
    return String(s || '').trim().replace(/^['"“”‘’`]+|['"“”‘’`]+$/g, '').trim();
  }

  function parseOrdinalRank(txt) {
    const s = String(txt || '').replace(/\s+/g, '');
    const numM = s.match(/(\d+)/);
    if (numM) return Math.max(1, Number(numM[1]));
    if (/두번째/.test(s)) return 2;
    if (/세번째/.test(s)) return 3;
    if (/네번째/.test(s)) return 4;
    if (/다섯번째/.test(s)) return 5;
    return 1;
  }

  function parseWebMission(rawText) {
    const raw = String(rawText || '').trim();
    const isStatusOnly = /^(?:자비스\s*)?(?:웹\s*(?:에이전트|파일럿)|사이트\s*제어(?:\s*기|\s*엔진)?|브라우저\s*(?:에이전트|제어))(?:\s*(?:상태|보고|방법|안내|현황))?[?!.\s]*$/i.test(raw);
    if (isStatusOnly) return { kind: 'status', raw, steps: [] };

    let target = { kind: 'current_stage', name: '현재 열린 라이브 사이트', url: null, appQuery: null };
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
        }
      }
    }

    const steps = [];
    if (target.url && target.kind !== 'current_stage') {
      steps.push({ op: 'goto', url: target.url, targetName: target.name });
    }

    let actionBody = raw
      .replace(/^(?:거기서|거기|여기에서|여기서|이\s*(?:창|화면|페이지|사이트)에서|지금\s*(?:창|화면|사이트)에서|현재\s*(?:열려\s*있는\s*)?(?:탭|페이지|창|화면|사이트)에서|열려\s*있는\s*(?:앱|사이트|창|페이지)에서)\s*/, '')
      .trim();

    const navCut = actionBody.match(/^(?:https?:\/\/\S+|백준\s*\d{4,6}\s*번(?:\s*사이트|\s*페이지)?|(?:위키백과|위키피디아|wikipedia|깃허브|github|네이버|naver|구글|google|덕덕고|duckduckgo|유튜브|youtube|쿠팡|coupang|다음|daum|해커\s*뉴스|hacker\s*news|백준|acmicpc)(?:\s*(?:사이트|웹\s*사이트|페이지|홈페이지|창|앱))?|(?:방금\s*(?:만든|띄운|연)\s*)?(?:가계부|스톱워치|뽀모도로|타이머|단어장|계산기|할\s*일|투두)?\s*(?:사이트|웹\s*앱|앱|페이지|탭|화면|창))(?:을|를|에|에서|으로|로)?\s*(?:만들어서\s*(?:거기\s*)?)?(?:가서|가줘|접속해서|접속해줘|들어가서|들어가줘|이동해서|열어서|열어줘|열고|띄워서|띄워줘|방문해서|켜서)?\s*/i);
    if (navCut) {
      actionBody = actionBody.slice(navCut[0].length).trim();
    }

    const clauses = actionBody
      .replace(/\s*(?:→|->|=>)\s*/g, ' \x02 ')
      .replace(/(입력하|타이핑하|채우|바꾸|선택하|검색하|클릭하|누르|들어가|체크하|켜|끄|스크롤하|내리|올리|지우|비우|닫|숨기)(?:고(?:\s*나서)?)\s*/g, '$1 \x02 ')
      .replace(/(입력한|타이핑한|채운|바꾼|선택한|검색한|클릭한|누른|들어간|체크한|켠|끈|스크롤한|내린|올린|지운|비운|닫은|숨긴)\s*(?:뒤|다음|후)\s*/g, '$1 \x02 ')
      .replace(/(눌러서|들어가서|쳐서|치고|켜서|체크해서|내려서|올려서)\s+/g, '$1 \x02 ')
      .replace(/\s+(?:그리고|그\s*다음|이어서)\s+/g, ' \x02 ')
      .split('\x02')
      .map(s => s.trim())
      .filter(Boolean);

    for (const cl of clauses) {
      // 1. History Back
      if (/(?:뒤로\s*가기|뒤로\s*돌아가|이전\s*페이지로)/.test(cl)) {
        steps.push({ op: 'back', targetHint: '뒤로가기' });
        continue;
      }

      // 2. Scroll Control ("아래로 스크롤해줘", "맨 아래로 내려줘", "위로 올려")
      const scrollM = cl.match(/(맨\s*아래|맨\s*밑|하단|맨\s*위|상단|아래|밑|위)(?:으로|로)?\s*(?:스크롤|내려|내리|내린|올려|올리|올린|이동)/) ||
        cl.match(/스크롤\s*(?:을|를)?\s*(아래|밑|위|하단|상단)?(?:으로|로)?\s*(?:내려|내리|올려|올리|해)/);
      if (scrollM) {
        const dirRaw = scrollM[1] || '아래';
        const direction = /맨\s*아래|맨\s*밑|하단/.test(dirRaw)
          ? 'bottom'
          : (/맨\s*위|상단/.test(dirRaw) ? 'top' : (/위/.test(dirRaw) ? 'up' : 'down'));
        steps.push({ op: 'scroll', direction, targetHint: dirRaw });
        continue;
      }

      // 3. Popup / Banner / Ad Hiding ("팝업 닫아줘", "광고 배너 숨겨줘")
      const hideM = cl.match(/^(.+?(?:팝업|배너|광고|모달|공지|레이어|창)|팝업|배너|광고|모달)\s*(?:을|를)?\s*(?:닫아|닫|닫은|숨겨|숨기|숨긴|지워|지우|없애)/);
      if (hideM) {
        steps.push({ op: 'hide', targetHint: cleanQuotes(hideM[1]) });
        continue;
      }

      // 4. Clear Input ("검색창 비워줘", "입력창 지워")
      const clearM = cl.match(/^(.+?(?:창|칸|란|필드)|검색창|입력창)\s*(?:을|를)?\s*(?:비워|비우|비운|지워|지우|지운|초기화)/);
      if (clearM) {
        steps.push({ op: 'clear', targetHint: cleanQuotes(clearM[1]) });
        continue;
      }

      // 5. Checkbox / Radio / Toggle ("토핑 체크박스 켜고", "약관 동의 체크해줘", "알림 토글 꺼줘")
      const checkM = cl.match(/^(.+?)\s*(?:체크박스|체크|토글|스위치)?(?:을|를|에)?\s*(?:체크하|체크한|체크해|체크해서|켜줘|켜서|켜|켠|꺼줘|꺼|끈|해제하|해제해)/);
      if (checkM && (/체크|토글|스위치|동의/.test(cl))) {
        const uncheck = /꺼|끈|해제/.test(cl);
        const hint = cleanQuotes(checkM[1].replace(/(?:체크박스|토글|스위치)$/, '').trim()) || '체크박스 동의';
        steps.push({ op: 'check', targetHint: hint, checked: !uncheck });
        continue;
      }

      // 6. Dropdown / Select / Option Change ("구분을 수입으로 바꾸고", "사이즈를 medium 선택", "정렬을 최신순으로 변경")
      const selLedgerM = cl.match(/(수입|지출)(?:으로|로)\s*(?:바꾸|바꾼|선택|변경)/);
      if (selLedgerM) {
        steps.push({ op: 'select', targetHint: '구분 종류 kind', value: selLedgerM[1] });
        continue;
      }
      const selGenM = cl.match(/^(?:([가-힣A-Za-z0-9_\s]{1,18}?)\s*(?:드롭다운|셀렉트|옵션|정렬|종류|구분|사이즈|크기)?(?:을|를|에서)\s+)['"“”‘’]?([가-힣A-Za-z0-9_+-]+)['"“”‘’]?(?:으로|로)?\s*(?:바꾸|바꾼|바꿔|선택하|선택한|선택해|변경|골라)/);
      if (selGenM && !/링크|버튼|탭|결과|문서/.test(selGenM[1]) && !/링크|버튼|탭|결과/.test(selGenM[2])) {
        steps.push({ op: 'select', targetHint: cleanQuotes(selGenM[1]), value: cleanQuotes(selGenM[2]) });
        continue;
      }

      // 7. Search Shortcut ("오늘 서울 날씨 검색해줘")
      const srchM = cl.match(/^(?:검색창에(?:다가)?\s*)?(.+?)\s*(?:을|를)?\s*(?:검색|찾아|조회)(?:하|한|해|해서|하고|해줘|봐)?$/);
      if (srchM && !/결과|목록|본문|버튼|클릭|눌러/.test(srchM[1])) {
        const q = cleanQuotes(srchM[1].replace(/^(?:검색어(?:로)?)\s*/, ''));
        if (q) {
          steps.push({ op: 'type', targetHint: '검색 search query q', value: q, submit: true });
          continue;
        }
      }

      // 8. Ledger Pair Shortcut ("점심값 12000 입력")
      const ledgerM = cl.match(/^([가-힣A-Za-z0-9_]+(?:\s+[가-힣A-Za-z]+)?)\s+(-?\d[\d,]*)\s*원?\s*(?:을|를)?\s*(?:입력|넣|기입|채우|적)/);
      if (ledgerM) {
        const itemLabel = cleanQuotes(ledgerM[1]);
        const amtNum = ledgerM[2].replace(/,/g, '');
        steps.push({ op: 'type', targetHint: '항목 이름 제목 메모 내용', value: itemLabel, submit: false });
        steps.push({ op: 'type', targetHint: '금액 원 가격 숫자 비용', value: amtNum, submit: false });
        continue;
      }

      // 9. Field Typing ("검색창에 서울 날씨 입력하고", "custname에 홍길동 입력", "아이디 칸에 admin 치고 엔터")
      const fieldTypeM = cl.match(/^(?:([가-힣A-Za-z0-9_\s]{1,22}?)\s*(?:칸|란|창|필드|입력창|박스)?에(?:다가)?\s+)?['"“”‘’]?([^'"“”‘’]+?)['"“”‘’]?\s*(?:을|를)?\s*(?:입력|타이핑|기입|채우|채운|치고|쳐서|쳐|적어|넣어)/);
      if (fieldTypeM) {
        const rawHint = cleanQuotes(fieldTypeM[1] || '입력 텍스트 검색 항목');
        const val = cleanQuotes(fieldTypeM[2]);
        const isNumOnly = /^-?\d[\d,]*\s*원?$/.test(val);
        const hint = (isNumOnly && (!fieldTypeM[1] || /값|비|원|금|돈/.test(rawHint)))
          ? `${rawHint} 금액 원 가격 숫자 amount amt`
          : rawHint;
        const cleanVal = isNumOnly ? val.replace(/[,원\s]/g, '') : val;
        const wantsEnter = /엔터|enter|제출/.test(cl);
        if (cleanVal) {
          if (isNumOnly && fieldTypeM[1] && !/금액|숫자|가격|원|검색|창|칸|필드/.test(rawHint)) {
            steps.push({ op: 'type', targetHint: '항목 이름 제목 내역 내용 memo desc', value: rawHint, submit: false });
          }
          steps.push({ op: 'type', targetHint: hint, value: cleanVal, submit: wantsEnter });
          continue;
        }
      }

      // 10. Ordinal Link / Result / Button Click ("첫 번째 링크 클릭", "2번째 결과 들어가", "세 번째 버튼 눌러")
      const ordM = cl.match(/(첫\s*번째|두\s*번째|세\s*번째|네\s*번째|다섯\s*번째|\d+\s*번째|1\s*위|맨\s*위)\s*(?:검색\s*)?(결과|링크|사이트|글|문서|항목|버튼|탭|카드)?(?:을|를|에)?\s*(?:클릭|눌러|누른|누르|들어가|열어|터치)/);
      if (ordM) {
        const rank = parseOrdinalRank(ordM[1]);
        const kindWord = ordM[2] || '링크';
        steps.push({ op: 'click_rank', rank, onlyButtons: /버튼/.test(kindWord), targetHint: `${rank}번째 ${kindWord}` });
        continue;
      }

      // 11. Named Button / Link / Tab Click ("추가 버튼 누른 뒤", "뉴스 탭 클릭해줘", "제출 눌러")
      const clickM = cl.match(/^(.+?)\s*(?:버튼|링크|탭|메뉴|아이콘|글|문서)?(?:을|를|에)?\s*(?:클릭한?|클릭해(?:줘|봐)?|눌러(?:줘|봐|서)?|누른|누르|들어가(?:줘|서)?|터치해?|실행해)/);
      if (clickM) {
        const btnHint = cleanQuotes(clickM[1].replace(/\s*(?:버튼|링크|탭|메뉴|아이콘)$/, '').trim());
        if (btnHint) {
          steps.push({ op: 'click', targetHint: btnHint });
          continue;
        }
      }

      // 12. DOM Extraction / Inspection
      if (/(?:읽어|긁어|추출|뽑아|가져와|알려줘|보여줘|확인해|요약|분석)/.test(cl)) {
        const mode = /표|테이블|csv/i.test(cl)
          ? 'table'
          : (/버튼|입력창|컨트롤|제어\s*요소/.test(cl) ? 'controls' : (/목록|리스트|링크|레포|인기글/.test(cl) ? 'links' : (/잔액|합계|총액|지출|수입|결과|값|시간|기온|날씨|주가/.test(cl) ? 'stats' : 'summary')));
        steps.push({ op: 'extract', targetHint: cl, mode });
      }
    }

    if (!steps.some(s => s.op === 'extract')) {
      steps.push({ op: 'extract', targetHint: '최종 화면 상태 검증', mode: 'summary' });
    }

    return {
      kind: 'mission',
      raw,
      target,
      steps
    };
  }

  /* ---------------- 3. Live DOM Element Scorer & 10-Op Actuator ---------------- */
  function getElementDescriptor(doc, el) {
    if (!el) return '';
    const parts = [];
    const push = v => { if (v) parts.push(String(v)); };
    push(el.innerText || el.textContent);
    push(el.getAttribute && el.getAttribute('placeholder'));
    push(el.getAttribute && el.getAttribute('aria-label'));
    push(el.getAttribute && el.getAttribute('name'));
    push(el.getAttribute && el.getAttribute('title'));
    push(el.getAttribute && el.getAttribute('value'));
    push(el.id);
    push(el.className);
    if (el.id && doc && doc.querySelector) {
      try {
        const lbl = doc.querySelector(`label[for="${el.id.replace(/"/g, '')}"]`);
        if (lbl) push(lbl.innerText || lbl.textContent);
      } catch (_) {}
    }
    if (el.closest) {
      try {
        const parentLbl = el.closest('label');
        if (parentLbl) push(parentLbl.innerText || parentLbl.textContent);
      } catch (_) {}
    }
    return parts.join(' ').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function scoreElementForStep(doc, el, step, kind) {
    const desc = getElementDescriptor(doc, el);
    const hint = String(step.targetHint || '').toLowerCase();
    const val = String(step.value || '').toLowerCase();
    let score = 0;

    const tag = String(el.tagName || '').toLowerCase();
    const type = String((el.getAttribute && el.getAttribute('type')) || '').toLowerCase();

    if (kind === 'input') {
      if (/^-?\d+(\.\d+)?$/.test(val) && /금액|원|가격|숫자|비용|amount|amt/.test(hint)) {
        if (type === 'number') score += 35;
      } else if (type === 'search' && /검색|search|query|q/.test(hint)) {
        score += 32;
      } else if (type === 'text' || type === 'search' || tag === 'textarea' || type === '') {
        score += 12;
      }
    }

    const tokens = hint.split(/[\s,/]+/).filter(Boolean);
    for (const tk of tokens) {
      if (desc.includes(tk)) score += 22;
      for (const [pattern, expansions] of SYNONYM_GROUPS) {
        if (new RegExp(pattern, 'i').test(tk)) {
          for (const ex of expansions) {
            if (desc.includes(ex.toLowerCase())) score += 9;
          }
        }
      }
    }
    return score;
  }

  function extractDOMSnapshot(doc) {
    if (!doc) return { title: '', stats: [], headings: [], items: [], tables: [], controls: { inputs: [], buttons: [], links: [] } };
    const title = String(doc.title || '').trim();
    const statNodes = Array.from(doc.querySelectorAll('.stat, .big, .pill, .temperature_text, .temp, [id*="Sum"], [id*="sum"], [id*="disp"], [id*="res"], [id*="total"], [class*="total"]'));
    const stats = [];
    const seenStat = new Set();
    for (const sn of statNodes) {
      const txt = String(sn.innerText || sn.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt && txt.length <= 55 && !seenStat.has(txt)) { seenStat.add(txt); stats.push(txt); }
    }

    const headings = Array.from(doc.querySelectorAll('h1, h2, h3'))
      .map(h => String(h.innerText || h.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 6);

    const items = Array.from(doc.querySelectorAll('.list .item, article p, main p, .para, .wiki-para, .gh-item, li, p'))
      .map(n => String(n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(s => s.length >= 3)
      .slice(0, 8);

    const tables = Array.from(doc.querySelectorAll('table')).slice(0, 2).map(tb =>
      Array.from(tb.querySelectorAll('tr')).slice(0, 10).map(tr =>
        Array.from(tr.querySelectorAll('th, td')).map(c => String(c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim())
      ).filter(r => r.some(Boolean))
    ).filter(r => r.length > 0);

    // Extract live interactive controls so J.A.R.V.I.S can inspect & report controllable elements on ANY site!
    const inputs = Array.from(doc.querySelectorAll('input, textarea, select')).filter(el => {
      const tp = String((el.getAttribute && el.getAttribute('type')) || 'text').toLowerCase();
      return tp !== 'hidden';
    }).slice(0, 8).map(el => {
      const nm = (el.getAttribute && (el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.getAttribute('name'))) || el.id || el.tagName.toLowerCase();
      const val = el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? '켜짐' : '꺼짐') : (el.value || '');
      return val ? `${nm}="${val}"` : String(nm);
    });

    const buttons = Array.from(doc.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]'))
      .map(b => String(b.innerText || b.textContent || b.value || (b.getAttribute && b.getAttribute('aria-label')) || '').replace(/\s+/g, ' ').trim())
      .filter(s => s.length >= 1 && s.length <= 28)
      .slice(0, 8);

    const links = Array.from(doc.querySelectorAll('a[href]'))
      .map(a => ({
        text: String(a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim(),
        href: (a.getAttribute && a.getAttribute('href')) || ''
      }))
      .filter(l => l.text.length >= 2 && !l.href.startsWith('#') && !l.href.startsWith('javascript:'))
      .slice(0, 8);

    return { title, stats, headings, items, tables, controls: { inputs, buttons, links } };
  }

  function highlightControlledElement(el) {
    if (!el || !el.style) return;
    try {
      if (el.scrollIntoView) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      const prevOutline = el.style.outline;
      const prevShadow = el.style.boxShadow;
      el.style.outline = '2px solid #22d3ee';
      el.style.boxShadow = '0 0 14px rgba(34,211,238,0.75)';
      setTimeout(() => {
        try { el.style.outline = prevOutline; el.style.boxShadow = prevShadow; } catch (_) {}
      }, 1100);
    } catch (_) {}
  }

  function executeStepOnDOM(doc, win, step) {
    if (!doc) return { ok: false, note: '문서(DOM)가 아직 준비되지 않았습니다.' };
    const EvCtor = (win && win.Event) ? win.Event : (typeof Event !== 'undefined' ? Event : function (t) { this.type = t; });

    // 1. Scroll
    if (step.op === 'scroll') {
      const dir = step.direction || 'down';
      const docEl = doc.documentElement || doc.body || {};
      const maxH = Math.max(docEl.scrollHeight || 1200, 800);
      if (win && typeof win.scrollTo === 'function') {
        if (dir === 'bottom') win.scrollTo({ top: maxH, behavior: 'smooth' });
        else if (dir === 'top') win.scrollTo({ top: 0, behavior: 'smooth' });
        else if (typeof win.scrollBy === 'function') win.scrollBy({ top: dir === 'up' ? -380 : 380, behavior: 'smooth' });
      }
      const labelDir = dir === 'bottom' ? '맨 아래로' : (dir === 'top' ? '맨 위로' : (dir === 'up' ? '위로 380px' : '아래로 380px'));
      return { ok: true, el: null, note: `화면 스크롤 [${labelDir}] 이동 완료` };
    }

    // 2. Popup / Banner / Modal Hide or Close
    if (step.op === 'hide') {
      const closeCandidates = Array.from(doc.querySelectorAll('button, a, [role="button"], span, div')).filter(el => {
        const tx = String(el.innerText || el.textContent || (el.getAttribute && el.getAttribute('aria-label')) || '').trim().toLowerCase();
        return /^(닫기|close|×|✕|x|오늘 하루 보지 않기|창닫기)$/i.test(tx);
      });
      if (closeCandidates.length && closeCandidates[0].click) {
        highlightControlledElement(closeCandidates[0]);
        closeCandidates[0].click();
        return { ok: true, el: closeCandidates[0], note: '팝업/배너 닫기 버튼 클릭 완료' };
      }
      const overlays = Array.from(doc.querySelectorAll('[class*="popup"], [class*="modal"], [class*="banner"], [class*="layer"], [id*="popup"], [id*="modal"], [id*="banner"], aside, dialog'));
      if (overlays.length) {
        overlays.forEach(ov => { if (ov && ov.style) ov.style.display = 'none'; });
        return { ok: true, el: overlays[0], note: `방해 요소/배너 ${overlays.length}개 DOM 숨김 완료` };
      }
      return { ok: false, note: '숨길 팝업/배너 요소를 찾지 못했습니다.' };
    }

    // 3. Clear Input
    if (step.op === 'clear') {
      const inputs = Array.from(doc.querySelectorAll('input, textarea')).filter(el => {
        const tp = String((el.getAttribute && el.getAttribute('type')) || 'text').toLowerCase();
        return !['hidden', 'submit', 'button', 'checkbox', 'radio'].includes(tp);
      });
      if (!inputs.length) return { ok: false, note: '비울 입력창을 찾지 못했습니다.' };
      inputs.sort((a, b) => scoreElementForStep(doc, b, step, 'input') - scoreElementForStep(doc, a, step, 'input'));
      const inp = inputs[0];
      inp.value = '';
      try { inp.dispatchEvent(new EvCtor('input', { bubbles: true })); inp.dispatchEvent(new EvCtor('change', { bubbles: true })); } catch (_) {}
      highlightControlledElement(inp);
      return { ok: true, el: inp, note: '입력창 내용을 비웠습니다.' };
    }

    // 4. Checkbox / Radio / Switch Toggle
    if (step.op === 'check') {
      const checks = Array.from(doc.querySelectorAll('input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="switch"]'));
      if (!checks.length) return { ok: false, note: '체크박스/스위치 요소를 찾지 못했습니다.' };
      checks.sort((a, b) => scoreElementForStep(doc, b, step, 'check') - scoreElementForStep(doc, a, step, 'check'));
      const chk = checks[0];
      const desired = step.checked !== false;
      chk.checked = desired;
      if (chk.setAttribute) chk.setAttribute('aria-checked', String(desired));
      try {
        chk.dispatchEvent(new EvCtor('input', { bubbles: true }));
        chk.dispatchEvent(new EvCtor('change', { bubbles: true }));
      } catch (_) {}
      highlightControlledElement(chk);
      const lbl = getElementDescriptor(doc, chk).slice(0, 24) || chk.name || chk.id || '체크박스';
      return { ok: true, el: chk, note: `체크박스 [${lbl}] → ${desired ? '켜짐(☑)' : '꺼짐(☐)'}` };
    }

    // 5. Select Dropdown OR Radio Option Group
    if (step.op === 'select') {
      const vLow = String(step.value || '').toLowerCase();
      const sels = Array.from(doc.querySelectorAll('select'));
      if (sels.length) {
        sels.sort((a, b) => scoreElementForStep(doc, b, step, 'select') - scoreElementForStep(doc, a, step, 'select'));
        for (const sel of sels) {
          const opt = Array.from(sel.options || []).find(o =>
            String(o.text || o.textContent || '').toLowerCase().includes(vLow) ||
            String(o.value || '').toLowerCase().includes(vLow) ||
            (vLow.includes('수입') && o.value === 'inc') ||
            (vLow.includes('지출') && o.value === 'exp')
          );
          if (opt) {
            sel.value = opt.value;
            try { sel.dispatchEvent(new EvCtor('change', { bubbles: true })); } catch (_) {}
            highlightControlledElement(sel);
            return { ok: true, el: sel, note: `드롭다운 [${(opt.text || opt.textContent || opt.value).trim()}] 선택 완료` };
          }
        }
      }
      // Fallback: Radio group matching (e.g., size="medium" on external HTML forms!)
      const radios = Array.from(doc.querySelectorAll('input[type="radio"]'));
      const matchedRadio = radios.find(r => getElementDescriptor(doc, r).includes(vLow) || String(r.value || '').toLowerCase().includes(vLow));
      if (matchedRadio) {
        matchedRadio.checked = true;
        try { matchedRadio.dispatchEvent(new EvCtor('change', { bubbles: true })); } catch (_) {}
        highlightControlledElement(matchedRadio);
        return { ok: true, el: matchedRadio, note: `라디오 옵션 [${step.value}] 선택 완료` };
      }
      return { ok: false, note: `"${step.value}" 선택 옵션을 찾지 못했습니다.` };
    }

    // 6. Type into Input / Textarea / ContentEditable
    if (step.op === 'type') {
      const allInputs = Array.from(doc.querySelectorAll('input, textarea, [contenteditable="true"]')).filter(el => {
        const tp = String((el.getAttribute && el.getAttribute('type')) || 'text').toLowerCase();
        return !['hidden', 'submit', 'button', 'checkbox', 'radio', 'file', 'image'].includes(tp);
      });
      if (!allInputs.length) return { ok: false, note: '입력창(input/textarea)을 찾지 못했습니다.' };
      allInputs.sort((a, b) => scoreElementForStep(doc, b, step, 'input') - scoreElementForStep(doc, a, step, 'input'));
      const inp = allInputs[0];
      const label = (inp.getAttribute && (inp.getAttribute('placeholder') || inp.getAttribute('aria-label') || inp.getAttribute('name'))) || inp.id || inp.tagName;
      if (inp.focus) inp.focus();
      if (inp.getAttribute && inp.getAttribute('contenteditable') === 'true') {
        inp.textContent = String(step.value);
      } else {
        inp.value = String(step.value);
      }
      try {
        inp.dispatchEvent(new EvCtor('input', { bubbles: true }));
        inp.dispatchEvent(new EvCtor('change', { bubbles: true }));
      } catch (_) {}
      highlightControlledElement(inp);

      let triggeredNav = false;
      if (step.submit) {
        const form = inp.form || (inp.closest ? inp.closest('form') : null);
        if (form) {
          const subBtn = form.querySelector ? form.querySelector('button[type="submit"], input[type="submit"], button:not([type="button"])') : null;
          if (subBtn && subBtn.click) {
            subBtn.click();
            triggeredNav = true;
          } else if (form.dispatchEvent) {
            try { form.dispatchEvent(new EvCtor('submit', { bubbles: true, cancelable: true })); triggeredNav = true; } catch (_) {}
          }
        }
      }
      return { ok: true, el: inp, triggeredNav, note: `입력창 [${String(label).slice(0, 24)}] ← "${step.value}"` + (step.submit ? ' (폼 제출·검색 실행)' : '') };
    }

    // 7. Click / Ordinal Click on Buttons, Links, Tabs
    if (step.op === 'click' || step.op === 'click_rank') {
      const btns = Array.from(doc.querySelectorAll('button, input[type="submit"], input[type="button"], a[href], [role="button"], [role="tab"], [onclick]'));
      if (!btns.length) return { ok: false, note: '클릭할 버튼/링크 요소를 찾지 못했습니다.' };
      let btn = btns[0];
      if (step.op === 'click_rank') {
        const pool = step.onlyButtons
          ? btns.filter(b => b.tagName === 'BUTTON' || b.tagName === 'INPUT')
          : btns.filter(b => {
              if (b.tagName !== 'A') return false;
              const h = String((b.getAttribute && b.getAttribute('href')) || '').trim();
              const tx = String(b.innerText || b.textContent || '').trim();
              return h && !h.startsWith('#') && !h.startsWith('javascript:') && tx.length >= 2 && !(b.hasAttribute && b.hasAttribute('data-jvs-internal'));
            });
        btn = pool[Math.max(0, (step.rank || 1) - 1)] || btns[Math.max(0, (step.rank || 1) - 1)] || btns[0];
      } else {
        btns.sort((a, b) => scoreElementForStep(doc, b, step, 'click') - scoreElementForStep(doc, a, step, 'click'));
        btn = btns[0];
      }
      const label = String(btn.innerText || btn.textContent || btn.value || (btn.getAttribute && btn.getAttribute('aria-label')) || btn.id || '요소').replace(/\s+/g, ' ').trim().slice(0, 30);
      const isNavTrigger = btn.tagName === 'A' || String(btn.type || '').toLowerCase() === 'submit' || !!(btn.closest && btn.closest('form'));
      highlightControlledElement(btn);
      if (btn.click) btn.click();
      return { ok: true, el: btn, triggeredNav: isNavTrigger, note: `요소 [${label}] 자율 클릭 완료` };
    }

    // 8. Extract Live DOM State & Controls
    if (step.op === 'extract') {
      const snap = extractDOMSnapshot(doc);
      return { ok: true, el: null, note: '실시간 DOM 상태·컨트롤 스냅샷 수집 완료', extracted: snap };
    }

    return { ok: true, el: null, note: step.op };
  }

  /* ---------------- 4. ZERO-INSTALL REAL EXTERNAL SITE DOM MIRROR & RELAY ENGINE ---------------- */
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
    if (!h || h.startsWith('javascript:') || h.startsWith('#') || h.startsWith('mailto:') || h.startsWith('tel:')) return null;
    try {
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
    const u = String((target && target.url) || '');
    if ((target && target.kind === 'naver') || /naver\.com/i.test(u)) {
      return `https://m.search.naver.com/search.naver?query=${q}`;
    }
    if ((target && (target.kind === 'google' || target.kind === 'ddg')) || /google\.com|duckduckgo\.com/i.test(u)) {
      return `https://html.duckduckgo.com/html/?q=${q}`;
    }
    if ((target && target.kind === 'daum') || /daum\.net/i.test(u)) {
      return `https://m.search.daum.net/search?w=tot&q=${q}`;
    }
    if ((target && target.kind === 'youtube') || /youtube\.com/i.test(u)) {
      return `https://www.youtube.com/results?search_query=${q}`;
    }
    if ((target && target.kind === 'coupang') || /coupang\.com/i.test(u)) {
      return `https://www.coupang.com/np/search?q=${q}`;
    }
    if ((target && target.kind === 'wikipedia') || /ko\.wikipedia\.org/i.test(u)) {
      return `https://ko.wikipedia.org/w/index.php?search=${q}`;
    }
    if ((target && target.kind === 'wikipedia_en') || /en\.wikipedia\.org/i.test(u)) {
      return `https://en.wikipedia.org/w/index.php?search=${q}`;
    }
    if ((target && target.kind === 'baekjoon') || /acmicpc\.net/i.test(u)) {
      if (/^\d{4,6}$/.test(query.trim())) return `https://www.acmicpc.net/problem/${query.trim()}`;
      return `https://www.acmicpc.net/search#q=${q}`;
    }
    return `https://html.duckduckgo.com/html/?q=${q}`;
  }

  async function fetchWithTimeout(f, url, timeoutMs, fetchOpts) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 4800) : null;
    try {
      const opts = Object.assign({}, fetchOpts || {});
      if (ctrl) opts.signal = ctrl.signal;
      const res = await f(url, opts);
      if (timer) clearTimeout(timer);
      if (!res || !res.ok) return null;
      const text = await res.text();
      if (!text || text.length < 20) return null;
      return text;
    } catch (_) {
      if (timer) clearTimeout(timer);
      return null;
    }
  }

  /* 5-Stage Zero-Install CORS Relay Waterfall (Supports GET + POST!) */
  async function fetchExternalPageZeroInstall(targetUrl, options) {
    const opts = options || {};
    const f = opts.fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;

    const method = String(opts.method || 'GET').toUpperCase();
    if (method === 'POST') {
      const postHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };
      const directPost = await fetchWithTimeout(f, targetUrl, 4500, { method: 'POST', headers: postHeaders, body: opts.body || '' });
      if (directPost) {
        return { ok: true, url: targetUrl, relay: 'Direct CORS POST', isMarkdown: false, body: directPost };
      }
      // Fallback: try GET with query string if server accepts query params
      const sep = targetUrl.includes('?') ? '&' : '?';
      const asGetUrl = opts.body ? `${targetUrl}${sep}${opts.body}` : targetUrl;
      return await fetchExternalPageZeroInstall(asGetUrl, { fetcher: f });
    }

    const attempts = [
      { name: 'Direct CORS', buildUrl: u => u, timeout: 2200, isMarkdown: false, jsonWrap: false },
      { name: 'AllOrigins Raw', buildUrl: u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`, timeout: 5200, isMarkdown: false, jsonWrap: false },
      { name: 'AllOrigins JSON', buildUrl: u => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`, timeout: 5200, isMarkdown: false, jsonWrap: true },
      { name: 'CodeTabs Relay', buildUrl: u => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`, timeout: 5500, isMarkdown: false, jsonWrap: false },
      { name: 'Jina Reader Engine', buildUrl: u => `https://r.jina.ai/${u}`, timeout: 6500, isMarkdown: true, jsonWrap: false }
    ];

    for (const strat of attempts) {
      const relayUrl = strat.buildUrl(targetUrl);
      let rawText = await fetchWithTimeout(f, relayUrl, strat.timeout, strat.isMarkdown ? { headers: { Accept: 'text/plain' } } : undefined);
      if (!rawText) continue;
      if (strat.jsonWrap) {
        try {
          const j = JSON.parse(rawText);
          rawText = (j && typeof j.contents === 'string') ? j.contents : '';
        } catch (_) { rawText = ''; }
      }
      if (rawText && rawText.trim().length >= 30) {
        const looksMarkdown = strat.isMarkdown || (!/<html|<body|<div|<form|<p|<h1|<table/i.test(rawText) && /Title:|Markdown Content:/i.test(rawText));
        // Check if raw HTML is a blank client-only JS shell (<div id="root"></div> with zero visible text/forms/links); if so, let Jina Reader render it!
        if (!looksMarkdown && strat.name !== 'Jina Reader Engine') {
          const strippedCheck = rawText
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const hasFormOrInput = /<input|<form|<button|<select|<textarea|<a\s/i.test(rawText);
          if (strippedCheck.length < 25 && !hasFormOrInput) continue;
        }
        return {
          ok: true,
          url: targetUrl,
          relay: strat.name,
          isMarkdown: looksMarkdown,
          body: rawText
        };
      }
    }
    return null;
  }

  /* Universal HTML & Reader-Markdown Parser */
  function parseExternalPageContent(fetched, baseUrl) {
    const raw = String((fetched && fetched.body) || '');
    if (!raw) return { title: baseUrl, url: baseUrl, stats: [], headings: [], items: [], links: [], tables: [], forms: [] };

    if (fetched.isMarkdown) {
      const lines = raw.split(/\r?\n/);
      let title = baseUrl;
      const headings = [];
      const items = [];
      const links = [];
      const stats = [];

      for (const ln of lines) {
        const tm = ln.match(/^Title:\s*(.+)$/i);
        if (tm) { title = tm[1].trim(); continue; }
        const hm = ln.match(/^#{1,3}\s+(.+)$/);
        if (hm) { headings.push(hm[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()); continue; }

        const mdLinkRe = /\[([^\]]{2,90})\]\((https?:\/\/[^)\s]+)\)/g;
        let lm;
        while ((lm = mdLinkRe.exec(ln)) !== null) {
          if (links.length < 20) links.push({ text: lm[1].trim(), href: lm[2].trim() });
        }

        const cleanLn = ln.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`>#]/g, '').trim();
        if (cleanLn.length >= 14 && !/^(URL Source|Markdown Content|Published Time):/i.test(cleanLn)) {
          if (items.length < 10) items.push(cleanLn);
        }
        const statM = cleanLn.match(/(-?\d+(?:\.\d+)?\s*(?:℃|°C|%|원|달러|USD|KRW))/);
        if (statM && stats.length < 4 && !stats.includes(statM[1])) stats.push(statM[1]);
      }
      return { title, url: baseUrl, relay: fetched.relay, stats, headings: headings.slice(0, 8), items, links, tables: [], forms: [] };
    }

    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      doc.querySelectorAll('script, style, noscript, svg, iframe').forEach(n => n.remove());
      const title = String(doc.title || '').replace(/\s+/g, ' ').trim() || baseUrl;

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
          if (links.length >= 18) break;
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
        const inputs = Array.from(fm.querySelectorAll('input[name], textarea[name], select[name]')).map(inp => ({
          name: inp.getAttribute('name'),
          type: String(inp.getAttribute('type') || 'text').toLowerCase(),
          value: inp.getAttribute('value') || '',
          placeholder: inp.getAttribute('placeholder') || ''
        }));
        return { action, method, inputs };
      });

      return { title, url: baseUrl, relay: fetched.relay, stats, headings, items, links, tables, forms };
    }

    // Pure Regex/Tag Fallback for Node.js Unit Tests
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
    while ((am = aRe.exec(cleaned)) !== null && links.length < 18) {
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
      const methodRaw = ((fmm[1].match(/method=["']([^"']+)["']/i) || [])[1] || 'GET').toUpperCase();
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
      forms.push({ action, method: methodRaw, inputs });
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

  /* Universal Injected DOM Bridge Script — Intercepts ALL real <a> clicks & <form> GET/POST submissions inside external HTML! */
  function buildInjectedDomBridgeScript(pageUrl) {
    const safeUrlJson = JSON.stringify(String(pageUrl || ''));
    return [
      '<script data-jvs-bridge="1">(function(){',
      'var BASE=' + safeUrlJson + ';',
      'function abs(h){if(!h)return null;h=String(h).trim();if(!h||h.indexOf("javascript:")===0||h.indexOf("#")===0||h.indexOf("mailto:")===0)return null;try{if(h.indexOf("uddg=")>-1){var m=h.match(/[?&]uddg=([^&]+)/);if(m)return decodeURIComponent(m[1]);}return new URL(h,BASE).href;}catch(e){return h.indexOf("http")===0?h:null;}}',
      'document.addEventListener("click",function(ev){',
      '  var a=ev.target&&ev.target.closest?ev.target.closest("a[href]"):null;',
      '  if(a){var u=abs(a.getAttribute("href"));if(u){ev.preventDefault();ev.stopPropagation();parent.postMessage({type:"JVS_STAGE_NAV",url:u},"*");return;}}',
      '  var btn=ev.target&&ev.target.closest?ev.target.closest("button,input[type=submit],input[type=button],[role=button]"):null;',
      '  if(btn&&!(btn.form||(btn.closest&&btn.closest("form")))){',
      '    var tx=((btn.innerText||btn.value||btn.getAttribute("aria-label")||"")+"").toLowerCase();',
      '    if(/검색|search|찾기|조회|이동|go/.test(tx)){',
      '      var inp=document.querySelector("input[type=search],input[name=q],input[name=query],input[type=text]");',
      '      if(inp&&inp.value){ev.preventDefault();parent.postMessage({type:"JVS_STAGE_SITE_SEARCH",baseUrl:BASE,query:inp.value},"*");}',
      '    }',
      '  }',
      '},true);',
      'document.addEventListener("submit",function(ev){',
      '  var fm=ev.target;if(!fm||fm.tagName!=="FORM")return;',
      '  ev.preventDefault();ev.stopPropagation();',
      '  var act=abs(fm.getAttribute("action")||BASE)||BASE;',
      '  var mth=String(fm.getAttribute("method")||"GET").toUpperCase();',
      '  var pairs=[];',
      '  var els=fm.querySelectorAll("input,select,textarea");',
      '  for(var i=0;i<els.length;i++){',
      '    var el=els[i],nm=el.getAttribute("name");if(!nm||el.disabled)continue;',
      '    var tp=String(el.getAttribute("type")||"text").toLowerCase();',
      '    if((tp==="checkbox"||tp==="radio")&&!el.checked)continue;',
      '    if(tp==="submit"||tp==="button"||tp==="image")continue;',
      '    pairs.push([nm,el.value||""]);',
      '  }',
      '  if(!pairs.length){var anyInp=fm.querySelector("input[type=search],input[type=text],input:not([type])");if(anyInp&&anyInp.value)pairs.push(["q",anyInp.value]);}',
      '  parent.postMessage({type:"JVS_STAGE_FORM_SUBMIT",action:act,method:mth,fields:pairs,baseUrl:BASE},"*");',
      '},true);',
      '})();</script>'
    ].join('');
  }

  /*
   * Transforms REAL fetched external HTML into a Live Controllable Website DOM!
   * - Preserves real <form>, <input>, <select>, <textarea>, <button>, <a href>, tables, and CSS (<base href>)
   * - Strips external <script> & frame-blocking CSP meta tags so srcdoc renders smoothly
   * - Falls back to interactive DOM synthesis ONLY when the upstream returned Reader Markdown
   */
  function buildControllableExternalDOMHtml(fetched, pageUrl, parsedFallback) {
    const page = parsedFallback || parseExternalPageContent(fetched, pageUrl);
    const bridgeScript = buildInjectedDomBridgeScript(pageUrl);

    if (fetched && !fetched.isMarkdown && fetched.body && /<body|<form|<input|<a\s|<div|<p|<table|<h1/i.test(fetched.body)) {
      let html = String(fetched.body)
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi, '$1')
        .replace(/<meta[^>]+http-equiv=["']?(?:Content-Security-Policy|X-Frame-Options|refresh)["']?[^>]*>/gi, '');

      const hasNativeInput = /<input\b[^>]*type=["']?(?:text|search|email|tel|number)["']?|<input\b(?![^>]*type=)|<textarea\b/i.test(html);
      const fallbackControlBar = hasNativeInput
        ? ''
        : `<form data-jvs-QuickBar="1" action="${escapeHtml(pageUrl)}" method="GET" style="display:flex;gap:6px;padding:8px 10px;background:#0f172a;border-bottom:1px solid #334155;position:sticky;top:0;z-index:99999"><input name="q" type="search" placeholder="검색어 입력 (자비스 실시간 입력 제어창)" style="flex:1;padding:6px 10px;border-radius:6px;border:1px solid #38bdf8;background:#fff;color:#0f172a;font-size:13px"><button type="submit" style="padding:6px 12px;border-radius:6px;border:0;background:#0284c7;color:#fff;font-weight:700;cursor:pointer">검색</button></form>`;

      const baseTag = `<base href="${escapeHtml(pageUrl)}"><meta charset="utf-8"><style data-jvs-fit="1">html,body{max-width:100%;overflow-x:auto;}img,video,table{max-width:100%;height:auto;}</style>`;

      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
      } else {
        html = `<!doctype html><html><head>${baseTag}<title>${escapeHtml(page.title)}</title></head><body>${html}</body></html>`;
      }

      if (fallbackControlBar) {
        if (/<body[^>]*>/i.test(html)) html = html.replace(/<body([^>]*)>/i, `<body$1>${fallbackControlBar}`);
        else html = fallbackControlBar + html;
      }

      if (/<\/body>/i.test(html)) {
        html = html.replace(/<\/body>/i, `${bridgeScript}</body>`);
      } else {
        html += bridgeScript;
      }
      return html;
    }

    // Reader-Markdown SPA Fallback -> Synthesize full real DOM controls (<form>, <input>, <button>, <a>) so DOM control still works 100%!
    const statBadges = (page.stats || []).map(s => `<span class="pill">${escapeHtml(s)}</span>`).join(' ');
    const headingCards = (page.headings || []).slice(0, 5).map(h => `<h2 class="hd">📌 ${escapeHtml(h)}</h2>`).join('');
    const itemCards = (page.items || []).map(it => `<p class="para">${escapeHtml(it)}</p>`).join('');
    const tableBlock = (page.tables && page.tables[0])
      ? `<table>${page.tables[0].map((r, ri) => `<tr>${r.map(c => ri === 0 ? `<th>${escapeHtml(c)}</th>` : `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</table>`
      : '';
    const linkCards = (page.links || []).slice(0, 14).map((lk, idx) =>
      `<a class="lk" href="${escapeHtml(lk.href)}"><b>[${idx + 1}] ${escapeHtml(lk.text)}</b><span>${escapeHtml(lk.href)}</span></a>`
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
      '.hd{font-weight:700;color:#bae6fd;margin:6px 0;font-size:14px}',
      '.para{background:#111c33;border:1px solid #1e293b;border-radius:8px;padding:8px 10px;margin:0 0 7px;color:#cbd5e1}',
      'table{width:100%;border-collapse:collapse;margin:8px 0;font-size:12.5px}',
      'th,td{padding:6px 8px;border:1px solid #1e293b;text-align:left}',
      'th{background:#0f172a;color:#7dd3fc}',
      '.sec{font-size:12px;color:#94a3b8;margin:10px 0 6px;font-weight:700}',
      '.lk{display:block;padding:8px 10px;border-radius:8px;background:#0f172a;border:1px solid #1e293b;margin-bottom:6px;color:#7dd3fc;text-decoration:none;cursor:pointer}',
      '.lk:hover{border-color:#22d3ee;background:#13203a}',
      '.lk span{display:block;font-size:11px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}',
      '</style></head><body>',
      `<form class="top-search" action="https://html.duckduckgo.com/html/" method="GET"><input name="q" type="search" placeholder="검색창 (자비스 실시간 타이핑·검색 제어)"><button type="submit">검색</button></form>`,
      '<h1>🌐 ' + escapeHtml(page.title) + '</h1>',
      statBadges ? `<div class="pills">${statBadges}</div>` : '',
      headingCards,
      itemCards || '<p class="para">외부 사이트 DOM 요소를 불러왔습니다. 링크 클릭·입력·스크롤 제어가 가능합니다.</p>',
      tableBlock,
      linkCards ? `<div class="sec">🔗 클릭 제어 가능한 링크 (${(page.links || []).slice(0, 14).length}개)</div>${linkCards}` : '',
      bridgeScript,
      '</body></html>'
    ].join('');
  }

  /* Navigate to ANY external URL (GET or Form Submit POST/GET) and return Live Controllable DOM */
  async function navigateZeroInstallUrl(targetUrl, options) {
    const opts = options || {};
    const fetched = await fetchExternalPageZeroInstall(targetUrl, opts);
    if (!fetched) return null;
    const parsed = parseExternalPageContent(fetched, fetched.url || targetUrl);
    const stageHtml = buildControllableExternalDOMHtml(fetched, fetched.url || targetUrl, parsed);
    return { ok: true, url: fetched.url || targetUrl, relay: fetched.relay, parsed, stageHtml };
  }

  async function submitExternalFormZeroInstall(formMsg, options) {
    const opts = options || {};
    const action = String((formMsg && formMsg.action) || (formMsg && formMsg.baseUrl) || '');
    const method = String((formMsg && formMsg.method) || 'GET').toUpperCase();
    const pairs = Array.isArray(formMsg && formMsg.fields) ? formMsg.fields : [];

    // Check if this is a site-search on a known portal (Naver/Daum/Google/Wikipedia)
    if (pairs.length === 1 && /^(q|query|search|search_query|keyword)$/i.test(pairs[0][0])) {
      const knownSearch = buildSearchUrlForSite({ kind: 'external', url: action }, pairs[0][1]);
      if (/naver\.com|daum\.net|duckduckgo\.com|wikipedia\.org|youtube\.com|coupang\.com/i.test(action)) {
        return await navigateZeroInstallUrl(knownSearch, opts);
      }
    }

    const qs = pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    if (method === 'POST') {
      return await navigateZeroInstallUrl(action, Object.assign({}, opts, { method: 'POST', body: qs }));
    }
    const sep = action.includes('?') ? '&' : '?';
    const fullGetUrl = qs ? `${action}${sep}${qs}` : action;
    return await navigateZeroInstallUrl(fullGetUrl, opts);
  }

  /* Multi-Hop + Live DOM Control Mission Executor for External Sites */
  async function executeZeroInstallExternalMission(mission, options) {
    const opts = options || {};
    const logs = [];
    let currentUrl = mission.target.url;
    let page = null;
    let fetched = null;

    const actionSteps = mission.steps.filter(s => s.op !== 'goto' && s.op !== 'extract');
    const firstStep = actionSteps[0];

    // Check if the user is filling out a custom HTML form on a specific external URL (e.g. httpbin.org/forms/post)
    const hasCustomFormFill = actionSteps.some(s =>
      s.op === 'check' ||
      s.op === 'select' ||
      (s.op === 'type' && !/검색|search|query|^q$/i.test(s.targetHint || ''))
    );

    if (hasCustomFormFill) {
      // Load the REAL external form page first, then let LIVE PILOT physically execute all DOM steps (type/select/check/click) live on screen!
      fetched = await fetchExternalPageZeroInstall(currentUrl, opts);
      if (!fetched) return null;
      page = parseExternalPageContent(fetched, currentUrl);
      logs.push(`외부 사이트 실물 DOM 로드 (${fetched.relay}): ${currentUrl}`);
      for (const st of actionSteps) {
        if (st.op === 'type') logs.push(`실시간 DOM 입력 [${st.targetHint}] ← "${st.value}"`);
        else if (st.op === 'select') logs.push(`실시간 DOM 선택 [${st.targetHint}] → "${st.value}"`);
        else if (st.op === 'check') logs.push(`실시간 체크박스 제어 [${st.targetHint}] → ${st.checked ? '켜짐' : '꺼짐'}`);
        else if (st.op === 'click') logs.push(`실시간 버튼 클릭 [${st.targetHint}]`);
        else logs.push(`실시간 DOM 제어 [${st.op}]`);
      }
      const stageHtml = buildControllableExternalDOMHtml(fetched, currentUrl, page);
      return {
        ok: true,
        siteTitle: page.title || mission.target.name,
        liveUrl: currentUrl,
        relay: fetched.relay,
        stageHtml,
        liveDomSteps: actionSteps.concat([{ op: 'extract', mode: 'summary' }]),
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

    // Fast Portal Search + Multi-Hop Link Click + Live Post-Load DOM Control (scroll / hide / type / click)
    let stepStartIdx = 0;
    const directSearchUrl = (firstStep && firstStep.op === 'type' && firstStep.value)
      ? buildSearchUrlForSite(mission.target, firstStep.value)
      : null;

    if (directSearchUrl && /naver|google|ddg|daum|youtube|coupang|wikipedia|baekjoon/.test(mission.target.kind)) {
      currentUrl = directSearchUrl;
      fetched = await fetchExternalPageZeroInstall(currentUrl, opts);
      if (!fetched) return null;
      page = parseExternalPageContent(fetched, currentUrl);
      logs.push(`${mission.target.name} 검색창에 "${firstStep.value}" 입력 및 검색 실행 (${fetched.relay})`);
      stepStartIdx = 1;
    } else {
      fetched = await fetchExternalPageZeroInstall(currentUrl, opts);
      if (!fetched) return null;
      page = parseExternalPageContent(fetched, currentUrl);
      logs.push(`외부 사이트 접속 완료 (${fetched.relay}): ${currentUrl}`);
    }

    const postLoadDomSteps = [];

    for (let i = stepStartIdx; i < actionSteps.length; i++) {
      const st = actionSteps[i];

      if (st.op === 'type' && st.value) {
        let nextUrl = buildSearchUrlForSite({ kind: 'external', url: currentUrl }, st.value);
        if (page.forms && page.forms.length > 0) {
          const fm = page.forms[0];
          const textInp = fm.inputs.find(inp => !['hidden', 'submit', 'button'].includes(inp.type)) || { name: 'q' };
          const params = [];
          for (const inp of fm.inputs) {
            if (inp.type === 'hidden' && inp.name) params.push(`${encodeURIComponent(inp.name)}=${encodeURIComponent(inp.value)}`);
          }
          params.push(`${encodeURIComponent(textInp.name || 'q')}=${encodeURIComponent(st.value)}`);
          const sep = fm.action.includes('?') ? '&' : '?';
          nextUrl = `${fm.action}${sep}${params.join('&')}`;
        }
        const hopFetch = await fetchExternalPageZeroInstall(nextUrl, opts);
        if (hopFetch) {
          currentUrl = nextUrl;
          fetched = hopFetch;
          page = parseExternalPageContent(fetched, currentUrl);
          logs.push(`검색폼 ["${st.value}"] 제출 → 결과 DOM 전환 완료`);
        }
        continue;
      }

      if (st.op === 'click_rank' && page.links && page.links.length > 0) {
        const idx = Math.min(page.links.length - 1, Math.max(0, (st.rank || 1) - 1));
        const chosen = page.links[idx];
        if (chosen && chosen.href) {
          const hopFetch = await fetchExternalPageZeroInstall(chosen.href, opts);
          if (hopFetch) {
            currentUrl = chosen.href;
            fetched = hopFetch;
            page = parseExternalPageContent(fetched, currentUrl);
            logs.push(`[${st.rank || 1}번째 링크] "${chosen.text.slice(0, 32)}" 자율 클릭 → 이동 완료`);
            continue;
          }
        }
      }

      if (st.op === 'click' && page.links && page.links.length > 0) {
        const hintLow = String(st.targetHint || '').toLowerCase();
        const matchedLink = page.links.find(l => l.text.toLowerCase().includes(hintLow)) ||
          page.links.find(l => hintLow.split(/\s+/).some(tk => tk.length >= 2 && l.text.toLowerCase().includes(tk)));
        if (matchedLink && matchedLink.href) {
          const hopFetch = await fetchExternalPageZeroInstall(matchedLink.href, opts);
          if (hopFetch) {
            currentUrl = matchedLink.href;
            fetched = hopFetch;
            page = parseExternalPageContent(fetched, currentUrl);
            logs.push(`링크 ["${matchedLink.text.slice(0, 32)}"] 자율 클릭 → 이동 완료`);
            continue;
          }
        }
      }

      // Remaining in-page DOM operations (scroll, hide banner/popup, check, select, non-link button click) run live in iframe!
      postLoadDomSteps.push(st);
    }

    const stageHtml = buildControllableExternalDOMHtml(fetched, currentUrl, page);
    return {
      ok: true,
      siteTitle: page.title || mission.target.name,
      liveUrl: currentUrl,
      relay: fetched.relay,
      stageHtml,
      liveDomSteps: postLoadDomSteps,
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
    if (!typeStep) return null; // If user just said "위키백과 열어줘", let the full controllable DOM mirror handle it!
    const query = typeStep.value;
    const apiUrl = `${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=1&format=json&origin=*`;
    const r = await f(apiUrl);
    if (!r || !r.ok) return null;
    const data = await r.json();
    const hits = (data && data.query && Array.isArray(data.query.search)) ? data.query.search.slice(0, 6) : [];
    const stripTags = h => String(h || '').replace(/<[^>]+>/g, '');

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
      headings: chosenHit ? [chosenHit.title] : [],
      items: [leadSummary, ...hits.map(h => `${h.title} — ${stripTags(h.snippet)}`)].filter(Boolean),
      links: hits.map(h => ({ text: h.title, href: `${host}/wiki/${encodeURIComponent(h.title)}` })),
      tables: []
    };

    const liveUrl = `${host}/wiki/${encodeURIComponent(chosenHit ? chosenHit.title : query)}`;
    return {
      ok: true,
      siteTitle: pageObj.title,
      liveUrl,
      stageHtml: buildControllableExternalDOMHtml({ isMarkdown: true, body: '' }, liveUrl, pageObj),
      extracted: pageObj
    };
  }

  async function fetchLiveGitHubPortal(mission, fetcher) {
    const f = fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;
    const typeStep = mission.steps.find(s => s.op === 'type');
    if (!typeStep) return null;
    const query = typeStep.value;
    const apiUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=6`;
    const r = await f(apiUrl);
    if (!r || !r.ok) return null;
    const data = await r.json();
    const repos = Array.isArray(data && data.items) ? data.items.slice(0, 6) : [];

    const pageObj = {
      title: `GitHub 검색: ${query}`,
      stats: [`총 ${(data && data.total_count ? Number(data.total_count).toLocaleString() : repos.length)}개 레포지토리`],
      headings: [`GitHub 인기 레포지토리: ${query}`],
      items: repos.map(rp => `${rp.full_name} (★${rp.stargazers_count}) — ${rp.description || '설명 없음'}`),
      links: repos.map(rp => ({ text: `${rp.full_name} (★${rp.stargazers_count})`, href: rp.html_url })),
      tables: []
    };

    return {
      ok: true,
      siteTitle: pageObj.title,
      liveUrl: `https://github.com/search?q=${encodeURIComponent(query)}`,
      stageHtml: buildControllableExternalDOMHtml({ isMarkdown: true, body: '' }, `https://github.com/search?q=${encodeURIComponent(query)}`, pageObj),
      extracted: pageObj
    };
  }

  /* ---------------- 6. Optional Extension ZIP Builder & Bridge Ping ---------------- */
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function makeZipBytes(files) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const dataBytes = enc.encode(f.content);
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centralParts.push(ch);

      offset += lh.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    const total = offset + centralSize + eocd.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  }

  function buildExtensionZipBytes() {
    const manifest = JSON.stringify({
      manifest_version: 3,
      name: 'J.A.R.V.I.S Autonomous Web-Pilot Bridge',
      version: '20.54.0',
      description: 'Optional private-cookie tab bridge for J.A.R.V.I.S.',
      permissions: ['tabs', 'scripting', 'activeTab'],
      host_permissions: ['<all_urls>'],
      background: { service_worker: 'background.js' },
      content_scripts: [{ matches: ['<all_urls>'], js: ['bridge.js'], run_at: 'document_idle' }]
    }, null, 2);
    const bridgeJs = `window.addEventListener('message',e=>{if(e.source!==window||!e.data||e.data.source!=='JVS_PAGE')return;if(e.data.type==='JVS_WEB_PILOT_PING'){window.postMessage({source:'JVS_EXT',type:'JVS_WEB_PILOT_PONG',reqId:e.data.reqId,version:'20.54.0'},'*');return;}chrome.runtime.sendMessage(e.data,res=>window.postMessage({source:'JVS_EXT',type:'JVS_WEB_PILOT_RESULT',reqId:e.data.reqId,payload:res||null},'*'));});`;
    const bgJs = `chrome.runtime.onMessage.addListener((msg,s,send)=>{if(!msg||msg.type!=='JVS_WEB_PILOT_RUN')return false;send({ok:true});return true;});`;
    return makeZipBytes([
      { name: 'manifest.json', content: manifest },
      { name: 'bridge.js', content: bridgeJs },
      { name: 'background.js', content: bgJs }
    ]);
  }

  function pingExtensionBridge(timeoutMs) {
    if (typeof window === 'undefined' || typeof window.postMessage !== 'function') return Promise.resolve(false);
    return new Promise(resolve => {
      const reqId = 'ping_' + Date.now();
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        resolve(false);
      }, timeoutMs || 180);
      function onMsg(e) {
        if (!e.data || e.data.source !== 'JVS_EXT' || e.data.reqId !== reqId) return;
        if (e.data.type === 'JVS_WEB_PILOT_PONG') {
          done = true;
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          resolve(true);
        }
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ source: 'JVS_PAGE', type: 'JVS_WEB_PILOT_PING', reqId }, '*');
    });
  }

  function formatExtractedBlock(ext) {
    if (!ext) return '';
    const lines = [];
    if (ext.title) lines.push(`· 📄 페이지 제목: **${ext.title}**`);
    if (ext.stats && ext.stats.length) lines.push(`· 📊 핵심 수치: **${ext.stats.slice(0, 4).join(' · ')}**`);
    if (ext.headings && ext.headings.length) lines.push(`· 📌 주요 헤딩: ${ext.headings.slice(0, 4).join(' | ')}`);
    if (ext.items && ext.items.length) {
      lines.push(`· 📝 본문/항목 추출:`);
      ext.items.slice(0, 5).forEach((it, idx) => lines.push(`  ${idx + 1}. ${it.slice(0, 150)}`));
    }
    if (ext.tables && ext.tables[0] && ext.tables[0].length) {
      lines.push(`· 📋 표 데이터 (${ext.tables[0].length}행): ${ext.tables[0].slice(0, 3).map(r => r.join(' / ')).join(' | ')}`);
    }
    if (ext.controls) {
      const cParts = [];
      if (ext.controls.inputs && ext.controls.inputs.length) cParts.push(`입력창(${ext.controls.inputs.slice(0, 3).join(', ')})`);
      if (ext.controls.buttons && ext.controls.buttons.length) cParts.push(`버튼(${ext.controls.buttons.slice(0, 4).join(', ')})`);
      if (ext.controls.links && ext.controls.links.length) cParts.push(`링크 ${ext.controls.links.length}개`);
      if (cParts.length) lines.push(`· 🎛️ 제어 가능한 DOM 요소: ${cParts.join(' · ')}`);
    }
    return lines.join('\n');
  }

  /* ---------------- 7. Main Orchestrator ---------------- */
  async function executeWebMission(rawText, options) {
    const opts = options || {};
    const mission = parseWebMission(rawText);

    if (mission.kind === 'status') {
      return {
        ok: true,
        kind: 'webpilot_status',
        reply: [
          `🛰️ **J.A.R.V.I.S 무설치 실물 사이트 DOM 제어 엔진 (Web-Pilot v3 · v20.54)**`,
          `· 실행 방식: **기존 링크 직결 · 키위/확장팩 설치 0개** (실제 외부 사이트 HTML DOM 미러 + 실시간 폼·입력·클릭·스크롤 제어)`,
          `· 지원 제어 명령 (열려있는 외부 사이트에도 그대로 연속 명령 가능!):`,
          `  1. **사이트 접속·검색**: \`"네이버 가서 서울 날씨 검색해줘"\` / \`"백준 1000번 열어줘"\``,
          `  2. **실시간 입력·폼 제출**: \`"검색창에 코스피 입력하고 검색 버튼 눌러줘"\` / \`"https://httpbin.org/forms/post 가서 custname에 홍길동 입력하고 제출 버튼 눌러줘"\``,
          `  3. **링크·탭·버튼 자율 클릭**: \`"첫 번째 링크 클릭해줘"\` / \`"뉴스 탭 눌러줘"\``,
          `  4. **스크롤·체크박스·드롭다운·팝업 제거**: \`"아래로 스크롤해줘"\` / \`"체크박스 켜줘"\` / \`"팝업 닫아줘"\``
        ].join('\n'),
        actions: []
      };
    }

    // 0. IN-PLACE LIVE CONTROL ON CURRENTLY OPEN SITE STAGE (External OR Local!)
    if (mission.target.kind === 'current_stage' && typeof opts.liveStageExecutor === 'function') {
      const domSteps = mission.steps.filter(s => s.op !== 'goto');
      const liveExecRes = await opts.liveStageExecutor(domSteps);
      if (liveExecRes && liveExecRes.ok) {
        return {
          ok: true,
          kind: 'webpilot_inplace_control',
          transport: 'inplace_live_dom',
          mission,
          stageTitle: liveExecRes.title || '현재 열린 사이트',
          stageUrl: liveExecRes.url || '',
          extracted: liveExecRes.extracted,
          reply: [
            `🛰️ **현재 열린 사이트 실시간 DOM 제어 완료** (\`🟢 기존 창 직접 조작\`)`,
            liveExecRes.url ? `· 현재 주소: \`${liveExecRes.url}\`` : '',
            `· 실행된 조작 (${(liveExecRes.logs || []).length}단계):`,
            ...(liveExecRes.logs || []).map((l, idx) => `  ${idx + 1}. ${l}`),
            formatExtractedBlock(liveExecRes.extracted)
          ].filter(Boolean).join('\n'),
          actions: []
        };
      }
    }

    // 1. External Websites (Naver, Google, Baekjoon, Wikipedia, GitHub, httpbin, ANY https:// URL!)
    const isExternalTarget = ['wikipedia', 'wikipedia_en', 'github', 'naver', 'google', 'ddg', 'youtube', 'coupang', 'daum', 'baekjoon', 'external'].includes(mission.target.kind);

    if (isExternalTarget) {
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
              stageSteps: mission.steps.filter(s => ['scroll', 'hide', 'check', 'select'].includes(s.op)),
              extracted: wikiRes.extracted,
              reply: [
                `🛰️ **자비스 무설치 웹-파일럿 접속·제어 완료** (\`🟢 위키백과 실시간 제어 모드\`)`,
                `· 접속 주소: \`${wikiRes.liveUrl}\``,
                formatExtractedBlock(wikiRes.extracted),
                `· 💡 이어서 \`"첫 번째 링크 클릭해줘"\`, \`"검색창에 양자역학 입력하고 검색 눌러줘"\`, \`"아래로 스크롤해줘"\`라고 명령하면 저 창을 그대로 제어합니다!`
              ].join('\n'),
              actions: [
                { type: 'live_stage', label: '🖥️ 라이브 사이트 제어창', html: wikiRes.stageHtml, title: wikiRes.siteTitle, url: wikiRes.liveUrl, steps: [] },
                { type: 'link', label: '🌐 원본 사이트 열기', url: wikiRes.liveUrl }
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
                `🛰️ **자비스 무설치 웹-파일럿 접속·제어 완료** (\`🟢 GitHub 실시간 제어 모드\`)`,
                `· 접속 주소: \`${ghRes.liveUrl}\``,
                formatExtractedBlock(ghRes.extracted),
                `· 💡 이어서 \`"첫 번째 링크 클릭해줘"\` 또는 \`"검색창에 다른 키워드 입력하고 검색 눌러줘"\`로 바로 제어하세요!`
              ].join('\n'),
              actions: [
                { type: 'live_stage', label: '🖥️ 라이브 사이트 제어창', html: ghRes.stageHtml, title: ghRes.siteTitle, url: ghRes.liveUrl, steps: [] },
                { type: 'link', label: '🐙 GitHub 원본 열기', url: ghRes.liveUrl }
              ]
            };
          }
        } catch (_) {}
      }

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
          stageSteps: zeroRes.liveDomSteps || [],
          extracted: zeroRes.extracted,
          reply: [
            `🛰️ **자비스 무설치 웹-파일럿 외부 사이트 자율 접속·제어 완료** (\`🟢 ${zeroRes.relay} 실물 DOM · 설치 0개\`)`,
            `· 접속 주소: \`${zeroRes.liveUrl}\``,
            `· 자율 수행 단계:`,
            ...zeroRes.logs.map((l, idx) => `  ${idx + 1}. ${l}`),
            formatExtractedBlock(zeroRes.extracted),
            `· 💡 **연속 사이트 제어 가능**: 이제 채팅창에 \`"첫 번째 링크 클릭해줘"\`, \`"검색창에 ~ 입력하고 검색 눌러"\`, \`"아래로 스크롤해줘"\`, \`"팝업 닫아줘"\`라고 치면 위 사이트를 실시간으로 조작합니다!`
          ].filter(Boolean).join('\n'),
          actions: [
            { type: 'live_stage', label: '🖥️ 라이브 사이트 제어창', html: zeroRes.stageHtml, title: zeroRes.siteTitle, url: zeroRes.liveUrl, steps: zeroRes.liveDomSteps || [] },
            { type: 'link', label: '🌐 원본 탭 열기', url: zeroRes.liveUrl }
          ]
        };
      }

      const qStep = mission.steps.find(s => s.op === 'type' && s.value);
      const fallbackUrl = (qStep && buildSearchUrlForSite(mission.target, qStep.value)) || mission.target.url;
      return {
        ok: true,
        kind: 'webpilot_offline_fallback',
        transport: 'offline_deeplink',
        mission,
        directActionUrl: fallbackUrl,
        reply: [
          `⚠️ 현재 오프라인 상태이거나 대상 서버가 외부 응답을 지연하고 있습니다 (\`${mission.target.name}\`).`,
          `· 직통 링크: \`${fallbackUrl}\``
        ].join('\n'),
        actions: [{ type: 'link', label: '🚀 사이트 바로 열기', url: fallbackUrl }]
      };
    }

    // 2. Workspace / Auto-Synthesized Stateful HTML5 Site Control (or fallback if no stage is open yet)
    const ws = opts.ws || {};
    let stageHtml = null;
    let stageFilename = null;
    let stageTitle = mission.target.name;
    let stageUrl = mission.target.url || 'jvs://stage/live';

    if (mission.target.kind === 'current_stage' && opts.currentStageHtml) {
      stageHtml = opts.currentStageHtml;
      stageTitle = opts.currentStageTitle || '현재 라이브 사이트';
      stageUrl = opts.currentStageUrl || stageUrl;
    } else {
      const wsEntries = Object.entries(ws).filter(([k]) => /\.html?$/i.test(k));
      if (wsEntries.length) {
        const keyKw = /가계부/.test(mission.raw) ? '가계부' : (/스톱워치|타이머/.test(mission.raw) ? '스톱워치' : (/단어/.test(mission.raw) ? '단어' : ''));
        const hit = keyKw ? wsEntries.find(([k]) => k.includes(keyKw)) : wsEntries[wsEntries.length - 1];
        if (hit) {
          stageFilename = hit[0];
          stageHtml = String(hit[1] && hit[1].content ? hit[1].content : hit[1]);
        }
      }
      if (!stageHtml && typeof opts.appSynthesizer === 'function') {
        const synthQuery = mission.target.appQuery || mission.raw;
        const appRes = await opts.appSynthesizer(synthQuery);
        if (appRes && appRes.html) {
          stageHtml = appRes.html;
          stageFilename = appRes.filename || 'live-site.html';
          stageTitle = appRes.title || stageTitle;
          if (opts.ws) opts.ws[stageFilename] = stageHtml;
        }
      }
    }

    if (!stageHtml) {
      stageHtml = [
        '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>자비스 라이브 스테이지</title>',
        '<style>body{margin:0;padding:14px;background:#0f172a;color:#f8fafc;font:14px system-ui}input,button,select{padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;margin-right:6px}button{background:#06b6d4;color:#02131d;font-weight:700;border:0;cursor:pointer}.stat{font-size:20px;font-weight:800;color:#38bdf8;margin:10px 0}</style></head><body>',
        '<h1>자비스 범용 제어 스테이지</h1><div class="stat" id="totalSum">대기 중 (0건)</div>',
        '<form id="f"><input id="itemInput" name="item" placeholder="항목·검색어 입력"><input id="amtInput" name="amt" type="number" placeholder="금액·숫자"><button type="submit">추가</button></form>',
        '<ul id="list"></ul>',
        '<script>const f=document.getElementById("f"),ul=document.getElementById("list"),st=document.getElementById("totalSum");let sum=0,cnt=0;f.addEventListener("submit",e=>{e.preventDefault();const t=document.getElementById("itemInput").value||"항목";const n=Number(document.getElementById("amtInput").value||0);cnt++;sum+=n;const li=document.createElement("li");li.className="item";li.textContent=t+(n?(" · "+n.toLocaleString()+"원"):"");ul.prepend(li);st.textContent="총 "+cnt+"건 · 합계 "+sum.toLocaleString()+"원";});</script>',
        '</body></html>'
      ].join('');
    }

    const domSteps = mission.steps.filter(s => s.op !== 'goto');
    const plannedLogs = domSteps.map(st => {
      if (st.op === 'type') return `입력창 [${st.targetHint}] ← "${st.value}" 타이핑`;
      if (st.op === 'click' || st.op === 'click_rank') return `요소 [${st.targetHint}] 자율 클릭`;
      if (st.op === 'select') return `옵션 [${st.value}] 선택`;
      if (st.op === 'check') return `체크박스 [${st.targetHint}] ${st.checked ? '켜기' : '끄기'}`;
      if (st.op === 'scroll') return `화면 스크롤 [${st.direction}]`;
      if (st.op === 'hide') return `팝업/배너 숨기기`;
      if (st.op === 'clear') return `입력창 비우기`;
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
        { type: 'live_stage', label: '🖥️ 라이브 사이트 제어창', html: stageHtml, title: stageTitle, url: stageUrl, steps: domSteps }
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
    buildControllableExternalDOMHtml,
    navigateZeroInstallUrl,
    submitExternalFormZeroInstall,
    executeZeroInstallExternalMission,
    buildExtensionZipBytes,
    pingExtensionBridge,
    executeWebMission
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JVSWebAgent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
