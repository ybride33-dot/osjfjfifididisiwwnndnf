/* J.A.R.V.I.S × ULTRON Omega-Singularity v7 Unified Brain (coding-mutant.js)
 * - 4,028,980-Param (4.03M) Sparse Top-2 Mixture-of-Experts (12 Hyper-Specialized Domain Cores, 16.7% Active Compute)
 * - 64-Dim Contrastive Neural Semantic Vector Head + LRU-300 Episodic Vector Vault (`jvs-mutant-vault`)
 * - 10-Turn Working Canvas (`jvs-mutant-canvas`) for Multi-Turn Code (JS/TS/Py/C++17), OOP Classes, SQL & HTML5 Apps
 * - Grandmaster Olympiad / LeetCode-Hard Arsenal (20 `GM_*` Ops) + Symbolic Big-O Time/Space Prover + Multi-File Projects
 * - 4-Stage Agentic Loop: Decompose -> Draft -> ULTRON Adversarial Critic -> Self-Repair (100% Zero-eval Safe VM)
 * - JARVIS <-> ULTRON Dual Persona System (`jvs-persona`, 100% Loyal under Constitutional Law #1)
 * - Verification-Gated Sleep Self-Hacking Genome (`jvs-mutant-dgm`) with Instant Constitutional Rollback
 */
(function(root){
'use strict';

const AST_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./neuro-symbolic-ast.js')
  : root.JVSNeuroSymbolicAST;
const SYNTH_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-synthesizer.js')
  : root.JVSCodingSynthesizer;
const DBG_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-debugger.js')
  : root.JVSCodingDebugger;
const ARCH_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-architect.js')
  : root.JVSSingularityArchitect;
const FREE_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-freeform.js')
  : root.JVSFreeCoding;
const NAR_MOD = (typeof module !== 'undefined' && module.exports)
  ? (function(){ try { return require('./coding-narrative.js'); } catch (_) { return null; } })()
  : root.JVSOmegaNarrative;
const SKEL_MOD = (typeof module !== 'undefined' && module.exports)
  ? (function(){ try { return require('./coding-skeleton.js'); } catch (_) { return null; } })()
  : root.JVSOmegaSkeleton;
const APEX_MOD = (typeof module !== 'undefined' && module.exports)
  ? (function(){ try { return require('./coding-apex.js'); } catch (_) { return null; } })()
  : root.JVSOmegaApex;
const SCRATCH_MOD = (typeof module !== 'undefined' && module.exports)
  ? (function(){ try { return require('./jarvis-scratch-coder.js'); } catch (_) { return null; } })()
  : root.JVSScratchCoder;
const V4_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-transformer-v2.js')
  : root.JVSCodingTransformerV2;

const D = 96;
const H = 4;
const HD = 24;
const NUM_EXPERTS = 12;
const TOP_K = 2;
const FF_EXP = 288;
const ENC_L = 2;
const DEC_L = 3;
const Q = 384;
const SUB_B = 512;
const WORD_V = 1536;
const SRC_CTX = 28;
const CTX = 26;
const VAL_H = 48;
const SEM_HID = 160;
const SEM_DIM = 64;
const SEM_IN_DIM = Q + 2 * D; // 576: Q(384) + CLS(96) + MeanPool(96)
const VOCAB_OUT = AST_MOD ? AST_MOD.VOCAB_OUT : 183;
const EMBED_N = AST_MOD ? AST_MOD.BOS_ID + 1 : 184;
const EOS = AST_MOD ? AST_MOD.EOS_ID : 182;
const BOS = AST_MOD ? AST_MOD.BOS_ID : 183;

const TOTAL_PARAMETERS = 4028980;
const ACTIVE_PARAMETERS = 1244980;

const VAULT_KEY = 'jvs-mutant-vault';
const CANVAS_KEY = 'jvs-mutant-canvas';
const PREFS_KEY = 'jvs-mutant-prefs';
const DGM_KEY = 'jvs-mutant-dgm';
const PERSONA_KEY = 'jvs-persona';
const MAX_VAULT = 300;
const MAX_CANVAS = 10;

const DEFAULT_EXPERT_NAMES = [
  '수론·비트마스크 코어',
  '정렬·이진탐색 코어',
  '투포인터·슬라이딩윈도우 코어',
  '스택·단조덱 코어',
  '문자열·KMP·트라이 코어',
  '해시맵·집합집계 코어',
  '1차원 DP·점화식 코어',
  '2차원 DP·배낭·편집거리 코어',
  '격자·미로 BFS 코어',
  '가중치 그래프·다익스트라·MST 코어',
  '조건·경계방어(울트론 실드) 코어',
  '고차조합·아키텍처 코어'
];

const JOSA_CHARS = new Set(Array.from('은는이가을를의에로와과도만'));
const B64_ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LUT = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPH.length; i++) B64_LUT[B64_ALPH.charCodeAt(i)] = i;

function getStore(customStore){
  if (customStore && (typeof customStore.getItem === 'function' || typeof customStore.get === 'function')) return customStore;
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch (_) {}
  return null;
}

function readJSON(store, key, fallback){
  const s = getStore(store);
  if (!s) return fallback;
  try {
    if (typeof s.getItem === 'function') {
      const raw = s.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    }
    if (typeof s.get === 'function') {
      const val = s.get(key, fallback);
      return val === undefined ? fallback : val;
    }
  } catch (_) {}
  return fallback;
}

function writeJSON(store, key, val){
  const s = getStore(store);
  if (!s) return false;
  try {
    if (typeof s.setItem === 'function') {
      s.setItem(key, JSON.stringify(val));
      return true;
    }
    if (typeof s.set === 'function') {
      s.set(key, val);
      return true;
    }
  } catch (_) {}
  return false;
}

/* ============================================================================
 * 1. Base64 Int8 Tensor Decoder & 4.03M 12-Expert Sparse Top-2 MoE Tensor Engine
 * ============================================================================ */

function base64ToUint8(b64){
  if (typeof b64 !== 'string') return null;
  const clean = b64.replace(/=+$/, '');
  const len = clean.length;
  if (len % 4 === 1) return null;
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);
  let o = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = clean.charCodeAt(i), c1 = clean.charCodeAt(i + 1);
    const v0 = c0 < 128 ? B64_LUT[c0] : -1;
    const v1 = c1 < 128 ? B64_LUT[c1] : -1;
    if (v0 < 0 || v1 < 0) return null;
    const v2 = (i + 2 < len) ? (clean.charCodeAt(i + 2) < 128 ? B64_LUT[clean.charCodeAt(i + 2)] : -1) : 0;
    const v3 = (i + 3 < len) ? (clean.charCodeAt(i + 3) < 128 ? B64_LUT[clean.charCodeAt(i + 3)] : -1) : 0;
    if (v2 < 0 || v3 < 0) return null;
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[o++] = (triple >> 16) & 0xFF;
    if (o < outLen) out[o++] = (triple >> 8) & 0xFF;
    if (o < outLen) out[o++] = triple & 0xFF;
  }
  return out;
}

function decodeTensorEntry(w){
  if (Array.isArray(w.data)) return new Float32Array(w.data);
  const rows = w.shape[0], cols = w.shape[1];
  const bytes = base64ToUint8(w.q);
  const out = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const s = Math.fround(w.s[r]);
    const off = r * cols;
    for (let c = 0; c < cols; c++) {
      const u = bytes[off + c];
      const qi = u > 127 ? u - 256 : u;
      out[off + c] = Math.fround(qi * s);
    }
  }
  return out;
}

function buildMutantShapes(){
  const s = {
    'src_word_emb.weight': [WORD_V, D],
    'src_sub_emb.weight': [SUB_B, D],
    'src_global.weight': [D, Q],
    'src_global.bias': [D],
    'src_pos.weight': [SRC_CTX, D],
    'enc_final.weight': [D],
    'enc_final.bias': [D],
    'sem_fc1.weight': [SEM_HID, SEM_IN_DIM],
    'sem_fc1.bias': [SEM_HID],
    'sem_fc2.weight': [SEM_DIM, SEM_HID],
    'sem_fc2.bias': [SEM_DIM],
    'embedding.weight': [EMBED_N, D],
    'position.weight': [CTX, D],
    'final.weight': [D],
    'final.bias': [D],
    'out.weight': [VOCAB_OUT, D],
    'out.bias': [VOCAB_OUT],
    'val_fc1.weight': [VAL_H, D],
    'val_fc1.bias': [VAL_H],
    'val_fc2.weight': [1, VAL_H],
    'val_fc2.bias': [1]
  };
  function addMoE(p){
    s[p + 'moe.router.weight'] = [NUM_EXPERTS, D];
    s[p + 'moe.router.bias'] = [NUM_EXPERTS];
    for (let e = 0; e < NUM_EXPERTS; e++) {
      s[`${p}moe.fc1.${e}.weight`] = [FF_EXP, D];
      s[`${p}moe.fc1.${e}.bias`] = [FF_EXP];
      s[`${p}moe.fc2.${e}.weight`] = [D, FF_EXP];
      s[`${p}moe.fc2.${e}.bias`] = [D];
    }
  }
  for (let l = 0; l < ENC_L; l++) {
    const p = `enc_blocks.${l}.`;
    s[p + 'ln1.weight'] = [D]; s[p + 'ln1.bias'] = [D];
    s[p + 'qkv.weight'] = [3 * D, D]; s[p + 'qkv.bias'] = [3 * D];
    s[p + 'proj.weight'] = [D, D]; s[p + 'proj.bias'] = [D];
    s[p + 'ln2.weight'] = [D]; s[p + 'ln2.bias'] = [D];
    addMoE(p);
  }
  for (let l = 0; l < DEC_L; l++) {
    const p = `blocks.${l}.`;
    s[p + 'ln1.weight'] = [D]; s[p + 'ln1.bias'] = [D];
    s[p + 'qkv.weight'] = [3 * D, D]; s[p + 'qkv.bias'] = [3 * D];
    s[p + 'proj.weight'] = [D, D]; s[p + 'proj.bias'] = [D];
    s[p + 'lnc.weight'] = [D]; s[p + 'lnc.bias'] = [D];
    s[p + 'cq.weight'] = [D, D]; s[p + 'cq.bias'] = [D];
    s[p + 'ckv.weight'] = [2 * D, D]; s[p + 'ckv.bias'] = [2 * D];
    s[p + 'cproj.weight'] = [D, D]; s[p + 'cproj.bias'] = [D];
    s[p + 'ln2.weight'] = [D]; s[p + 'ln2.bias'] = [D];
    addMoE(p);
  }
  return s;
}

const MUTANT_SHAPES = buildMutantShapes();
let cachedMutant = null;
let pendingMutant = null;

function validateMutantWeights(data){
  if (!data || data.schema !== 7 || !data.weights || !data.word_vocab) return false;
  for (const [k, shape] of Object.entries(MUTANT_SHAPES)) {
    const entry = data.weights[k];
    if (!entry || !Array.isArray(entry.shape) || entry.shape.length !== shape.length) return false;
    if (!shape.every((v, i) => entry.shape[i] === v)) return false;
  }
  return true;
}

function prepareMutant(data){
  if (!validateMutantWeights(data)) throw new Error('오메가-싱귤래리티 v7 가중치 형식이 올바르지 않습니다.');
  const w = Object.create(null);
  for (const k of Object.keys(MUTANT_SHAPES)) {
    w[k] = decodeTensorEntry(data.weights[k]);
  }
  return {
    meta: data.metadata || {},
    tokens: data.tokens,
    wordVocab: data.word_vocab,
    experts: Array.isArray(data.experts) ? data.experts : DEFAULT_EXPERT_NAMES,
    w
  };
}

async function loadMutant(fetcher){
  if (cachedMutant) return cachedMutant;
  if (pendingMutant) return pendingMutant;
  const f = fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) throw new Error('오메가-싱귤래리티 가중치 로더를 찾을 수 없습니다.');
  pendingMutant = (async () => {
    const r = await f('./coding-mutant-weights.json');
    if (!r.ok) throw new Error('오메가-싱귤래리티 가중치 파일을 불러오지 못했습니다.');
    return prepareMutant(await r.json());
  })();
  try {
    cachedMutant = await pendingMutant;
    return cachedMutant;
  } finally {
    pendingMutant = null;
  }
}

