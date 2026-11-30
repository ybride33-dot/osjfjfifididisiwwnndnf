/* J.A.R.V.I.S 2-Gear Hybrid Python 3 Worker (jarvis-py-worker.js)
 * - Gear 1 (Instant Default, ~240KB gzipped, <0.5s load on Android!): Skulpt Python 3 engine
 *   with `sys.version`, `math.isqrt`, `execLimit` infinite-loop guard, and two-way `V:\` `open()` sync.
 * - Gear 2 (Auto-Escalation for C-extensions / stdlib like `heapq`, `bisect`, `statistics`, `numpy`, or `# cpython`):
 *   Full Pyodide CPython 3.12 WebAssembly with SEPARATED download phase (`exec_started` signal) so slow mobile
 *   networks never trigger false execution timeouts during initial WASM download.
 */
/* global importScripts, loadPyodide, Sk, self */
'use strict';

const SKULPT_CORE_URL = 'https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/skulpt.min.js';
const SKULPT_STDLIB_URL = 'https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/skulpt-stdlib.js';
const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

let skulptLoaded = false;
let pyodideReadyPromise = null;

function postStatus(id, text){
  try { self.postMessage({ id, type: 'status', text }); } catch (_) {}
}

function postExecStarted(id, engine){
  try { self.postMessage({ id, type: 'exec_started', engine }); } catch (_) {}
}

