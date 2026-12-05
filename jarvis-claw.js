/* J.A.R.V.I.S Zero-Install Android/Web OpenClaw Engine (jarvis-claw.js)
 * - 100% App-Install-Free on Android Chrome PWA (Zero Termux, Zero external servers required):
 *   1) Real Python 3 Execution via On-Demand Pyodide CPython WASM Worker (`jarvis-py-worker.js`) + `V:\` Two-Way Sync
 *   2) Direct User GitHub Control via Official CORS REST API (`api.github.com`: Repo List/Create, File Read/Commit/Push, Issues)
 *   3) Direct User Gmail Read & Background Send via User-Owned 20-Line Google Apps Script Bridge (`text/plain` CORS-safe) + `mailto:` Fallback
 * - Strict Security:
 *   - Credentials stored ONLY in `localStorage['jvs-claw-secrets']` (strictly excluded from full backups & restores)
 *   - Mandatory Human-in-the-Loop `[✅ 승인 실행] / [❌ 취소]` gate before any external write (email send, GitHub push/repo/issue)
 */
(function(root){
'use strict';

const SECRET_KEY = 'jvs-claw-secrets';
const PENDING_KEY = 'jvs-claw-pending';
const PY_TIMEOUT_MS = 25000;

const GAS_BRIDGE_SCRIPT = [
  '/* J.A.R.V.I.S 개인 Gmail 우체부 브릿지 (script.google.com 새 프로젝트에 붙여넣기 → 웹 앱 배포: 본인 / 모든 사용자) */',
  'const SECRET_KEY = "CHANGE_ME_PASSWORD"; // 아래 자비스 설정창에 입력할 나만의 비밀번호와 똑같이 적어주세요',
  'function doPost(e) {',
  '  try {',
  '    const req = JSON.parse(e.postData.contents || "{}");',
  '    if (!SECRET_KEY || SECRET_KEY === "CHANGE_ME_PASSWORD" || req.key !== SECRET_KEY) {',
  '      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "비밀번호 불일치 또는 미설정" })).setMimeType(ContentService.MimeType.JSON);',
  '    }',
  '    if (req.action === "ping") {',
  '      return ContentService.createTextOutput(JSON.stringify({ ok: true, email: Session.getActiveUser().getEmail(), unread: GmailApp.getInboxUnreadCount() })).setMimeType(ContentService.MimeType.JSON);',
  '    }',
  '    if (req.action === "list_inbox") {',
  '      const limit = Math.min(10, Math.max(1, Number(req.limit) || 5));',
  '      const q = req.unreadOnly ? "is:unread in:inbox" : "in:inbox";',
  '      const threads = GmailApp.search(q, 0, limit);',
  '      const items = threads.map(th => {',
  '        const m = th.getMessages().pop();',
  '        return { from: m.getFrom(), subject: m.getSubject(), date: m.getDate().toISOString(), unread: th.isUnread(), snippet: m.getPlainBody().slice(0, 220).replace(/\\s+/g, " ").trim() };',
  '      });',
  '      return ContentService.createTextOutput(JSON.stringify({ ok: true, unreadTotal: GmailApp.getInboxUnreadCount(), items })).setMimeType(ContentService.MimeType.JSON);',
  '    }',
  '    if (req.action === "send_mail") {',
  '      GmailApp.sendEmail(String(req.to), String(req.subject), String(req.body));',
  '      return ContentService.createTextOutput(JSON.stringify({ ok: true, sentTo: req.to })).setMimeType(ContentService.MimeType.JSON);',
  '    }',
  '    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "알 수 없는 요청" })).setMimeType(ContentService.MimeType.JSON);',
  '  } catch (err) {',
  '    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);',
  '  }',
  '}'
].join('\n');

/* ============================================================================
 * 1. UTF-8 Base64 & Local Secret Vault Helpers
 * ============================================================================ */

function utf8ToBase64(str){
  const s = String(str || '');
  if (typeof Buffer !== 'undefined') return Buffer.from(s, 'utf8').toString('base64');
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64){
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') return Buffer.from(clean, 'base64').toString('utf8');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf8').decode(bytes);
}

function getStorage(customStore){
  if (customStore) return customStore;
  try { if (typeof localStorage !== 'undefined') return localStorage; } catch (_) {}
  return null;
}

function loadSecrets(customStore){
  const st = getStorage(customStore);
  const base = {
    ghToken: '', ghDefaultRepo: '', ghUser: '',
    brevoKey: '', brevoSender: '',
    mailGasUrl: '', mailGasKey: '', mailAccount: ''
  };
  if (!st) return base;
  try {
    const raw = st.getItem(SECRET_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    for (const k of Object.keys(base)) {
      if (typeof parsed[k] === 'string') base[k] = parsed[k].trim();
    }
  } catch (_) {}
  return base;
}

function saveSecrets(patch, customStore){
  const st = getStorage(customStore);
  const next = Object.assign(loadSecrets(customStore), patch || {});
  for (const k of Object.keys(next)) next[k] = typeof next[k] === 'string' ? next[k].trim() : '';
  if (st) {
    try { st.setItem(SECRET_KEY, JSON.stringify(next)); } catch (_) {}
  }
  return next;
}

function clearSecrets(customStore){
  const st = getStorage(customStore);
  if (st) {
    try { st.removeItem(SECRET_KEY); } catch (_) {}
  }
}

function loadPending(customStore){
  const st = getStorage(customStore);
  if (!st) return null;
  try {
    const raw = st.getItem(PENDING_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function savePending(actionObj, customStore){
  const st = getStorage(customStore);
  if (!st) return;
  try {
    if (!actionObj) st.removeItem(PENDING_KEY);
    else st.setItem(PENDING_KEY, JSON.stringify(actionObj));
  } catch (_) {}
}

/* ============================================================================
 * 2. Organ 1: On-Demand Real Python 3 Runner (WebWorker Pyodide + V:\ Sync)
 * ============================================================================ */

let pyWorker = null;
let pySeq = 0;
let pyLoadedOnce = false;
const pyPendingMap = new Map();

function resetPyWorker(reason){
  if (pyWorker) {
    try { pyWorker.terminate(); } catch (_) {}
    pyWorker = null;
  }
  for (const [, entry] of pyPendingMap.entries()) {
    clearTimeout(entry.timer);
    entry.resolve({ ok: false, error: reason || '파이썬 실행 시간 초과로 워커를 안전 종료했습니다.' });
  }
  pyPendingMap.clear();
}

function ensureBrowserPyWorker(){
  if (pyWorker) return pyWorker;
  if (typeof Worker === 'undefined') return null;
  pyWorker = new Worker('./jarvis-py-worker.js');
  pyWorker.onmessage = function(ev){
    const d = ev && ev.data ? ev.data : {};
    const entry = pyPendingMap.get(d.id);
    if (!entry) return;
    if (d.type === 'status') {
      if (typeof entry.onStatus === 'function') entry.onStatus(d.text);
      return;
    }
    if (d.type === 'exec_started') {
      clearTimeout(entry.timer);
      const execLimitMs = entry.execTimeoutMs || 15000;
      entry.timer = setTimeout(() => {
        resetPyWorker(`파이썬 코드 실행 제한시간(${Math.round(execLimitMs / 1000)}초)을 초과해 무한루프 보호장치가 작동했습니다.`);
      }, execLimitMs);
      if (typeof entry.onStatus === 'function') entry.onStatus(`▶ ${d.engine || 'Python 3'} 실행 중…`);
      return;
    }
    clearTimeout(entry.timer);
    pyPendingMap.delete(d.id);
    if (d.ok) pyLoadedOnce = true;
    entry.resolve(d);
  };
  pyWorker.onerror = function(err){
    resetPyWorker('파이썬 워커 로드 실패: ' + (err && err.message ? err.message : '네트워크 확인 필요'));
  };
  return pyWorker;
}

async function runPython(code, options){
  const opts = options || {};
  const src = String(code || '').trim();
  if (!src) return { ok: false, error: '실행할 파이썬 코드가 비어 있습니다.' };

  if (typeof opts.pyRunner === 'function') {
    const res = await opts.pyRunner(src, opts.ws || {});
    if (res && res.ok && res.wsDiff && opts.ws && typeof opts.ws === 'object') {
      Object.assign(opts.ws, res.wsDiff);
    }
    return res;
  }

  const w = ensureBrowserPyWorker();
  if (!w) {
    return { ok: false, error: '현재 환경에서 WebWorker를 시작할 수 없습니다.' };
  }
  const id = ++pySeq;
  // Separate network download budget (180s) from actual loop execution budget (15s after exec_started)
  const bootTimeoutMs = opts.bootTimeoutMs || 180000;
  const execTimeoutMs = opts.timeoutMs || 15000;
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      resetPyWorker(`파이썬 엔진 다운로드 시간(${Math.round(bootTimeoutMs / 1000)}초)을 초과했습니다. 네트워크 상태를 확인 후 다시 시도해 주세요.`);
    }, bootTimeoutMs);
    pyPendingMap.set(id, { resolve, timer, execTimeoutMs, onStatus: opts.onStatus });
    w.postMessage({ id, action: 'run_python', code: src, ws: opts.ws || {} });
  }).then(res => {
    if (res && res.ok && res.wsDiff && opts.ws && typeof opts.ws === 'object') {
      Object.assign(opts.ws, res.wsDiff);
      if (typeof opts.onWorkspaceSave === 'function') opts.onWorkspaceSave(res.wsDiff);
    }
    return res;
  });
}

async function runPythonFormatted(code, options){
  const wsRef = options && options.ws ? options.ws : (root && root.S && root.S.ws ? root.S.ws : {});
  const res = await runPython(code, Object.assign({
    ws: wsRef,
    onWorkspaceSave: () => { try { if (typeof root.saveS === 'function') root.saveS(); } catch (_) {} }
  }, options || {}));
  if (!res.ok) return '❌ Python 오류:\n' + res.error;
  const parts = [];
  if (res.stdout) parts.push(res.stdout);
  if (res.stderr) parts.push('[stderr]\n' + res.stderr);
  if (!res.stdout && res.result !== null && res.result !== undefined && res.result !== 'None') {
    parts.push('=> ' + res.result);
  }
  const newFiles = res.wsDiff ? Object.keys(res.wsDiff) : [];
  if (newFiles.length) parts.push(`📁 V:\\ 저장됨: ${newFiles.join(', ')}`);
  if (!parts.length) parts.push('(출력 없음 · 정상 종료)');
  parts.push(`⏱ ${res.elapsedMs || 0}ms (${res.engine || 'Python 3'})`);
  return parts.join('\n');
}

/* ============================================================================
 * 3. Organ 2: GitHub Direct REST v3 Client (`api.github.com`)
 * ============================================================================ */

function normalizeRepoSlug(repoStr, fallbackRepo){
  const s = String(repoStr || fallbackRepo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)) return null;
  return s;
}