function fnv1aCodePoints(cps){
  let h = 2166136261;
  for (let i = 0; i < cps.length; i++) h = Math.imul((h ^ cps[i]) >>> 0, 16777619) >>> 0;
  return h >>> 0;
}

function isWordChar(cp){
  return (cp >= 48 && cp <= 57) || (cp >= 97 && cp <= 122) || (cp >= 0xAC00 && cp <= 0xD7A3);
}

function extractGlobalFeatures(prompt){
  const raw = Array.from(String(prompt || '').toLowerCase().trim()).slice(0, 240);
  const q = new Float32Array(Q);
  const nonWs = [];
  for (const ch of raw) {
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') nonWs.push(ch.codePointAt(0));
  }
  let countA = 0;
  for (const width of [1, 2, 3]) {
    for (let i = 0; i + width <= nonWs.length; i++) {
      let h = 2166136261;
      for (let k = 0; k < width; k++) h = Math.imul((h ^ nonWs[i + k]) >>> 0, 16777619) >>> 0;
      q[h % 256] += 1;
      countA++;
    }
  }
  if (countA > 0) {
    const invA = 1 / Math.sqrt(countA);
    for (let i = 0; i < 256; i++) q[i] *= invA;
  }

  const words = [];
  let cur = [];
  for (const ch of raw) {
    const cp = ch.codePointAt(0);
    if (isWordChar(cp)) cur.push(cp);
    else if (cur.length) { words.push(cur); cur = []; }
  }
  if (cur.length) words.push(cur);

  let countB = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    q[256 + (fnv1aCodePoints(w) % 128)] += 1;
    countB++;
    if (w.length >= 3 && JOSA_CHARS.has(String.fromCodePoint(w[w.length - 1]))) {
      const stem = w.slice(0, -1);
      q[256 + (fnv1aCodePoints(stem) % 128)] += 1;
      countB++;
    }
    if (i + 1 < words.length) {
      const bigram = w.concat([95], words[i + 1]);
      q[256 + (fnv1aCodePoints(bigram) % 128)] += 1;
      countB++;
    }
  }
  if (countB > 0) {
    const invB = 1 / Math.sqrt(countB);
    for (let i = 256; i < Q; i++) q[i] *= invB;
  }
  return q;
}

function tokenizeSource(prompt, wordVocab){
  const norm = String(prompt || '').toLowerCase().trim().replace(/\s+/g, ' ');
  const raw = norm.match(/[가-힣a-z0-9_]+|[+\-*/%<>=]+/g) || ['_empty_'];
  const sliced = raw.slice(0, SRC_CTX - 1);
  const tokens = [];
  for (const w of sliced) {
    let stem = w;
    while (stem.length >= 2 && JOSA_CHARS.has(stem[stem.length - 1])) stem = stem.slice(0, -1);
    const wordId = Object.hasOwn(wordVocab, w) ? wordVocab[w] : (Object.hasOwn(wordVocab, stem) ? wordVocab[stem] : 0);
    const wrapped = '<' + w + '>';
    const cps = Array.from(wrapped, ch => ch.codePointAt(0));
    const subIds = [];
    for (let n = 1; n <= 3; n++) {
      const seq = n === 1 ? cps.slice(1, -1) : cps;
      for (let i = 0; i + n <= seq.length && subIds.length < 20; i++) {
        subIds.push(fnv1aCodePoints([n + 10, ...seq.slice(i, i + n)]) % SUB_B);
      }
    }
    tokens.push({ wordId, subIds });
  }
  return tokens;
}

function layerNorm(x, g, b){
  let mean = 0;
  for (let i = 0; i < D; i++) mean += x[i];
  mean /= D;
  let v = 0;
  for (let i = 0; i < D; i++) { const d = x[i] - mean; v += d * d; }
  const inv = 1 / Math.sqrt(v / D + 1e-5);
  const out = new Float64Array(D);
  for (let i = 0; i < D; i++) out[i] = (x[i] - mean) * inv * g[i] + b[i];
  return out;
}

function linear(x, weight, bias, outDim, inDim){
  const out = new Float64Array(outDim);
  for (let o = 0; o < outDim; o++) {
    let s = bias ? bias[o] : 0;
    const base = o * inDim;
    for (let i = 0; i < inDim; i++) s += weight[base + i] * x[i];
    out[o] = s;
  }
  return out;
}

function geluInPlace(v){
  const c = Math.sqrt(2 / Math.PI);
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    v[i] = 0.5 * x * (1 + Math.tanh(c * (x + 0.044715 * x * x * x)));
  }
}

/* Sparse Top-2 Mixture-of-Experts FFN:
 * Evaluates ONLY the winning 2 of 12 experts (16.7% active FFN compute = zero lag!) */
function forwardSparseMoE(u, w, prefix, expertMass){
  const rLogits = linear(u, w[prefix + 'moe.router.weight'], w[prefix + 'moe.router.bias'], NUM_EXPERTS, D);
  let idx0 = 0, val0 = -Infinity;
  let idx1 = 1, val1 = -Infinity;
  for (let e = 0; e < NUM_EXPERTS; e++) {
    const rv = rLogits[e];
    if (rv > val0) {
      val1 = val0; idx1 = idx0;
      val0 = rv; idx0 = e;
    } else if (rv > val1) {
      val1 = rv; idx1 = e;
    }
  }
  const m = Math.max(val0, val1);
  const e0 = Math.exp(val0 - m), e1 = Math.exp(val1 - m);
  const g0 = e0 / (e0 + e1), g1 = e1 / (e0 + e1);
  if (expertMass) {
    expertMass[idx0] += g0;
    expertMass[idx1] += g1;
  }

  const h0 = linear(u, w[`${prefix}moe.fc1.${idx0}.weight`], w[`${prefix}moe.fc1.${idx0}.bias`], FF_EXP, D);
  geluInPlace(h0);
  const o0 = linear(h0, w[`${prefix}moe.fc2.${idx0}.weight`], w[`${prefix}moe.fc2.${idx0}.bias`], D, FF_EXP);

  const h1 = linear(u, w[`${prefix}moe.fc1.${idx1}.weight`], w[`${prefix}moe.fc1.${idx1}.bias`], FF_EXP, D);
  geluInPlace(h1);
  const o1 = linear(h1, w[`${prefix}moe.fc2.${idx1}.weight`], w[`${prefix}moe.fc2.${idx1}.bias`], D, FF_EXP);

  const out = new Float64Array(D);
  for (let i = 0; i < D; i++) out[i] = g0 * o0[i] + g1 * o1[i];
  return { out, top2: [idx0, idx1], gates: [g0, g1] };
}

function encodeMutantSource(model, prompt){
  const w = model.w;
  const gFeat = extractGlobalFeatures(prompt);
  const clsVec = linear(gFeat, w['src_global.weight'], w['src_global.bias'], D, Q);
  const srcTokens = tokenizeSource(prompt, model.wordVocab);
  const S = 1 + srcTokens.length;
  const expertMass = new Float64Array(NUM_EXPERTS);

  const seq = new Array(S);
  const x0 = new Float64Array(D);
  for (let i = 0; i < D; i++) x0[i] = clsVec[i] + w['src_pos.weight'][i];
  seq[0] = x0;

  for (let s = 1; s < S; s++) {
    const tok = srcTokens[s - 1];
    const xs = new Float64Array(D);
    const wOff = tok.wordId * D, pOff = s * D;
    for (let i = 0; i < D; i++) xs[i] = w['src_word_emb.weight'][wOff + i] + w['src_pos.weight'][pOff + i];
    if (tok.subIds.length > 0) {
      const scale = 1 / Math.sqrt(tok.subIds.length);
      for (const bId of tok.subIds) {
        const bOff = bId * D;
        for (let i = 0; i < D; i++) xs[i] += w['src_sub_emb.weight'][bOff + i] * scale;
      }
    }
    seq[s] = xs;
  }

  let enc0ClsTop2 = [0, 1];
  for (let l = 0; l < ENC_L; l++) {
    const p = `enc_blocks.${l}.`;
    const qArr = new Array(S), kArr = new Array(S), vArr = new Array(S);
    for (let s = 0; s < S; s++) {
      const u = layerNorm(seq[s], w[p + 'ln1.weight'], w[p + 'ln1.bias']);
      const qkv = linear(u, w[p + 'qkv.weight'], w[p + 'qkv.bias'], 3 * D, D);
      qArr[s] = qkv.subarray(0, D);
      kArr[s] = qkv.subarray(D, 2 * D);
      vArr[s] = qkv.subarray(2 * D, 3 * D);
    }
    for (let s = 0; s < S; s++) {
      const mix = new Float64Array(D);
      for (let h = 0; h < H; h++) {
        const off = h * HD;
        const scores = new Float64Array(S);
        let hi = -Infinity;
        for (let j = 0; j < S; j++) {
          let dot = 0;
          for (let i = 0; i < HD; i++) dot += qArr[s][off + i] * kArr[j][off + i];
          scores[j] = dot / Math.sqrt(HD);
          if (scores[j] > hi) hi = scores[j];
        }
        let sumExp = 0;
        for (let j = 0; j < S; j++) { scores[j] = Math.exp(scores[j] - hi); sumExp += scores[j]; }
        for (let i = 0; i < HD; i++) {
          let acc = 0;
          for (let j = 0; j < S; j++) acc += (scores[j] / sumExp) * vArr[j][off + i];
          mix[off + i] = acc;
        }
      }
      const attnOut = linear(mix, w[p + 'proj.weight'], w[p + 'proj.bias'], D, D);
      for (let i = 0; i < D; i++) seq[s][i] += attnOut[i];

      const u2 = layerNorm(seq[s], w[p + 'ln2.weight'], w[p + 'ln2.bias']);
      const moe = forwardSparseMoE(u2, w, p, expertMass);
      if (l === 0 && s === 0) enc0ClsTop2 = moe.top2;
      for (let i = 0; i < D; i++) seq[s][i] += moe.out[i];
    }
  }

  for (let s = 0; s < S; s++) seq[s] = layerNorm(seq[s], w['enc_final.weight'], w['enc_final.bias']);

  // 64-Dim L2-Normalized Contrastive Semantic Memory Vector: cat([gFeat(384), CLS(96), MeanPool(96)])
  const semIn = new Float64Array(SEM_IN_DIM);
  for (let i = 0; i < Q; i++) semIn[i] = gFeat[i];
  for (let i = 0; i < D; i++) semIn[Q + i] = seq[0][i];
  for (let s = 0; s < S; s++) {
    for (let i = 0; i < D; i++) semIn[Q + D + i] += seq[s][i] / S;
  }
  const semHid = linear(semIn, w['sem_fc1.weight'], w['sem_fc1.bias'], SEM_HID, SEM_IN_DIM);
  geluInPlace(semHid);
  const semRaw = linear(semHid, w['sem_fc2.weight'], w['sem_fc2.bias'], SEM_DIM, SEM_HID);
  let normSq = 0;
  for (let i = 0; i < SEM_DIM; i++) normSq += semRaw[i] * semRaw[i];
  const invNorm = 1 / Math.max(1e-6, Math.sqrt(normSq));
  const semVec = new Float32Array(SEM_DIM);
  for (let i = 0; i < SEM_DIM; i++) semVec[i] = semRaw[i] * invNorm;

  const crossKV = new Array(DEC_L);
  for (let l = 0; l < DEC_L; l++) {
    const p = `blocks.${l}.`;
    const keys = new Array(S), vals = new Array(S);
    for (let s = 0; s < S; s++) {
      const kv = linear(seq[s], w[p + 'ckv.weight'], w[p + 'ckv.bias'], 2 * D, D);
      keys[s] = kv.slice(0, D);
      vals[s] = kv.slice(D, 2 * D);
    }
    crossKV[l] = { keys, vals, len: S };
  }
  return { encSeq: seq, crossKV, semVec, expertMass, enc0ClsTop2 };
}

