/* J.A.R.V.I.S On-Demand Real CPython 3.12 WebAssembly Worker (jarvis-py-worker.js)
 * - Zero bytes loaded at app startup; lazy-loads Pyodide from jsDelivr (cached by sw.js) ONLY on first Python run.
 * - Two-way virtual workspace sync: mounts J.A.R.V.I.S `V:\` files into `/workspace` before run and returns created/updated files.
 * - Isolated background OS thread so heavy loops never freeze UI and timeouts can terminate cleanly.
 */
/* global importScripts, loadPyodide, self */
'use strict';

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
let pyodideReadyPromise = null;

async function ensurePyodide(){
  if (!pyodideReadyPromise) {
    pyodideReadyPromise = (async () => {
      importScripts(PYODIDE_INDEX_URL + 'pyodide.js');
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

self.onmessage = async function(ev){
  const msg = (ev && ev.data) ? ev.data : {};
  const id = msg.id;
  if (msg.action !== 'run_python') {
    self.postMessage({ id, ok: false, error: '알 수 없는 파이썬 워커 명령입니다.' });
    return;
  }
  const t0 = Date.now();
  try {
    const py = await ensurePyodide();
    const beforeSnap = syncWorkspaceIn(py, msg.ws || {});
    const outLines = [];
    const errLines = [];
    py.setStdout({ batched: s => outLines.push(s) });
    py.setStderr({ batched: s => errLines.push(s) });

    py.runPython('import os\nos.chdir("/workspace")');
    const result = await py.runPythonAsync(String(msg.code || ''));
    let reprVal = null;
    if (result !== undefined && result !== null) {
      try {
        reprVal = String(result);
        if (typeof result.destroy === 'function') result.destroy();
      } catch (_) {}
    }
    const wsDiff = collectWorkspaceDiff(py, beforeSnap);
    self.postMessage({
      id,
      ok: true,
      stdout: outLines.join('\n'),
      stderr: errLines.join('\n'),
      result: reprVal,
      wsDiff,
      elapsedMs: Date.now() - t0
    });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: String(err && err.message ? err.message : err),
      elapsedMs: Date.now() - t0
    });
  }
};