async function ghRequest(pathUrl, options){
  const opts = options || {};
  const f = opts.fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) return { ok: false, error: '네트워크 fetch 함수를 사용할 수 없습니다.' };
  const token = opts.token || loadSecrets(opts.store).ghToken;
  if (!token) return { ok: false, error: 'GitHub 토큰(PAT)이 아직 등록되지 않았습니다. `클로 설정`에서 토큰을 등록해 주세요.' };

  const headers = {
    'Accept': 'application/vnd.github+json',
    'Authorization': 'Bearer ' + token,
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  try {
    const res = await f('https://api.github.com' + pathUrl, {
      method: opts.method || 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) {}
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: (data && data.message) ? `GitHub API (${res.status}): ${data.message}` : `GitHub API 오류 (${res.status})`
      };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return { ok: false, error: 'GitHub 네트워크 통신 실패: ' + (err && err.message ? err.message : String(err)) };
  }
}

async function verifyGitHubToken(token, options){
  return ghRequest('/user', Object.assign({}, options, { token }));
}

async function listGitHubRepos(options){
  const limit = Math.min(20, Math.max(1, Number(options && options.limit) || 8));
  return ghRequest(`/user/repos?sort=updated&per_page=${limit}`, options);
}

async function readGitHubFile(repoSlug, filePath, options){
  const cleanPath = String(filePath || '').replace(/^\/+/, '');
  if (!repoSlug || !cleanPath) return { ok: false, error: '저장소(owner/repo)와 파일 경로를 확인해 주세요.' };
  const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');
  const r = await ghRequest(`/repos/${repoSlug}/contents/${encodedPath}`, options);
  if (!r.ok) return r;
  if (!r.data || typeof r.data.content !== 'string') {
    return { ok: false, error: '폴더이거나 텍스트로 읽을 수 없는 항목입니다.' };
  }
  return {
    ok: true,
    path: r.data.path,
    sha: r.data.sha,
    htmlUrl: r.data.html_url,
    content: base64ToUtf8(r.data.content)
  };
}

async function pushGitHubFile(repoSlug, filePath, content, commitMessage, options){
  const cleanPath = String(filePath || '').replace(/^\/+/, '');
  if (!repoSlug || !cleanPath) return { ok: false, error: '저장소(owner/repo)와 업로드할 파일명을 확인해 주세요.' };
  const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');

  // Check if file already exists to include its current blob `sha`
  let existingSha = null;
  const probe = await ghRequest(`/repos/${repoSlug}/contents/${encodedPath}`, options);
  if (probe.ok && probe.data && probe.data.sha) existingSha = probe.data.sha;

  const body = {
    message: commitMessage || `chore: update ${cleanPath} via J.A.R.V.I.S Claw`,
    content: utf8ToBase64(content)
  };
  if (existingSha) body.sha = existingSha;

  const putRes = await ghRequest(`/repos/${repoSlug}/contents/${encodedPath}`, Object.assign({}, options, {
    method: 'PUT',
    body
  }));
  if (!putRes.ok) return putRes;
  return {
    ok: true,
    updated: Boolean(existingSha),
    path: cleanPath,
    repo: repoSlug,
    commitSha: putRes.data && putRes.data.commit ? putRes.data.commit.sha : '',
    htmlUrl: (putRes.data && putRes.data.content && putRes.data.content.html_url) || `https://github.com/${repoSlug}/blob/main/${cleanPath}`
  };
}

async function createGitHubRepo(name, isPrivate, description, options){
  const cleanName = String(name || '').trim().replace(/[^A-Za-z0-9_.-]/g, '-');
  if (!cleanName) return { ok: false, error: '생성할 저장소 이름을 확인해 주세요.' };
  const r = await ghRequest('/user/repos', Object.assign({}, options, {
    method: 'POST',
    body: {
      name: cleanName,
      private: Boolean(isPrivate),
      auto_init: true,
      description: description || 'Created via J.A.R.V.I.S Mobile Claw'
    }
  }));
  if (!r.ok) return r;
  return { ok: true, fullName: r.data.full_name, htmlUrl: r.data.html_url, private: r.data.private };
}

async function createGitHubIssue(repoSlug, title, bodyText, options){
  if (!repoSlug || !title) return { ok: false, error: '저장소(owner/repo)와 이슈 제목을 확인해 주세요.' };
  const r = await ghRequest(`/repos/${repoSlug}/issues`, Object.assign({}, options, {
    method: 'POST',
    body: { title: String(title), body: String(bodyText || '') }
  }));
  if (!r.ok) return r;
  return { ok: true, number: r.data.number, htmlUrl: r.data.html_url, title: r.data.title };
}

/* ============================================================================
 * 4. Organ 3: Android Zero-Install Gmail Client (GAS `text/plain` Bridge + `mailto:`)
 * ============================================================================ */

async function sendBrevoEmail(to, subject, body, options){
  const opts = options || {};
  const f = opts.fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) return { ok: false, error: '네트워크 fetch 함수를 사용할 수 없습니다.' };
  const sec = loadSecrets(opts.store);
  const apiKey = opts.brevoKey || sec.brevoKey;
  const senderEmail = opts.brevoSender || sec.brevoSender;
  if (!apiKey || !senderEmail) {
    return { ok: false, unconfigured: true, error: 'Brevo API 키와 발신 이메일이 아직 등록되지 않았습니다.' };
  }
  try {
    const res = await f('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'J.A.R.V.I.S', email: senderEmail },
        to: [{ email: String(to || '').trim() }],
        subject: String(subject || ''),
        textContent: String(body || '')
      })
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      return { ok: false, error: (data && data.message) ? `Brevo 오류: ${data.message}` : `Brevo 발송 오류 (${res.status})` };
    }
    return { ok: true, provider: 'Brevo', messageId: data && data.messageId ? data.messageId : '' };
  } catch (err) {
    return { ok: false, error: 'Brevo 네트워크 오류: ' + (err && err.message ? err.message : String(err)) };
  }
}

async function verifyBrevoKey(apiKey, options){
  const opts = options || {};
  const f = opts.fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) return { ok: false, error: '네트워크 fetch 함수를 사용할 수 없습니다.' };
  try {
    const res = await f('https://api.brevo.com/v3/account', {
      method: 'GET',
      headers: { 'accept': 'application/json', 'api-key': String(apiKey || '').trim() }
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) return { ok: false, error: (data && data.message) || `Brevo 인증 실패 (${res.status})` };
    return { ok: true, email: (data && data.email) || '' };
  } catch (err) {
    return { ok: false, error: 'Brevo 확인 실패: ' + (err && err.message ? err.message : String(err)) };
  }
}

async function callGmailBridge(payload, options){
  const opts = options || {};
  const f = opts.fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) return { ok: false, error: '네트워크 fetch 함수를 사용할 수 없습니다.' };
  const sec = loadSecrets(opts.store);
  const url = opts.mailGasUrl || sec.mailGasUrl;
  const key = opts.mailGasKey || sec.mailGasKey;
  if (!url || !/^https:\/\/script\.google\.com\/macros\/s\//i.test(url)) {
    return { ok: false, unconfigured: true, error: 'Gmail 자동 우체부(Google Apps Script URL)가 아직 등록되지 않았습니다.' };
  }
  try {
    const res = await f(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({}, payload, { key }))
    });
    const txt = await res.text();
    let data = null;
    try { data = JSON.parse(txt); } catch (_) {}
    if (!res.ok || !data) return { ok: false, error: `Gmail 브릿지 응답 오류 (${res.status})` };
    return data;
  } catch (err) {
    return { ok: false, error: 'Gmail 브릿지 네트워크 오류: ' + (err && err.message ? err.message : String(err)) };
  }
}

function buildMailtoUrl(to, subject, body){
  const q = [];
  if (subject) q.push('subject=' + encodeURIComponent(subject));
  if (body) q.push('body=' + encodeURIComponent(body));
  return 'mailto:' + encodeURIComponent(to || '') + (q.length ? '?' + q.join('&') : '');
}