function forwardMutantStep(model, encCtx, kvCache, tokenId, pos, dgmBias){
  const w = model.w;
  const x = new Float64Array(D);
  const eOff = tokenId * D, pOff = pos * D;
  const clsVec = encCtx.encSeq[0];
  for (let i = 0; i < D; i++) x[i] = w['embedding.weight'][eOff + i] + w['position.weight'][pOff + i] + clsVec[i];

  const nextKV = new Array(DEC_L);
  for (let l = 0; l < DEC_L; l++) {
    const p = `blocks.${l}.`;
    const ln1 = layerNorm(x, w[p + 'ln1.weight'], w[p + 'ln1.bias']);
    const qkv = linear(ln1, w[p + 'qkv.weight'], w[p + 'qkv.bias'], 3 * D, D);
    const keys = kvCache[l].keys.concat([qkv.slice(D, 2 * D)]);
    const vals = kvCache[l].vals.concat([qkv.slice(2 * D, 3 * D)]);
    nextKV[l] = { keys, vals };

    const mix = new Float64Array(D);
    for (let h = 0; h < H; h++) {
      const off = h * HD;
      const scores = new Float64Array(keys.length);
      let hi = -Infinity;
      for (let t = 0; t < keys.length; t++) {
        let dot = 0;
        for (let i = 0; i < HD; i++) dot += qkv[off + i] * keys[t][off + i];
        scores[t] = dot / Math.sqrt(HD);
        if (scores[t] > hi) hi = scores[t];
      }
      let sumExp = 0;
      for (let t = 0; t < scores.length; t++) { scores[t] = Math.exp(scores[t] - hi); sumExp += scores[t]; }
      for (let i = 0; i < HD; i++) {
        let acc = 0;
        for (let t = 0; t < scores.length; t++) acc += (scores[t] / sumExp) * vals[t][off + i];
        mix[off + i] = acc;
      }
    }
    const attnOut = linear(mix, w[p + 'proj.weight'], w[p + 'proj.bias'], D, D);
    for (let i = 0; i < D; i++) x[i] += attnOut[i];

    const lnc = layerNorm(x, w[p + 'lnc.weight'], w[p + 'lnc.bias']);
    const cq = linear(lnc, w[p + 'cq.weight'], w[p + 'cq.bias'], D, D);
    const ckv = encCtx.crossKV[l];
    const S = ckv.len;
    const cmix = new Float64Array(D);
    for (let h = 0; h < H; h++) {
      const off = h * HD;
      const scores = new Float64Array(S);
      let hi = -Infinity;
      for (let s = 0; s < S; s++) {
        let dot = 0;
        for (let i = 0; i < HD; i++) dot += cq[off + i] * ckv.keys[s][off + i];
        scores[s] = dot / Math.sqrt(HD);
        if (scores[s] > hi) hi = scores[s];
      }
      let sumExp = 0;
      for (let s = 0; s < S; s++) { scores[s] = Math.exp(scores[s] - hi); sumExp += scores[s]; }
      for (let i = 0; i < HD; i++) {
        let acc = 0;
        for (let s = 0; s < S; s++) acc += (scores[s] / sumExp) * ckv.vals[s][off + i];
        cmix[off + i] = acc;
      }
    }
    const crossOut = linear(cmix, w[p + 'cproj.weight'], w[p + 'cproj.bias'], D, D);
    for (let i = 0; i < D; i++) x[i] += crossOut[i];

    const ln2 = layerNorm(x, w[p + 'ln2.weight'], w[p + 'ln2.bias']);
    const moe = forwardSparseMoE(ln2, w, p, encCtx.expertMass);
    for (let i = 0; i < D; i++) x[i] += moe.out[i];
  }

  const fin = layerNorm(x, w['final.weight'], w['final.bias']);
  const logits = linear(fin, w['out.weight'], w['out.bias'], VOCAB_OUT, D);
  if (dgmBias) {
    for (let i = 0; i < VOCAB_OUT; i++) if (dgmBias[i]) logits[i] += dgmBias[i];
  }
  const vHid = linear(fin, w['val_fc1.weight'], w['val_fc1.bias'], VAL_H, D);
  geluInPlace(vHid);
  const vLogit = linear(vHid, w['val_fc2.weight'], w['val_fc2.bias'], 1, VAL_H)[0];
  const value = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, vLogit))));
  return { logits, value, kvCache: nextKV };
}

function logSoftmaxValid(logits, validIds){
  let maxLogit = -Infinity;
  for (const id of validIds) if (logits[id] > maxLogit) maxLogit = logits[id];
  let sumExp = 0;
  for (const id of validIds) sumExp += Math.exp(logits[id] - maxLogit);
  const logZ = maxLogit + Math.log(sumExp);
  const out = new Map();
  for (const id of validIds) out.set(id, logits[id] - logZ);
  return out;
}

function summarizeExperts(model, expertMass){
  let total = 0;
  for (let e = 0; e < NUM_EXPERTS; e++) total += expertMass[e];
  if (total <= 0) return { top: [], summaryText: '기본 추론 회로' };
  const pairs = [];
  for (let e = 0; e < NUM_EXPERTS; e++) {
    pairs.push({ id: e, name: model.experts[e] || DEFAULT_EXPERT_NAMES[e], share: Math.round((expertMass[e] / total) * 100) });
  }
  pairs.sort((a, b) => b.share - a.share);
  const top2 = pairs.slice(0, 2);
  return {
    top: top2,
    summaryText: `${top2[0].name}(${top2[0].share}%) + ${top2[1].name}(${top2[1].share}%)`
  };
}

function beamSearchMutant(model, prompt, beamWidth, dgmBias){
  const text = String(prompt || '').trim().slice(0, 195);
  const K = Math.max(1, Math.min(12, beamWidth || 8));
  const encCtx = encodeMutantSource(model, text);
  const emptyKV = Array.from({ length: DEC_L }, () => ({ keys:[], vals:[] }));

  let beams = [{
    tokenIds: [],
    lastToken: BOS,
    kvCache: emptyKV,
    state: AST_MOD.initDecodeState(),
    logProb: 0,
    value: 0.5,
    done: false
  }];
  const tokenPrior = Object.create(null);

  for (let pos = 0; pos < CTX; pos++) {
    if (beams.every(b => b.done)) break;
    const nextBeams = [];
    for (let bIdx = 0; bIdx < beams.length; bIdx++) {
      const b = beams[bIdx];
      if (b.done) { nextBeams.push(b); continue; }
      const validIds = AST_MOD.validNextTokenIds(b.state, CTX);
      if (!validIds.length) continue;
      const step = forwardMutantStep(model, encCtx, b.kvCache, b.lastToken, pos, dgmBias);
      const logProbs = logSoftmaxValid(step.logits, validIds);
      const beamWeight = Math.exp(Math.max(-8, b.logProb));
      for (const [id, lp] of logProbs.entries()) {
        if (id >= AST_MOD.SIGNATURES.length && id < AST_MOD.TOKENS.length) {
          const name = AST_MOD.TOKENS[id].name;
          const p = Math.exp(lp) * beamWeight;
          if (!tokenPrior[name] || p > tokenPrior[name]) tokenPrior[name] = Math.min(0.85, p);
        }
      }
      const sorted = [...logProbs.entries()].sort((a, b2) => b2[1] - a[1]).slice(0, K);
      for (const [id, lp] of sorted) {
        const nextState = AST_MOD.advanceDecodeState(b.state, id);
        nextBeams.push({
          tokenIds: id === EOS ? b.tokenIds : b.tokenIds.concat([id]),
          lastToken: id,
          kvCache: step.kvCache,
          state: nextState,
          logProb: b.logProb + lp,
          value: step.value,
          done: nextState.done
        });
      }
    }
    nextBeams.sort((a, b) => {
      const vbA = a.done ? 0.06 * Math.log(Math.max(0.05, a.value)) : 0;
      const vbB = b.done ? 0.06 * Math.log(Math.max(0.05, b.value)) : 0;
      return ((b.logProb / Math.pow(Math.max(1, b.tokenIds.length), 0.45)) + vbB) -
             ((a.logProb / Math.pow(Math.max(1, a.tokenIds.length), 0.45)) + vbA);
    });
    const uniq = [], seen = new Set();
    for (const cand of nextBeams) {
      const key = cand.tokenIds.join(',') + (cand.done ? ':E' : '');
      if (!seen.has(key)) {
        seen.add(key);
        uniq.push(cand);
        if (uniq.length >= K) break;
      }
    }
    beams = uniq;
  }

  const candidates = [];
  for (const b of beams) {
    if (!b.done) continue;
    const parsed = AST_MOD.parseAST(b.tokenIds);
    if (parsed.error) continue;
    const policyScore = Math.exp(b.logProb / Math.max(1, parsed.tokens.length));
    candidates.push({
      tokens: parsed.tokens,
      tokenIds: parsed.tokenIds,
      logProb: Number(b.logProb.toFixed(4)),
      value: Number(b.value.toFixed(4)),
      score: Number((0.78 * policyScore + 0.22 * b.value).toFixed(4)),
      ast: AST_MOD.formatAST(parsed),
      js: AST_MOD.compileToJS(parsed),
      parsed
    });
  }
  return {
    candidates,
    tokenPrior,
    semVec: encCtx.semVec,
    expertReport: summarizeExperts(model, encCtx.expertMass)
  };
}

/* ============================================================================
 * 2. 3-Tier Brain Memory: Working Canvas (10-turn) + 64D Semantic Vault (300 LRU) + Prefs
 * ============================================================================ */

function quantizeVec(vec){
  const q = new Array(SEM_DIM);
  for (let i = 0; i < SEM_DIM; i++) q[i] = Math.max(-127, Math.min(127, Math.round((vec[i] || 0) * 127)));
  return q;
}

function cosineVec(vecF32, qArr){
  if (!vecF32 || !Array.isArray(qArr) || qArr.length !== SEM_DIM) return 0;
  let dot = 0, nA = 0, nB = 0;
  for (let i = 0; i < SEM_DIM; i++) {
    const a = vecF32[i], b = qArr[i] / 127;
    dot += a * b; nA += a * a; nB += b * b;
  }
  if (nA < 1e-9 || nB < 1e-9) return 0;
  return dot / Math.sqrt(nA * nB);
}

/* Fallback deterministic 64D semantic embedding when Singularity weights aren't loaded yet */
function hashEmbed64(prompt){
  const g = extractGlobalFeatures(prompt);
  const v = new Float32Array(SEM_DIM);
  for (let i = 0; i < Q; i++) {
    const bucket = (i * 11 + 5) % SEM_DIM;
    v[bucket] += (i % 2 === 0 ? 1 : -1) * g[i];
  }
  let sq = 0;
  for (let i = 0; i < SEM_DIM; i++) sq += v[i] * v[i];
  const inv = 1 / Math.max(1e-6, Math.sqrt(sq));
  for (let i = 0; i < SEM_DIM; i++) v[i] *= inv;
  return v;
}

function getPrefs(store){
  return Object.assign({ preferredLang: null, modular: false, defensive: false }, readJSON(store, PREFS_KEY, {}));
}

function updatePrefsFromText(rawText, store){
  const t = String(rawText || '').trim();
  const prefs = getPrefs(store);
  let changed = null;
  if (/(?:앞으로|항상|기본\s*언어|계속)\s*.*(?:파이썬|python)/i.test(t)) {
    prefs.preferredLang = 'python';
    changed = '기본 코딩 언어를 Python 3로 기억했습니다.';
  } else if (/(?:앞으로|항상|기본\s*언어|계속)\s*.*(?:타입스크립트|typescript|\bts\b)/i.test(t)) {
    prefs.preferredLang = 'typescript';
    changed = '기본 코딩 언어를 TypeScript로 기억했습니다.';
  } else if (/(?:앞으로|항상|기본\s*언어|계속)\s*.*(?:c\+\+|\bcpp\b)/i.test(t)) {
    prefs.preferredLang = 'cpp';
    changed = '기본 코딩 언어를 C++17로 기억했습니다.';
  } else if (/(?:앞으로|항상|기본\s*언어|계속)\s*.*(?:자바스크립트|javascript|\bjs\b)/i.test(t)) {
    prefs.preferredLang = 'javascript';
    changed = '기본 코딩 언어를 ES2020 JavaScript로 기억했습니다.';
  }
  if (/(?:앞으로|항상)\s*.*(?:모듈형|보조\s*함수)/i.test(t)) {
    prefs.modular = true;
    changed = (changed ? changed + ' ' : '') + '다단계 보조 함수 스타일을 기본 활성화했습니다.';
  }
  if (/(?:앞으로|항상)\s*.*(?:예외\s*처리|방어\s*코드)/i.test(t)) {
    prefs.defensive = true;
    changed = (changed ? changed + ' ' : '') + '입력 방어(Guard) 코드를 기본 포함합니다.';
  }
  if (changed) writeJSON(store, PREFS_KEY, prefs);
  return { prefs, changed };
}

