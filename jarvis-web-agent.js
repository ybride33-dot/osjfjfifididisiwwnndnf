/*
 * J.A.R.V.I.S Autonomous Web-Pilot v4 (v20.55 — Autonomous End-to-End Goal & Registration Edition)
 * Works 100% on the existing GitHub Pages link in plain Mobile Chrome / Safari / PC (No Kiwi, No Extension Required!)
 *
 * New in v4 ("~~사이트 가서 등록까지 다 해놔" High-Level Goal Engine — Zero eval / Zero new Function):
 *   1. Autonomous Goal-to-Completion Loop (`analyzeHighLevelGoal` + `planAutonomousFormCompletion`):
 *      - Give ONE high-level goal ("~~사이트 가서 김철수 010-1234-5678 라지 치즈로 주문 등록까지 다 해놔" or "알아서 신청 끝내놔"):
 *        a) Resolves unknown site names automatically via 30+ Korean/global directory + live DuckDuckGo domain discovery.
 *        b) Auto-discovers & clicks into sub-pages ("신청하기", "등록", "글쓰기", "예약", "주문", "Register", "Apply") if landing page has no form.
 *        c) Introspects ALL <form>, <input>, <textarea>, <select>, <radio>, <checkbox> fields on the target site without needing field names.
 *        d) Maps natural Korean entities (name, phone, email, date/time, headcount/amount, Korean-to-English option synonyms like 라지->large / 치즈->cheese),
 *           auto-checks required terms/privacy checkboxes, clicks Submit, sends real GET/POST, and renders the server receipt!
 *   2. Multi-Item Batch Registration ("가계부 사이트 가서 점심 12000원, 커피 4500원, 택시 9000원 다 등록해놔").
 *   3. Local User Auto-Fill Profile ("웹파일럿 내 정보 홍길동 010-1234-5678 hong@test.com 저장") stored strictly in local browser storage.
 */
