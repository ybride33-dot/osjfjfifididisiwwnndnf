/* J.A.R.V.I.S × ULTRON Omega-Mutant v6 Dedicated WebWorker (coding-worker.js)
 * - Isolates 2.15M Sparse MoE Inference, PolyVM Synthesis, Ultron Critic Fuzzing, and Sleep Self-Hacking
 *   onto a background OS thread so the 60fps 15,000-particle Golden Nebula experiences 0ms main-thread jank.
 * - Zero external network calls; syncs small memory diffs (`jvs-mutant-*`) back to main-thread localStorage.
 */
/* global importScripts, self */
'use strict';

importScripts(
  './neuro-symbolic-ast.js',
  './coding-synthesizer.js',
  './coding-js-parser.js',
  './coding-debugger.js',
  './coding-library-learner.js',
  './coding-transformer-v2.js',
  './coding-freeform.js',
  './coding-architect.js',
  './coding-narrative.js',
  './coding-skeleton.js',
  './coding-apex.js',
  './jarvis-scratch-coder.js',
  './coding-mutant.js'
);

function createSnapshotStore(initial){
  const map = new Map();
  const dirty = Object.create(null);
  if (initial && typeof initial === 'object') {
    for (const [k, v] of Object.entries(initial)) {
      if (typeof v === 'string') map.set(k, v);
    }
  }
  return {
    getItem(k){ return map.has(k) ? map.get(k) : null; },
    setItem(k, v){
      const s = String(v);
      map.set(k, s);
      dirty[k] = s;
    },
    removeItem(k){
      map.delete(k);
      dirty[k] = null;
    },
    getDirty(){ return dirty; }
  };
}

self.onmessage = async function(ev){
  const msg = ev && ev.data ? ev.data : {};
  const id = msg.id;
  const action = msg.action;
  const store = createSnapshotStore(msg.snapshot);
  try {
    let result = null;
    if (action === 'solve_mutant') {
      result = await self.JVSOmegaMutant.solveMutant(msg.text, { store });
    } else if (action === 'followup_edit') {
      result = await self.JVSOmegaMutant.applyFollowUpEdit(msg.text, store, {});
    } else if (action === 'synthesize_app') {
      result = await self.JVSOmegaMutant.synthesizeMutantApp(msg.text, store);
    } else if (action === 'step_evolution') {
      result = await self.JVSOmegaMutant.stepSelfEvolution({ store });
    } else {
      throw new Error('UNKNOWN_WORKER_ACTION:' + action);
    }
    self.postMessage({ id, ok: true, result, dirty: store.getDirty() });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