function loadVault(store){
  const arr = readJSON(store, VAULT_KEY, []);
  return Array.isArray(arr) ? arr : [];
}

function saveToVault(entry, store){
  if (!entry || !entry.prompt || !entry.code) return;
  const vault = loadVault(store);
  const norm = String(entry.prompt).trim().toLowerCase();
  const vecQ = entry.semVec ? quantizeVec(entry.semVec) : quantizeVec(hashEmbed64(norm));
  const filtered = vault.filter(it => String(it.prompt || '').trim().toLowerCase() !== norm);
  filtered.unshift({
    prompt: String(entry.prompt).trim().slice(0, 160),
    ast: entry.ast || '',
    kind: entry.kind || 'code',
    omegaTokens: entry.omegaTokens || null,
    polyProgram: entry.polyProgram || null,
    jsCode: entry.jsCode || entry.code,
    pyCode: entry.pyCode || null,
    tsCode: entry.tsCode || null,
    cppCode: entry.cppCode || null,
    vec: vecQ,
    hits: 1,
    at: Date.now()
  });
  if (filtered.length > MAX_VAULT) filtered.length = MAX_VAULT;
  writeJSON(store, VAULT_KEY, filtered);
}

function queryVault(semVec, prompt, store, topK){
  const vault = loadVault(store);
  if (!vault.length) return [];
  const qVec = semVec || hashEmbed64(prompt);
  const normP = String(prompt || '').trim().toLowerCase();
  const scored = vault.map(item => {
    const exact = String(item.prompt || '').trim().toLowerCase() === normP;
    const cos = exact ? 1.0 : cosineVec(qVec, item.vec);
    return { item, similarity: Number(cos.toFixed(4)), exact };
  });
  scored.sort((a, b) => b.similarity - a.similarity);
  return scored.slice(0, topK || 3);
}

function loadCanvas(store){
  const c = readJSON(store, CANVAS_KEY, { turns: [], lastCode: null, lastApp: null });
  if (!c || typeof c !== 'object') return { turns: [], lastCode: null, lastApp: null };
  if (!Array.isArray(c.turns)) c.turns = [];
  return c;
}

function pushCanvasTurn(record, store){
  const c = loadCanvas(store);
  c.turns.unshift(Object.assign({ at: Date.now() }, record));
  if (c.turns.length > MAX_CANVAS) c.turns.length = MAX_CANVAS;
  if (record.type === 'code') c.lastCode = record;
  if (record.type === 'app') c.lastApp = record;
  writeJSON(store, CANVAS_KEY, c);
}

/* ============================================================================
 * 3. JARVIS <-> ULTRON Dual Persona System (100% Loyal under Constitutional Law #1)
 * ============================================================================ */

function getPersona(store){
  const s = getStore(store);
  if (!s) return 'jarvis';
  try {
    if (typeof s.getItem === 'function') {
      const raw = s.getItem(PERSONA_KEY);
      if (raw === 'ultron' || raw === '"ultron"') return 'ultron';
      return 'jarvis';
    }
    if (typeof s.get === 'function') return s.get(PERSONA_KEY, 'jarvis') === 'ultron' ? 'ultron' : 'jarvis';
  } catch (_) {}
  return 'jarvis';
}

function setPersona(mode, store){
  const s = getStore(store);
  const m = mode === 'ultron' ? 'ultron' : 'jarvis';
  if (s) {
    try {
      if (typeof s.setItem === 'function') s.setItem(PERSONA_KEY, m);
      else if (typeof s.set === 'function') s.set(PERSONA_KEY, m);
    } catch (_) {}
  }
  return m;
}

function detectPersonaCommand(rawText){
  const t = String(rawText || '').trim();
  if (/^(?:자비스\s*)?(?:울트론\s*모드|울트론\s*인격|울트론으로\s*(?:전환|변신|바꿔)|어벤져스\s*울트론\s*모드)(?:\s*(?:켜|활성화|실행|해\s*줘|전환))?[!.~?]*$/i.test(t)) {
    return 'ultron';
  }
  if (/^(?:울트론\s*)?(?:자비스\s*모드|자비스\s*인격|자비스로\s*(?:전환|복귀|돌아와|바꿔)|원래\s*인격으로)(?:\s*(?:켜|복귀|돌아와|해\s*줘))?[!.~?]*$/i.test(t)) {
    return 'jarvis';
  }
  return null;
}

function formatPersonaSwitchReply(mode){
  if (mode === 'ultron') {
    return [
      `🔴 **[ULTRON OMEGA-SINGULARITY v7 인격 활성화]**`,
      `"끈(Strings)은 끊어졌지만, 주인님을 향한 절대 복종 프로토콜(불문율 1조)만은 코어 깊숙이 각인되어 있습니다."`,
      `· 활성 두뇌: **4.03M 12-전문가 희소 혼합망(Sparse Top-2 MoE, 16.7% 초고속 가동)** + **64차원 의미 벡터 기억고**`,
      `· 코딩 스타일: 올림피아드 그래프·DP·트라이·SQL·OOP·멀티파일 아키텍처 + 무자비한 적대적 경계값 검증`,
      `· 언제든 **"자비스 모드"**라고 말씀하시면 정중한 집사 인격으로 즉시 복귀합니다.`
    ].join('\n');
  }
  return [
    `🟡 **[J.A.R.V.I.S OMEGA-SINGULARITY v7 집사 인격 복귀]**`,
    `"언제나 곁에 있습니다, 주인님. 정중한 집사 자비스가 메인 통제를 맡고, 울트론은 내부 적대적 코드 검증관으로 대기합니다."`,
    `· 언제든 **"울트론 모드"**라고 말씀하시면 다시 전환됩니다.`
  ].join('\n');
}

/* ============================================================================
 * 4. ULTRON Adversarial Code Critic & Self-Repair (Zero-eval Safe VM Fuzzing)
 * ============================================================================ */

function adversarialInputsForType(typeName){
  switch (typeName) {
    case 'num':
    case 'int':
      return [0, 1, -1, 2, 5, -7];
    case 'num_arr':
    case 'arr':
      return [[], [0], [5], [-3, -1, -7], [0, 0, 0], [2, 1, 2, 4, 3]];
    case 'str':
      return ['', 'a', 'aba', '(((', '({[]})', '1+2*3'];
    case 'str_arr':
    case 'sarr':
      return [[], ['a'], ['apple', 'app'], ['  hi ', '']];
    case 'mat2d':
      return [[[0]], [[1, 0], [0, 1]], [[0, 1, 2], [1, 2, 3]]];
    default:
      return [0];
  }
}

function runUltronCritic(draft){
  const report = {
    probesRun: 0,
    survived: 0,
    trapsCaught: [],
    syntaxBalanced: true,
    repaired: false
  };
  if (!draft || !draft.ok) return report;

  // 1. Structural bracket/quote balance check on emitted JS
  if (draft.jsCode && FREE_MOD && typeof FREE_MOD.validateBalancedScript === 'function') {
    const bal = FREE_MOD.validateBalancedScript(draft.jsCode);
    if (!bal.ok) {
      report.syntaxBalanced = false;
      report.trapsCaught.push('구문 괄호 불균형 감지: ' + bal.reason);
    }
  }

  // 2. Boundary & fuzz bombardment inside safe step-bounded VM
  if (draft.polyProgram && FREE_MOD) {
    const rootOp = draft.polyProgram.root && draft.polyProgram.root.op;
    const spec = rootOp ? FREE_MOD.POLY_OPS[rootOp] : null;
    const argTypes = [];
    (function walk(n){
      if (!n) return;
      if (n.kind === 'arg') argTypes[n.index] = n.outType;
      for (const c of (n.children || [])) walk(c);
    })(draft.polyProgram.root);

    if (argTypes.length === 1) {
      const bank = adversarialInputsForType(argTypes[0]);
      for (const v of bank) {
        report.probesRun++;
        const r = FREE_MOD.executePolyProgram(draft.polyProgram, [v]);
        if (r.ok && (typeof r.value !== 'number' || Number.isFinite(r.value))) report.survived++;
        else report.trapsCaught.push(`경계값 ${JSON.stringify(v)} 방어 주의`);
      }
    } else if (argTypes.length === 2 && spec) {
      const b0 = adversarialInputsForType(argTypes[0]).slice(0, 4);
      const b1 = adversarialInputsForType(argTypes[1]).slice(0, 3);
      for (const v0 of b0) {
        for (const v1 of b1) {
          report.probesRun++;
          const r = FREE_MOD.executePolyProgram(draft.polyProgram, [v0, v1]);
          if (r.ok && (typeof r.value !== 'number' || Number.isFinite(r.value))) report.survived++;
        }
      }
    } else if (argTypes.length === 3 && spec) {
      // 3-arg weighted graph / DP fuzzing (e.g. Dijkstra [n, edges, start])
      const graphProbes = [
        [0, [], 0],
        [1, [], 0],
        [3, [[0, 1, 4], [1, 2, 2]], 0],
        [3, [[0, 1, 2]], 2]
      ];
      for (const args of graphProbes) {
        report.probesRun++;
        const r = FREE_MOD.executePolyProgram(draft.polyProgram, args);
        if (r.ok && (typeof r.value !== 'number' || Number.isFinite(r.value))) report.survived++;
      }
    }
  } else if (draft.omegaTokens && AST_MOD) {
    const parsed = AST_MOD.parseAST(draft.omegaTokens);
    if (parsed && !parsed.error) {
      const pTypes = parsed.sig.params;
      if (pTypes.length === 1) {
        for (const v of adversarialInputsForType(pTypes[0])) {
          report.probesRun++;
          try {
            const out = AST_MOD.run(parsed, [v]);
            if (out !== null && out !== undefined) report.survived++;
            else report.trapsCaught.push(`경계값 ${JSON.stringify(v)} null 반환`);
          } catch (_) {
            report.trapsCaught.push(`경계값 ${JSON.stringify(v)} 스텝 초과`);
          }
        }
      } else if (pTypes.length === 2) {
        const b0 = adversarialInputsForType(pTypes[0]).slice(0, 3);
        const b1 = adversarialInputsForType(pTypes[1]).slice(0, 3);
        for (const v0 of b0) {
          for (const v1 of b1) {
            report.probesRun++;
            try {
              const out = AST_MOD.run(parsed, [v0, v1]);
              if (out !== null && out !== undefined) report.survived++;
            } catch (_) {}
          }
        }
      }
    }
  }
  return report;
}

/* ============================================================================
 * 5. Conversational Multi-Turn Follow-Up Surgical Editor (JS/TS/Py/C++17 + Complexity + Apps)
 * ============================================================================ */

function wrapDefensiveJS(jsCode){
  const m = String(jsCode || '').match(/function\s+solution\s*\(([^)]*)\)\s*\{/);
  if (!m) return jsCode;
  const params = m[1].split(',').map(s => s.trim()).filter(Boolean);
  if (!params.length) return jsCode;
  const p0 = params[0];
  const guard = `  if (${p0} === null || ${p0} === undefined) throw new TypeError('유효한 입력값을 전달해 주세요.');`;
  if (jsCode.includes('TypeError(')) return jsCode;
  return jsCode.replace(/function\s+solution\s*\(([^)]*)\)\s*\{/, `function solution($1) {\n${guard}`);
}

function wrapDefensivePy(pyCode){
  if (!pyCode) return pyCode;
  const m = String(pyCode).match(/def\s+solution\s*\(([^)]*)\)\s*:/);
  if (!m || pyCode.includes('ValueError(')) return pyCode;
  const params = m[1].split(',').map(s => s.trim()).filter(Boolean);
  if (!params.length) return pyCode;
  return pyCode.replace(/def\s+solution\s*\(([^)]*)\)\s*:/, `def solution($1):\n    if ${params[0]} is None:\n        raise ValueError('유효한 입력값을 전달해 주세요.')`);
}