function parseEmailRequest(raw){
  const t = String(raw || '').trim();
  const emailMatch = t.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
  if (!emailMatch) return null;
  const to = emailMatch[1];

  let subject = '';
  let body = '';

  const explicitSubj = t.match(/제목(?:은|을|:|\s)\s*["'“”]?([^"'“”\n]+?)["'“”]?(?=\s+(?:내용|본문)(?:은|을|:|\s)|[:,]|$)/);
  const explicitBody = t.match(/(?:내용|본문)(?:은|을|:|\s)\s*["'“”]?([\s\S]+?)["'“”]?(?:\s*(?:라고|으로|로)?\s*(?:메일|이메일|지메일)?\s*(?:보내|발송|전송)[\s\S]*$|$)/);

  if (explicitSubj) subject = explicitSubj[1].trim();
  if (explicitBody) body = explicitBody[1].trim();

  if (!body) {
    const colonIdx = t.indexOf(':');
    if (colonIdx > emailMatch.index) {
      body = t.slice(colonIdx + 1).replace(/\s*(?:메일|이메일|지메일)\s*(?:보내|발송|전송)[\s\S]*$/, '').trim();
    }
  }
  if (!body) {
    const stripped = t
      .replace(emailMatch[0], '')
      .replace(/(?:한테|에게|께|로|으로)\s*/, ' ')
      .replace(/(?:메일|이메일|지메일)\s*(?:좀\s*)?(?:직접\s*|바로\s*)?(?:보내|발송|전송)[\s\S]*$/, '')
      .trim();
    body = stripped || '안녕하세요, J.A.R.V.I.S에서 전달드리는 메시지입니다.';
  }
  if (!subject) {
    subject = body.length <= 28 ? body : body.slice(0, 26) + '…';
  }
  return { to, subject, body };
}

/* ============================================================================
 * 5. Approval-Gated Execution & Natural Conversation Router
 * ============================================================================ */

// Only user-visible generated text assets: avoid hidden files, path traversal and secrets.
function validSiteBundle(bundle){
  if(!bundle || typeof bundle!=='object' || Array.isArray(bundle))return false;
  const names=Object.keys(bundle);
  return names.length>=2 && names.length<=20 && names.includes('index.html') && names.every(name=>/^[A-Za-z0-9_-]+\.(?:html|css|js)$/i.test(name) && typeof bundle[name]==='string') && names.reduce((n,k)=>n+bundle[k].length,0)<=300000;
}
function refPath(base,branch){return base+'/git/ref/heads/'+encodeURIComponent(branch);}
function updateRefPath(base,branch){return base+'/git/refs/heads/'+encodeURIComponent(branch);}

async function executePendingAction(options){
  const opts = options || {};
  const pending = loadPending(opts.store);
  if (!pending) {
    return {
      ok: false,
      reply: '현재 승인 대기 중인 외부 작업(메일 발송 · GitHub 푸시/생성)이 없습니다.'
    };
  }
  savePending(null, opts.store);

  if (pending.kind === 'pages_project_publish') {
    const repo=normalizeRepoSlug(pending.repo);
    if(!repo || !['/','/docs'].includes(pending.sourcePath) || !pending.branch || !/^[0-9a-f]{40}$/i.test(pending.head||'') || !validSiteBundle(pending.bundle))
      return {ok:false,reply:'❌ 프로젝트 승인 정보가 유효하지 않아 중단했습니다.'};
    const base='/repos/'+repo;
    const page=await ghRequest(base+'/pages',opts);
    if(!page.ok || !page.data || page.data.build_type==='workflow' || !page.data.source || page.data.source.branch!==pending.branch || page.data.source.path!==pending.sourcePath)
      return {ok:false,reply:'❌ Pages 설정이 변경됐거나 확인되지 않아 중단했습니다.'};
    const head=await ghRequest(refPath(base,pending.branch),opts);
    if(!head.ok || !head.data || !head.data.object || head.data.object.sha!==pending.head)
      return {ok:false,reply:'❌ 승인 후 브랜치가 바뀌었거나 확인되지 않아 중단했습니다. 다시 준비해 주세요.'};
    const parent=await ghRequest(base+'/git/commits/'+pending.head,opts);
    if(!parent.ok || !parent.data || !parent.data.tree || !/^[0-9a-f]{40}$/i.test(parent.data.tree.sha||''))
      return {ok:false,reply:'❌ 기존 파일 트리를 확인하지 못해 중단했습니다.'};
    const prefix=pending.sourcePath==='/docs'?'docs/':'';
    const tree=Object.keys(pending.bundle).sort().map(name=>({path:prefix+name,mode:'100644',type:'blob',content:pending.bundle[name]}));
    const created=await ghRequest(base+'/git/trees',Object.assign({},opts,{method:'POST',body:{base_tree:parent.data.tree.sha,tree}}));
    if(!created.ok || !created.data || !/^[0-9a-f]{40}$/i.test(created.data.sha||''))
      return {ok:false,reply:'❌ 프로젝트 트리 생성 실패 또는 결과 미확인. 공개 브랜치는 아직 변경하지 않았습니다.'};
    const commit=await ghRequest(base+'/git/commits',Object.assign({},opts,{method:'POST',body:{message:'Publish static website via J.A.R.V.I.S',tree:created.data.sha,parents:[pending.head]}}));
    if(!commit.ok || !commit.data || !/^[0-9a-f]{40}$/i.test(commit.data.sha||''))
      return {ok:false,reply:'❌ 프로젝트 커밋 생성 실패 또는 결과 미확인. 공개 브랜치는 아직 변경하지 않았습니다.'};
    // Last check narrows the race; force:false rejects non-fast-forward conflicts.
    const checkPage=await ghRequest(base+'/pages',opts);
    const checkHead=await ghRequest(refPath(base,pending.branch),opts);
    if(!checkPage.ok || !checkPage.data || checkPage.data.build_type==='workflow' || !checkPage.data.source || checkPage.data.source.branch!==pending.branch || checkPage.data.source.path!==pending.sourcePath || !checkHead.ok || !checkHead.data || !checkHead.data.object || checkHead.data.object.sha!==pending.head)
      return {ok:false,reply:'❌ 업로드 중 Pages 설정이나 브랜치가 바뀌어 게시를 중단했습니다.'};
    const updated=await ghRequest(updateRefPath(base,pending.branch),Object.assign({},opts,{method:'PATCH',body:{sha:commit.data.sha,force:false}}));
    if(!updated.ok)return {ok:false,reply:'❌ 브랜치 업데이트 실패 또는 결과 미확인. 자동 재시도하지 않았습니다. GitHub에서 확인해 주세요.'};
    const url=page.data.html_url;
    const safeUrl=typeof url==='string'&&/^https:\/\/[a-z0-9.-]+\/[^\s]*$/i.test(url)?url:'';
    return {ok:true,kind:'pages_project_commit',reply:'✅ 파일 '+tree.length+'개를 한 커밋으로 올렸습니다. Pages 빌드 및 사이트 동작은 아직 확인되지 않았어요. GitHub에서 확인해 주세요.\n· 커밋: '+commit.data.sha.slice(0,7),actions:safeUrl?[{label:'🌐 사이트 열기 (배포 대기 가능)',type:'link',url:safeUrl}]:[]};
  }

  if (pending.kind === 'pages_publish') {
    const repo = normalizeRepoSlug(pending.repo);
    if (!repo || !['index.html','docs/index.html'].includes(pending.path) || !pending.branch || typeof pending.content !== 'string')
      return {ok:false, reply:'❌ 배포 요청이 유효하지 않아 중단했습니다.'};
    const base = `/repos/${repo}`;
    // Re-check the Pages source before writing; a changed configuration invalidates approval.
    const page = await ghRequest(base + '/pages', opts);
    if (!page.ok || !page.data || page.data.build_type === 'workflow' || !page.data.source || page.data.source.branch !== pending.branch || page.data.source.path !== pending.sourcePath)
      return {ok:false, reply:'❌ Pages 배포 설정이 바뀌었거나 접근할 수 없어 중단했습니다. 다시 준비해 주세요.'};
    const pathUrl = base + '/contents/' + pending.path + '?ref=' + encodeURIComponent(pending.branch);
    const current = await ghRequest(pathUrl, opts);
    if ((!current.ok && current.status !== 404) || (current.ok ? current.data.sha : null) !== pending.sha)
      return {ok:false, reply:'❌ 대상 파일이 변경됐거나 확인할 수 없어 중단했습니다. 다시 확인 후 승인해 주세요.'};
    const body = {message:'Publish site via J.A.R.V.I.S', content:utf8ToBase64(pending.content), branch:pending.branch};
    if (pending.sha) body.sha = pending.sha;
    const result = await ghRequest(base + '/contents/' + pending.path, Object.assign({}, opts, {method:'PUT',body}));
    if (!result.ok) return {ok:false, reply:'❌ 파일 업로드 실패 또는 결과 미확인: '+result.error+' 자동 재시도하지 않았습니다. GitHub에서 확인해 주세요.'};
    const commit = result.data && result.data.commit && result.data.commit.sha;
    const url = page.data.html_url;
    const safeUrl = typeof url === 'string' && /^https:\/\/[a-z0-9.-]+\/[^\s]*$/i.test(url) ? url : '';
    return {ok:true, kind:'pages_commit', reply:'✅ 파일을 커밋했습니다. Pages 빌드는 아직 확인되지 않았어요. GitHub에서 배포 상태를 확인해 주세요.'+(commit?'\n· 커밋: '+commit.slice(0,7):''),
      actions:safeUrl ? [{label:'🌐 사이트 열기 (배포 대기 가능)',type:'link',url:safeUrl}] : []};
  }

  if (pending.kind === 'push_file') {
    const r = await pushGitHubFile(pending.repo, pending.path, pending.content, pending.message, opts);
    if (!r.ok) return { ok: false, reply: '❌ GitHub 푸시 실패: ' + r.error };
    return {
      ok: true,
      reply: [
        `✅ **GitHub 커밋 & 푸시 완료!**`,
        `· 저장소: \`${r.repo}\``,
        `· 경로: \`${r.path}\` (${r.updated ? '기존 파일 업데이트' : '새 파일 생성'})`,
        r.commitSha ? `· 커밋 SHA: \`${r.commitSha.slice(0, 7)}\`` : ''
      ].filter(Boolean).join('\n'),
      actions: [{ label: '🐙 GitHub에서 파일 보기', type: 'link', url: r.htmlUrl }]
    };
  }

  if (pending.kind === 'create_repo') {
    const r = await createGitHubRepo(pending.name, pending.isPrivate, pending.description, opts);
    if (!r.ok) return { ok: false, reply: '❌ GitHub 저장소 생성 실패: ' + r.error };
    saveSecrets({ ghDefaultRepo: r.fullName }, opts.store);
    return {
      ok: true,
      reply: `✅ **새 GitHub 저장소 생성 완료!**\n· 이름: \`${r.fullName}\` (${r.private ? '🔒 비공개' : '🌐 공개'})\n· 기본 푸시 저장소로 자동 설정되었습니다.`,
      actions: [{ label: '🐙 저장소 열기', type: 'link', url: r.htmlUrl }]
    };
  }

  if (pending.kind === 'create_issue') {
    const r = await createGitHubIssue(pending.repo, pending.title, pending.body, opts);
    if (!r.ok) return { ok: false, reply: '❌ GitHub 이슈 등록 실패: ' + r.error };
    return {
      ok: true,
      reply: `✅ **GitHub 이슈 #${r.number} 등록 완료!**\n· 제목: ${r.title}`,
      actions: [{ label: `🐙 이슈 #${r.number} 열기`, type: 'link', url: r.htmlUrl }]
    };
  }

  if (pending.kind === 'send_mail') {
    const sec = loadSecrets(opts.store);
    const useBrevo = pending.provider === 'brevo' || (!pending.provider && sec.brevoKey && sec.brevoSender && !sec.mailGasUrl);
    const r = useBrevo
      ? await sendBrevoEmail(pending.to, pending.subject, pending.body, opts)
      : await callGmailBridge({
          action: 'send_mail',
          to: pending.to,
          subject: pending.subject,
          body: pending.body
        }, opts);
    if (!r.ok) {
      return {
        ok: false,
        reply: '❌ 메일 직접 발송 실패: ' + (r.error || '설정 확인 필요'),
        actions: [{ label: '📨 폰 메일 앱으로 열기', type: 'link', url: buildMailtoUrl(pending.to, pending.subject, pending.body) }]
      };
    }
    return {
      ok: true,
      reply: `✅ **메일 직접 발송 완료!** (${useBrevo ? 'Brevo 나이제한 우회 API' : 'Gmail 우체부'})\n· 수신자: \`${pending.to}\`\n· 제목: ${pending.subject}`
    };
  }

  return { ok: false, reply: '알 수 없는 대기 작업 형식입니다.' };
}

function extractFencedPython(raw){
  const m = String(raw || '').match(/```(?:python|py)\s*\n([\s\S]*?)```/i);
  if (m) return m[1].trim();
  const prefixMatch = String(raw || '').match(/^(?:자비스\s*)?(?:파이썬|python|\bpy\b)\s*(?:실행|런|돌려봐|돌려줘)\s*[:：]\s*([\s\S]+)$/i);
  if (prefixMatch) return prefixMatch[1].trim();
  return null;
}

function getLatestCodeArtifact(ctx){
  if (ctx && ctx.latestCode && ctx.latestCode.code) return ctx.latestCode;
  const st = getStorage(ctx && ctx.store);
  if (st) {
    try {
      const cv = JSON.parse(st.getItem('jvs-mutant-canvas') || '{}');
      if (Array.isArray(cv.turns)) {
        for (let i = cv.turns.length - 1; i >= 0; i--) {
          const turn = cv.turns[i];
          if (turn && turn.type === 'code' && (turn.pyCode || turn.code)) {
            return {
              language: turn.language || 'javascript',
              code: turn.code,
              pyCode: turn.pyCode || null,
              jsCode: turn.jsCode || null,
              probeArgs: turn.probeArgs || null
            };
          }
          if (turn && turn.type === 'app' && turn.html) {
            return {
              language: 'html',
              code: turn.html,
              filename: turn.filename || 'index.html'
            };
          }
        }
      }
    } catch (_) {}
  }
  return null;
}

function isClawCommand(rawText){
  const t = String(rawText || '').trim();
  if (!t) return false;
  if (/^(?:자비스\s*)?(?:클로|오픈클로|openclaw)(?:\s*(?:설정|상태|현황|도움말|열기|패널))?[?!.\s]*$/i.test(t)) return true;
  if (/^(?:자비스\s*)?(?:클로|발송|푸시)\s*(?:승인|실행\s*승인|취소)[?!.\s]*$/i.test(t)) return true;
  if (/^(?:자비스\s*)?(?:깃헙|깃허브|github|지메일|gmail)\s*(?:연결|연동|설정)[?!.\s]*$/i.test(t)) return true;
  if (extractFencedPython(t)) return true;
  if (/(?:방금\s*(?:짠|만든)\s*코드|이\s*코드).*(?:파이썬|python|\bpy\b).*(?:실행|돌려|런)/i.test(t)) return true;
  if (/(?:파이썬|python|\bpy\b).*(?:실제로?\s*실행|직접\s*실행|실행해서?\s*(?:결과|출력|보여|확인)|돌려봐|돌려줘)/i.test(t)) return true;
  if (/(?:깃헙|깃허브|github)/i.test(t) && /(?:레포|저장소|목록|푸시|커밋|올려|업로드|이슈|읽어|가져와|생성|만들어|배포)/i.test(t)) return true;
  if (/surge/i.test(t) && /배포|가입|계정|연결/.test(t)) return true;
  if (/(?:안\s*읽은\s*메일|받은\s*편지함|최근\s*(?:메일|이메일|지메일)|지메일\s*(?:확인|요약|조회|목록))/i.test(t)) return true;
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(t) && /(?:메일|이메일|지메일).*(?:보내|발송|전송)/i.test(t)) return true;
  return false;
}

async function handleChat(rawText, context){
  const ctx = context || {};
  const t = String(rawText || '').trim();
  const sec = loadSecrets(ctx.store);

  // 1. Approval / Cancel Gate
  if (/^(?:자비스\s*)?(?:클로|발송|푸시)\s*(?:승인|실행\s*승인)[?!.\s]*$/i.test(t)) {
    return executePendingAction(ctx);
  }
  if (/^(?:자비스\s*)?(?:클로|발송|푸시)\s*취소[?!.\s]*$/i.test(t)) {
    const had = loadPending(ctx.store);
    savePending(null, ctx.store);
    return { ok: true, reply: had ? '🛑 대기 중이던 외부 작업을 안전하게 취소했습니다.' : '취소할 대기 작업이 없습니다.' };
  }

  // 2. Status / Control Deck Open
  if (/^(?:자비스\s*)?(?:클로|오픈클로|openclaw)(?:\s*(?:설정|상태|현황|도움말|열기|패널))?[?!.\s]*$/i.test(t) ||
      /^(?:자비스\s*)?(?:깃헙|깃허브|github|지메일|gmail)\s*(?:연결|연동|설정)[?!.\s]*$/i.test(t)) {
    const pend = loadPending(ctx.store);
    return {
      ok: true,
      openClawPanel: /설정|연결|연동|열기|패널/.test(t),
      reply: [
        `🦾 **[J.A.R.V.I.S 안드로이드 무설치 OpenClaw 상태]**`,
        `· 🐍 **Python 3 (CPython WASM)**: ${pyLoadedOnce ? '메모리 적재 완료 (즉시 실행)' : '온디맨드 대기 중 (실행 시 자동 로드 · V:\\ 연동)'}`,
        `· 🐙 **GitHub 직결**: ${sec.ghToken ? `연결됨${sec.ghUser ? ' (@' + sec.ghUser + ')' : ''}${sec.ghDefaultRepo ? ' · 기본 레포 `' + sec.ghDefaultRepo + '`' : ''}` : '미등록 (`클로 설정`에서 토큰 1줄 입력)'}`,
        `· 📧 **Gmail 우체부**: ${sec.mailGasUrl ? `자동 송수신 연결됨${sec.mailAccount ? ' (' + sec.mailAccount + ')' : ''}` : '자동 브릿지 미등록 (Gmail 앱 즉시 열기 폴백 활성)'}`,
        pend ? `· ⏳ **승인 대기 작업**: \`${pend.kind}\` (\`클로 승인\` 또는 \`클로 취소\`)` : `· 🛡️ **안전 잠금**: 메일 발송 · GitHub 푸시는 항상 사장님 승인 후 실행됩니다.`,
        ``,
        `💡 예시: \`파이썬 실행: print(sum(range(1, 101)))\` / \`내 깃헙 레포 목록 보여줘\` / \`안 읽은 메일 요약해줘\` / \`test@example.com한테 제목 인사 내용 반갑습니다 메일 보내줘\``
      ].join('\n'),
      actions: [{ label: '⚙️ 클로 설정 & 콘솔 열기', type: 'claw_ui' }]
    };
  }

  // 3. Python Execution (`py`)
  const fencedPy = extractFencedPython(t);
  if (fencedPy || /(?:방금\s*(?:짠|만든)\s*코드|이\s*코드).*(?:파이썬|python|\bpy\b).*(?:실행|돌려|런)/i.test(t) ||
      /(?:파이썬|python|\bpy\b).*(?:실제로?\s*실행|직접\s*실행|실행해서?\s*(?:결과|출력|보여|확인)|돌려봐|돌려줘)/i.test(t)) {
    let pySource = fencedPy;

    if (!pySource && /(?:방금\s*(?:짠|만든)\s*코드|이\s*코드)/.test(t)) {
      const art = getLatestCodeArtifact(ctx);
      if (art && art.pyCode) {
        pySource = art.pyCode;
        if (!/\bprint\s*\(/.test(pySource) && Array.isArray(art.probeArgs) && art.probeArgs.length) {
          const callArgs = art.probeArgs[0].map(a => JSON.stringify(a)).join(', ');
          pySource += `\nprint("solution(${callArgs}) =", solution(${callArgs}))`;
        }
      }
    }

    if (!pySource && typeof ctx.solveCoding === 'function') {
      const cleanTask = t.replace(/(?:실제로?\s*실행|직접\s*실행|실행해서?\s*(?:결과|출력|보여|확인)\s*(?:해\s*줘|해\s*봐)?|돌려봐|돌려줘)/g, '짜줘');
      const drafted = await ctx.solveCoding('파이썬으로 ' + cleanTask);
      if (drafted && drafted.ok && (drafted.pyCode || drafted.language === 'python')) {
        pySource = drafted.pyCode || drafted.code;
        if (!/\bprint\s*\(/.test(pySource)) {
          const pArgs = Array.isArray(drafted.probeArgs) && drafted.probeArgs.length ? drafted.probeArgs[0] : null;
          if (pArgs) {
            const lit = pArgs.map(a => JSON.stringify(a)).join(', ');
            pySource += `\nprint(solution(${lit}))`;
          }
        }
      }
    }

    if (!pySource) {
      return {
        ok: false,
        reply: '실행할 파이썬 코드를 찾지 못했습니다. `파이썬 실행: print(2 ** 10)` 처럼 적거나 먼저 코드를 생성해 주세요.',
        actions: [{ label: '🐍 파이썬 콘솔 열기', type: 'claw_ui' }]
      };
    }

    const outStr = await runPythonFormatted(pySource, ctx);
    return {
      ok: true,
      reply: `🐍 **Python 3 실제 실행 결과**\n\`\`\`python\n${pySource}\n\`\`\`\n\`\`\`text\n${outStr}\n\`\`\``,
      actions: [
        { label: '📋 파이썬 코드 복사', type: 'copy', content: pySource },
        { label: '⚙️ 클로 콘솔 열기', type: 'claw_ui' }
      ]
    };
  }

  if (/surge/i.test(t) && /배포|가입|계정|연결/.test(t)) {
    return {ok:false, kind:'surge_not_supported', reply:'Surge 자동 가입·배포는 아직 연결되지 않았어요. Surge는 공식 CLI를 사용하므로 현재 브라우저만으로 배포할 수 없습니다. 가입 인증과 CAPTCHA 자동 해결도 지원하지 않아요.', actions:[{label:'Surge 공식 안내',type:'link',url:'https://surge.sh/docs/getting-started'}]};
  }

  // 4. GitHub Direct Commands
  if (/(?:깃헙|깃허브|github)/i.test(t)) {
    const slugInText = (t.match(/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/) || [])[1] || null;
    const repoSlug = normalizeRepoSlug(slugInText, sec.ghDefaultRepo);

    // Publish exactly one selected HTML file to the already-configured Pages source.
    if (/배포/.test(t)) {
      if (!sec.ghToken) return {ok:false, reply:'GitHub 연결이 필요해요. 클로 설정에서 연결한 뒤 다시 시도해 주세요.', actions:[{label:'설정 열기',type:'claw_ui'}]};
      if (loadPending(ctx.store)) return {ok:false, reply:'다른 승인 대기 작업이 있어요. 먼저 승인하거나 취소해 주세요.'};
      if (!repoSlug && /프로젝트|여러\s*파일|전체\s*파일/i.test(t)) {
        if(!validSiteBundle(ctx.siteBundle))return {ok:false,reply:'최근 생성된 정적 프로젝트가 없습니다. 먼저 웹사이트 프로젝트를 생성해 주세요.'};
        const list=await listGitHubRepos(Object.assign({},ctx,{limit:20}));
        if(!list.ok || !Array.isArray(list.data))return {ok:false,reply:'저장소 목록을 불러오지 못했습니다. GitHub 연결과 권한을 확인해 주세요.'};
        const seen=new Set(),repos=[];
        for(const item of list.data){
          const name=normalizeRepoSlug(item&&item.full_name),perm=item&&item.permissions;
          if(!name || name!==item.full_name || !perm || !(perm.push||perm.admin||perm.maintain) || seen.has(name))continue;
          seen.add(name);repos.push(name);
        }
        if(!repos.length)return {ok:false,reply:'최근 20개 저장소 중 쓰기 가능한 저장소를 찾지 못했습니다. 접근 권한이나 저장소를 확인해 주세요.'};
        return {ok:true,kind:'pages_project_choose_repo',reply:'📂 배포할 저장소를 선택해 주세요. 최근 저장소 최대 20개 중 쓰기 권한이 확인된 것만 표시합니다. 선택 후 Pages 설정과 덮어쓰기 파일을 확인하며, 승인 전에는 업로드하지 않습니다.',actions:repos.map(name=>({label:'📂 '+name,type:'claw_say',cmd:'github '+name+' 프로젝트 배포해줘'}))};
      }
      if (!repoSlug) return {ok:false, reply:'대상 저장소를 owner/repo 형식으로 알려주세요.'};
      if (/프로젝트|여러\s*파일|전체\s*파일/i.test(t)) {
        const bundle=ctx.siteBundle;
        if(!validSiteBundle(bundle))return {ok:false,reply:'배포 가능한 최근 프로젝트가 없거나 파일 형식이 지원되지 않습니다. 먼저 정적 웹사이트 프로젝트를 생성해 주세요.'};
        const page=await ghRequest(`/repos/${repoSlug}/pages`,ctx);
        if(!page.ok || !page.data || page.data.build_type==='workflow' || !page.data.source || !page.data.source.branch || !['/','/docs'].includes(page.data.source.path))
          return {ok:false,reply:'브랜치 방식의 GitHub Pages 설정을 확인할 수 없습니다.'};
        const base='/repos/'+repoSlug,branch=page.data.source.branch,sourcePath=page.data.source.path;
        const head=await ghRequest(refPath(base,branch),ctx);
        if(!head.ok || !head.data || !head.data.object || !/^[0-9a-f]{40}$/i.test(head.data.object.sha||''))return {ok:false,reply:'브랜치 상태를 확인하지 못했습니다.'};
        const parent=await ghRequest(base+'/git/commits/'+head.data.object.sha,ctx);
        if(!parent.ok||!parent.data||!parent.data.tree||!/^[0-9a-f]{40}$/i.test(parent.data.tree.sha||''))return {ok:false,reply:'기존 프로젝트 트리를 확인하지 못했습니다.'};
        const existing=await ghRequest(base+'/git/trees/'+parent.data.tree.sha+'?recursive=1',ctx);
        if(!existing.ok||!existing.data||existing.data.truncated!==false||!Array.isArray(existing.data.tree))return {ok:false,reply:'기존 파일 목록이 불완전하여 중단했습니다.'};
        const map=new Map(existing.data.tree.map(x=>[x.path,x]));
        const prefix=sourcePath==='/docs'?'docs/':'';const paths=[];
        if(prefix&&map.has('docs')&&(map.get('docs').type!=='tree'||map.get('docs').mode!=='040000'))return {ok:false,reply:'docs 경로가 일반 폴더가 아니어서 중단했습니다.'};
        for(const name of Object.keys(bundle).sort()){
          const item=map.get(prefix+name);
          if(item&&(item.type!=='blob'||!['100644','100755'].includes(item.mode)))return {ok:false,reply:'대상 경로가 일반 파일이 아니어서 중단했습니다: '+name};
          paths.push(prefix+name+' ('+(item?'덮어씀':'새 파일')+')');
        }
        const pending={kind:'pages_project_publish',repo:repoSlug,branch,sourcePath,head:head.data.object.sha,bundle:Object.assign({},bundle)};
        savePending(pending,ctx.store);
        const saved=loadPending(ctx.store);
        if(!saved || JSON.stringify(saved)!==JSON.stringify(pending))return {ok:false,reply:'승인 대기 작업을 저장하지 못해 중단했습니다.'};
        return {ok:true,kind:'pages_project_approval',reply:'⚠️ 공개 배포 승인 요청\n· 저장소: '+repoSlug+'\n· 브랜치: '+branch+'\n· 파일: '+paths.join(', ')+'\n· 최근 생성된 프로젝트의 스냅샷을 올립니다. 다른 기존 파일은 삭제하지 않습니다. 내용을 확인해 주세요.',actions:[{label:'✅ 확인 후 업로드',type:'claw_say',cmd:'클로 승인'},{label:'❌ 취소',type:'claw_say',cmd:'클로 취소'}]};
      }
      const names = Object.keys(ctx.ws || {}).filter(k => /\.html?$/i.test(k) && typeof ctx.ws[k] === 'string');
      const selected = names.filter(k => t.includes(k));
      const name = selected.length === 1 ? selected[0] : (selected.length === 0 && names.length === 1 ? names[0] : null);
      if (!name) return {ok:false, reply:names.length ? '배포할 HTML 파일 이름을 정확히 지정해 주세요: '+names.join(', ') : '워크스페이스에 배포할 HTML 파일이 없습니다.'};
      const page = await ghRequest(`/repos/${repoSlug}/pages`, ctx);
      if (!page.ok || !page.data || !page.data.source || page.data.build_type === 'workflow') return {ok:false, reply:'GitHub Pages의 브랜치 배포 설정을 확인할 수 없어요. 먼저 GitHub에서 Pages를 설정해 주세요.'};
      const src=page.data.source;
      if (!src.branch || !['/','/docs'].includes(src.path)) return {ok:false, reply:'지원하지 않는 Pages 소스 설정입니다.'};
      const dest=src.path==='/docs'?'docs/index.html':'index.html';
      const current=await ghRequest(`/repos/${repoSlug}/contents/${dest}?ref=${encodeURIComponent(src.branch)}`,ctx);
      if (!current.ok && current.status!==404) return {ok:false,reply:'기존 파일 상태를 확인하지 못해 중단했습니다: '+current.error};
      if (current.ok && (!current.data || current.data.type!=='file' || !current.data.sha)) return {ok:false,reply:'대상 경로가 일반 파일이 아니어서 중단했습니다.'};
      savePending({kind:'pages_publish',repo:repoSlug,path:dest,sourcePath:src.path,branch:src.branch,sha:current.ok?current.data.sha:null,content:ctx.ws[name]},ctx.store);
      return {ok:true,kind:'pages_approval',reply:`⚠️ 공개 배포 승인 요청\n· 저장소: ${repoSlug}\n· 브랜치: ${src.branch}\n· 파일: ${name} → ${dest} (${current.ok?'기존 파일 덮어씀':'새 파일'})\n· 단일 HTML만 올립니다. 공개될 내용과 파일을 확인해 주세요.`,actions:[{label:'✅ 확인 후 업로드',type:'claw_say',cmd:'클로 승인'},{label:'❌ 취소',type:'claw_say',cmd:'클로 취소'}]};
    }

    // 4a. List Repos
    if (/(?:레포|저장소)\s*(?:목록|리스트|보여|조회|확인)/.test(t)) {
      const r = await listGitHubRepos(ctx);
      if (!r.ok) {
        return { ok: false, reply: '❌ ' + r.error, actions: [{ label: '⚙️ GitHub 토큰 설정', type: 'claw_ui' }] };
      }
      const rows = (r.data || []).map((repo, idx) =>
        `${idx + 1}. \`${repo.full_name}\` ${repo.private ? '🔒' : '🌐'} (★${repo.stargazers_count || 0})`
      );
      return {
        ok: true,
        reply: `🐙 **내 최근 GitHub 저장소 (${rows.length}개)**\n` + (rows.length ? rows.join('\n') : '저장소가 없습니다.'),
        actions: [{ label: '⚙️ 클로 설정', type: 'claw_ui' }]
      };
    }

    // 4b. Read File from Repo
    const readMatch = t.match(/([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)\s*(?:파일\s*)?(?:읽어|가져와|불러와|보여줘)/i);
    if (readMatch && !/(?:올려|푸시|커밋|업로드)/.test(t)) {
      if (!repoSlug) {
        return { ok: false, reply: '어느 저장소인지 `owner/repo` 형식으로 알려주시거나 `클로 설정`에서 기본 저장소를 지정해 주세요.' };
      }
      const r = await readGitHubFile(repoSlug, readMatch[1], ctx);
      if (!r.ok) return { ok: false, reply: '❌ ' + r.error };
      if (ctx.ws && typeof ctx.ws === 'object') {
        const baseName = r.path.split('/').pop();
        ctx.ws[baseName] = r.content;
        if (typeof ctx.onWorkspaceSave === 'function') ctx.onWorkspaceSave();
      }
      const preview = r.content.length > 900 ? r.content.slice(0, 900) + '\n...(생략)...' : r.content;
      return {
        ok: true,
        reply: `🐙 **\`${repoSlug}/${r.path}\` 로드 완료** (V:\\ 에도 사본 저장됨)\n\`\`\`\n${preview}\n\`\`\``,
        actions: [{ label: '🐙 GitHub 원본 열기', type: 'link', url: r.htmlUrl }]
      };
    }

    // 4c. Create New Repo (Approval-Gated)
    const createRepoMatch = t.match(/(?:새\s*)?(?:비공개\s*|공개\s*)?([A-Za-z0-9_.-]{2,50})\s*(?:레포|저장소).*(?:만들어|생성)/i);
    if (createRepoMatch && !slugInText) {
      if (!sec.ghToken) {
        return { ok: false, reply: '❌ GitHub 토큰이 아직 등록되지 않았습니다.', actions: [{ label: '⚙️ GitHub 토큰 설정', type: 'claw_ui' }] };
      }
      const isPrivate = /비공개|private|프라이빗/i.test(t);
      const repoName = createRepoMatch[1];
      savePending({ kind: 'create_repo', name: repoName, isPrivate, description: 'Created via J.A.R.V.I.S Claw' }, ctx.store);
      return {
        ok: true,
        reply: [
          `🛡️ **[승인 요청] 새 GitHub 저장소 생성**`,
          `· 저장소 이름: \`${repoName}\``,
          `· 공개 범위: **${isPrivate ? '🔒 비공개(Private)' : '🌐 공개(Public)'}**`,
          ``,
          `아래 **[✅ 승인 실행]** 버튼을 누르시거나 \`클로 승인\`이라고 말씀해 주세요.`
        ].join('\n'),
        actions: [
          { label: '✅ 승인 실행', type: 'claw_say', cmd: '클로 승인' },
          { label: '❌ 취소', type: 'claw_say', cmd: '클로 취소' }
        ]
      };
    }

    // 4d. Create Issue (Approval-Gated)
    if (/이슈.*(?:등록|생성|만들어|올려)/.test(t)) {
      if (!sec.ghToken) {
        return { ok: false, reply: '❌ GitHub 토큰이 아직 등록되지 않았습니다.', actions: [{ label: '⚙️ GitHub 토큰 설정', type: 'claw_ui' }] };
      }
      if (!repoSlug) {
        return { ok: false, reply: '이슈를 등록할 `owner/repo` 저장소 이름을 함께 적어주세요.' };
      }
      const titleM = t.match(/제목(?:은|을|:|\s)\s*["'“”]?([^"'“”\n]+?)["'“”]?(?=\s+(?:내용|본문)|이슈|$)/);
      const bodyM = t.match(/(?:내용|본문)(?:은|을|:|\s)\s*["'“”]?([\s\S]+?)["'“”]?(?:\s*이슈|$)/);
      const issueTitle = titleM ? titleM[1].trim() : 'J.A.R.V.I.S 이슈 리포트';
      const issueBody = bodyM ? bodyM[1].trim() : t;
      savePending({ kind: 'create_issue', repo: repoSlug, title: issueTitle, body: issueBody }, ctx.store);
      return {
        ok: true,
        reply: `🛡️ **[승인 요청] GitHub 이슈 등록**\n· 대상: \`${repoSlug}\`\n· 제목: ${issueTitle}`,
        actions: [
          { label: '✅ 승인 실행', type: 'claw_say', cmd: '클로 승인' },
          { label: '❌ 취소', type: 'claw_say', cmd: '클로 취소' }
        ]
      };
    }

    // 4e. Commit & Push File (Approval-Gated)
    if (/(?:올려|푸시|커밋|업로드|저장해)/.test(t)) {
      if (!sec.ghToken) {
        return { ok: false, reply: '❌ GitHub 토큰이 아직 등록되지 않았습니다.', actions: [{ label: '⚙️ GitHub 토큰 설정', type: 'claw_ui' }] };
      }
      if (!repoSlug) {
        return { ok: false, reply: '푸시할 대상 저장소를 `owner/repo` 형식으로 말씀해 주시거나 `클로 설정`에서 기본 저장소를 등록해 주세요.' };
      }
      const pathMatch = t.replace(slugInText || '', '').match(/\b([A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,8})\b/);
      let targetPath = pathMatch ? pathMatch[1] : null;
      let fileContent = null;

      if (targetPath && ctx.ws && typeof ctx.ws[targetPath] === 'string') {
        fileContent = ctx.ws[targetPath];
      }
      if (fileContent === null) {
        const art = getLatestCodeArtifact(ctx);
        if (art && art.code) {
          fileContent = art.code;
          if (!targetPath) {
            const extMap = { python: 'py', typescript: 'ts', cpp: 'cpp', sql: 'sql', html: 'html' };
            targetPath = art.filename || ('jarvis-solution.' + (extMap[art.language] || 'js'));
          }
        }
      }
      if (!fileContent || !targetPath) {
        return { ok: false, reply: '푸시할 코드나 `V:\\` 워크스페이스 파일을 찾지 못했습니다. 먼저 코드를 생성하거나 파일명을 지정해 주세요.' };
      }

      savePending({
        kind: 'push_file',
        repo: repoSlug,
        path: targetPath,
        content: fileContent,
        message: `feat: add ${targetPath} via J.A.R.V.I.S Claw`
      }, ctx.store);

      return {
        ok: true,
        reply: [
          `🛡️ **[승인 요청] GitHub 파일 커밋 & 푸시**`,
          `· 저장소: \`${repoSlug}\``,
          `· 파일 경로: \`${targetPath}\` (${fileContent.length.toLocaleString()}자)`,
          ``,
          `승인하시면 내 GitHub 저장소에 즉시 커밋·푸시됩니다.`
        ].join('\n'),
        actions: [
          { label: '✅ 승인 후 푸시', type: 'claw_say', cmd: '클로 승인' },
          { label: '❌ 취소', type: 'claw_say', cmd: '클로 취소' }
        ]
      };
    }
  }

  // 5. Gmail Inbox Read
  if (/(?:안\s*읽은\s*메일|받은\s*편지함|최근\s*(?:메일|이메일|지메일)|지메일\s*(?:확인|요약|조회|목록))/i.test(t)) {
    const unreadOnly = /안\s*읽은/.test(t);
    const r = await callGmailBridge({ action: 'list_inbox', unreadOnly, limit: 5 }, ctx);
    if (!r.ok) {
      return {
        ok: false,
        reply: [
          `📧 ${r.error}`,
          `· 성인 일반 구글 계정은 \`클로 설정\`에서 25줄 구글 스크립트를 연결하면 안 읽은 메일 요약이 작동합니다.`,
          `· **구글 나이제한(미성년/패밀리링크) 계정**은 구글 보안 정책상 외부 웹앱의 받은편지함 읽기가 원천 차단되므로 받은 메일은 폰 Gmail 앱에서 직접 확인해 주세요 (발송은 나이제한 없는 Brevo 무료 API로 가능!).`
        ].join('\n'),
        actions: [{ label: '⚙️ 메일 연동 설정 열기', type: 'claw_ui' }]
      };
    }
    const items = Array.isArray(r.items) ? r.items : [];
    const lines = items.map((m, i) =>
      `${i + 1}. ${m.unread ? '🔵' : '⚪'} **${m.subject || '(제목 없음)'}** — _${m.from}_\n   └ ${m.snippet || '(본문 없음)'}`
    );
    return {
      ok: true,
      reply: [
        `📧 **내 Gmail ${unreadOnly ? '안 읽은 메일' : '최근 받은편지함'} 조회** (전체 미열람 ${r.unreadTotal || 0}통)`,
        ...(lines.length ? lines : ['조건에 맞는 메일이 없습니다.'])
      ].join('\n')
    };
  }

  // 6. Direct Email Send (Supports Brevo age-restriction-free API + GAS bridge + 1-tap Android Mail App)
  const mailReq = parseEmailRequest(t);
  if (mailReq) {
    const mailtoUrl = buildMailtoUrl(mailReq.to, mailReq.subject, mailReq.body);
    const hasBrevo = Boolean(sec.brevoKey && sec.brevoSender);
    const hasGas = Boolean(sec.mailGasUrl);

    if (!hasBrevo && !hasGas) {
      return {
        ok: true,
        reply: [
          `📨 **메일 초안 작성 완료**`,
          `· 수신자: \`${mailReq.to}\``,
          `· 제목: ${mailReq.subject}`,
          `· 본문: ${mailReq.body}`,
          ``,
          `1️⃣ **설정 없이 지금 바로 보내기**: 아래 **[📨 내 폰 메일 앱으로 바로 열기]**를 누르면 나이제한 계정이어도 제목·본문이 자동 입력된 채 열립니다.`,
          `2️⃣ **백그라운드 자동 발송**: 구글 나이제한이 있어도 \`클로 설정\`에서 **Brevo 무료 API 키 1줄**만 넣으시면 구글 스크립트 없이 직접 발송됩니다.`
        ].join('\n'),
        actions: [
          { label: '📨 내 폰 메일 앱으로 바로 열기', type: 'link', url: mailtoUrl },
          { label: '⚙️ 나이제한 없는 자동 발송 설정', type: 'claw_ui' }
        ]
      };
    }

    const provider = hasBrevo ? 'brevo' : 'gas';
    const providerLabel = hasBrevo ? `Brevo 직접 발송 (${sec.brevoSender})` : 'Gmail 우체부';
    savePending({
      kind: 'send_mail',
      provider,
      to: mailReq.to,
      subject: mailReq.subject,
      body: mailReq.body
    }, ctx.store);

    return {
      ok: true,
      reply: [
        `🛡️ **[승인 요청] 백그라운드 메일 직접 발송** (${providerLabel})`,
        `· 수신자: \`${mailReq.to}\``,
        `· 제목: **${mailReq.subject}**`,
        `· 본문: ${mailReq.body}`,
        ``,
        `**[✅ 승인 후 즉시 발송]**을 누르시면 실제로 발송됩니다.`
      ].join('\n'),
      actions: [
        { label: '✅ 승인 후 즉시 발송', type: 'claw_say', cmd: '클로 승인' },
        { label: '❌ 취소', type: 'claw_say', cmd: '클로 취소' },
        { label: '📨 폰 메일 앱으로 열기', type: 'link', url: mailtoUrl }
      ]
    };
  }

  return null;
}

/* ============================================================================
 * 6. Interactive Claw Settings & Python Console UI (`openPanel('claw')`)
 * ============================================================================ */

function mountPanel(container, hooks){
  if (!container) return;
  const hk = hooks || {};
  const toastFn = hk.toast || (msg => { try { if (typeof root.toast === 'function') root.toast(msg); } catch (_) {} });
  const sec = loadSecrets(hk.store);

  container.innerHTML = `
    <div class="evolog" style="margin-bottom:10px;line-height:1.55">
      <b>🦾 안드로이드 무설치 OpenClaw v2</b> — Termux 설치 없이 <b>① 0.5초 초고속 Python 3 + 풀 CPython</b>, <b>② 내 GitHub 직결</b>, <b>③ 구글 나이제한 우회 메일 발송</b>을 수행합니다.<br>
      <small style="opacity:.8">🔒 모든 열쇠는 이 폰 내부에만 보관되며 <b>백업 파일 내보내기에서 자동 제외</b>됩니다.</small>
    </div>

    <div class="sec">🐍 1. 초고속 Python 3 (240KB 즉시실행 + 풀 CPython 자동전환 · V:\\ 연동)</div>
    <textarea id="clawPyCode" rows="4" style="width:100%;box-sizing:border-box;background:#120c03;color:#ffe6b3;border:1px solid rgba(255,182,74,.35);border-radius:8px;padding:9px;font-family:monospace;font-size:12.5px">import sys, math
primes = [n for n in range(2, 50) if all(n % d for d in range(2, int(math.isqrt(n)) + 1))]
print("Python:", sys.version.split()[0])
print("50 이하 소수:", primes)</textarea>
    <div style="display:flex;gap:8px;margin-top:6px">
      <button id="clawPyRunBtn" style="flex:1;padding:10px;border-radius:8px;border:1px solid #ffb64a;background:linear-gradient(140deg,#ffb64a,#ff8a2a);color:#231400;font-weight:800;cursor:pointer">▶ Python 3 즉시 실행 (0.5초)</button>
    </div>
    <pre id="clawPyOut" style="margin-top:6px;padding:9px;border-radius:8px;background:#0a0702;border:1px solid rgba(255,182,74,.22);color:#a7f3d0;font-size:12px;white-space:pre-wrap;word-break:break-all">기본 코드는 240KB 경량 엔진으로 0.5초 만에 즉시 실행되며, numpy/sqlite3 등 고급 모듈이나 첫 줄 # cpython 입력 시 풀 CPython 3.12로 자동 전환됩니다(다운로드 제한 해제 완료).</pre>

    <div class="sec">🐙 2. 내 GitHub 직결 (구글 계정 무관 · 공식 API)</div>
    <div style="display:flex;flex-direction:column;gap:6px">
      <input id="clawGhToken" type="password" placeholder="GitHub Personal Access Token (ghp_... / github_pat_...)" value="${sec.ghToken.replace(/"/g, '&quot;')}" style="width:100%;box-sizing:border-box;padding:9px;border-radius:7px;border:1px solid rgba(255,182,74,.35);background:#120c03;color:#ffe6b3">
      <input id="clawGhRepo" type="text" placeholder="기본 푸시 저장소 (선택, 예: myid/jarvis-notes)" value="${sec.ghDefaultRepo.replace(/"/g, '&quot;')}" style="width:100%;box-sizing:border-box;padding:9px;border-radius:7px;border:1px solid rgba(255,182,74,.35);background:#120c03;color:#ffe6b3">
      <div style="display:flex;gap:8px">
        <button id="clawGhSaveBtn" style="flex:1;padding:9px;border-radius:7px;border:1px solid #ffb64a;background:#33210a;color:#ffd58a;font-weight:700;cursor:pointer">🐙 연결 확인 & 저장</button>
        <button id="clawGhClearBtn" style="padding:9px 12px;border-radius:7px;border:1px solid rgba(255,120,100,.4);background:#26100d;color:#ffb4a8;cursor:pointer">전체 열쇠 삭제</button>
      </div>
      <div id="clawGhStatus" style="font-size:11.5px;color:#ffd58a">${sec.ghToken ? '✅ 토큰 저장됨' + (sec.ghUser ? ' (@' + sec.ghUser + ')' : '') : 'GitHub Settings → Personal access tokens (repo 권한) 입력'}</div>
    </div>

    <div class="sec">📧 3-A. 구글 나이제한 우회 직접 발송 (Brevo 무료 API · 하루 300통)</div>
    <div class="evolog" style="font-size:11.5px;line-height:1.5;margin-bottom:6px">
      구글 나이제한으로 <code>script.google.com</code>이 막혀도 OK! <b>네이버·아웃룩·일반 이메일</b>로 <a href="https://app.brevo.com" target="_blank" style="color:#ffb64a">app.brevo.com</a> 무료 가입 → 우측 상단 <b>SMTP &amp; API → API Keys</b>에서 발급한 키(<code>xkeysib-...</code>)와 본인 발신 이메일만 적으면 즉시 백그라운드 발송됩니다.<br>
      <small style="opacity:.85">💡 가입조차 귀찮으시면 비워두세요 — 채팅에 메일 보내달라고 하면 <b>폰 기본 메일/Gmail 앱에 제목·본문을 다 채워서</b> 바로 열어줍니다.</small>
    </div>
    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px">
      <input id="clawBrevoSender" type="email" placeholder="내 발신 이메일 주소 (예: myid@naver.com 또는 내 지메일)" value="${sec.brevoSender.replace(/"/g, '&quot;')}" style="width:100%;box-sizing:border-box;padding:9px;border-radius:7px;border:1px solid rgba(255,182,74,.35);background:#120c03;color:#ffe6b3">
      <input id="clawBrevoKey" type="password" placeholder="Brevo API Key (xkeysib-...)" value="${sec.brevoKey.replace(/"/g, '&quot;')}" style="width:100%;box-sizing:border-box;padding:9px;border-radius:7px;border:1px solid rgba(255,182,74,.35);background:#120c03;color:#ffe6b3">
      <button id="clawBrevoSaveBtn" style="width:100%;padding:9px;border-radius:7px;border:1px solid #ffb64a;background:#33210a;color:#ffd58a;font-weight:700;cursor:pointer">📨 나이제한 우회 발송 키 확인 & 저장</button>
      <div id="clawBrevoStatus" style="font-size:11.5px;color:#ffd58a">${sec.brevoKey ? '✅ Brevo 직접 발송 활성 (' + sec.brevoSender + ')' : '미입력 시 내 폰 메일 앱 자동완성 모드로 작동'}</div>
    </div>

    <details style="margin-top:6px;border:1px solid rgba(255,182,74,.2);border-radius:8px;padding:8px">
      <summary style="cursor:pointer;font-size:12px;color:#ffd58a;font-weight:700">📧 3-B. (성인 구글 계정 전용) Google Apps Script 우체부 — 받은편지함 읽기 포함</summary>
      <div style="margin-top:8px">
        <button id="clawCopyGasBtn" style="width:100%;padding:8px;margin-bottom:6px;border-radius:7px;border:1px solid #ffb64a;background:#2a1d06;color:#ffd58a;font-weight:700;cursor:pointer">📋 구글 우체부 스크립트(25줄) 복사</button>
        <div style="display:flex;flex-direction:column;gap:6px">
          <input id="clawGasUrl" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="${sec.mailGasUrl.replace(/"/g, '&quot;')}" style="width:100%;box-sizing:border-box;padding:9px;border-radius:7px;border:1px solid rgba(255,182,74,.35);background:#120c03;color:#ffe6b3">
          <input id="clawGasKey" type="password" placeholder="스크립트 2번째 줄 나만의 비밀번호" value="${sec.mailGasKey.replace(/"/g, '&quot;')}" style="width:100%;box-sizing:border-box;padding:9px;border-radius:7px;border:1px solid rgba(255,182,74,.35);background:#120c03;color:#ffe6b3">
          <button id="clawMailSaveBtn" style="width:100%;padding:9px;border-radius:7px;border:1px solid #ffb64a;background:#33210a;color:#ffd58a;font-weight:700;cursor:pointer">📧 Gmail 우체부 연결 테스트 & 저장</button>
          <div id="clawMailStatus" style="font-size:11.5px;color:#ffd58a">${sec.mailGasUrl ? '✅ 우체부 URL 등록됨' + (sec.mailAccount ? ' (' + sec.mailAccount + ')' : '') : '성인 계정만 script.google.com 접속 가능'}</div>
        </div>
      </div>
    </details>
  `;

  const $ = sel => container.querySelector(sel);

  $('#clawPyRunBtn').onclick = async () => {
    const outEl = $('#clawPyOut');
    outEl.textContent = '⚡ Python 3 엔진 시작 중…';
    outEl.textContent = await runPythonFormatted($('#clawPyCode').value, {
      ws: hk.ws,
      onStatus: msg => { outEl.textContent = msg; }
    });
  };

  $('#clawGhSaveBtn').onclick = async () => {
    const tok = $('#clawGhToken').value.trim();
    const repo = $('#clawGhRepo').value.trim();
    const stEl = $('#clawGhStatus');
    if (!tok) { stEl.textContent = '⚠️ 토큰을 입력해 주세요.'; return; }
    stEl.textContent = '🐙 GitHub 계정 확인 중…';
    const check = await verifyGitHubToken(tok, { store: hk.store });
    if (!check.ok) {
      stEl.textContent = '❌ ' + check.error;
      return;
    }
    const login = (check.data && check.data.login) ? check.data.login : '';
    saveSecrets({ ghToken: tok, ghDefaultRepo: repo, ghUser: login }, hk.store);
    stEl.textContent = `✅ @${login} 연결 완료!` + (repo ? ` (기본 저장소: ${repo})` : '');
    toastFn('🐙 GitHub @' + login + ' 연결 완료');
  };

  $('#clawGhClearBtn').onclick = () => {
    clearSecrets(hk.store);
    $('#clawGhToken').value = '';
    $('#clawGhRepo').value = '';
    $('#clawBrevoSender').value = '';
    $('#clawBrevoKey').value = '';
    $('#clawGasUrl').value = '';
    $('#clawGasKey').value = '';
    $('#clawGhStatus').textContent = '모든 로컬 클로 열쇠가 삭제되었습니다.';
    $('#clawBrevoStatus').textContent = '삭제됨';
    toastFn('🗑️ 클로 열쇠 삭제 완료');
  };

  $('#clawBrevoSaveBtn').onclick = async () => {
    const sender = $('#clawBrevoSender').value.trim();
    const key = $('#clawBrevoKey').value.trim();
    const stEl = $('#clawBrevoStatus');
    if (!sender || !key) { stEl.textContent = '⚠️ 발신 이메일 주소와 Brevo API Key를 모두 입력해 주세요.'; return; }
    stEl.textContent = '📨 Brevo API 키 확인 중…';
    const check = await verifyBrevoKey(key, { store: hk.store });
    if (!check.ok) {
      stEl.textContent = '❌ ' + check.error;
      return;
    }
    saveSecrets({ brevoSender: sender, brevoKey: key }, hk.store);
    stEl.textContent = `✅ 연결 완료! 발신 주소: ${sender}`;
    toastFn('📨 나이제한 우회 직접 발송 연결 완료!');
  };

  $('#clawCopyGasBtn').onclick = async () => {
    try {
      await navigator.clipboard.writeText(GAS_BRIDGE_SCRIPT);
      toastFn('📋 구글 앱스 스크립트 복사 완료!');
    } catch (_) {
      toastFn('복사 실패 — 브라우저 권한을 확인해 주세요.');
    }
  };

  $('#clawMailSaveBtn').onclick = async () => {
    const url = $('#clawGasUrl').value.trim();
    const key = $('#clawGasKey').value.trim();
    const stEl = $('#clawMailStatus');
    if (!url || !key) { stEl.textContent = '⚠️ 배포 URL과 비밀번호를 모두 입력해 주세요.'; return; }
    stEl.textContent = '📧 Gmail 우체부 핑 확인 중…';
    const res = await callGmailBridge({ action: 'ping' }, { mailGasUrl: url, mailGasKey: key, store: hk.store });
    if (!res.ok) {
      saveSecrets({ mailGasUrl: url, mailGasKey: key }, hk.store);
      stEl.textContent = '⚠️ URL은 저장했으나 응답 확인 실패: ' + (res.error || '배포 권한(모든 사용자) 및 비밀번호 확인');
      return;
    }
    saveSecrets({ mailGasUrl: url, mailGasKey: key, mailAccount: res.email || '' }, hk.store);
    stEl.textContent = `✅ 연결 완료: ${res.email || '내 Gmail'} (안 읽은 메일 ${res.unread || 0}통)`;
    toastFn('📧 Gmail 우체부 연결 성공!');
  };
}

const api = {
  SECRET_KEY,
  PENDING_KEY,
  GAS_BRIDGE_SCRIPT,
  utf8ToBase64,
  base64ToUtf8,
  loadSecrets,
  saveSecrets,
  clearSecrets,
  loadPending,
  savePending,
  runPython,
  runPythonFormatted,
  normalizeRepoSlug,
  verifyGitHubToken,
  listGitHubRepos,
  readGitHubFile,
  pushGitHubFile,
  createGitHubRepo,
  createGitHubIssue,
  sendBrevoEmail,
  verifyBrevoKey,
  callGmailBridge,
  buildMailtoUrl,
  parseEmailRequest,
  executePendingAction,
  isClawCommand,
  handleChat,
  mountPanel
};

if (typeof globalThis !== 'undefined') globalThis.JVSClaw = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSClaw = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