function needsFullCPython(code){
  const s = String(code || '');
  if (/^\s*#\s*(?:cpython|pyodide|full)/im.test(s)) return true;
  if (/\b(?:import|from)\s+(?:numpy|pandas|scipy|sqlite3|statistics|fractions|decimal|hashlib|heapq|bisect|functools|dataclasses|typing|csv| pathlib|urllib|asyncio)\b/.test(s)) {
    return true;
  }
  return false;
}

function ensureSkulpt(){
  if (skulptLoaded && typeof Sk !== 'undefined') return;
  if (typeof self.window === 'undefined') self.window = self;
  importScripts(SKULPT_CORE_URL, SKULPT_STDLIB_URL);
  skulptLoaded = true;
}

async function runWithSkulpt(id, code, wsFiles){
  postStatus(id, '⚡ 초고속 경량 Python 3 엔진(240KB) 준비 중…');
  ensureSkulpt();

  const vfs = Object.create(null);
  const beforeSnap = Object.create(null);
  if (wsFiles && typeof wsFiles === 'object') {
    for (const [rawName, content] of Object.entries(wsFiles)) {
      const safeName = String(rawName || '').replace(/[\\/]+/g, '_').slice(0, 120);
      if (!safeName || typeof content !== 'string') continue;
      vfs[safeName] = content;
      beforeSnap[safeName] = content;
    }
  }

  let outBuf = '';
  Sk.configure({
    output: s => { outBuf += s; },
    read: x => {
      if (Object.prototype.hasOwnProperty.call(vfs, x)) return vfs[x];
      if (Sk.builtinFiles && Sk.builtinFiles.files && Sk.builtinFiles.files[x] !== undefined) {
        return Sk.builtinFiles.files[x];
      }
      throw new Error('File not found: ' + x);
    },
    execLimit: 12000,
    __future__: Sk.python3
  });

  Sk.builtins._jvs_read = new Sk.builtin.func(namePy => {
    const k = String(Sk.ffi.remapToJs(namePy) || '').replace(/^\.?\/+/, '');
    if (!Object.prototype.hasOwnProperty.call(vfs, k)) {
      throw new Sk.builtin.IOError('No such file in V:\\ workspace: ' + k);
    }
    return new Sk.builtin.str(vfs[k]);
  });

  Sk.builtins._jvs_write = new Sk.builtin.func((namePy, dataPy, resetPy) => {
    const k = String(Sk.ffi.remapToJs(namePy) || '').replace(/^\.?\/+/, '');
    const d = String(Sk.ffi.remapToJs(dataPy) ?? '');
    const reset = Boolean(Sk.ffi.remapToJs(resetPy));
    if (k) vfs[k] = reset ? d : ((vfs[k] || '') + d);
    return Sk.builtin.none.none$;
  });

  const prelude = [
    'import sys, math',
    'sys.version = "3.11.0 (J.A.R.V.I.S Fast Engine)"',
    'if not hasattr(math, "isqrt"):',
    '    math.isqrt = lambda _x: int(math.sqrt(_x))',
    'class _JVSFile:',
    '    def __init__(self, name, mode="r", encoding=None):',
    '        self.name = str(name)',
    '        self.mode = str(mode)',
    '        if "w" in self.mode:',
    '            _jvs_write(self.name, "", True)',
    '    def read(self):',
    '        return _jvs_read(self.name)',
    '    def readlines(self):',
    '        return [line + "\\n" for line in _jvs_read(self.name).splitlines()]',
    '    def write(self, s):',
    '        txt = str(s)',
    '        _jvs_write(self.name, txt, False)',
    '        return len(txt)',
    '    def close(self):',
    '        pass',
    '    def __enter__(self):',
    '        return self',
    '    def __exit__(self, a, b, c):',
    '        pass',
    'open = _JVSFile'
  ].join('\n');

  const preludeLines = prelude.split('\n').length;
  postExecStarted(id, 'Skulpt Fast Python 3');
  const t0 = Date.now();
  try {
    await Sk.misceval.asyncToPromise(() =>
      Sk.importMainWithBody('<stdin>', false, prelude + '\n' + String(code || ''), true)
    );
  } catch (err) {
    let msg = String(err && err.toString ? err.toString() : err);
    msg = msg.replace(/line (\d+)/g, (_, ln) => 'line ' + Math.max(1, Number(ln) - preludeLines));
    const shouldEscalate = /ImportError|No module named|NotImplementedError|SyntaxError: bad input/i.test(msg);
    return { ok: false, error: msg, shouldEscalate, elapsedMs: Date.now() - t0 };
  }

  const wsDiff = Object.create(null);
  for (const [k, v] of Object.entries(vfs)) {
    if (beforeSnap[k] !== v) wsDiff[k] = v;
  }
  return {
    ok: true,
    engine: 'Fast Python 3',
    stdout: outBuf.replace(/\n$/, ''),
    stderr: '',
    result: null,
    wsDiff,
    elapsedMs: Date.now() - t0
  };
}

async function ensurePyodide(id){
  if (!pyodideReadyPromise) {
    pyodideReadyPromise = (async () => {
      postStatus(id, '📥 최초 1회 풀 CPython 3.12 엔진(WASM) 다운로드 중… (모바일 속도에 따라 20~60초 소요, 이후 영구 캐시)');
      importScripts(PYODIDE_INDEX_URL + 'pyodide.js');
      postStatus(id, '⚙️ CPython 3.12 WebAssembly 초기화 중…');
      const py = await loadPyodide({ indexURL: PYODIDE_INDEX_URL });
      try { py.FS.mkdir('/workspace'); } catch (_) {}
      return py;
    })().catch(err => {
      pyodideReadyPromise = null;
      throw err;
    });
  }
  return pyodideReadyPromise;
}

function syncWorkspaceIn(py, wsFiles){
  try { py.FS.mkdir('/workspace'); } catch (_) {}
  const existing = py.FS.readdir('/workspace').filter(n => n !== '.' && n !== '..');
  for (const name of existing) {
    try { py.FS.unlink('/workspace/' + name); } catch (_) {}
  }
  const beforeSnap = Object.create(null);
  if (wsFiles && typeof wsFiles === 'object') {
    for (const [rawName, content] of Object.entries(wsFiles)) {
      const safeName = String(rawName || '').replace(/[\\/]+/g, '_').slice(0, 120);
      if (!safeName || typeof content !== 'string') continue;
      py.FS.writeFile('/workspace/' + safeName, content, { encoding: 'utf8' });
      beforeSnap[safeName] = content;
    }
  }
  return beforeSnap;
}

function collectWorkspaceDiff(py, beforeSnap){
  const changed = Object.create(null);
  let names = [];
  try { names = py.FS.readdir('/workspace').filter(n => n !== '.' && n !== '..'); } catch (_) {}
  for (const name of names) {
    try {
      const full = '/workspace/' + name;
      const st = py.FS.stat(full);
      if (py.FS.isDir(st.mode) || st.size > 512 * 1024) continue;
      const text = py.FS.readFile(full, { encoding: 'utf8' });
      if (beforeSnap[name] !== text) changed[name] = text;
    } catch (_) {}
  }
  return changed;
}

async function runWithPyodide(id, code, wsFiles){
  const py = await ensurePyodide(id);
  const beforeSnap = syncWorkspaceIn(py, wsFiles || {});
  const outLines = [];
  const errLines = [];
  py.setStdout({ batched: s => outLines.push(s) });
  py.setStderr({ batched: s => errLines.push(s) });
  py.runPython('import os\nos.chdir("/workspace")');

  postExecStarted(id, 'CPython 3.12 WASM');
  const t0 = Date.now();
  const result = await py.runPythonAsync(String(code || ''));
  let reprVal = null;
  if (result !== undefined && result !== null) {
    try {
      reprVal = String(result);
      if (typeof result.destroy === 'function') result.destroy();
    } catch (_) {}
  }
  const wsDiff = collectWorkspaceDiff(py, beforeSnap);
  return {
    ok: true,
    engine: 'CPython 3.12 WASM',
    stdout: outLines.join('\n'),
    stderr: errLines.join('\n'),
    result: reprVal,
    wsDiff,
    elapsedMs: Date.now() - t0
  };
}

self.onmessage = async function(ev){
  const msg = (ev && ev.data) ? ev.data : {};
  const id = msg.id;
  if (msg.action !== 'run_python') {
    self.postMessage({ id, ok: false, error: '알 수 없는 파이썬 워커 명령입니다.' });
    return;
  }
  const src = String(msg.code || '');
  try {
    if (!needsFullCPython(src)) {
      const fastRes = await runWithSkulpt(id, src, msg.ws || {});
      if (fastRes.ok || !fastRes.shouldEscalate) {
        self.postMessage(Object.assign({ id }, fastRes));
        return;
      }
    }
    const fullRes = await runWithPyodide(id, src, msg.ws || {});
    self.postMessage(Object.assign({ id }, fullRes));
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  }
};