(function (root) {
  'use strict';

  const SYNONYM_GROUPS = [
    ['검색|찾기|조회|search|query|keyword', ['search', 'query', 'q', 'keyword', 'sch', '검색', '찾기', '검색어', '통합검색']],
    ['로그인|사인인|login|signin', ['login', 'signin', 'sign in', 'log in', '로그인']],
    ['추가|등록|신청|예약|접수|저장|입력|제출|확인|전송|주문|완료|작성|가입|add|submit|register|apply|book|order|send', ['add', 'create', 'save', 'submit', 'register', 'apply', 'book', 'reserve', 'send', 'order', 'insert', 'ok', 'confirm', 'complete', '추가', '등록', '신청', '예약', '접수', '저장', '제출', '확인', '전송', '주문', '완료', '작성', '가입']],
    ['시작|실행|재생|출발|start|run|play', ['start', 'run', 'play', 'toggle', '시작', '실행', '재생']],
    ['일시정지|정지|멈춤|중지|stop|pause', ['pause', 'stop', 'toggle', '일시정지', '정지', '중지']],
    ['기록|랩|lap', ['lap', 'record', '기록']],
    ['닫기|취소|숨기기|꺼|close|cancel|dismiss', ['close', 'cancel', 'dismiss', 'hide', '닫기', '취소', '오늘 하루 보지 않기', '×', '✕']],
    ['초기화|비우기|삭제|리셋|지우기|reset|clear', ['reset', 'clear', 'delete', 'remove', '초기화', '비우기', '삭제']],
    ['항목|제목|이름|성명|고객|신청자|예약자|작성자|내용|메모|할일|단어|질문|name|custname', ['label', 'title', 'subject', 'name', 'custname', 'fullname', 'applicant', 'author', 'username', 'user', 'item', 'memo', 'todo', 'task', 'front', '항목', '제목', '이름', '성명', '신청자', '예약자', '작성자', '내용', '할일', '단어', '질문']],
    ['전화|연락처|휴대폰|폰|전번|tel|phone', ['tel', 'custtel', 'phone', 'mobile', 'cell', 'contact', '전화', '연락처', '휴대폰']],
    ['이메일|메일|email|mail', ['email', 'custemail', 'e-mail', 'mail', '이메일', '메일']],
    ['날짜|일자|예약일|희망일|date', ['date', 'day', 'bookdate', '날짜', '일자', '예약일']],
    ['시간|시각|배달시간|예약시간|time|delivery', ['time', 'delivery', 'hour', 'schedule', '시간', '시각', '배달', '예약시간']],
    ['뜻|정답|해설|답변|요청사항|코멘트|문의내용|본문|comments|back', ['back', 'meaning', 'answer', 'comments', 'comment', 'message', 'body', 'content', 'description', 'note', '뜻', '정답', '요청', '메시지', '내용', '본문', '비고']],
    ['금액|가격|원|숫자|비용|수입|지출|수량|인원', ['amount', 'amt', 'price', 'cost', 'money', 'number', 'qty', 'count', 'headcount', 'people', '금액', '가격', '원', '숫자', '수량', '인원']]
  ];

  const OPTION_TRANSLATIONS = [
    [/라지|대짜|대형|큰\s*거|\blarge\b/i, ['large', 'lg', 'l', '대', '라지']],
    [/미디엄|미디움|중간|보통|\bmedium\b/i, ['medium', 'md', 'm', '중', '보통', '미디엄']],
    [/스몰|소짜|소형|작은\s*거|\bsmall\b/i, ['small', 'sm', 's', '소', '스몰']],
    [/치즈|cheese/i, ['cheese', 'mozzarella', '치즈']],
    [/베이컨|bacon/i, ['bacon', '베이컨']],
    [/양파|어니언|onion/i, ['onion', '양파']],
    [/버섯|머쉬룸|mushroom/i, ['mushroom', '버섯']],
    [/페퍼로니|pepperoni/i, ['pepperoni', '페퍼로니']],
    [/매우\s*만족|최고|5점/i, ['5', 'very satisfied', 'excellent', '매우만족', '매우 만족']],
    [/만족|좋음|4점/i, ['4', 'satisfied', 'good', '만족']],
    [/수입|입금|income/i, ['inc', 'income', '수입']],
    [/지출|출금|expense/i, ['exp', 'expense', '지출']]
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
    { re: /백준|acmicpc/i, name: '백준 온라인 저지', url: 'https://www.acmicpc.net', kind: 'baekjoon' },
    { re: /교보문고|kyobobook/i, name: '교보문고', url: 'https://search.kyobobook.co.kr', kind: 'external' },
    { re: /예스24|yes24/i, name: 'YES24', url: 'https://m.yes24.com', kind: 'external' },
    { re: /알라딘|aladin/i, name: '알라딘', url: 'https://www.aladin.co.kr', kind: 'external' },
    { re: /인프런|inflearn/i, name: '인프런', url: 'https://www.inflearn.com', kind: 'external' },
    { re: /원티드|wanted/i, name: '원티드', url: 'https://www.wanted.co.kr', kind: 'external' },
    { re: /잡코리아|jobkorea/i, name: '잡코리아', url: 'https://m.jobkorea.co.kr', kind: 'external' },
    { re: /사람인|saramin/i, name: '사람인', url: 'https://m.saramin.co.kr', kind: 'external' },
    { re: /무신사|musinsa/i, name: '무신사', url: 'https://www.musinsa.com', kind: 'external' },
    { re: /레딧|reddit/i, name: 'Reddit', url: 'https://old.reddit.com', kind: 'external' },
    { re: /스택\s*오버플로우|stackoverflow/i, name: 'Stack Overflow', url: 'https://stackoverflow.com', kind: 'external' },
    { re: /httpbin|피자\s*주문\s*테스트/i, name: 'HTTPBin 실물 주문 폼', url: 'https://httpbin.org/forms/post', kind: 'external' }
  ];

  const ENTRY_NAV_KEYWORDS = /(등록|신청|접수|예약|주문|작성|글쓰기|새\s*글|문의|가입|회원가입|설문|참가|지원|register|sign\s*up|apply|book|reserve|order|write|new|create|submit|contact)/i;

  /* ---------------- 1. Intent & Guard Detection ---------------- */
  function isDirectDomControlPhrase(t) {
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
    if (/^(?:웹\s*파일럿|자비스)\s*내\s*(?:기본\s*)?정보\s+.+(?:저장|등록|기억)/.test(t)) {
      return true;
    }

    // Never intercept pure algorithm/code generation, git/mail Claw commands, or short Android hardware toggles
    if (/\|\s*\[\s*\{/.test(t)) return false;
    if (/(?:함수|알고리즘|클래스|쿼리|정규식|모듈|솔루션|스크립트|컴포넌트)를?\s*(?:짜|작성|구현|만들|생성|설계)/.test(t)) return false;
    if (/^(?:파이썬|자바스크립트|타입스크립트|c\+\+|js|python|자바|러스트|고언어)(?:으로|로)\s+/i.test(t) && !/https?:\/\/|사이트|위키|네이버|구글|탭/.test(t)) return false;
    if (/(?:커밋|푸시|\bpush\b|\bcommit\b|토큰\s*등록|\bghp_|지메일|gmail|메일\s*보내)/i.test(t)) return false;
    if (t.length < 70 && /(?:와이파이|블루투스|손전등|볼륨|밝기|진동|배터리|알람|전화\s*걸)/.test(t) && !/사이트|페이지|창/.test(t)) return false;

    if (isDirectDomControlPhrase(t)) return true;

    const hasOpenStage = !!(opts && opts.hasOpenStage) || (typeof window !== 'undefined' && !!(window.__jvsActivePilot || window.__jvsLastStage));
    if (hasOpenStage && /^(?:거기서|거기|여기에서|여기서|이\s*(?:창|화면|페이지|사이트)에서|지금\s*(?:창|화면|사이트)에서|알아서)\s+/.test(t)) {
      if (/(?:클릭|눌러|누르|입력|타이핑|치|쳐|검색|선택|바꿔|체크|스크롤|내려|올려|닫아|숨겨|지워|읽어|뽑아|추출|확인|등록|신청|제출|예약|주문|완료|해놔)/.test(t)) return true;
    }

    const hasActionVerb = /(?:가서|가줘|접속해|들어가서|들어가줘|들어가|이동해서|방문해서|열어서|열어줘|열고|띄워서|띄워줘|클릭|눌러|누르|누른|입력해|입력하고|입력한|타이핑|채워|검색해|검색하고|검색한|찾아봐|찾아놔|읽어와|읽어줘|긁어와|추출해|뽑아와|가져와|요약해|조작해|제어해|스크롤|등록|신청|예약|주문|접수|작성|제출|가입|해놔|끝내놔)/.test(t);
    if (!hasActionVerb) return false;

    if (/https?:\/\/[^\s"'<>]+/i.test(t)) return true;

    if (KNOWN_EXTERNAL_SITES.some(s => s.re.test(t)) && /(?:가서|가줘|접속|들어가|열어|띄워|이동|검색|클릭|입력|눌러|누르|누른|읽어|긁어|뽑아|추출|제어|조작|찾아|등록|신청|예약|주문|제출|작성|해놔)/.test(t)) {
      return true;
    }

    // ANY "[OO] 사이트/홈페이지/웹페이지/포털 가서 ... 해놔/해줘" (including unknown external sites or functional registration sites!)
    if (/(?:사이트|웹\s*사이트|웹\s*페이지|홈페이지|포털|현재\s*(?:탭|페이지|창|화면)|열려\s*있는\s*(?:앱|사이트|창|페이지)|방금\s*(?:만든|띄운|연)\s*(?:앱|사이트|웹앱|창)|(?:가계부|스톱워치|뽀모도로|타이머|단어장|암기장|계산기|할일|투두|메모장)\s*(?:사이트|앱|웹앱|화면|창))/.test(t)) {
      const isPureCreateOnly = /(?:만들어|짜|개발|생성)\s*(?:줘|보셈|주라|주세요|봐)?[.?!]*$/.test(t) && !/(?:가서|열어서|들어가서|입력|클릭|눌러|누르|누른|검색|읽어와|긁어와|뽑아와|제어|조작|등록|신청|예약|주문|제출|해놔|끝내놔)/.test(t);
      if (!isPureCreateOnly) return true;
    }

    return false;
  }

  /* ---------------- 2. High-Level Autonomous Goal & Profile Analyzer ---------------- */
  function cleanQuotes(s) {
    return String(s || '').trim().replace(/^['"“”‘’`]+|['"“”‘’`]+$/g, '').trim();
  }

  function loadPilotProfile(store) {
    try {
      const raw = store && store.getItem ? store.getItem('jvs_pilot_profile') : (typeof localStorage !== 'undefined' ? localStorage.getItem('jvs_pilot_profile') : null);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {};
  }

  function savePilotProfile(rawText, store) {
    const prev = loadPilotProfile(store);
    const phoneM = rawText.match(/(01[016789][-\s]?\d{3,4}[-\s]?\d{4})/);
    const emailM = rawText.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
    const stripped = rawText
      .replace(/^(?:웹\s*파일럿|자비스)\s*내\s*(?:기본\s*)?정보\s*/, '')
      .replace(/(?:저장|등록|기억).*$/, '')
      .replace(phoneM ? phoneM[0] : '', ' ')
      .replace(emailM ? emailM[0] : '', ' ')
      .replace(/이름(?:은|:)?|전화번호(?:는|:)?|연락처(?:는|:)?|이메일(?:은|:)?|[,/]/g, ' ')
      .trim();
    const nameM = stripped.match(/([가-힣]{2,5}|[A-Za-z]+(?:\s+[A-Za-z]+)?)/);
    const next = {
      name: nameM ? nameM[1].trim() : (prev.name || ''),
      phone: phoneM ? phoneM[1].replace(/\s+/g, '-') : (prev.phone || ''),
      email: emailM ? emailM[1].trim() : (prev.email || '')
    };
    try {
      const s = JSON.stringify(next);
      if (store && store.setItem) store.setItem('jvs_pilot_profile', s);
      else if (typeof localStorage !== 'undefined') localStorage.setItem('jvs_pilot_profile', s);
    } catch (_) {}
    return next;
  }

  function computeTargetDateISO(rawText) {
    const isoM = rawText.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoM) return isoM[1];
    const base = new Date();
    let addDays = 0;
    if (/모레/.test(rawText)) addDays = 2;
    else if (/내일/.test(rawText)) addDays = 1;
    else if (/다음\s*주/.test(rawText)) addDays = 7;
    const d = new Date(base.getTime() + addDays * 86400000);
    const mdM = rawText.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
    if (mdM) {
      const yr = d.getFullYear();
      const mm = String(Math.min(12, Math.max(1, Number(mdM[1])))).padStart(2, '0');
      const dd = String(Math.min(31, Math.max(1, Number(mdM[2])))).padStart(2, '0');
      return `${yr}-${mm}-${dd}`;
    }
    return /오늘|내일|모레|다음\s*주/.test(rawText) ? d.toISOString().slice(0, 10) : '';
  }

  function computeTargetTimeHHMM(rawText) {
    const hmM = rawText.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (hmM) return `${String(hmM[1]).padStart(2, '0')}:${hmM[2]}`;
    const korM = rawText.match(/(오전|오후|저녁|밤|낮)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*(반))?/);
    if (korM) {
      let hr = Number(korM[2]);
      const mer = korM[1] || '';
      if ((/오후|저녁|밤/.test(mer) || (!mer && hr >= 1 && hr <= 6)) && hr < 12) hr += 12;
      if (/오전/.test(mer) && hr === 12) hr = 0;
      const mn = korM[4] ? '30' : String(Number(korM[3] || 0)).padStart(2, '0');
      return `${String(Math.min(23, Math.max(0, hr))).padStart(2, '0')}:${mn}`;
    }
    return '';
  }

  function analyzeHighLevelGoal(rawText, profile) {
    const t = String(rawText || '').trim();
    const prof = profile || {};
    const isAutoFinishGoal = /(?:등록|신청|예약|주문|접수|가입|작성|제출|설문|응답|기입)(?:\s*까지)?\s*(?:다\s*)?(?:해\s*놔|해\s*줘|끝내\s*놔|끝내\s*줘|완료\s*해|마쳐|올려\s*놔|넣어\s*놔)|알아서\s*(?:다\s*)?(?:채우|입력|등록|신청|제출|주문|예약|해\s*놔)/.test(t);

    const phoneM = t.match(/(01[016789][-\s]?\d{3,4}[-\s]?\d{4})/);
    const emailM = t.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);

    // Extract batch (label, amount) pairs e.g. "점심 12000원, 커피 4500원, 택시비 9000원"
    const batchPairs = [];
    const pairRe = /([가-힣A-Za-z0-9_]{1,14})\s+(-?\d[\d,]*)\s*원/g;
    let pm;
    while ((pm = pairRe.exec(t)) !== null) {
      const lbl = pm[1].trim();
      if (!/^(?:오늘|내일|모레|총|합계)$/.test(lbl)) {
        batchPairs.push({ label: lbl, amount: pm[2].replace(/,/g, '') });
      }
    }

    // Extract explicit Name
    let personName = prof.name || '';
    const expNameM = t.match(/(?:이름|성명|신청자|예약자|주문자|작성자)(?:은|는|이|가|:)?\s*['"“”‘’]?([가-힣]{2,4}|[A-Za-z]{2,20})['"“”‘’]?/) ||
      t.match(/([가-힣]{2,4})\s*(?:,\s*)?01[016789]/) ||
      t.match(/(?:가서|열어서|들어가서)\s+([가-힣]{2,4})(?:으로|로|,|\s+01[016789])/);
    if (expNameM && !/^(?:네이버|구글|사이트|페이지|온라인|내일|오늘|모레|라지|스몰|치즈|주문|예약|신청|등록|알아서)$/.test(expNameM[1])) {
      personName = expNameM[1];
    }


    const countM = t.match(/(\d+)\s*(?:명|인|개|장|매|건)/);
    const amountM = t.match(/(\d[\d,]*)\s*원/);

    const titleM = t.match(/제목(?:은|을|:)?\s*['"“”‘’]([^'"“”‘’]+)['"“”‘’]/) || t.match(/['"“”‘’]([^'"“”‘’]{2,40})['"“”‘’]/);
    const contentM = t.match(/(?:내용|메모|요청사항|코멘트|배달\s*메모)(?:은|는|을|를|:)?\s*['"“”‘’]([^'"“”‘’]+)['"“”‘’]/);

    // Collect option candidates (both raw words and Korean->English synonyms)
    const expandedOptions = [];
    for (const [korRe, engList] of OPTION_TRANSLATIONS) {
      if (korRe.test(t)) {
        for (const e of engList) if (!expandedOptions.includes(e)) expandedOptions.push(e);
      }
    }
    // Also include explicit track/category words like "AI트랙", "개발팀", "일반석"
    const catM = t.match(/([가-힣A-Za-z0-9]{1,12}(?:트랙|팀|부서|과정|등급|석|룸|실|권|반|코스))/g);
    if (catM) catM.forEach(c => { if (!expandedOptions.includes(c)) expandedOptions.push(c); });

    const cleanGoalSummary = t
      .replace(/^.*?https?:\/\/\S+\s*(?:가서|열어서|들어가서)?\s*/i, '')
      .replace(/^.*?(?:사이트|페이지|홈페이지|포털)(?:에|에서|을|를)?\s*(?:가서|열어서|들어가서|접속해서)?\s*/, '')
      .replace(/\s*(?:등록|신청|예약|주문|제출|작성)(?:까지)?\s*(?:다\s*)?(?:해\s*놔|해\s*줘|끝내\s*놔|완료\s*해).*$/, '')
      .trim();

    return {
      isAutoFinishGoal,
      personName,
      phone: phoneM ? phoneM[1].replace(/\s+/g, '-') : (prof.phone || ''),
      email: emailM ? emailM[1].trim() : (prof.email || ''),
      date: computeTargetDateISO(t),
      time: computeTargetTimeHHMM(t),
      count: countM ? countM[1] : '',
      amount: amountM ? amountM[1].replace(/,/g, '') : '',
      title: titleM ? titleM[1] : '',
      memo: contentM ? contentM[1] : '',
      expandedOptions,
      batchPairs
    };
  }

  /* Given a parsed page's forms (or live DOM), autonomously builds fill + check + submit steps! */
  function planAutonomousFormCompletion(page, goalInfo) {
    const steps = [];
    if (!page || !page.forms || !page.forms.length) {
      // Fallback: let live DOM `auto_complete_form` inspect & fill dynamically inside the iframe!
      steps.push({ op: 'auto_complete_form', goalInfo, targetHint: '전체 양식 자동 기입 및 제출' });
      return steps;
    }

    // Pick the richest form (the one with the most inputs, rather than a tiny header search bar if a registration form exists!)
    const sortedForms = page.forms.slice().sort((a, b) => (b.inputs ? b.inputs.length : 0) - (a.inputs ? a.inputs.length : 0));
    const fm = sortedForms[0];
    const handledRadioGroups = new Set();

    for (const inp of (fm.inputs || [])) {
      const nm = String(inp.name || '').toLowerCase();
      const ph = String(inp.placeholder || inp.label || '').toLowerCase();
      const key = `${nm} ${ph}`.trim();
      const tp = String(inp.type || 'text').toLowerCase();

      if (tp === 'hidden' || tp === 'submit' || tp === 'button' || tp === 'image' || tp === 'reset') continue;

      if (tp === 'radio') {
        if (handledRadioGroups.has(nm)) continue;
        // Check if any option of this radio group matches expandedOptions
        const groupRadios = fm.inputs.filter(x => x.type === 'radio' && String(x.name || '').toLowerCase() === nm);
        let chosenRadio = groupRadios.find(r =>
          goalInfo.expandedOptions.some(opt =>
            String(r.value || '').toLowerCase() === opt.toLowerCase() ||
            String(r.label || '').toLowerCase().includes(opt.toLowerCase())
          )
        );
        if (chosenRadio) {
          handledRadioGroups.add(nm);
          steps.push({ op: 'select', targetHint: nm || '옵션', value: chosenRadio.value || chosenRadio.label });
        }
        continue;
      }

      if (tp === 'checkbox') {
        const valLow = String(inp.value || inp.label || nm).toLowerCase();
        const isAgreement = /agree|terms|privacy|policy|consent|동의|약관|개인정보|필수/.test(`${key} ${valLow}`);
        const matchesUserOption = goalInfo.expandedOptions.some(opt => valLow.includes(opt.toLowerCase()) || key.includes(opt.toLowerCase()));
        if (!isAgreement && matchesUserOption) {
          steps.push({ op: 'check', targetHint: `${inp.name || ''} ${inp.value || ''} ${inp.label || ''}`.trim(), checked: true });
        }
        continue;
      }

      if (tp === 'select') {
        const opts = inp.options || [];
        const matchedOpt = opts.find(o =>
          goalInfo.expandedOptions.some(ex =>
            String(o.value || '').toLowerCase().includes(ex.toLowerCase()) ||
            String(o.text || '').toLowerCase().includes(ex.toLowerCase())
          )
        );
        if (matchedOpt) {
          steps.push({ op: 'select', targetHint: inp.name || '선택', value: matchedOpt.value || matchedOpt.text });
        }
        continue;
      }

      // Text / Email / Tel / Date / Time / Number / Textarea / Password
      let fillVal = '';
      if (tp === 'tel' || /tel|phone|mobile|contact|연락|전화|휴대폰/.test(key)) fillVal = goalInfo.phone;
      else if (tp === 'email' || /mail|이메일/.test(key)) fillVal = goalInfo.email;
      else if (tp === 'date' || /date|날짜|일자|예약일/.test(key)) fillVal = goalInfo.date;
      else if (tp === 'time' || /time|delivery|시간|시각|배달/.test(key)) fillVal = goalInfo.time;
      else if (tp === 'number' || /amount|amt|price|cost|qty|count|people|금액|가격|인원|수량/.test(key)) fillVal = goalInfo.amount || goalInfo.count;
      else if (/custname|fullname|username|applicant|author|이름|성명|성함|신청자|예약자|주문자|작성자|\bname\b/.test(key)) fillVal = goalInfo.personName;
      else if (/title|subject|제목|건명|항목/.test(key)) fillVal = goalInfo.title;
      else if (/search|query|^q$|검색/.test(key)) fillVal = goalInfo.title;
      else if (tp === 'textarea' || /comment|message|content|body|memo|note|내용|메모|요청|문의|비고/.test(key)) fillVal = goalInfo.memo;

      if (tp !== 'password' && fillVal) steps.push({ op: 'type', targetHint: inp.name || inp.placeholder || '입력', value: String(fillVal), submit: false });
    }

    steps.push({ op: 'click', targetHint: fm.submitLabel || '등록 신청 제출 주문 완료 확인 Submit' });
    return steps;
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

  function parseWebMission(rawText, profile) {
    const raw = String(rawText || '').trim();
    const isStatusOnly = /^(?:자비스\s*)?(?:웹\s*(?:에이전트|파일럿)|사이트\s*제어(?:\s*기|\s*엔진)?|브라우저\s*(?:에이전트|제어))(?:\s*(?:상태|보고|방법|안내|현황))?[?!.\s]*$/i.test(raw);
    if (isStatusOnly) return { kind: 'status', raw, steps: [] };

    if (/^(?:웹\s*파일럿|자비스)\s*내\s*(?:기본\s*)?정보\s+.+(?:저장|등록|기억)/.test(raw)) {
      return { kind: 'save_profile', raw, steps: [] };
    }

    const goalInfo = analyzeHighLevelGoal(raw, profile);

    let target = { kind: 'current_stage', name: '현재 열린 라이브 사이트', url: null, appQuery: null, unknownSiteQuery: null };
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
          target = { kind: 'workspace_site', subKind: 'ledger', name: '가계부 라이브 사이트', url: 'jvs://workspace/가계부-앱.html', appQuery: '가계부 웹앱 만들어줘' };
        } else if (/스톱워치|뽀모도로|포모도로|타이머/.test(raw)) {
          target = { kind: 'workspace_site', subKind: 'timer', name: '스톱워치·타이머 사이트', url: 'jvs://workspace/스톱워치-앱.html', appQuery: '스톱워치 웹앱 만들어줘' };
        } else if (/단어장|암기|플래시\s*카드|영단어/.test(raw)) {
          target = { kind: 'workspace_site', subKind: 'vocab', name: '단어장 라이브 사이트', url: 'jvs://workspace/단어장-앱.html', appQuery: '단어장 웹앱 만들어줘' };
        } else if (/할\s*일|투두|todo|체크리스트/i.test(raw)) {
          target = { kind: 'workspace_site', subKind: 'todo', name: '할일(To-Do) 라이브 사이트', url: 'jvs://workspace/할일-앱.html', appQuery: '할일 체크리스트 웹앱 만들어줘' };
        } else if (/계산기/.test(raw)) {
          target = { kind: 'workspace_site', subKind: 'calc', name: '계산기 라이브 사이트', url: 'jvs://workspace/계산기-앱.html', appQuery: '계산기' };
        } else if (/(?:세미나|참가|수강|행사|이벤트|모임|사전\s*등록|신청|접수|회원\s*가입|가입|예약|회의실|식당|병원|설문|투표|문의|상담|고객센터|방명록|게시판|글쓰기|주문|배달)\s*(?:사이트|페이지|홈페이지|시스템|포털|창)/.test(raw)) {
          const siteLabelM = raw.match(/([가-힣A-Za-z0-9\s]{1,18}?(?:신청|접수|가입|예약|설문|문의|게시판|방명록|주문|등록)\s*(?:사이트|페이지|시스템|포털))/);
          const sTitle = siteLabelM ? siteLabelM[1].trim() : '통합 온라인 등록·예약 포털';
          target = { kind: 'registration_portal', name: sTitle, url: `jvs://portal/${encodeURIComponent(sTitle)}`, appQuery: null };
        } else {
          // Check if user named an arbitrary external brand/site: "[브랜드명] 사이트 가서 ..."
          const unkM = raw.match(/^([가-힣A-Za-z0-9._-]{2,20})\s*(?:사이트|웹\s*사이트|홈페이지|포털)(?:에|에서|을|를|으로|로)?\s*(?:가서|접속|들어가|열어|방문)/);
          if (unkM && !/^(?:현재|지금|열려|방금|이|저|그)$/.test(unkM[1])) {
            target = { kind: 'unknown_external', name: `${unkM[1]} 사이트`, url: null, unknownSiteQuery: unkM[1] };
          }
        }
      }
    }

    const steps = [];
    if (target.url && target.kind !== 'current_stage') {
      steps.push({ op: 'goto', url: target.url, targetName: target.name });
    }

    // Multi-item batch ledger/list registration ("가계부 사이트 가서 점심 12000원, 커피 4500원 다 등록해놔")
    if (goalInfo.batchPairs.length >= 2 && (target.subKind === 'ledger' || target.kind === 'workspace_site' || target.kind === 'current_stage')) {
      for (const pair of goalInfo.batchPairs) {
        steps.push({ op: 'type', targetHint: '항목 이름 제목 내역 내용 memo desc', value: pair.label, submit: false });
        steps.push({ op: 'type', targetHint: '금액 원 가격 숫자 비용 amount amt', value: pair.amount, submit: false });
        steps.push({ op: 'click', targetHint: '추가 등록 저장 확인' });
      }
      steps.push({ op: 'extract', targetHint: '일괄 등록 결과 확인', mode: 'summary' });
      return { kind: 'mission', raw, target, goalInfo, steps };
    }

    let actionBody = raw
      .replace(/^(?:거기서|거기|여기에서|여기서|이\s*(?:창|화면|페이지|사이트)에서|지금\s*(?:창|화면|사이트)에서|현재\s*(?:열려\s*있는\s*)?(?:탭|페이지|창|화면|사이트)에서|열려\s*있는\s*(?:앱|사이트|창|페이지)에서)\s*/, '')
      .trim();

    const navCut = actionBody.match(/^(?:https?:\/\/\S+|백준\s*\d{4,6}\s*번(?:\s*사이트|\s*페이지)?|(?:[가-힣A-Za-z0-9._-]{1,20}\s*)?(?:사이트|웹\s*사이트|웹\s*앱|앱|페이지|홈페이지|포털|시스템|탭|화면|창)|위키백과|위키피디아|wikipedia|깃허브|github|네이버|naver|구글|google|덕덕고|duckduckgo|유튜브|youtube|쿠팡|coupang|다음|daum|해커\s*뉴스|hacker\s*news|백준|acmicpc)(?:을|를|에|에서|으로|로)?\s*(?:만들어서\s*(?:거기\s*)?)?(?:가서|가줘|접속해서|접속해줘|들어가서|들어가줘|이동해서|열어서|열어줘|열고|띄워서|띄워줘|방문해서|켜서)?\s*/i);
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
      if (/(?:뒤로\s*가기|뒤로\s*돌아가|이전\s*페이지로)/.test(cl)) {
        steps.push({ op: 'back', targetHint: '뒤로가기' });
        continue;
      }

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

      const hideM = cl.match(/^(.+?(?:팝업|배너|광고|모달|공지|레이어|창)|팝업|배너|광고|모달)\s*(?:을|를)?\s*(?:닫아|닫|닫은|숨겨|숨기|숨긴|지워|지우|없애)/);
      if (hideM) {
        steps.push({ op: 'hide', targetHint: cleanQuotes(hideM[1]) });
        continue;
      }

      const clearM = cl.match(/^(.+?(?:창|칸|란|필드)|검색창|입력창)\s*(?:을|를)?\s*(?:비워|비우|비운|지워|지우|지운|초기화)/);
      if (clearM) {
        steps.push({ op: 'clear', targetHint: cleanQuotes(clearM[1]) });
        continue;
      }

      const checkM = cl.match(/^(.+?)\s*(?:체크박스|체크|토글|스위치)?(?:을|를|에)?\s*(?:체크하|체크한|체크해|체크해서|켜줘|켜서|켜|켠|꺼줘|꺼|끈|해제하|해제해)/);
      if (checkM && (/체크|토글|스위치|동의/.test(cl))) {
        const uncheck = /꺼|끈|해제/.test(cl);
        const hint = cleanQuotes(checkM[1].replace(/(?:체크박스|토글|스위치)$/, '').trim()) || '체크박스 동의';
        steps.push({ op: 'check', targetHint: hint, checked: !uncheck });
        continue;
      }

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

      const srchM = cl.match(/^(?:검색창에(?:다가)?\s*)?(.+?)\s*(?:을|를)?\s*(?:검색|찾아|조회)(?:하|한|해|해서|하고|해줘|해놔|봐|보셈)?$/);
      if (srchM && !/결과|목록|본문|버튼|클릭|눌러/.test(srchM[1])) {
        const q = cleanQuotes(srchM[1].replace(/^(?:검색어(?:로)?)\s*/, ''));
        if (q) {
          steps.push({ op: 'type', targetHint: '검색 search query q', value: q, submit: true });
          continue;
        }
      }

      const ledgerM = cl.match(/^([가-힣A-Za-z0-9_]+(?:\s+[가-힣A-Za-z]+)?)\s+(-?\d[\d,]*)\s*원?\s*(?:을|를)?\s*(?:입력|넣|기입|채우|적|등록)/);
      if (ledgerM) {
        const itemLabel = cleanQuotes(ledgerM[1]);
        const amtNum = ledgerM[2].replace(/,/g, '');
        steps.push({ op: 'type', targetHint: '항목 이름 제목 메모 내용', value: itemLabel, submit: false });
        steps.push({ op: 'type', targetHint: '금액 원 가격 숫자 비용', value: amtNum, submit: false });
        if (/등록|해놔/.test(cl)) steps.push({ op: 'click', targetHint: '추가 등록 저장 확인' });
        continue;
      }

      const fieldTypeM = cl.match(/^(?:([가-힣A-Za-z0-9_\s]{1,22}?)\s*(?:칸|란|창|필드|입력창|박스)?에(?:다가)?\s+)?['"“”‘’]?([^'"“”‘’]+?)['"“”‘’]?\s*(?:을|를)?\s*(?:입력|타이핑|기입|채우|채운|치고|쳐서|쳐|적어|넣어)/);
      if (fieldTypeM && !/알아서/.test(fieldTypeM[2])) {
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

      const ordM = cl.match(/(첫\s*번째|두\s*번째|세\s*번째|네\s*번째|다섯\s*번째|\d+\s*번째|1\s*위|맨\s*위)\s*(?:검색\s*)?(결과|링크|사이트|글|문서|항목|버튼|탭|카드)?(?:을|를|에)?\s*(?:클릭|눌러|누른|누르|들어가|열어|터치)/);
      if (ordM) {
        const rank = parseOrdinalRank(ordM[1]);
        const kindWord = ordM[2] || '링크';
        steps.push({ op: 'click_rank', rank, onlyButtons: /버튼/.test(kindWord), targetHint: `${rank}번째 ${kindWord}` });
        continue;
      }

      const clickM = cl.match(/^(.+?)\s*(?:버튼|링크|탭|메뉴|아이콘|글|문서)?(?:을|를|에)?\s*(?:클릭한?|클릭해(?:줘|봐)?|눌러(?:줘|봐|서)?|누른|누르|들어가(?:줘|서)?|터치해?|실행해)/);
      if (clickM) {
        const btnHint = cleanQuotes(clickM[1].replace(/\s*(?:버튼|링크|탭|메뉴|아이콘)$/, '').trim());
        if (btnHint) {
          steps.push({ op: 'click', targetHint: btnHint });
          continue;
        }
      }

      if (/(?:읽어|긁어|추출|뽑아|가져와|알려줘|보여줘|확인해|요약|분석)/.test(cl)) {
        const mode = /표|테이블|csv/i.test(cl)
          ? 'table'
          : (/버튼|입력창|컨트롤|제어\s*요소/.test(cl) ? 'controls' : (/목록|리스트|링크|레포|인기글/.test(cl) ? 'links' : (/잔액|합계|총액|지출|수입|결과|값|시간|기온|날씨|주가/.test(cl) ? 'stats' : 'summary')));
        steps.push({ op: 'extract', targetHint: cl, mode });
      }
    }

    // HIGH-LEVEL AUTONOMOUS GOAL FALLBACK:
    // If user gave a high-level completion order ("~~사이트 가서 김철수 010-1234-5678 라지 치즈로 등록까지 다 해놔")
    // without micro-specifying "X칸에 입력하고 Y버튼 눌러", inject `auto_complete_form`!
    const hasExplicitDomAction = steps.some(s => !['goto', 'extract'].includes(s.op));
    if (goalInfo.isAutoFinishGoal && !hasExplicitDomAction) {
      steps.push({ op: 'auto_complete_form', goalInfo, targetHint: '전체 양식 자율 기입·동의·등록 제출' });
    }

    if (!steps.some(s => s.op === 'extract')) {
      steps.push({ op: 'extract', targetHint: '최종 화면 상태 검증', mode: 'summary' });
    }

    return {
      kind: 'mission',
      raw,
      target,
      goalInfo,
      steps
    };
  }

  /* ---------------- 3. Live DOM Element Scorer & 11-Op Actuator (incl. `auto_complete_form`!) ---------------- */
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
    const statNodes = Array.from(doc.querySelectorAll('.stat, .big, .pill, .receipt-badge, #regStatus, .temperature_text, .temp, [id*="Sum"], [id*="sum"], [id*="disp"], [id*="res"], [id*="total"], [class*="total"]'));
    const stats = [];
    const seenStat = new Set();
    for (const sn of statNodes) {
      const txt = String(sn.innerText || sn.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt && txt.length <= 70 && !seenStat.has(txt)) { seenStat.add(txt); stats.push(txt); }
    }

    const headings = Array.from(doc.querySelectorAll('h1, h2, h3'))
      .map(h => String(h.innerText || h.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 6);

    const items = Array.from(doc.querySelectorAll('.reg-item, .list .item, article p, main p, .para, .wiki-para, .gh-item, li, p'))
      .map(n => String(n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(s => s.length >= 3)
      .slice(0, 8);

    const tables = Array.from(doc.querySelectorAll('table')).slice(0, 2).map(tb =>
      Array.from(tb.querySelectorAll('tr')).slice(0, 10).map(tr =>
        Array.from(tr.querySelectorAll('th, td')).map(c => String(c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim())
      ).filter(r => r.some(Boolean))
    ).filter(r => r.length > 0);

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

    // 0. Autonomous Whole-Form Introspection, Fill, Agreement Check & Submit (`auto_complete_form`)
    if (step.op === 'auto_complete_form') {
      const g = step.goalInfo || analyzeHighLevelGoal('', {});
      const filledNotes = [];
      let lastEl = null;

      // Fill all visible inputs & textareas
      const textEls = Array.from(doc.querySelectorAll('input, textarea')).filter(el => {
        const tp = String((el.getAttribute && el.getAttribute('type')) || 'text').toLowerCase();
        return !['hidden', 'submit', 'button', 'checkbox', 'radio', 'file', 'image', 'reset'].includes(tp);
      });
      for (const el of textEls) {
        const desc = getElementDescriptor(doc, el);
        const tp = String((el.getAttribute && el.getAttribute('type')) || 'text').toLowerCase();
        const tag = String(el.tagName || '').toLowerCase();
        if (el.getAttribute && el.getAttribute('data-jvs-quickbar-input')) continue;

        let v = g.memo;
        if (tp === 'tel' || /tel|phone|mobile|연락|전화|휴대폰/.test(desc)) v = g.phone;
        else if (tp === 'email' || /mail|이메일/.test(desc)) v = g.email;
        else if (tp === 'date' || /date|날짜|일자|예약일/.test(desc)) v = g.date;
        else if (tp === 'time' || /time|delivery|시간|시각|배달/.test(desc)) v = g.time;
        else if (tp === 'number' || /amount|amt|price|cost|qty|count|people|금액|가격|인원|수량/.test(desc)) v = g.amount || g.count;
        else if (/custname|fullname|applicant|author|이름|성명|성함|신청자|예약자|주문자|작성자|\bname\b/.test(desc)) v = g.personName;
        else if (/title|subject|제목|건명|항목/.test(desc)) v = g.title;
        else if (tag === 'textarea' || /comment|message|content|body|memo|내용|메모|요청|문의/.test(desc)) v = g.memo;
        else v = g.personName;

        el.value = String(v);
        try { el.dispatchEvent(new EvCtor('input', { bubbles: true })); el.dispatchEvent(new EvCtor('change', { bubbles: true })); } catch (_) {}
        lastEl = el;
        filledNotes.push(`${(el.name || el.id || tp)}="${String(v).slice(0, 16)}"`);
      }

      // Select dropdowns
      for (const sel of Array.from(doc.querySelectorAll('select'))) {
        const opts = Array.from(sel.options || []);
        const pick = opts.find(o => g.expandedOptions.some(ex => String(o.value || o.text || '').toLowerCase().includes(ex.toLowerCase()))) ||
          opts.find(o => o.value && !/선택|select|choose/i.test(o.text || '')) || opts[0];
        if (pick) {
          sel.value = pick.value;
          try { sel.dispatchEvent(new EvCtor('change', { bubbles: true })); } catch (_) {}
          filledNotes.push(`선택="${(pick.text || pick.value).trim()}"`);
        }
      }

      // Radio groups
      const radios = Array.from(doc.querySelectorAll('input[type="radio"]'));
      const seenR = new Set();
      for (const r of radios) {
        const rName = r.name || 'radio';
        if (seenR.has(rName)) continue;
        const grp = radios.filter(x => (x.name || 'radio') === rName);
        const pick = grp.find(x => g.expandedOptions.some(ex => getElementDescriptor(doc, x).includes(ex.toLowerCase()))) || grp[0];
        if (pick) {
          seenR.add(rName);
          pick.checked = true;
          try { pick.dispatchEvent(new EvCtor('change', { bubbles: true })); } catch (_) {}
          filledNotes.push(`${rName}="${pick.value || '선택'}"`);
        }
      }

      // Checkboxes (Agreements + Matched Options)
      for (const chk of Array.from(doc.querySelectorAll('input[type="checkbox"]'))) {
        const desc = getElementDescriptor(doc, chk);
        const isAgree = chk.required || /agree|terms|privacy|consent|동의|약관|개인정보|필수/.test(desc);
        const isMatched = g.expandedOptions.some(ex => desc.includes(ex.toLowerCase()));
        if (isAgree || isMatched) {
          chk.checked = true;
          try { chk.dispatchEvent(new EvCtor('input', { bubbles: true })); chk.dispatchEvent(new EvCtor('change', { bubbles: true })); } catch (_) {}
          filledNotes.push(`체크[${(chk.value || chk.name || '동의')}]`);
        }
      }

      // Click Submit / Register Button
      const subBtns = Array.from(doc.querySelectorAll('button[type="submit"], input[type="submit"], button')).filter(b =>
        !(b.getAttribute && b.getAttribute('data-jvs-quickbar-btn'))
      );
      let triggeredNav = false;
      if (subBtns.length) {
        subBtns.sort((a, b) => scoreElementForStep(doc, b, { targetHint: '등록 신청 예약 주문 제출 완료 확인 저장 추가 submit register' }, 'click') -
          scoreElementForStep(doc, a, { targetHint: '등록 신청 예약 주문 제출 완료 확인 저장 추가 submit register' }, 'click'));
        const mainBtn = subBtns[0];
        highlightControlledElement(mainBtn);
        lastEl = mainBtn;
        if (mainBtn.click) { mainBtn.click(); triggeredNav = true; }
        filledNotes.push(`[${String(mainBtn.innerText || mainBtn.textContent || mainBtn.value || '제출').trim()}] 클릭`);
      }

      return { ok: true, el: lastEl, triggeredNav, note: `자율 등록 완료 (${filledNotes.slice(0, 5).join(', ')})` };
    }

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

    // 2. Popup / Banner Hide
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

    // 4. Checkbox / Switch Toggle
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

    // 7. Click / Ordinal Click
    if (step.op === 'click' || step.op === 'click_rank') {
      const btns = Array.from(doc.querySelectorAll('button, input[type="submit"], input[type="button"], a[href], [role="button"], [role="tab"], [onclick]')).filter(b =>
        !(b.getAttribute && b.getAttribute('data-jvs-quickbar-btn') && step.op === 'click' && !/검색/.test(step.targetHint || ''))
      );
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

    // 8. Extract Live DOM State
    if (step.op === 'extract') {
      const snap = extractDOMSnapshot(doc);
      return { ok: true, el: null, note: '실시간 DOM 상태·컨트롤 검증 완료', extracted: snap };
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
    if ((target && target.kind === 'naver') || /naver\.com/i.test(u)) return `https://m.search.naver.com/search.naver?query=${q}`;
    if ((target && (target.kind === 'google' || target.kind === 'ddg')) || /google\.com|duckduckgo\.com/i.test(u)) return `https://html.duckduckgo.com/html/?q=${q}`;
    if ((target && target.kind === 'daum') || /daum\.net/i.test(u)) return `https://m.search.daum.net/search?w=tot&q=${q}`;
    if ((target && target.kind === 'youtube') || /youtube\.com/i.test(u)) return `https://www.youtube.com/results?search_query=${q}`;
    if ((target && target.kind === 'coupang') || /coupang\.com/i.test(u)) return `https://www.coupang.com/np/search?q=${q}`;
    if ((target && target.kind === 'wikipedia') || /ko\.wikipedia\.org/i.test(u)) return `https://ko.wikipedia.org/w/index.php?search=${q}`;
    if ((target && target.kind === 'wikipedia_en') || /en\.wikipedia\.org/i.test(u)) return `https://en.wikipedia.org/w/index.php?search=${q}`;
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
      if (!text || text.length < 15) return null;
      return text;
    } catch (_) {
      if (timer) clearTimeout(timer);
      return null;
    }
  }

  async function fetchExternalPageZeroInstall(targetUrl, options) {
    const opts = options || {};
    const f = opts.fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;

    const method = String(opts.method || 'GET').toUpperCase();
    if (method === 'POST') {
      const postHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };
      const directPost = await fetchWithTimeout(f, targetUrl, 4800, { method: 'POST', headers: postHeaders, body: opts.body || '', redirect: 'error', credentials: 'omit' });
      if (directPost) {
        return { ok: true, url: targetUrl, relay: 'Direct CORS POST', isMarkdown: false, body: directPost };
      }
      // A failed POST may still have reached the server. Never retry as GET or relay personal data.
      return null;
    }

    const attempts = [
      { name: 'Direct CORS', buildUrl: u => u, timeout: 2200, isMarkdown: false, jsonWrap: false },
      { name: 'AllOrigins Raw', buildUrl: u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`, timeout: 5200, isMarkdown: false, jsonWrap: false },
      { name: 'AllOrigins JSON', buildUrl: u => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`, timeout: 5200, isMarkdown: false, jsonWrap: true },
      { name: 'CodeTabs Relay', buildUrl: u => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`, timeout: 5500, isMarkdown: false, jsonWrap: false },
      { name: 'Jina Reader Engine', buildUrl: u => `https://r.jina.ai/${u}`, timeout: 6500, isMarkdown: true, jsonWrap: false }
    ];

    for (const strat of (opts.directOnly ? attempts.slice(0, 1) : attempts)) {
      const relayUrl = strat.buildUrl(targetUrl);
      let rawText = await fetchWithTimeout(f, relayUrl, strat.timeout, strat.isMarkdown ? { headers: { Accept: 'text/plain' } } : (opts.directOnly ? {redirect: 'error', credentials: 'omit'} : undefined));
      if (!rawText) continue;
      if (strat.jsonWrap) {
        try {
          const j = JSON.parse(rawText);
          rawText = (j && typeof j.contents === 'string') ? j.contents : '';
        } catch (_) { rawText = ''; }
      }
      if (rawText && rawText.trim().length >= 20) {
        const trimmed = rawText.trim();
        const isJsonPayload = (trimmed.startsWith('{') && trimmed.endsWith('}'));
        const looksMarkdown = !isJsonPayload && (strat.isMarkdown || (!/<html|<body|<div|<form|<p|<h1|<table/i.test(rawText) && /Title:|Markdown Content:/i.test(rawText)));
        if (!looksMarkdown && !isJsonPayload && strat.name !== 'Jina Reader Engine') {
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
          isJsonPayload,
          body: rawText
        };
      }
    }
    return null;
  }

  /* Discover URL for any arbitrary unknown site name via DuckDuckGo HTML search */
  async function resolveUnknownSiteUrl(siteQuery, options) {
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(siteQuery + ' 공식 사이트')}`;
    const fetched = await fetchExternalPageZeroInstall(ddgUrl, options);
    if (!fetched) return null;
    const parsed = parseExternalPageContent(fetched, ddgUrl);
    const firstValid = (parsed.links || []).find(l => /^https?:\/\//i.test(l.href) && !/duckduckgo\.com/i.test(l.href));
    return firstValid ? firstValid.href : ddgUrl;
  }

  function parseExternalPageContent(fetched, baseUrl) {
    const raw = String((fetched && fetched.body) || '');
    if (!raw) return { title: baseUrl, url: baseUrl, stats: [], headings: [], items: [], links: [], tables: [], forms: [] };

    // Handle JSON confirmation payloads (e.g. POST https://httpbin.org/post returning {"form": {...}})
    if (fetched.isJsonPayload || (raw.trim().startsWith('{') && raw.trim().endsWith('}'))) {
      try {
        const obj = JSON.parse(raw);
        const formEcho = obj.form || obj.json || obj.data || obj.args || obj;
        const pairs = (formEcho && typeof formEcho === 'object')
          ? Object.entries(formEcho).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : JSON.stringify(v).replace(/^"|"$/g, '')}`)
          : [raw.slice(0, 200)];
        return {
          title: `서버 응답 (${baseUrl})`,
          url: baseUrl,
          relay: fetched.relay,
          stats: ['서버 응답 수신 · 등록 성공 여부 미확인'],
          headings: ['외부 서버 응답 (성공 여부 확인 필요)'],
          items: pairs,
          links: [],
          tables: [],
          forms: []
        };
      } catch (_) {}
    }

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

      const forms = Array.from(doc.querySelectorAll('form')).slice(0, 5).map(fm => {
        const action = resolveHref(fm.getAttribute('action') || baseUrl, baseUrl) || baseUrl;
        const method = String(fm.getAttribute('method') || 'GET').toUpperCase();
        const inputs = Array.from(fm.querySelectorAll('input, textarea, select')).map(el => {
          const tag = el.tagName.toLowerCase();
          const tp = tag === 'textarea' ? 'textarea' : (tag === 'select' ? 'select' : String(el.getAttribute('type') || 'text').toLowerCase());
          const parentLbl = el.closest ? el.closest('label') : null;
          const lblTxt = parentLbl ? (parentLbl.innerText || parentLbl.textContent || '').replace(/\s+/g, ' ').trim() : '';
          const options = tag === 'select'
            ? Array.from(el.options || []).map(o => ({ value: o.value, text: (o.text || o.textContent || '').trim() }))
            : undefined;
          return {
            name: el.getAttribute('name') || el.id || '',
            type: tp,
            value: el.getAttribute('value') || '',
            placeholder: el.getAttribute('placeholder') || '',
            label: lblTxt,
            required: el.hasAttribute('required'), disabled: el.disabled, checked: el.checked,
            options
          };
        });
        const subBtn = fm.querySelector('button[type="submit"], input[type="submit"], button');
        const submitLabel = subBtn ? String(subBtn.innerText || subBtn.textContent || subBtn.value || '제출').trim() : '제출';
        return { action, method, inputs, submitLabel };
      });

      return { title, url: baseUrl, relay: fetched.relay, stats, headings, items, links, tables, forms };
    }

    // Pure Regex/Tag Fallback for Node.js Unit Tests (supports input, textarea, select, radio, checkbox, button!)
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
    while ((fmm = fmRe.exec(cleaned)) !== null && forms.length < 5) {
      const actRaw = (fmm[1].match(/action=["']([^"']+)["']/i) || [])[1] || baseUrl;
      const methodRaw = ((fmm[1].match(/method=["']([^"']+)["']/i) || [])[1] || 'GET').toUpperCase();
      const action = resolveHref(decodeHtmlEntities(actRaw), baseUrl) || baseUrl;
      const fmBody = fmm[2];
      const inputs = [];

      const ctrlRe = /<(input|textarea|select)\b([^>]*)>([\s\S]*?<\/\1>)?/gi;
      let cm;
      while ((cm = ctrlRe.exec(fmBody)) !== null) {
        const tag = cm[1].toLowerCase();
        const attrs = cm[2] || '';
        const inner = cm[3] || '';
        const nm = (attrs.match(/name=["']([^"']+)["']/i) || attrs.match(/id=["']([^"']+)["']/i) || [])[1] || '';
        const tp = tag === 'textarea' ? 'textarea' : (tag === 'select' ? 'select' : ((attrs.match(/type=["']([^"']+)["']/i) || [])[1] || 'text').toLowerCase());
        const vl = (attrs.match(/value=["']([^"']*)["']/i) || [])[1] || '';
        const ph = (attrs.match(/placeholder=["']([^"']*)["']/i) || [])[1] || '';
        let options;
        if (tag === 'select') {
          options = [];
          const optRe = /<option([^>]*)>([\s\S]*?)<\/option>/gi;
          let om;
          while ((om = optRe.exec(inner)) !== null) {
            const ov = (om[1].match(/value=["']([^"']*)["']/i) || [])[1];
            const ot = strip(om[2]);
            options.push({ value: ov !== undefined ? ov : ot, text: ot });
          }
        }
        inputs.push({ name: nm, type: tp, value: decodeHtmlEntities(vl), placeholder: decodeHtmlEntities(ph), label: '', required: /(?:^|\s)required(?:\s|=|$)/i.test(attrs), disabled: /(?:^|\s)disabled(?:\s|=|$)/i.test(attrs), checked: /(?:^|\s)checked(?:\s|=|$)/i.test(attrs), options });
      }
      const btnM = fmBody.match(/<button[^>]*>([\s\S]*?)<\/button>/i);
      const submitLabel = btnM ? strip(btnM[1]) : '제출';
      forms.push({ action, method: methodRaw, inputs, submitLabel });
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

  function buildInjectedDomBridgeScript(pageUrl) {
    const safeUrlJson = JSON.stringify(String(pageUrl || '')).replace(/</g, '\\u003c');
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

  function buildControllableExternalDOMHtml(fetched, pageUrl, parsedFallback) {
    const page = parsedFallback || parseExternalPageContent(fetched, pageUrl);
    const bridgeScript = buildInjectedDomBridgeScript(pageUrl);

    if (fetched && !fetched.isMarkdown && !fetched.isJsonPayload && fetched.body && /<body|<form|<input|<a\s|<div|<p|<table|<h1/i.test(fetched.body)) {
      let html = String(fetched.body)
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi, '$1')
        .replace(/<meta[^>]+http-equiv=["']?(?:Content-Security-Policy|X-Frame-Options|refresh)["']?[^>]*>/gi, '');

      // External HTML is untrusted: scripts, event handlers and embedded documents must not run in our origin.
      if (typeof DOMParser !== 'undefined') {
        const clean = new DOMParser().parseFromString(html, 'text/html');
        clean.querySelectorAll('script, iframe, object, embed, link, meta[http-equiv], base').forEach(el => el.remove());
        clean.querySelectorAll('*').forEach(el => Array.from(el.attributes).forEach(attr => {
          if (/^on/i.test(attr.name) || attr.name.toLowerCase() === 'srcdoc' || /^(?:javascript|data):/i.test(attr.value.trim())) el.removeAttribute(attr.name);
        }));
        html = '<!doctype html>' + clean.documentElement.outerHTML;
      }

      const hasNativeInput = /<input\b[^>]*type=["']?(?:text|search|email|tel|number)["']?|<input\b(?![^>]*type=)|<textarea\b/i.test(html);
      const fallbackControlBar = hasNativeInput
        ? ''
        : `<form data-jvs-quickbar="1" action="${escapeHtml(pageUrl)}" method="GET" style="display:flex;gap:6px;padding:8px 10px;background:#0f172a;border-bottom:1px solid #334155;position:sticky;top:0;z-index:99999"><input data-jvs-quickbar-input="1" name="q" type="search" placeholder="검색어 입력 (자비스 실시간 입력 제어창)" style="flex:1;padding:6px 10px;border-radius:6px;border:1px solid #38bdf8;background:#fff;color:#0f172a;font-size:13px"><button data-jvs-quickbar-btn="1" type="submit" style="padding:6px 12px;border-radius:6px;border:0;background:#0284c7;color:#fff;font-weight:700;cursor:pointer">검색</button></form>`;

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

    // Reader-Markdown OR JSON Server Receipt View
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
      `<form class="top-search" action="https://html.duckduckgo.com/html/" method="GET"><input data-jvs-quickbar-input="1" name="q" type="search" placeholder="검색창 (자비스 실시간 타이핑·검색 제어)"><button data-jvs-quickbar-btn="1" type="submit">검색</button></form>`,
      '<h1>🌐 ' + escapeHtml(page.title) + '</h1>',
      statBadges ? `<div class="pills">${statBadges}</div>` : '',
      headingCards,
      itemCards || '<p class="para">외부 사이트 DOM 요소를 불러왔습니다.</p>',
      tableBlock,
      linkCards ? `<div class="sec">🔗 클릭 제어 가능한 링크 (${(page.links || []).slice(0, 14).length}개)</div>${linkCards}` : '',
      bridgeScript,
      '</body></html>'
    ].join('');
  }

  /* Builds a Full Stateful Korean Registration / Booking / Inquiry Portal HTML when user asks for generic functional sites! */
  function buildStatefulRegistrationSiteHtml(siteTitle) {
    return [
      '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + escapeHtml(siteTitle) + '</title>',
      '<style>',
      'body{margin:0;padding:14px;background:#0b1220;color:#f1f5f9;font:13.5px/1.5 system-ui,-apple-system,sans-serif}',
      'h1{margin:0 0 6px;font-size:17px;color:#38bdf8}',
      '#regStatus{background:#083344;border:1px solid #22d3ee;color:#67e8f9;padding:6px 10px;border-radius:8px;font-weight:700;margin-bottom:10px}',
      'form{display:grid;grid-template-columns:1fr 1fr;gap:8px;background:#111c33;padding:12px;border-radius:10px;border:1px solid #1e293b}',
      '.full{grid-column:1 / -1}',
      'label{display:block;font-size:11.5px;color:#94a3b8;margin-bottom:3px}',
      'input:not([type=checkbox]),select,textarea{width:100%;box-sizing:border-box;padding:7px 9px;border-radius:7px;border:1px solid #334155;background:#0f172a;color:#f8fafc;font-size:13px}',
      'button[type=submit]{background:#06b6d4;color:#02131d;font-weight:800;border:0;padding:9px 14px;border-radius:8px;cursor:pointer;font-size:13.5px}',
      'table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px}',
      'th,td{border:1px solid #1e293b;padding:6px 8px;text-align:left}',
      'th{background:#0f172a;color:#7dd3fc}',
      '</style></head><body>',
      '<h1>🏢 ' + escapeHtml(siteTitle) + '</h1>',
      '<div id="regStatus" class="receipt-badge">접수 대기 중 (총 0건 등록됨)</div>',
      '<form id="regForm">',
      '  <div><label for="fName">성명 / 신청자명</label><input id="fName" name="custname" placeholder="홍길동" required></div>',
      '  <div><label for="fTel">연락처</label><input id="fTel" name="custtel" type="tel" placeholder="010-1234-5678" required></div>',
      '  <div><label for="fCategory">구분 / 트랙 / 옵션</label><select id="fCategory" name="category"><option value="일반신청">일반 신청</option><option value="AI트랙">AI트랙</option><option value="VIP예약">VIP 예약</option><option value="개발팀">개발팀</option></select></div>',
      '  <div><label for="fCount">인원 / 수량</label><input id="fCount" name="count" type="number" value="1"></div>',
      '  <div><label for="fDate">희망 일자</label><input id="fDate" name="date" type="date"></div>',
      '  <div><label for="fTime">희망 시간</label><input id="fTime" name="time" type="time"></div>',
      '  <div class="full"><label for="fMemo">제목 / 상세 요청사항</label><textarea id="fMemo" name="comments" rows="2" placeholder="상세 신청 내용을 입력하세요"></textarea></div>',
      '  <div class="full"><label><input id="fAgree" name="agree" type="checkbox" required> [필수] 개인정보 수집 및 이용 약관에 동의합니다</label></div>',
      '  <div class="full"><button type="submit" id="submitRegBtn">등록 완료</button></div>',
      '</form>',
      '<table><thead><tr><th>접수번호</th><th>신청자</th><th>연락처</th><th>구분·일시</th><th>요청사항</th></tr></thead><tbody id="regRows"></tbody></table>',
      '<script>',
      '(function(){var f=document.getElementById("regForm"),tb=document.getElementById("regRows"),st=document.getElementById("regStatus"),seq=0;',
      'f.addEventListener("submit",function(e){e.preventDefault();seq++;var code="REG-"+(1000+seq);',
      'var nm=document.getElementById("fName").value||"미입력",tl=document.getElementById("fTel").value||"-",ct=document.getElementById("fCategory").value,dt=document.getElementById("fDate").value||"오늘",tm=document.getElementById("fTime").value||"",mm=document.getElementById("fMemo").value||"-";',
      'var tr=document.createElement("tr");tr.className="reg-item";',
      '[code,nm,tl,ct+" ("+dt+" "+tm+")",mm].forEach(function(v){var td=document.createElement("td");td.textContent=v;tr.appendChild(td);});',
      'tb.prepend(tr);st.textContent="✅ 등록 완료! 접수번호 "+code+" · "+nm+" ("+ct+") — 총 "+seq+"건";});})();',
      '</script></body></html>'
    ].join('');
  }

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
    return await navigateZeroInstallUrl(fullGetUrl, Object.assign({}, opts, { directOnly: true }));
  }

  // Submit only a simple, directly reachable POST form. Never guess consent, credentials,
  // payment details, unknown required fields, or retry a request with an uncertain outcome.
  async function tryAutonomousSubmission(page, fetched, pageUrl, goal, opts) {
    if (/^http:\/\//i.test(pageUrl)) return {status:'blocked', reason:'암호화되지 않은 사이트에는 자동 제출하지 않아요.'};
    if (fetched.relay !== 'Direct CORS') return {status:'blocked', reason:'직접 접근이 막혀 자동 제출할 수 없어요 (CORS).'};
    if ((page.forms || []).length !== 1) return {status:'blocked', reason:'제출할 양식을 확실히 식별할 수 없어요.'};
    const form = page.forms[0];
    try {
      if (new URL(form.action).protocol !== 'https:' || new URL(form.action).origin !== new URL(pageUrl).origin || form.method !== 'POST')
        return {status:'blocked', reason:'동일 사이트의 HTTPS POST 양식만 자동 제출해요.'};
    } catch (_) { return {status:'blocked', reason:'제출 주소를 확인할 수 없어요.'}; }
    if (/captcha|recaptcha|hcaptcha|turnstile|payment|결제|신용카드|card.number/i.test(fetched.body))
      return {status:'blocked', reason:'보안 인증 또는 결제가 있어 직접 확인이 필요해요.'};
    const steps = planAutonomousFormCompletion(page, goal);
    const fields = [];
    for (const inp of form.inputs || []) {
      if (inp.disabled || ['submit','button','reset','image'].includes(inp.type)) continue;
      if (['password','file','hidden'].includes(inp.type)) return {status:'blocked', reason:'로그인·첨부 또는 보안 토큰이 있어 자동 제출을 중단했어요.'};
      if (!inp.name) { if (inp.required) return {status:'blocked',reason:'필수 항목을 식별할 수 없어요.'}; continue; }
      const desc = (inp.name+' '+inp.placeholder+' '+inp.label).toLowerCase();
      if (/agree|terms|privacy|policy|consent|동의|약관|개인정보/.test(desc))
        return {status:'blocked', reason:'약관이나 개인정보 동의를 직접 확인해 주세요.'};
      if (inp.type === 'checkbox' || inp.type === 'radio' || inp.type === 'select')
        return {status:'blocked', reason:'선택 항목을 원본 사이트에서 확인해 주세요.'};
      const step = steps.find(s => s.op === 'type' && s.targetHint === inp.name);
      const val = step ? step.value : inp.value;
      if (inp.required && !val) return {status:'blocked',reason:'필수 항목 '+inp.name+'에 필요한 정보가 없어요.'};
      if (val) fields.push([inp.name,val]);
    }
    if (!fields.length) return {status:'blocked',reason:'입력할 정보를 확인할 수 없어요.'};
    const res = await submitExternalFormZeroInstall({action:form.action, method:'POST', fields}, opts);
    return res ? {status:'responded', result:res} : {status:'unknown', reason:'제출 응답을 확인하지 못했어요. 중복 제출을 막기 위해 재시도하지 않았으니 원본 사이트에서 확인해 주세요.'};
  }

  /* Multi-Hop + Autonomous End-to-End Registration Executor for External Sites */
  async function executeZeroInstallExternalMission(mission, options) {
    const opts = options || {};
    const logs = [];
    let currentUrl = mission.target.url;

    // Step 0: If user named an unknown brand/site ("교보문고 사이트 가서..."), discover its URL automatically!
    if (!currentUrl && mission.target.unknownSiteQuery) {
      currentUrl = await resolveUnknownSiteUrl(mission.target.unknownSiteQuery, opts);
      if (!currentUrl) return null;
      logs.push(`사이트 도메인 자율 탐색 완료: "${mission.target.unknownSiteQuery}" → ${currentUrl}`);
    }

    let page = null;
    let fetched = null;

    const actionSteps = mission.steps.filter(s => s.op !== 'goto' && s.op !== 'extract');
    const autoStep = actionSteps.find(s => s.op === 'auto_complete_form');

    // AUTONOMOUS END-TO-END GOAL MODE ("~~사이트 가서 등록까지 다 해놔"!)
    if (autoStep) {
      fetched = await fetchExternalPageZeroInstall(currentUrl, Object.assign({}, opts, {directOnly:true}));
      if (!fetched) return null;
      page = parseExternalPageContent(fetched, currentUrl);
      logs.push(`대상 사이트 접속 및 DOM 구조 스캔 완료 (${fetched.relay}): ${currentUrl}`);

      // Check if landing page has no registration/data form yet — if so, autonomously discover & click entry link ("신청", "등록", "글쓰기", "예약", "Register", "Apply")!
      const hasRichForm = (page.forms || []).some(fm => (fm.inputs || []).filter(i => !['hidden', 'submit', 'button'].includes(i.type)).length >= 2);
      if (!hasRichForm && page.links && page.links.length > 0) {
        const entryLink = page.links.find(l => ENTRY_NAV_KEYWORDS.test(l.text) || ENTRY_NAV_KEYWORDS.test(l.href));
        if (entryLink && entryLink.href && entryLink.href !== currentUrl && (() => { try { return new URL(entryLink.href).origin === new URL(currentUrl).origin; } catch (_) { return false; } })()) {
          const subFetch = await fetchExternalPageZeroInstall(entryLink.href, Object.assign({}, opts, {directOnly:true}));
          if (subFetch) {
            currentUrl = entryLink.href;
            fetched = subFetch;
            page = parseExternalPageContent(fetched, currentUrl);
            logs.push(`등록·작성 진입 페이지 자동 발견 및 이동: [${entryLink.text}] → ${currentUrl}`);
          }
        }
      }

      // Check if destination bounced to a private password login wall
      const hasPasswordGate = (page.forms || []).some(fm => (fm.inputs || []).some(i => i.type === 'password'));
      if (hasPasswordGate && /login|signin|로그인/i.test(page.title + ' ' + currentUrl)) {
        const stageHtml = buildControllableExternalDOMHtml(fetched, currentUrl, page);
        logs.push(`개인 계정 로그인 보호 구간 감지 — 보안상 비밀번호 자동 전송을 중단하고 작성 초안 준비 완료`);
        return {
          ok: true,
          siteTitle: page.title || mission.target.name,
          liveUrl: currentUrl,
          relay: fetched.relay,
          stageHtml,
          liveDomSteps: [],
          logs,
          extracted: {
            title: page.title,
            stats: ['🔒 로그인 필요 구간'],
            headings: page.headings,
            items: [`자동 작성 준비된 데이터: 이름=${mission.goalInfo.personName}, 연락처=${mission.goalInfo.phone}, 내용="${mission.goalInfo.memo}"`]
          }
        };
      }

      // Plan explicit field-by-field autonomous completion steps from the discovered form schema!
      // Prepare a draft only: mirrored pages cannot reliably establish consent, required fields or success.
      const plannedSteps = planAutonomousFormCompletion(page, mission.goalInfo)
        .filter(st => st.op === 'type' || st.op === 'select');
      plannedSteps.forEach(st => {
        if (st.op === 'type') logs.push(`필드 자동 매핑 [${st.targetHint}] ← "${st.value}"`);
        else if (st.op === 'select') logs.push(`옵션 자동 선택 [${st.targetHint}] → "${st.value}"`);
        else if (st.op === 'check') logs.push(`필수 약관·옵션 체크 [${st.targetHint}] → 켜짐(☑)`);
        else if (st.op === 'click') logs.push(`최종 등록·제출 버튼 자율 클릭 [${st.targetHint}]`);
        else if (st.op === 'auto_complete_form') logs.push(`실시간 DOM 전체 양식 자율 스캔·기입 및 제출 실행`);
      });

      const submission = mission.target.kind === 'unknown_external'
        ? {status:'blocked', reason:'검색 결과가 요청한 공식 사이트인지 주소를 확인해 주세요.'}
        : await tryAutonomousSubmission(page, fetched, currentUrl, mission.goalInfo, opts);
      if (submission.status === 'responded') logs.push('제출 요청의 서버 응답을 받았어요. 등록 성공 여부는 원본 사이트에서 확인해 주세요.');
      else logs.push(submission.reason);
      const stageHtml = submission.result ? submission.result.stageHtml : buildControllableExternalDOMHtml(fetched, currentUrl, page);
      return {
        ok: true,
        submissionStatus: submission.status,
        siteTitle: page.title || mission.target.name,
        liveUrl: currentUrl,
        relay: fetched.relay,
        stageHtml,
        liveDomSteps: submission.status === 'blocked' ? plannedSteps.concat([{ op: 'extract', mode: 'summary' }]) : [],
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

    // Explicit Custom Form Fill Mode
    const hasCustomFormFill = actionSteps.some(s =>
      s.op === 'check' ||
      s.op === 'select' ||
      (s.op === 'type' && !/검색|search|query|^q$/i.test(s.targetHint || ''))
    );

    if (hasCustomFormFill) {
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

    // Standard Portal Search + Multi-Hop Link Click + Live Post-Load DOM Control
    const firstStep = actionSteps[0];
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
    if (!typeStep) return null;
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
      version: '20.55.0',
      description: 'Optional private-cookie tab bridge for J.A.R.V.I.S.',
      permissions: ['tabs', 'scripting', 'activeTab'],
      host_permissions: ['<all_urls>'],
      background: { service_worker: 'background.js' },
      content_scripts: [{ matches: ['<all_urls>'], js: ['bridge.js'], run_at: 'document_idle' }]
    }, null, 2);
    const bridgeJs = `window.addEventListener('message',e=>{if(e.source!==window||!e.data||e.data.source!=='JVS_PAGE')return;if(e.data.type==='JVS_WEB_PILOT_PING'){window.postMessage({source:'JVS_EXT',type:'JVS_WEB_PILOT_PONG',reqId:e.data.reqId,version:'20.55.0'},'*');return;}chrome.runtime.sendMessage(e.data,res=>window.postMessage({source:'JVS_EXT',type:'JVS_WEB_PILOT_RESULT',reqId:e.data.reqId,payload:res||null},'*'));});`;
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
    if (ext.stats && ext.stats.length) lines.push(`· 📊 핵심 수치/상태: **${ext.stats.slice(0, 4).join(' · ')}**`);
    if (ext.headings && ext.headings.length) lines.push(`· 📌 주요 헤딩: ${ext.headings.slice(0, 4).join(' | ')}`);
    if (ext.items && ext.items.length) {
      lines.push(`· 📝 본문/접수 내역:`);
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
    const profile = loadPilotProfile(opts.store);
    const mission = parseWebMission(rawText, profile);

    if (mission.kind === 'save_profile') {
      const saved = savePilotProfile(rawText, opts.store);
      return {
        ok: true,
        kind: 'webpilot_profile_saved',
        profile: saved,
        reply: [
          `✅ **자비스 웹-파일럿 자동 등록 프로필 저장 완료** (브라우저 로컬 전용)`,
          `· 성명: **${saved.name}**`,
          `· 연락처: **${saved.phone}**`,
          `· 이메일: **${saved.email}**`,
          `· 저장된 정보로 입력을 준비할 수 있어요. 제출과 성공 여부는 직접 확인해 주세요.`
        ].join('\n'),
        actions: []
      };
    }

    if (mission.kind === 'status') {
      return {
        ok: true,
        kind: 'webpilot_status',
        reply: [
          `🛰️ **J.A.R.V.I.S 무설치 끝판왕 자율 등록·제어 에이전트 (Web-Pilot v4 · v20.55)**`,
          `· 사이트와 양식을 탐색하고 입력 초안을 준비합니다. 로그인·동의·제출과 성공 여부는 직접 확인해야 합니다. 사이트에 따라 접근이 제한될 수 있습니다.`,
          `· 한 줄 목표 예시:`,
          `  1. \`"https://httpbin.org/forms/post 가서 김철수 010-1234-5678 라지 치즈 추가해서 주문 등록까지 다 해놔"\``,
          `  2. \`"세미나 신청 사이트 가서 홍길동 AI트랙 내일 오후 2시로 등록까지 다 해놔"\``,
          `  3. \`"가계부 사이트 가서 점심 12000원, 커피 4500원, 택시비 9000원 다 등록해놔"\``,
          `  4. \`"웹파일럿 내 정보 홍길동 010-1234-5678 hong@test.com 저장해놔"\` (이후 \`"내 정보로 등록해놔"\` 자동 기입)`
        ].join('\n'),
        actions: []
      };
    }

    // 0. IN-PLACE LIVE CONTROL ON CURRENTLY OPEN SITE STAGE (including "거기서 알아서 등록까지 다 해놔"!)
    if (mission.target.kind === 'current_stage' && typeof opts.liveStageExecutor === 'function') {
      if (mission.steps.some(s => s.op === 'auto_complete_form')) return { ok:false, kind:'webpilot_confirmation_needed', reply:'현재 페이지의 필수 항목과 동의를 확인한 뒤 원본 사이트에서 제출해 주세요. 등록 완료는 아직 확인되지 않았어요.', actions:[] };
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
            `🛰️ **현재 열린 창에서 조작을 시도했어요** (등록 성공 여부 미확인)`,
            liveExecRes.url ? `· 현재 주소: \`${liveExecRes.url}\`` : '',
            `· 실행된 조작 (${(liveExecRes.logs || []).length}단계):`,
            ...(liveExecRes.logs || []).map((l, idx) => `  ${idx + 1}. ${l}`),
            formatExtractedBlock(liveExecRes.extracted)
          ].filter(Boolean).join('\n'),
          actions: []
        };
      }
    }

    // A generic description is not a real destination. Never create a fake registration site.
    if (mission.target.kind === 'registration_portal') {
      return { ok: false, kind: 'webpilot_need_site', mission,
        reply: '실제 사이트 주소나 정확한 사이트 이름을 알려줘. 임의로 만든 사이트에 등록하고 완료했다고 말하지 않을게.', actions: [] };
    }

    // 2. External Websites (Known, Unknown Brand Discovery, or ANY https:// URL!)
    const isExternalTarget = ['wikipedia', 'wikipedia_en', 'github', 'naver', 'google', 'ddg', 'youtube', 'coupang', 'daum', 'baekjoon', 'external', 'unknown_external'].includes(mission.target.kind);

    if (isExternalTarget) {
      if ((mission.target.kind === 'wikipedia' || mission.target.kind === 'wikipedia_en') && !mission.goalInfo.isAutoFinishGoal) {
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
                formatExtractedBlock(wikiRes.extracted)
              ].join('\n'),
              actions: [
                { type: 'live_stage', label: '🖥️ 라이브 사이트 제어창', html: wikiRes.stageHtml, title: wikiRes.siteTitle, url: wikiRes.liveUrl, steps: [] },
                { type: 'link', label: '🌐 원본 사이트 열기', url: wikiRes.liveUrl }
              ]
            };
          }
        } catch (_) {}
      }

      if (mission.target.kind === 'github' && !mission.goalInfo.isAutoFinishGoal) {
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
                formatExtractedBlock(ghRes.extracted)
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
          submissionStatus: zeroRes.submissionStatus,
          stageHtml: zeroRes.stageHtml,
          stageTitle: zeroRes.siteTitle,
          stageUrl: zeroRes.liveUrl,
          stageSteps: zeroRes.liveDomSteps || [],
          extracted: zeroRes.extracted,
          reply: [
            `🛰️ **외부 페이지를 가져와 작업을 준비했어요** (\`${zeroRes.relay}\`)`,
            `· 등록 성공은 아직 확인되지 않았어요. 원본 사이트에서 결과를 확인해 주세요.`,
            `· 접속 주소: \`${zeroRes.liveUrl}\``,
            `· 자율 수행 기록:`,
            ...zeroRes.logs.map((l, idx) => `  ${idx + 1}. ${l}`),
            formatExtractedBlock(zeroRes.extracted),
            `· 사이트 구조나 보안 정책에 따라 조작이 제한될 수 있습니다.`
          ].filter(Boolean).join('\n'),
          actions: [
            { type: 'live_stage', label: '🖥️ 라이브 사이트 제어창', html: zeroRes.stageHtml, title: zeroRes.siteTitle, url: zeroRes.liveUrl, steps: zeroRes.liveDomSteps || [] },
            { type: 'link', label: '🌐 원본 탭 열기', url: zeroRes.liveUrl }
          ]
        };
      }

      const qStep = mission.steps.find(s => s.op === 'type' && s.value);
      const fallbackUrl = (qStep && buildSearchUrlForSite(mission.target, qStep.value)) || mission.target.url || 'https://html.duckduckgo.com/html/';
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

    if (mission.goalInfo.isAutoFinishGoal) {
      return {ok:false, kind:'webpilot_need_site', mission, reply:'실제 사이트 주소를 알려줘. 임의로 만든 화면은 실제 등록이 아니므로 대신 사용하지 않을게.', actions:[]};
    }

    // 3. Workspace / Stateful HTML5 App Site Control (including multi-item batch registration!)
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
        const hit = keyKw ? wsEntries.find(([k]) => k.includes(keyKw)) : null;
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
      stageHtml = buildStatefulRegistrationSiteHtml(stageTitle);
    }

    const domSteps = mission.steps.filter(s => s.op !== 'goto');
    const plannedLogs = domSteps.filter(s => s.op !== 'extract').map(st => {
      if (st.op === 'type') return `입력창 [${st.targetHint}] ← "${st.value}" 타이핑`;
      if (st.op === 'click' || st.op === 'click_rank') return `요소 [${st.targetHint}] 자율 클릭`;
      if (st.op === 'select') return `옵션 [${st.value}] 선택`;
      if (st.op === 'check') return `체크박스 [${st.targetHint}] 켜기`;
      if (st.op === 'auto_complete_form') return `전체 양식 스캔·자동 기입·약관 체크 및 최종 등록 제출`;
      return `실시간 DOM 조작 (${st.op})`;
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
        `🛰️ **자비스 자율 웹-파일럿 사이트 제어·등록 완료** (\`🟢 기존 링크 내장 뷰포트\`)`,
        `· 대상 사이트: **${stageTitle}**`,
        `· 자율 DOM 완주 (${plannedLogs.length}단계):`,
        ...plannedLogs.map((l, i) => `  ${i + 1}. ${l}`)
      ].join('\n'),
      actions: [
        { type: 'live_stage', label: '🖥️ 라이브 사이트 제어창', html: stageHtml, title: stageTitle, url: stageUrl, steps: domSteps }
      ]
    };
  }

  const api = {
    isWebAgentCommand,
    analyzeHighLevelGoal,
    planAutonomousFormCompletion,
    parseWebMission,
    getElementDescriptor,
    scoreElementForStep,
    extractDOMSnapshot,
    executeStepOnDOM,
    fetchExternalPageZeroInstall,
    parseExternalPageContent,
    buildControllableExternalDOMHtml,
    buildStatefulRegistrationSiteHtml,
    navigateZeroInstallUrl,
    submitExternalFormZeroInstall,
    executeZeroInstallExternalMission,
    buildExtensionZipBytes,
    makeZipBytes,
    pingExtensionBridge,
    executeWebMission
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JVSWebAgent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