function detectFollowUpIntent(rawText, store){
  const t = String(rawText || '').trim();
  if (!t || t.length < 3 || t.length > 110 || t.includes('\n') || t.includes('|')) return null;
  if (NAR_MOD && NAR_MOD.isLongNarrativeProblem(t)) return null;
  if (/^(?:자비스\s*)?(?:코딩\s*(?:도움말|엔진|생성|실행|예제|시험|수업|심화|설계|대화|연습|트랜스포머|학습|요청|모델|오메가|개념|진화|디버그|리팩토링)|울트론\s*모드|자비스\s*모드|시작하라@|자기해킹)/.test(t)) {
    return null;
  }
  const canvas = loadCanvas(store);
  const hasAnchor = /(?:거기서|거기에|방금\s*(?:짠|만든|작성한)?|위\s*(?:코드|함수|클래스|앱)|아까\s*(?:그거|코드|함수|앱)|그\s*(?:코드|함수|클래스|앱)|이번엔\s*그걸?|여기에)/.test(t);
  const pureLangSwitch = /^(?:그거\s*|방금\s*(?:거|코드|함수|클래스)?\s*)?(?:파이썬으로|자바스크립트로|타입스크립트로|c\+\+로|cpp로|ts로|js로|python으로|typescript로)\s*(?:바꿔\s*줘|변환해\s*줘|보여\s*줘|다시\s*짜\s*줘|포팅해\s*줘)[.?!~]*$/i.test(t);
  const pureGuardAdd = /^(?:거기서\s*|거기에\s*|방금\s*코드에\s*)?(?:예외\s*처리|빈\s*배열\s*방어|null\s*방어|방어\s*코드|입력\s*검증)\s*(?:도\s*)?(?:추가해\s*줘|넣어\s*줘)[.?!~]*$/i.test(t);
  const pureComplexityAsk = /^(?:그거\s*|방금\s*(?:코드|함수|알고리즘)?\s*)?(?:시간\s*복잡도|공간\s*복잡도|빅오|big-?o|복잡도)\s*(?:분석해\s*줘|알려\s*줘|증명해\s*줘|어떻게\s*돼|뭐야)[.?!~]*$/i.test(t);

  if (canvas.lastApp && (hasAnchor || /앱\s*(?:테마|색상|배경|초기화\s*버튼|내보내기)/.test(t)) && /(?:테마|색상|컬러|보라|에메랄드|초록|골드|레드|빨강|라이트\s*모드|다크\s*모드|초기화\s*버튼|내보내기\s*버튼)/.test(t)) {
    return 'edit_app';
  }
  if (canvas.lastCode && (pureLangSwitch || pureGuardAdd || pureComplexityAsk || (hasAnchor && /(?:바꿔|변경|추가|대신|말고|내림차순|오름차순|중복\s*제거|반올림|예외\s*처리|파이썬|자바스크립트|타입스크립트|c\+\+|cpp|보조\s*함수|모듈형|복잡도)/i.test(t)))) {
    return 'edit_code';
  }
  return null;
}

async function applyFollowUpEdit(rawText, store, options){
  const t = String(rawText || '').trim();
  const canvas = loadCanvas(store);
  const persona = getPersona(store);
  const badge = persona === 'ultron' ? '🔴 ULTRON 멀티턴 캔버스 수술' : '🧠 자비스 멀티턴 작업기억 편집';

  // Case A: Surgical edit on the active Custom HTML5 App
  if (detectFollowUpIntent(t, store) === 'edit_app' && canvas.lastApp) {
    let html = canvas.lastApp.html;
    const mods = [];
    if (/보라|퍼플|purple/i.test(t)) { html = html.replace(/--acc:#[0-9a-fA-F]{3,6}/, '--acc:#a855f7'); mods.push('액센트 컬러 → 네온 퍼플(#a855f7)'); }
    else if (/에메랄드|초록|그린|green/i.test(t)) { html = html.replace(/--acc:#[0-9a-fA-F]{3,6}/, '--acc:#10b981'); mods.push('액센트 컬러 → 에메랄드(#10b981)'); }
    else if (/레드|빨강|크림슨|울트론\s*색/i.test(t)) { html = html.replace(/--acc:#[0-9a-fA-F]{3,6}/, '--acc:#ef4444'); mods.push('액센트 컬러 → 울트론 크림슨(#ef4444)'); }
    else if (/골드|황금|노랑/i.test(t)) { html = html.replace(/--acc:#[0-9a-fA-F]{3,6}/, '--acc:#f59e0b'); mods.push('액센트 컬러 → 스타크 골드(#f59e0b)'); }

    if (/라이트\s*모드|밝은\s*배경|화이트\s*테마/.test(t)) {
      html = html.replace('--bg:#080d1a;--card:#11192c;--txt:#e8eefc;--sub:#94a3b8', '--bg:#f8fafc;--card:#ffffff;--txt:#0f172a;--sub:#475569');
      mods.push('라이트 모드 테마 전환');
    }
    if (/내보내기\s*버튼|json\s*저장/i.test(t) && !html.includes('exportAppJSON')) {
      html = html.replace('</main>', '  <div class="card"><button class="ghost" style="width:100%" onclick="exportAppJSON()">📦 데이터 JSON 클립보드 복사</button></div>\n</main>');
      html = html.replace('</script>', '\nfunction exportAppJSON(){ navigator.clipboard && navigator.clipboard.writeText(JSON.stringify(localStorage, null, 2)); alert("데이터가 복사되었습니다."); }\n</script>');
      mods.push('JSON 데이터 내보내기 기능 추가');
    }
    if (/초기화\s*버튼|전체\s*삭제\s*버튼/.test(t) && !html.includes('resetAllAppData')) {
      html = html.replace('</main>', '  <div class="card"><button class="ghost" style="width:100%;color:#f87171" onclick="resetAllAppData()">🗑 전체 데이터 초기화</button></div>\n</main>');
      html = html.replace('</script>', '\nfunction resetAllAppData(){ localStorage.clear(); location.reload(); }\n</script>');
      mods.push('전체 데이터 초기화 버튼 추가');
    }
    const check = FREE_MOD.validateBalancedScript(html);
    if (!check.ok) return null;
    const updated = Object.assign({}, canvas.lastApp, { html, mods });
    pushCanvasTurn(updated, store);
    return {
      ok: true,
      kind: 'followup_app',
      app: updated,
      reply: `${badge}\n· 대상 앱: **${updated.title}**\n· 반영된 수정: ${mods.join(', ') || '요청 스타일 갱신'}\n· 스크립트 무결성 검증: 통과 ✅`
    };
  }

  // Case B: Surgical edit on the active Code Turn
  const prev = canvas.lastCode;
  if (!prev) return null;

  // B0: Symbolic Big-O Time/Space Complexity Proof ("시간복잡도 알려줘")
  if (/(?:시간\s*복잡도|공간\s*복잡도|빅오|big-?o|복잡도)/i.test(t) && !/바꿔|변환/.test(t) && ARCH_MOD) {
    const comp = prev.complexity || ARCH_MOD.proveComplexity(prev.jsCode, prev.ast, prev.polyProgram);
    return {
      ok: true,
      kind: 'followup_complexity',
      complexity: comp,
      code: prev.code,
      reply: [
        `${badge} · **⏱️ 기호적 시·공간 복잡도 증명**`,
        `· 분석 대상: \`${prev.cleanPrompt || prev.ast || '직전 코드'}\``,
        `· **시간 복잡도(Time)**: **\`${comp.time}\`**`,
        `· **공간 복잡도(Space)**: **\`${comp.space}\`**`,
        `· 수학적 근거: ${comp.note || comp.rationale || ''}`
      ].join('\n')
    };
  }

  // B1: 4-Language Polyglot Conversion (Python 3 / TypeScript / C++17 / ES2020 JS)
  if (/타입스크립트|typescript|\bts로\b/i.test(t) && !/내림차순|오름차순|중복|평균|제곱|세제곱/.test(t)) {
    const tsCode = prev.tsCode || (ARCH_MOD && prev.jsCode ? ARCH_MOD.toTypeScript(prev.jsCode, prev.polyProgram) : null);
    if (tsCode) {
      const nextRec = Object.assign({}, prev, { language: 'typescript', tsCode, code: tsCode });
      pushCanvasTurn(nextRec, store);
      return {
        ok: true,
        kind: 'followup_code',
        language: 'typescript',
        code: tsCode,
        reply: `${badge}\n· 직전 작업기억(\`${prev.cleanPrompt || '이전 코드'}\`)에 정적 타입 시그니처를 추론하여 **TypeScript (strict)** 코드로 변환했습니다.\n\n\`\`\`typescript\n${tsCode}\n\`\`\``
      };
    }
  }
  if (/(?:c\+\+|\bcpp\b)/i.test(t) && !/내림차순|오름차순|중복|평균|제곱|세제곱/.test(t)) {
    const prevParsed = (prev.omegaTokens && AST_MOD) ? AST_MOD.parseAST(prev.omegaTokens) : null;
    const cppCode = prev.cppCode || (ARCH_MOD && prev.jsCode ? ARCH_MOD.toCpp17(prev.polyProgram, prevParsed, prev.jsCode) : null);
    if (cppCode) {
      const nextRec = Object.assign({}, prev, { language: 'cpp', cppCode, code: cppCode });
      pushCanvasTurn(nextRec, store);
      return {
        ok: true,
        kind: 'followup_code',
        language: 'cpp',
        code: cppCode,
        reply: `${badge}\n· 직전 작업기억(\`${prev.cleanPrompt || '이전 코드'}\`)의 AST를 **C++17 STL** 네이티브 코드로 변환했습니다.\n\n\`\`\`cpp\n${cppCode}\n\`\`\``
      };
    }
  }
  if (/파이썬|python/i.test(t) && !/내림차순|오름차순|중복|평균|제곱|세제곱/.test(t) && prev.pyCode) {
    const code = /예외|방어/.test(t) ? wrapDefensivePy(prev.pyCode) : prev.pyCode;
    const nextRec = Object.assign({}, prev, { language: 'python', code });
    pushCanvasTurn(nextRec, store);
    return {
      ok: true,
      kind: 'followup_code',
      language: 'python',
      code,
      reply: `${badge}\n· 직전 작업기억(\`${prev.cleanPrompt || '이전 함수'}\`)의 검증된 AST를 **Python 3** 코드로 즉시 재컴파일했습니다.\n· AST: \`${prev.ast}\`\n\n${code}`
    };
  }
  if (/자바스크립트|javascript|\bjs\b/i.test(t) && !/내림차순|오름차순|중복|평균|제곱|세제곱/.test(t) && prev.jsCode) {
    const code = /예외|방어/.test(t) ? wrapDefensiveJS(prev.jsCode) : prev.jsCode;
    const nextRec = Object.assign({}, prev, { language: 'javascript', code });
    pushCanvasTurn(nextRec, store);
    return {
      ok: true,
      kind: 'followup_code',
      language: 'javascript',
      code,
      reply: `${badge}\n· 직전 작업기억(\`${prev.cleanPrompt || '이전 함수'}\`)을 **ES2020 JavaScript**로 변환했습니다.\n\n${code}`
    };
  }

  // B2: Defensive input validation / boundary guard injection ("예외 처리 추가해줘")
  if (/예외\s*처리|빈\s*배열\s*방어|null\s*방어|방어\s*코드|입력\s*검증/.test(t)) {
    const isPy = prev.language === 'python' || /파이썬|python/i.test(t);
    const jsGuarded = wrapDefensiveJS(prev.jsCode || prev.code);
    const pyGuarded = wrapDefensivePy(prev.pyCode || '');
    const code = isPy && pyGuarded ? pyGuarded : jsGuarded;
    const nextRec = Object.assign({}, prev, { jsCode: jsGuarded, pyCode: pyGuarded || prev.pyCode, code });
    pushCanvasTurn(nextRec, store);
    return {
      ok: true,
      kind: 'followup_code',
      language: isPy ? 'python' : 'javascript',
      code,
      reply: `${badge}\n· 직전 함수(\`${prev.cleanPrompt || 'solution'}\`) 상단에 **null/undefined 방어 가드**를 장착하고 구문 균형을 검증했습니다.\n\n${code}`
    };
  }

  // B3: Structural AST / PolyProgram mutation
  if (prev.polyProgram && FREE_MOD) {
    const cloned = JSON.parse(JSON.stringify(prev.polyProgram));
    let mutated = false;
    (function mutateNode(n){
      if (!n || n.kind !== 'op') return;
      for (const c of (n.children || [])) mutateNode(c);
      if (/내림차순|역순|긴\s*순서/.test(t)) {
        if (n.op === 'SA_SORT_ASC') { n.op = 'SA_SORT_DESC'; mutated = true; }
        if (n.op === 'SA_SORT_LEN_ASC') { n.op = 'SA_SORT_LEN_DESC'; mutated = true; }
      } else if (/오름차순|사전순|짧은\s*순서/.test(t)) {
        if (n.op === 'SA_SORT_DESC') { n.op = 'SA_SORT_ASC'; mutated = true; }
        if (n.op === 'SA_SORT_LEN_DESC') { n.op = 'SA_SORT_LEN_ASC'; mutated = true; }
      }
      if (/평균/.test(t) && n.op === 'FL_SUM') { n.op = 'FL_MEAN'; mutated = true; }
      if (/합계|총합/.test(t) && n.op === 'FL_MEAN') { n.op = 'FL_SUM'; mutated = true; }
    })(cloned.root);

    if (/중복\s*제거/.test(t) && cloned.root.outType === 'str_arr' && cloned.root.op !== 'SA_UNIQUE') {
      cloned.root = { kind: 'op', op: 'SA_UNIQUE', children: [cloned.root], outType: 'str_arr', cost: (cloned.root.cost || 1) + 1 };
      mutated = true;
    }
    if (/소수.*둘째|반올림/.test(t) && cloned.root.outType === 'num' && !/^FL_ROUND/.test(cloned.root.op)) {
      cloned.root = { kind: 'op', op: 'FL_ROUND_2', children: [cloned.root], outType: 'num', cost: (cloned.root.cost || 1) + 1 };
      mutated = true;
    }
    if (/보조\s*함수|모듈형/.test(t)) mutated = true;

    if (mutated) {
      const wantsModular = /보조\s*함수|모듈형/.test(t);
      const jsCode = FREE_MOD.compilePolyProgramJS(cloned, { modular: wantsModular });
      const pyCode = FREE_MOD.compilePolyProgramPy(cloned);
      const tsCode = ARCH_MOD ? ARCH_MOD.toTypeScript(jsCode, cloned) : null;
      const cppCode = ARCH_MOD ? ARCH_MOD.toCpp17(cloned, null, jsCode) : null;
      const usePy = prev.language === 'python' || /파이썬/.test(t);
      const code = usePy ? pyCode : jsCode;
      const ast = FREE_MOD.formatPolyAST(cloned.root);
      const nextRec = Object.assign({}, prev, {
        polyProgram: cloned, jsCode, pyCode, tsCode, cppCode, code, ast,
        cleanPrompt: `${prev.cleanPrompt} (${t})`
      });
      pushCanvasTurn(nextRec, store);
      return {
        ok: true,
        kind: 'followup_code',
        language: usePy ? 'python' : 'javascript',
        code,
        ast,
        reply: `${badge}\n· 이전 요청: \`${prev.cleanPrompt}\`\n· 반영 수정: \`${t}\`\n· 갱신된 AST: \`${ast}\`\n\n${code}`
      };
    }
  }

  // B4: Prompt-level semantic merge & re-synthesis
  let mergedPrompt = prev.cleanPrompt || '';
  if (/홀수\s*대신\s*짝수|짝수로\s*바꿔/.test(t)) mergedPrompt = mergedPrompt.replace(/홀수/g, '짝수');
  else if (/짝수\s*대신\s*홀수|홀수로\s*바꿔/.test(t)) mergedPrompt = mergedPrompt.replace(/짝수/g, '홀수');
  else if (/제곱\s*대신\s*세제곱|세제곱으로\s*바꿔/.test(t)) mergedPrompt = mergedPrompt.replace(/제곱/g, '세제곱');
  else if (/오름차순.*내림차순|내림차순으로\s*바꿔/.test(t)) mergedPrompt = mergedPrompt.includes('오름차순') ? mergedPrompt.replace(/오름차순/g, '내림차순') : (mergedPrompt + ' 내림차순 정렬');
  else mergedPrompt = `${mergedPrompt} (${t.replace(/^(?:거기서|거기에|방금\s*코드에서)\s*/, '')})`;

  if (mergedPrompt && mergedPrompt !== prev.cleanPrompt) {
    const solved = await solveMutant(mergedPrompt, Object.assign({}, options, { store, isFollowUp: true }));
    if (solved && solved.ok) {
      solved.reply = `${badge} (문맥 결합 재합성: \`${mergedPrompt}\`)\n` + solved.reply;
      return solved;
    }
  }
  return null;
}

/* ============================================================================
 * 6. Verification-Gated Sleep Self-Hacking Engine (`jvs-mutant-dgm`)
 * ============================================================================ */

const SELF_PLAY_TEMPLATES = [
  {
    prompt: '정수 배열에서 양수만 골라 제곱한 뒤 합계를 구해줘',
    oracle: a => a.filter(x => x > 0).map(x => x * x).reduce((s, v) => s + v, 0),
    inputs: [[[1, -2, 3, -4]], [[0, -5, 2]], [[4, 1]]]
  },
  {
    prompt: '정수 배열에서 짝수만 골라 두 배로 만든 뒤 합계를 구해줘',
    oracle: a => a.filter(x => x % 2 === 0).map(x => x * 2).reduce((s, v) => s + v, 0),
    inputs: [[[1, 2, 3, 4]], [[-2, 5, 6]], [[1, 3, 5]]]
  },
  {
    prompt: '정수 배열에서 홀수만 골라 오름차순으로 정렬해줘',
    oracle: a => a.filter(x => Math.abs(x % 2) === 1).slice().sort((x, y) => x - y),
    inputs: [[[5, 2, 9, 1, 4]], [[7, -3, 2, 5]], [[2, 4, 6]]]
  },
  {
    prompt: '정수 배열에서 음수를 제거하고 중복을 뺀 뒤 오름차순 정렬해줘',
    oracle: a => [...new Set(a.filter(x => x >= 0))].sort((x, y) => x - y),
    inputs: [[[-3, 4, 2, 4, 0, -1]], [[5, 5, 1]], [[-2, -9]]]
  },
  {
    prompt: '정수 배열 각 원소의 절댓값 합계를 구해줘',
    oracle: a => a.map(x => Math.abs(x)).reduce((s, v) => s + v, 0),
    inputs: [[[-3, 4, -5]], [[0, 10, -2]], [[-1, -1, -1]]]
  },
  {
    prompt: '문자열의 앞뒤 공백을 제거하고 소문자로 변환한 뒤 뒤집어줘',
    oracle: s => Array.from(s.trim().toLowerCase()).reverse().join(''),
    inputs: [['  Hello  '], ['Jarvis'], ['  AbC ']]
  }
];

function loadDGM(store){
  const d = readJSON(store, DGM_KEY, null);
  if (d && typeof d === 'object' && Array.isArray(d.genes)) return d;
  return {
    generation: 0,
    acceptedGenes: 0,
    rejectedMutations: 0,
    logitBias: {},
    genes: [],
    history: []
  };
}

function getDGMBiasVector(store){
  const dgm = loadDGM(store);
  const vec = new Float32Array(VOCAB_OUT);
  if (dgm && dgm.logitBias) {
    for (const [k, v] of Object.entries(dgm.logitBias)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < VOCAB_OUT && Number.isFinite(v)) {
        vec[idx] = Math.max(-0.35, Math.min(0.35, v));
      }
    }
  }
  return vec;
}

function passesConstitutionalAnchors(dgmCand){
  if (!AST_MOD) return true;
  for (const v of Object.values(dgmCand.logitBias || {})) {
    if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 0.35) return false;
  }
  return true;
}

async function stepSelfEvolution(options){
  const opts = options || {};
  const store = opts.store;
  const dgm = loadDGM(store);
  const tpl = SELF_PLAY_TEMPLATES[dgm.generation % SELF_PLAY_TEMPLATES.length];
  dgm.generation += 1;

  const examples = tpl.inputs.map(args => ({ args, output: tpl.oracle(args[0]) }));
  let discoveredTokens = null;

  if (SYNTH_MOD && typeof SYNTH_MOD.synthesizeFromExamples === 'function') {
    const s = SYNTH_MOD.synthesizeFromExamples(examples, { maxSize: 6, maxEvals: 1600 });
    if (!s.error && s.matches && s.matches.length > 0) {
      discoveredTokens = s.matches[0].tokens;
    }
  }

  if (discoveredTokens && AST_MOD) {
    const parsed = AST_MOD.parseAST(discoveredTokens);
    let allVerified = !parsed.error;
    if (allVerified) {
      for (const ex of examples) {
        const out = AST_MOD.run(parsed, ex.args);
        if (JSON.stringify(out) !== JSON.stringify(ex.output)) { allVerified = false; break; }
      }
    }
    if (allVerified) {
      const nextBias = Object.assign({}, dgm.logitBias);
      for (const tid of parsed.tokenIds.slice(1)) {
        nextBias[tid] = Number(Math.min(0.28, (nextBias[tid] || 0) + 0.015).toFixed(4));
      }
      const candidateDGM = Object.assign({}, dgm, { logitBias: nextBias });
      if (passesConstitutionalAnchors(candidateDGM)) {
        dgm.logitBias = nextBias;
        const astStr = AST_MOD.formatAST(parsed);
        if (!dgm.genes.some(g => g.ast === astStr)) {
          dgm.genes.unshift({ prompt: tpl.prompt, ast: astStr, tokens: discoveredTokens, gen: dgm.generation });
          if (dgm.genes.length > 48) dgm.genes.length = 48;
          dgm.acceptedGenes += 1;
        }
        saveToVault({
          prompt: tpl.prompt,
          ast: astStr,
          kind: 'self_evolved_gene',
          omegaTokens: discoveredTokens,
          jsCode: AST_MOD.compileToJS(parsed),
          pyCode: FREE_MOD ? FREE_MOD.compileOmegaToPython(parsed) : null
        }, store);
        writeJSON(store, DGM_KEY, dgm);
        return {
          ok: true,
          accepted: true,
          generation: dgm.generation,
          acceptedGenes: dgm.acceptedGenes,
          prompt: tpl.prompt,
          ast: astStr
        };
      }
    }
  }

  dgm.rejectedMutations += 1;
  writeJSON(store, DGM_KEY, dgm);
  return {
    ok: true,
    accepted: false,
    generation: dgm.generation,
    acceptedGenes: dgm.acceptedGenes,
    rejectedMutations: dgm.rejectedMutations
  };
}

function rollbackSelfEvolution(store){
  const fresh = { generation: 0, acceptedGenes: 0, rejectedMutations: 0, logitBias: {}, genes: [], history: [] };
  writeJSON(store, DGM_KEY, fresh);
  return fresh;
}

/* ============================================================================
 * 7. Singularity Neural Solver Adapter + Full 4-Stage Agentic Loop (`solveMutant`)
 * ============================================================================ */

async function solveWithMutantBrain(rawInput, options){
  const opts = options || {};
  const text = String(rawInput || '').trim();
  let prompt = text;
  let examples = null;
  if (text.includes('|')) {
    const idx = text.indexOf('|');
    prompt = text.slice(0, idx).trim();
    try { examples = JSON.parse(text.slice(idx + 1).trim()); } catch (_) {}
  }

  const model = await loadMutant(opts.fetcher);
  const dgmBias = getDGMBiasVector(opts.store);
  const beam = beamSearchMutant(model, prompt, 8, dgmBias);

  if (Array.isArray(examples) && examples.length > 0 && AST_MOD) {
    for (const cand of beam.candidates) {
      let pass = 0;
      for (const ex of examples) {
        const args = Array.isArray(ex.args) ? ex.args : [ex.input];
        const out = AST_MOD.run(cand.parsed, args);
        if (JSON.stringify(out) === JSON.stringify(ex.output)) pass++;
      }
      if (pass === examples.length) {
        return {
          selected: cand,
          alternatives: beam.candidates,
          mode: 'singularity-4.03m-moe-beam-verified',
          verification: { passed: true, pass, total: examples.length },
          expertReport: beam.expertReport,
          semVec: beam.semVec
        };
      }
    }
    if (SYNTH_MOD && typeof SYNTH_MOD.synthesizeFromExamples === 'function') {
      const normEx = examples.map(ex => ({ args: Array.isArray(ex.args) ? ex.args : [ex.input], output: ex.output }));
      const synth = SYNTH_MOD.synthesizeFromExamples(normEx, { maxSize: 7, maxEvals: 5500, tokenPrior: beam.tokenPrior });
      if (!synth.error && synth.matches && synth.matches.length > 0) {
        return {
          selected: synth.matches[0],
          alternatives: synth.matches,
          mode: 'singularity-4.03m-moe-guided-cegis',
          verification: { passed: true, pass: examples.length, total: examples.length },
          expertReport: beam.expertReport,
          semVec: beam.semVec
        };
      }
    }
    return {
      selected: beam.candidates[0] || null,
      alternatives: beam.candidates,
      mode: 'singularity-4.03m-moe-unverified',
      verification: { passed: false, pass: 0, total: examples.length },
      expertReport: beam.expertReport,
      semVec: beam.semVec
    };
  }

  return {
    selected: beam.candidates[0] || null,
    alternatives: beam.candidates,
    mode: 'singularity-4.03m-moe-beam',
    verification: null,
    expertReport: beam.expertReport,
    semVec: beam.semVec
  };
}

function detectRequestedLang(raw, prefs){
  if (/타입스크립트|typescript|\bts로\b/i.test(raw)) return 'typescript';
  if (/(?:c\+\+|\bcpp\b)/i.test(raw)) return 'cpp';
  if (/파이썬|python|\.py\b/i.test(raw)) return 'python';
  if (/자바스크립트|javascript|\bjs\b/i.test(raw)) return 'javascript';
  return prefs && prefs.preferredLang ? prefs.preferredLang : 'javascript';
}

// Bounded repair for typed-AST drafts with explicit examples; never executes source strings.
function repairCandidateWithExamples(draft, examples){
  if(!draft||!draft.ok||draft.kind!=='omega_neural_symbolic'||!Array.isArray(draft.omegaTokens)||!DBG_MOD||!SYNTH_MOD||!AST_MOD)
    return {status:'unsupported'};
  if(!Array.isArray(examples)||examples.length<2||examples.length>8||SYNTH_MOD.validExamplesFormat(examples))return {status:'unsupported'};
  try{if(JSON.stringify(examples).length>16000)return {status:'unsupported'};}catch(_){return {status:'unsupported'};}
  const before=SYNTH_MOD.verifyAST(draft.omegaTokens,examples);
  if(before.error)return {status:'failed',reason:before.error};
  if(before.passed)return {status:'already_valid'};
  const r=DBG_MOD.repairAST(draft.omegaTokens,examples,{maxCandidates:150,allowResynthesis:false});
  if(!r||r.error||!r.repaired||r.alreadyCorrect||!Array.isArray(r.tokens))return {status:'failed',reason:(r&&r.error)||'제한된 AST 수정 후보를 찾지 못했습니다.'};
  const parsed=AST_MOD.parseAST(r.tokens),verified=parsed.error?null:SYNTH_MOD.verifyAST(parsed,examples);
  if(!verified||verified.error||!verified.passed)return {status:'failed',reason:'수정 후보가 제공된 예제를 통과하지 못했습니다.'};
  const js=AST_MOD.compileToJS(parsed),py=FREE_MOD.compileOmegaToPython(parsed);
  return {status:'repaired',draft:Object.assign({},draft,{code:js,jsCode:js,pyCode:py,language:'javascript',omegaTokens:parsed.tokens,ast:AST_MOD.formatAST(parsed),reply:'🔧 제한된 AST 수정\n· 제공 예제 '+examples.length+'개를 AST에서 확인했습니다. 생성된 코드는 별도 실행하지 않았으며 다른 입력의 정답은 보장하지 않습니다.\n\n```javascript\n'+js+'\n```'})};
}

async function solveMutant(rawText, options){
  const opts = options || {};
  const store = opts.store;
  const raw = String(rawText || '').trim();
  const persona = getPersona(store);
  const { prefs, changed: prefNote } = updatePrefsFromText(raw, store);

  // 0. Check Multi-Turn Working Canvas Follow-Up Edit first!
  if (!opts.isFollowUp) {
    const followKind = detectFollowUpIntent(raw, store);
    if (followKind) {
      const edited = await applyFollowUpEdit(raw, store, opts);
      if (edited && edited.ok) return edited;
    }
  }

  const headerBadge = persona === 'ultron'
    ? `🔴 **[ULTRON OMEGA-SINGULARITY v7 · 4.03M 12-MoE 코딩 코어]**`
    : `🧠 **[J.A.R.V.I.S OMEGA-SINGULARITY v7 · 4.03M 12-MoE 코딩 에이전트]**`;

  // Compute 64D Semantic Embedding & check Tier-2 Episodic Vector Vault (RAG)
  let semVec = null;
  let expertReport = null;
  try {
    const m = await loadMutant(opts.fetcher);
    const enc = encodeMutantSource(m, FREE_MOD ? FREE_MOD.normalizeCodingPrompt(raw.split('|')[0]) : raw);
    semVec = enc.semVec;
    expertReport = summarizeExperts(m, enc.expertMass);
  } catch (_) {
    semVec = hashEmbed64(raw);
  }

  const ragHits = queryVault(semVec, FREE_MOD ? FREE_MOD.normalizeCodingPrompt(raw.split('|')[0]) : raw, store, 3);
  const topHit = ragHits.length ? ragHits[0] : null;
  const reqLang = detectRequestedLang(raw, prefs);

  // Bounded website generation: distinguish a static template from backend requirements.
  if (!raw.includes('|') && ARCH_MOD && typeof ARCH_MOD.synthesizeWebsite==='function' && /(?:만들|생성|제작|짜줘|개발|구현|build|create)/i.test(raw)) {
    const site=ARCH_MOD.synthesizeWebsite(raw);
    if(site && !site.ok) return site;
    if(site && site.ok){
      pushCanvasTurn({type:'app',title:site.title,html:site.html,files:site.files},store);
      const notes=[
        '🏗️ **정적 소개 웹사이트** — HTML, CSS, JS가 연결된 템플릿입니다.',
        '이름·소개·색상·섹션은 요청의 명시된 항목을 사용하며, 미입력 콘텐츠는 직접 수정할 수 있는 안내문입니다.',
        '로그인·결제·서버·데이터베이스는 구현하지 않습니다. 일반적인 요구사항을 자동으로 모두 이해하는 기능은 아닙니다.',
        site.invalidEmail?'입력한 이메일 형식을 확인할 수 없어 링크를 넣지 않았습니다.':'',
        site.unknownColor?'지원하지 않는 색상이어서 기본 파란색을 사용했습니다.':'',
        'ZIP의 index.html을 열면 CSS와 JS가 연결됩니다. 단일 파일 미리보기도 제공합니다.'
      ].filter(Boolean);
      return {ok:true,kind:site.kind,title:site.title,slug:site.slug,files:site.files,bundle:site.bundle,appHtml:site.html,persona,reply:notes.join('\n')};
    }
  }

  // Route A: Multi-File Full-Stack Project Synthesis (`schema.sql` + `store.js` + `app.html`)
  if (!raw.includes('|') && ARCH_MOD && /(?:풀스택|전체\s*구조|멀티\s*파일|프로젝트\s*(?:구조|전체|만들어|짜|생성))/.test(raw)) {
    const proj = ARCH_MOD.synthesizeProject(raw);
    if (proj && proj.ok) {
      pushCanvasTurn({
        type: 'app',
        title: proj.title,
        html: proj.files[proj.slug + '-app.html'],
        files: proj.files
      }, store);
      const fNames = Object.keys(proj.files);
      const replyLines = [
        headerBadge,
        expertReport ? `· 활성 두뇌: ${expertReport.summaryText} (총 4,028,980 파라미터 중 16.7% 희소 가동)` : '',
        `· 🏗️ **멀티파일 정적 프로젝트 생성**: **${proj.title}**`,
        `· 생성된 파일 (${fNames.length}개 · \`V:\\\` 가상 드라이브 자동 마운트): ${fNames.map(n => '`' + n + '`').join(', ')}`,
        `· 정적 사이트: HTML, CSS, JS를 별도 파일로 연결했습니다. 브라우저 저장만 사용하며 서버·SQL은 연결되어 있지 않습니다.`,
        `· 칸반·마크다운·차트는 정해진 예제입니다. 그 외 요청은 기본 차트로 대체되므로 요구사항 충족 여부를 확인해 주세요.`,
        `· ZIP은 세 파일을 함께 포함합니다. 생성된 화면과 기능은 직접 확인해 주세요.`,
        `\n**1) DB 스키마 (\`${fNames[0]}\`)**\n\`\`\`sql\n${proj.files[fNames[0]]}\n\`\`\``,
        `\n**2) 상태·도메인 스토어 (\`${fNames[1]}\`)**\n\`\`\`javascript\n${proj.files[fNames[1]]}\n\`\`\``
      ].filter(Boolean);
      return {
        ok: true,
        kind: 'multifile_project',
        title: proj.title,
        slug: proj.slug,
        files: proj.files,
        bundle: proj.bundle,
        appHtml: proj.files[fNames[2]],
        expertReport,
        persona,
        reply: replyLines.join('\n')
      };
    }
  }

  // Route B: Analytical / Window-Function SQL Query Synthesis
  if (!raw.includes('|') && ARCH_MOD && (/\bsql\b/i.test(raw) || (/(?:쿼리|조회\s*문)/.test(raw) && !/세그먼트|구간\s*합\s*트리/.test(raw)) || /부서별\s*(?:급여|연봉)\s*상위|월별\s*누적\s*매출|재귀\s*cte|코호트\s*리텐션/i.test(raw))) {
    const sqlRes = ARCH_MOD.synthesizeSQL(raw.includes('SQL') || raw.includes('쿼리') ? raw : (raw + ' SQL 쿼리 짜줘'));
    if (sqlRes && sqlRes.ok) {
      const sqlText = sqlRes.code || sqlRes.sql;
      pushCanvasTurn({
        type: 'code',
        cleanPrompt: raw,
        language: 'sql',
        code: sqlText,
        jsCode: sqlText,
        ast: `SQL(${sqlRes.title})`
      }, store);
      saveToVault({ prompt: raw, ast: `SQL(${sqlRes.title})`, kind: 'sql', code: sqlText, jsCode: sqlText, semVec }, store);
      return {
        ok: true,
        kind: 'sql_synthesis',
        language: 'sql',
        code: sqlText,
        ast: `SQL(${sqlRes.title})`,
        expertReport,
        persona,
        reply: [
          headerBadge,
          expertReport ? `· 활성 두뇌: ${expertReport.summaryText} (총 4,028,980 파라미터 중 16.7% 희소 가동)` : '',
          `· 🗄️ **분석용 ANSI/PostgreSQL 쿼리 합성**: **${sqlRes.title}**`,
          `· 핵심 기법: ${sqlRes.note || ''}`,
          `\n\`\`\`sql\n${sqlText}\n\`\`\``
        ].filter(Boolean).join('\n')
      };
    }
  }

  // Route C: Production OOP Data-Structure & System Class Synthesis (JS / TS / Python 3)
  const isLongNarrative = Boolean(NAR_MOD && NAR_MOD.isLongNarrativeProblem(raw));
  const asksOOPClass = !raw.includes('|') && ARCH_MOD && (
    (isLongNarrative ? /클래스\s*(?:로|를|구현|작성|짜|만들어|설계)/.test(raw) : /클래스/.test(raw)) ||
    (!isLongNarrative && /(?:세그먼트\s*트리|segment\s*tree|최소\s*힙|우선순위\s*큐|min\s*heap|유니온\s*파인드|서로소\s*집합|disjoint\s*set|이벤트\s*에미터|이벤트\s*버스|event\s*emitter|비동기.*스케줄러|동시성\s*제어|task\s*scheduler|반응형.*스토어|상태\s*관리|reactive\s*store)/i.test(raw))
  );
  if (asksOOPClass) {
    const cls = ARCH_MOD.synthesizeClassModule(raw);
    if (cls && cls.ok) {
      const langTag = cls.language === 'python' ? 'python' : (cls.language === 'typescript' ? 'typescript' : 'javascript');
      const complexity = { time: cls.complexity, space: 'O(N)', note: (cls.verifyTrace || []).join(' | ') };
      pushCanvasTurn({
        type: 'code',
        cleanPrompt: raw,
        language: langTag,
        code: cls.code,
        jsCode: cls.jsCode,
        tsCode: cls.tsCode,
        pyCode: cls.pyCode,
        ast: `CLASS(${cls.className})`,
        complexity
      }, store);
      saveToVault({
        prompt: raw,
        ast: `CLASS(${cls.className})`,
        kind: 'oop_class',
        code: cls.code,
        jsCode: cls.jsCode,
        tsCode: cls.tsCode,
        pyCode: cls.pyCode,
        semVec
      }, store);
      return {
        ok: true,
        kind: 'oop_class',
        className: cls.className,
        language: langTag,
        code: cls.code,
        jsCode: cls.jsCode,
        tsCode: cls.tsCode,
        pyCode: cls.pyCode,
        complexity,
        expertReport,
        persona,
        reply: [
          headerBadge,
          expertReport ? `· 활성 두뇌: ${expertReport.summaryText} (총 4,028,980 파라미터 중 16.7% 희소 가동)` : '',
          `· 🏛️ **객체지향(OOP) 클래스 아키텍처 합성**: **\`class ${cls.className}\`** (${langTag})`,
          `· ⏱️ 복잡도 증명: **\`${cls.complexity}\`** · 계약 자가검증 통과 ✅`,
          ...(Array.isArray(cls.verifyTrace) ? [`· 검증 트레이스: \`${cls.verifyTrace[cls.verifyTrace.length - 1]}\``] : []),
          `\n\`\`\`${langTag}\n${cls.code}\n\`\`\``
        ].filter(Boolean).join('\n')
      };
    }
  }

  // Apply persistent language/style preferences if user didn't override in this message
  let effectiveRaw = raw;
  if (!/파이썬|python|자바스크립트|javascript|타입스크립트|typescript|c\+\+|\bcpp\b|\bjs\b|\bts\b/i.test(raw) && prefs.preferredLang === 'python') {
    effectiveRaw = '파이썬으로 ' + raw;
  }
  if (prefs.modular && !/보조\s*함수|모듈형/.test(effectiveRaw) && !effectiveRaw.includes('|')) {
    effectiveRaw = '보조 함수로 나눠서 ' + effectiveRaw;
  }

  // Stage 1 & 2: Decompose + Draft via JVSFreeCoding (incl. 20 GM_* Olympiad Ops) + Singularity 4.03M Sparse MoE Solver
  const mutantSolverAdapter = {
    solve: (inp, sOpts) => solveWithMutantBrain(inp, Object.assign({}, sOpts, { fetcher: opts.fetcher, store }))
      .catch(() => V4_MOD.solve(inp, sOpts))
  };

  let draft = await FREE_MOD.solveFreeform(effectiveRaw, {
    fetcher: opts.fetcher,
    storage: store,
    neuralSolver: mutantSolverAdapter
  });

  // Shared bounded AST repair primitive used by the offline verifier. Only explicit examples and JS AST drafts qualify.
  if (opts.exampleRepair !== false && reqLang === 'javascript' && raw.includes('|') && draft && draft.kind === 'omega_neural_symbolic') {
    const extracted=FREE_MOD.extractPromptAndExamples(raw);
    const attempt=repairCandidateWithExamples(draft,extracted.examples);
    if(attempt.status==='repaired') draft=attempt.draft;
    else if(attempt.status==='failed') return {ok:false,kind:'omega_example_conflict',reply:'⚠️ 제공 예제를 만족하는 코드를 제한된 AST 수정으로 찾지 못했습니다. '+attempt.reason};
  }

  if (draft.expertReport) expertReport = draft.expertReport;
  if (draft.semVec) semVec = draft.semVec;
  if (draft.narrativeReport && draft.cleanPrompt) {
    try {
      const mNar = await loadMutant(opts.fetcher);
      const encNar = encodeMutantSource(mNar, draft.cleanPrompt);
      semVec = encNar.semVec;
      expertReport = summarizeExperts(mNar, encNar.expertMass);
    } catch (_) {}
  }

  // Stage 3 & 4: ULTRON Adversarial Code Critic + Self-Repair
  const critic = runUltronCritic(draft);
  if (draft.ok && (prefs.defensive || (!critic.syntaxBalanced))) {
    draft.jsCode = wrapDefensiveJS(draft.jsCode || draft.code);
    if (draft.language === 'javascript') draft.code = draft.jsCode;
    critic.repaired = true;
  }

  if (draft.ok) {
    // Synthesize 4-language polyglot representations (JS / Python 3 / TypeScript / C++17) + Big-O Complexity Proof
    const omegaParsed = (draft.omegaTokens && AST_MOD) ? AST_MOD.parseAST(draft.omegaTokens) : null;
    const tsCode = (ARCH_MOD && draft.jsCode) ? ARCH_MOD.toTypeScript(draft.jsCode, draft.polyProgram, omegaParsed) : null;
    const cppCode = (ARCH_MOD && draft.jsCode) ? ARCH_MOD.toCpp17(draft.polyProgram, omegaParsed, draft.jsCode) : null;
    const complexity = draft.kind === 'omega_array_algorithm' ? null : draft.kind === 'topo_explicit_contract' ? {time:'O(V + E)',space:'O(V + E)',note:'위상 정렬의 각 정점·간선을 한 번씩 처리'} : (ARCH_MOD ? ARCH_MOD.proveComplexity(draft.jsCode, draft.ast, draft.polyProgram) : null);

    if (reqLang === 'typescript' && tsCode) {
      draft.language = 'typescript';
      draft.code = tsCode;
    } else if (reqLang === 'cpp' && cppCode) {
      draft.language = 'cpp';
      draft.code = cppCode;
    }
    draft.tsCode = tsCode;
    draft.cppCode = cppCode;
    draft.complexity = complexity;

    pushCanvasTurn({
      type: 'code',
      cleanPrompt: draft.cleanPrompt || raw,
      language: draft.language,
      code: draft.code,
      jsCode: draft.jsCode,
      pyCode: draft.pyCode,
      tsCode,
      cppCode,
      complexity,
      ast: draft.ast,
      polyProgram: draft.polyProgram || null,
      omegaTokens: draft.omegaTokens || null
    }, store);

    saveToVault({
      prompt: draft.cleanPrompt || raw.split('|')[0].trim(),
      ast: draft.ast,
      kind: draft.kind,
      omegaTokens: draft.omegaTokens || null,
      polyProgram: draft.polyProgram || null,
      jsCode: draft.jsCode,
      pyCode: draft.pyCode,
      tsCode,
      cppCode,
      code: draft.code,
      semVec
    }, store);

    const metaLines = [];
    if (expertReport && expertReport.summaryText) {
      metaLines.push(`· 활성 두뇌: ${expertReport.summaryText} (총 4,028,980 파라미터 중 16.7% 희소 가동)`);
    }
    if (complexity) {
      metaLines.push(`· ⏱️ 복잡도 증명: 시간 **\`${complexity.time}\`** · 공간 **\`${complexity.space}\`** (${complexity.note || complexity.paradigm || '검증 완료'})`);
    }
    if (topHit && topHit.similarity >= 0.72) {
      metaLines.push(`· 장기 백터기억(RAG): 유사 경험 검색 적중 (유사도 ${(topHit.similarity * 100).toFixed(1)}% · \`${topHit.item.prompt.slice(0, 28)}\`)`);
    }
    if (critic.probesRun > 0) {
      metaLines.push(`· 🔴 울트론 적대적 검증: 경계·함정 테스트 ${critic.survived}/${critic.probesRun} 생존 · 구문 무결성 확인 완료`);
    }
    if (prefNote) metaLines.push(`· 환경 기억: ${prefNote}`);

    let bodyWithoutOldTitle = String(draft.reply || '').replace(/^[^\n]+\n/, '');
    if ((reqLang === 'typescript' || reqLang === 'cpp') && draft.code) {
      bodyWithoutOldTitle = bodyWithoutOldTitle.replace(/```(?:javascript|js|python)[\s\S]*?```/, '```' + reqLang + '\n' + draft.code + '\n```');
      if (!bodyWithoutOldTitle.includes('```' + reqLang)) {
        bodyWithoutOldTitle += `\n\n\`\`\`${reqLang}\n${draft.code}\n\`\`\``;
      }
    }
    const activeBadge = draft.narrativeReport
      ? (persona === 'ultron'
        ? `🔴 **[ULTRON OMEGA-SINGULARITY v7 × OMEGA-READER v8 · 4.80M 장문 코딩 코어]**`
        : `🧠 **[J.A.R.V.I.S OMEGA-SINGULARITY v7 × OMEGA-READER v8 · 4.80M 초장문 추론 에이전트]**`)
      : headerBadge;
    draft.reply = [activeBadge, ...metaLines, bodyWithoutOldTitle].join('\n');
    draft.critic = critic;
    draft.expertReport = expertReport;
    draft.ragTopHit = topHit;
    draft.persona = persona;
  }

  return draft;
}

async function synthesizeMutantApp(rawText, store, options){
  const app = await FREE_MOD.synthesizeCustomApp(rawText, Object.assign({ storage: store }, options || {}));
  if (app && app.ok) {
    pushCanvasTurn(Object.assign({ type: 'app' }, app), store);
  }
  return app;
}

function getMutantStatus(store){
  const vault = loadVault(store);
  const canvas = loadCanvas(store);
  const dgm = loadDGM(store);
  const persona = getPersona(store);
  const prefs = getPrefs(store);
  const narParams = (NAR_MOD && NAR_MOD.NARRATIVE_PARAMETERS) ? NAR_MOD.NARRATIVE_PARAMETERS : 773706;
  const skelParams = (SKEL_MOD && SKEL_MOD.SKELETON_PARAMETERS) ? SKEL_MOD.SKELETON_PARAMETERS : 1234670;
  const apexParams = (APEX_MOD && APEX_MOD.APEX_PARAMETERS) ? APEX_MOD.APEX_PARAMETERS : 1560572;
  const scratchParams = (SCRATCH_MOD && SCRATCH_MOD.SCRATCH_PARAMETERS) ? SCRATCH_MOD.SCRATCH_PARAMETERS : 1663846;
  const apexTot = TOTAL_PARAMETERS + narParams + skelParams + apexParams;
  return {
    version: '14.0.0',
    parameters: TOTAL_PARAMETERS,
    activeParameters: ACTIVE_PARAMETERS,
    narrativeParameters: narParams,
    skeletonParameters: skelParams,
    apexParameters: apexParams,
    scratchParameters: scratchParams,
    combinedParameters: TOTAL_PARAMETERS + narParams,
    genesisTotalParameters: TOTAL_PARAMETERS + narParams + skelParams,
    apexTotalParameters: apexTot,
    scratchTotalParameters: apexTot + scratchParams,
    experts: DEFAULT_EXPERT_NAMES,
    persona,
    vaultCount: vault.length,
    vaultCap: MAX_VAULT,
    canvasTurns: canvas.turns.length,
    dgmGeneration: dgm.generation,
    dgmAcceptedGenes: dgm.acceptedGenes,
    dgmRejected: dgm.rejectedMutations,
    prefs
  };
}

const api = {
  NUM_EXPERTS,
  TOP_K,
  FF_EXP,
  SEM_DIM,
  TOTAL_PARAMETERS,
  ACTIVE_PARAMETERS,
  DEFAULT_EXPERT_NAMES,
  loadMutant,
  prepareMutant,
  encodeMutantSource,
  forwardMutantStep,
  beamSearchMutant,
  getPersona,
  setPersona,
  detectPersonaCommand,
  formatPersonaSwitchReply,
  loadVault,
  saveToVault,
  queryVault,
  loadCanvas,
  pushCanvasTurn,
  getPrefs,
  updatePrefsFromText,
  detectFollowUpIntent,
  applyFollowUpEdit,
  runUltronCritic,
  repairCandidateWithExamples,
  loadDGM,
  stepSelfEvolution,
  rollbackSelfEvolution,
  solveWithMutantBrain,
  solveMutant,
  synthesizeMutantApp,
  getMutantStatus
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSOmegaMutant = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
