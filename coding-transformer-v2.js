/* J.A.R.V.I.S Omega Coding Transformer v4 (backward-compatible v2/v3 API) —
 * Seq2Seq Subword+Token Bidirectional Encoder (2L) + Multi-Head Cross-Attention Scoped AST Decoder (3L) + Value Head
 * + Teacher-Forced Neural-Symbolic Joint Reranker + DreamCoder Concept Library + Safe Real-JS Reverse Debugger + Loop/Fold CEGIS.
 * 100% locally trained from random init; zero external API; never executes raw JS.
 */
(function(root){
'use strict';

const AST_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./neuro-symbolic-ast')
  : root.JVSNeuroSymbolicAST;
const SYNTH_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-synthesizer')
  : root.JVSCodingSynthesizer;
const DBG_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-debugger')
  : root.JVSCodingDebugger;
const LIB_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-library-learner')
  : root.JVSLibraryLearner;

const D = 96;
const H = 4;
const HD = 24;
const F = 192;
const ENC_L = 2;
const L = 3;
const Q = 384;
const SUB_B = 512;
const WORD_V = 1536;
const SRC_CTX = 28;
const CTX = 26;
const VAL_H = 48;
const VOCAB_OUT = AST_MOD.VOCAB_OUT;   // 183 (0..181 tokens + 182 EOS)
const EMBED_N = AST_MOD.BOS_ID + 1;    // 184 (+ 183 BOS)
const EOS = AST_MOD.EOS_ID;
const BOS = AST_MOD.BOS_ID;

function buildShapes(){
  const s = {
    'src_word_emb.weight': [WORD_V, D],
    'src_sub_emb.weight': [SUB_B, D],
    'src_global.weight': [D, Q],
    'src_global.bias': [D],
    'src_pos.weight': [SRC_CTX, D],
    'enc_final.weight': [D],
    'enc_final.bias': [D],
    'embedding.weight': [EMBED_N, D],
    'position.weight': [CTX, D]
  };
  for (let l = 0; l < ENC_L; l++) {
    const p = `enc_blocks.${l}.`;
    s[p + 'ln1.weight'] = [D];
    s[p + 'ln1.bias'] = [D];
    s[p + 'qkv.weight'] = [3 * D, D];
    s[p + 'qkv.bias'] = [3 * D];
    s[p + 'proj.weight'] = [D, D];
    s[p + 'proj.bias'] = [D];
    s[p + 'ln2.weight'] = [D];
    s[p + 'ln2.bias'] = [D];
    s[p + 'fc1.weight'] = [F, D];
    s[p + 'fc1.bias'] = [F];
    s[p + 'fc2.weight'] = [D, F];
    s[p + 'fc2.bias'] = [D];
  }
  for (let l = 0; l < L; l++) {
    const p = `blocks.${l}.`;
    s[p + 'ln1.weight'] = [D];
    s[p + 'ln1.bias'] = [D];
    s[p + 'qkv.weight'] = [3 * D, D];
    s[p + 'qkv.bias'] = [3 * D];
    s[p + 'proj.weight'] = [D, D];
    s[p + 'proj.bias'] = [D];
    s[p + 'lnc.weight'] = [D];
    s[p + 'lnc.bias'] = [D];
    s[p + 'cq.weight'] = [D, D];
    s[p + 'cq.bias'] = [D];
    s[p + 'ckv.weight'] = [2 * D, D];
    s[p + 'ckv.bias'] = [2 * D];
    s[p + 'cproj.weight'] = [D, D];
    s[p + 'cproj.bias'] = [D];
    s[p + 'ln2.weight'] = [D];
    s[p + 'ln2.bias'] = [D];
    s[p + 'fc1.weight'] = [F, D];
    s[p + 'fc1.bias'] = [F];
    s[p + 'fc2.weight'] = [D, F];
    s[p + 'fc2.bias'] = [D];
  }
  s['final.weight'] = [D];
  s['final.bias'] = [D];
  s['out.weight'] = [VOCAB_OUT, D];
  s['out.bias'] = [VOCAB_OUT];
  s['val_fc1.weight'] = [VAL_H, D];
  s['val_fc1.bias'] = [VAL_H];
  s['val_fc2.weight'] = [1, VAL_H];
  s['val_fc2.bias'] = [1];
  return s;
}

const SHAPES = buildShapes();
const JOSA_CHARS = new Set(Array.from('은는이가을를의에로와과도만'));

const B64_ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LUT = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPH.length; i++) B64_LUT[B64_ALPH.charCodeAt(i)] = i;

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

function validTensorEntry(w, shape){
  if (!w || !Array.isArray(w.shape) || w.shape.length !== shape.length) return false;
  if (!shape.every((n, i) => w.shape[i] === n)) return false;
  const total = shape.reduce((a, b) => a * b, 1);
  if (Array.isArray(w.data)) {
    return w.data.length === total && w.data.every(Number.isFinite);
  }
  if (typeof w.q === 'string' && Array.isArray(w.s) && shape.length === 2) {
    if (w.s.length !== shape[0] || !w.s.every(Number.isFinite)) return false;
    const bytes = base64ToUint8(w.q);
    return Boolean(bytes && bytes.length === total);
  }
  return false;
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

let cached = null, pending = null;

function validate(data){
  if (!data || data.schema !== 4 || !Array.isArray(data.tokens) || data.tokens.length !== AST_MOD.TOKENS.length) {
    return false;
  }
  if (!data.metadata || !data.weights || !data.word_vocab || typeof data.word_vocab !== 'object') {
    return false;
  }
  for (let i = 0; i < data.tokens.length; i++) {
    if (data.tokens[i] !== AST_MOD.TOKENS[i].name) return false;
  }
  const m = data.metadata;
  if (m.ctx !== CTX || m.src_ctx !== SRC_CTX || m.dimension !== D || m.heads !== H ||
      m.enc_layers !== ENC_L || m.layers !== L || m.ff !== F || m.features !== Q ||
      m.sub_buckets !== SUB_B || m.word_vocab_size !== WORD_V) {
    return false;
  }
  return Object.entries(SHAPES).every(([k, shape]) => validTensorEntry(data.weights[k], shape));
}

function prepare(data){
  if (!validate(data)) throw new Error('오메가 트랜스포머 v4 가중치 형식이 올바르지 않습니다.');
  const w = Object.create(null);
  for (const k of Object.keys(SHAPES)) {
    w[k] = decodeTensorEntry(data.weights[k]);
  }
  return { meta:data.metadata, tokens:data.tokens, wordVocab:data.word_vocab, w };
}

async function load(fetcher){
  if (cached) return cached;
  if (pending) return pending;
  const f = fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) throw new Error('오메가 모델 가중치 파일을 불러오지 못했습니다.');
  pending = (async () => {
    const r = await f('./coding-transformer-v2-weights.json');
    if (!r.ok) throw new Error('오메가 모델 가중치 파일을 불러오지 못했습니다.');
    return prepare(await r.json());
  })();
  try {
    cached = await pending;
    return cached;
  } finally {
    pending = null;
  }
}

function fnv1aCodePoints(cps){
  let h = 2166136261;
  for (let i = 0; i < cps.length; i++) {
    h = Math.imul((h ^ cps[i]) >>> 0, 16777619) >>> 0;
  }
  return h >>> 0;
}

function isWordChar(cp){
  return (cp >= 48 && cp <= 57) || (cp >= 97 && cp <= 122) || (cp >= 0xAC00 && cp <= 0xD7A3);
}

/* Global bag-of-ngrams feature vector (1,2,3-char Hangul/ASCII morphemes + word/stem/bigrams) */
function features(prompt){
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
      for (let k = 0; k < width; k++) {
        h = Math.imul((h ^ nonWs[i + k]) >>> 0, 16777619) >>> 0;
      }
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

/* Ordered Subword + Morpheme-Stem Tokenizer for Bidirectional Sequence Encoder */
function tokenizeSource(prompt, wordVocab){
  const norm = String(prompt || '').toLowerCase().trim().replace(/\s+/g, ' ');
  const raw = norm.match(/[가-힣a-z0-9_]+|[+\-*/%<>=]+/g) || ['_empty_'];
  const maxWords = SRC_CTX - 1; // Reserve pos 0 for [CLS] global summary
  const sliced = raw.slice(0, maxWords);
  const tokens = [];
  for (const w of sliced) {
    let stem = w;
    while (stem.length >= 2 && JOSA_CHARS.has(stem[stem.length - 1])) {
      stem = stem.slice(0, -1);
    }
    const wordId = Object.hasOwn(wordVocab, w) ? wordVocab[w]
      : (Object.hasOwn(wordVocab, stem) ? wordVocab[stem] : 0);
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
  for (let i = 0; i < D; i++) {
    const d = x[i] - mean;
    v += d * d;
  }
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

/* Run 2-Layer Bidirectional Encoder ONCE per prompt and precompute Cross-Attention K/V for all 3 Decoder layers */
function encodeSource(model, prompt){
  const w = model.w;
  const gFeat = features(prompt);
  const clsVec = linear(gFeat, w['src_global.weight'], w['src_global.bias'], D, Q);
  const srcTokens = tokenizeSource(prompt, model.wordVocab);
  const S = 1 + srcTokens.length;

  let seq = new Array(S);
  // Position 0: [CLS] global summary + src_pos[0]
  const x0 = new Float64Array(D);
  for (let i = 0; i < D; i++) x0[i] = clsVec[i] + w['src_pos.weight'][i];
  seq[0] = x0;

  // Positions 1..S-1: Word Embedding + Normalized Subword N-gram Embedding + Positional Embedding
  for (let s = 1; s < S; s++) {
    const tok = srcTokens[s - 1];
    const xs = new Float64Array(D);
    const wOff = tok.wordId * D;
    const pOff = s * D;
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

  // Bidirectional Pre-LN Transformer Encoder Layers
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
        for (let j = 0; j < S; j++) {
          scores[j] = Math.exp(scores[j] - hi);
          sumExp += scores[j];
        }
        for (let i = 0; i < HD; i++) {
          let acc = 0;
          for (let j = 0; j < S; j++) acc += (scores[j] / sumExp) * vArr[j][off + i];
          mix[off + i] = acc;
        }
      }
      const attnOut = linear(mix, w[p + 'proj.weight'], w[p + 'proj.bias'], D, D);
      for (let i = 0; i < D; i++) seq[s][i] += attnOut[i];

      const u2 = layerNorm(seq[s], w[p + 'ln2.weight'], w[p + 'ln2.bias']);
      const hid = linear(u2, w[p + 'fc1.weight'], w[p + 'fc1.bias'], F, D);
      geluInPlace(hid);
      const ffOut = linear(hid, w[p + 'fc2.weight'], w[p + 'fc2.bias'], D, F);
      for (let i = 0; i < D; i++) seq[s][i] += ffOut[i];
    }
  }

  for (let s = 0; s < S; s++) {
    seq[s] = layerNorm(seq[s], w['enc_final.weight'], w['enc_final.bias']);
  }

  // Precompute Cross-Attention Keys & Values per decoder layer
  const crossKV = new Array(L);
  for (let l = 0; l < L; l++) {
    const p = `blocks.${l}.`;
    const keys = new Array(S), vals = new Array(S);
    for (let s = 0; s < S; s++) {
      const kv = linear(seq[s], w[p + 'ckv.weight'], w[p + 'ckv.bias'], 2 * D, D);
      keys[s] = kv.slice(0, D);
      vals[s] = kv.slice(D, 2 * D);
    }
    crossKV[l] = { keys, vals, len:S };
  }
  return { encSeq:seq, crossKV };
}

/* Single KV-Cached Decoder Step with Causal Self-Attention + Multi-Head Cross-Attention + Policy & Value Heads */
function forwardStep(model, encCtx, kvCache, tokenId, pos){
  const w = model.w;
  const x = new Float64Array(D);
  const eOff = tokenId * D;
  const pOff = pos * D;
  const clsVec = encCtx.encSeq[0];
  for (let i = 0; i < D; i++) {
    x[i] = w['embedding.weight'][eOff + i] + w['position.weight'][pOff + i] + clsVec[i];
  }

  const nextKV = new Array(L);
  for (let l = 0; l < L; l++) {
    const p = `blocks.${l}.`;
    // 1. Causal Self-Attention
    const ln1 = layerNorm(x, w[p + 'ln1.weight'], w[p + 'ln1.bias']);
    const qkv = linear(ln1, w[p + 'qkv.weight'], w[p + 'qkv.bias'], 3 * D, D);
    const kVec = qkv.slice(D, 2 * D);
    const vVec = qkv.slice(2 * D, 3 * D);
    const keys = kvCache[l].keys.concat([kVec]);
    const vals = kvCache[l].vals.concat([vVec]);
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
      for (let t = 0; t < scores.length; t++) {
        scores[t] = Math.exp(scores[t] - hi);
        sumExp += scores[t];
      }
      for (let i = 0; i < HD; i++) {
        let acc = 0;
        for (let t = 0; t < scores.length; t++) acc += (scores[t] / sumExp) * vals[t][off + i];
        mix[off + i] = acc;
      }
    }
    const attnOut = linear(mix, w[p + 'proj.weight'], w[p + 'proj.bias'], D, D);
    for (let i = 0; i < D; i++) x[i] += attnOut[i];

    // 2. Multi-Head Cross-Attention over Encoder Sequence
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
      for (let s = 0; s < S; s++) {
        scores[s] = Math.exp(scores[s] - hi);
        sumExp += scores[s];
      }
      for (let i = 0; i < HD; i++) {
        let acc = 0;
        for (let s = 0; s < S; s++) acc += (scores[s] / sumExp) * ckv.vals[s][off + i];
        cmix[off + i] = acc;
      }
    }
    const crossOut = linear(cmix, w[p + 'cproj.weight'], w[p + 'cproj.bias'], D, D);
    for (let i = 0; i < D; i++) x[i] += crossOut[i];

    // 3. Feed-Forward Network
    const ln2 = layerNorm(x, w[p + 'ln2.weight'], w[p + 'ln2.bias']);
    const hid = linear(ln2, w[p + 'fc1.weight'], w[p + 'fc1.bias'], F, D);
    geluInPlace(hid);
    const ffOut = linear(hid, w[p + 'fc2.weight'], w[p + 'fc2.bias'], D, F);
    for (let i = 0; i < D; i++) x[i] += ffOut[i];
  }

  const fin = layerNorm(x, w['final.weight'], w['final.bias']);
  const logits = linear(fin, w['out.weight'], w['out.bias'], VOCAB_OUT, D);
  const vHid = linear(fin, w['val_fc1.weight'], w['val_fc1.bias'], VAL_H, D);
  geluInPlace(vHid);
  const vLogit = linear(vHid, w['val_fc2.weight'], w['val_fc2.bias'], 1, VAL_H)[0];
  const value = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, vLogit))));
  return { logits, value, kvCache:nextKV };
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

/* Teacher-Forced Neural-Symbolic Joint Scorer:
 * Evaluates exact grammar-masked log P_neural(AST | prompt) + terminal Value Head + MDL Occam prior */
function scoreAST(model, encCtxOrPrompt, tokensOrIds, mdlCost){
  const parsed = tokensOrIds && tokensOrIds.sig ? tokensOrIds : AST_MOD.parseAST(tokensOrIds);
  if (parsed.error) return null;
  const seqIds = parsed.tokenIds.concat([EOS]);
  if (seqIds.length > CTX) return null;
  const encCtx = (encCtxOrPrompt && encCtxOrPrompt.crossKV)
    ? encCtxOrPrompt
    : encodeSource(model, String(encCtxOrPrompt || ''));
  let kvCache = Array.from({ length: L }, () => ({ keys:[], vals:[] }));
  let state = AST_MOD.initDecodeState();
  let prevTok = BOS;
  let logProb = 0;
  let lastVal = 0.5;
  for (let pos = 0; pos < seqIds.length; pos++) {
    const targetId = seqIds[pos];
    const validIds = AST_MOD.validNextTokenIds(state, CTX);
    if (!validIds.includes(targetId)) return null;
    const step = forwardStep(model, encCtx, kvCache, prevTok, pos);
    const logProbs = logSoftmaxValid(step.logits, validIds);
    logProb += logProbs.get(targetId);
    lastVal = step.value;
    kvCache = step.kvCache;
    state = AST_MOD.advanceDecodeState(state, targetId);
    prevTok = targetId;
  }
  const lenNorm = logProb / Math.pow(Math.max(1, parsed.tokenIds.length), 0.55);
  const valTerm = 0.25 * Math.log(Math.max(0.05, lastVal));
  const mdl = Number.isFinite(mdlCost) ? mdlCost : parsed.tokenIds.length;
  const jointScore = lenNorm + valTerm - 0.10 * mdl;
  return {
    logProb: Number(logProb.toFixed(4)),
    value: Number(lastVal.toFixed(4)),
    jointScore: Number(jointScore.toFixed(4))
  };
}

/* Grammar-Constrained + Value-Guided Scoped Beam Search */
function beamSearch(model, prompt, beamWidth){
  const text = String(prompt || '').trim();
  if (!text || Array.from(text).length > 200) {
    throw new Error('코딩 요청은 1~200자로 입력해 주세요.');
  }
  const K = Math.max(1, Math.min(16, beamWidth || 8));
  const encCtx = encodeSource(model, text);
  const emptyKV = Array.from({ length: L }, () => ({ keys:[], vals:[] }));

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
      if (b.done) {
        nextBeams.push(b);
        continue;
      }
      const validIds = AST_MOD.validNextTokenIds(b.state, CTX);
      if (!validIds.length) continue;
      const step = forwardStep(model, encCtx, b.kvCache, b.lastToken, pos);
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
      const valBonusA = a.done ? 0.06 * Math.log(Math.max(0.05, a.value)) : 0;
      const valBonusB = b.done ? 0.06 * Math.log(Math.max(0.05, b.value)) : 0;
      const normA = (a.logProb / Math.pow(Math.max(1, a.tokenIds.length), 0.45)) + valBonusA;
      const normB = (b.logProb / Math.pow(Math.max(1, b.tokenIds.length), 0.45)) + valBonusB;
      return normB - normA;
    });
    const uniq = [];
    const seen = new Set();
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
    const combinedScore = 0.78 * policyScore + 0.22 * b.value;
    candidates.push({
      tokens: parsed.tokens,
      tokenIds: parsed.tokenIds,
      logProb: Number(b.logProb.toFixed(4)),
      value: Number(b.value.toFixed(4)),
      score: Number(combinedScore.toFixed(4)),
      ast: AST_MOD.formatAST(parsed),
      js: AST_MOD.compileToJS(parsed),
      parsed
    });
  }
  return { candidates, tokenPrior, encCtx };
}

function generate(model, prompt){
  const res = beamSearch(model, prompt, 1);
  return res.candidates.length ? res.candidates[0] : null;
}

/* Rerank multiple specification-verified CEGIS/Debugger ASTs using Joint Neural-Symbolic Likelihood + Value + MDL */
function rerankVerifiedCandidates(model, encCtx, matches){
  if (!Array.isArray(matches) || matches.length <= 1) return matches;
  const pool = matches.slice(0, 14).map((cand, origIdx) => {
    const parsed = cand.parsed || AST_MOD.parseAST(cand.tokens);
    const sc = parsed && !parsed.error ? scoreAST(model, encCtx, parsed, cand.cost) : null;
    return {
      cand: parsed && !cand.parsed ? Object.assign({}, cand, { parsed }) : cand,
      origIdx,
      jointScore: sc ? sc.jointScore : (-50 - (cand.cost || cand.tokens.length)),
      neuralLogProb: sc ? sc.logProb : null,
      neuralValue: sc ? sc.value : null
    };
  });
  pool.sort((a, b) => (b.jointScore - a.jointScore) || (a.origIdx - b.origIdx));
  return pool.map(item => Object.assign({}, item.cand, {
    jointScore: item.jointScore,
    neuralLogProb: item.neuralLogProb,
    neuralValue: item.neuralValue,
    rerankedFrom: item.origIdx + 1
  }));
}

/* Full Neuro-Symbolic Solve Pipeline:
 * Memory -> Value-Guided Cross-Attention Beam@8 -> Execution Verification -> Autonomous AST Debugger -> Meet-in-the-Middle/STUN CEGIS */
async function solve(raw, options){
  const opts = options || {};
  const parts = String(raw || '').split('|');
  if (parts.length > 2) {
    return { error:'요청과 예제는 | 기호 하나로만 구분해 주세요.' };
  }
  const prompt = parts[0].trim();
  if (!prompt || Array.from(prompt).length > 200) {
    return { error:'코딩 요청은 1~200자로 입력해 주세요.' };
  }
  let examples = null;
  if (parts.length === 2 && parts[1].trim()) {
    if (parts[1].length > 8000) return { error:'예제 JSON이 너무 깁니다 (최대 8000자).' };
    try {
      examples = JSON.parse(parts[1]);
    } catch (_) {
      return { error:'예제 JSON 형식을 확인해 주세요. 예: [{"args":[2,3],"output":5}]' };
    }
    const fmtErr = SYNTH_MOD.validExamplesFormat(examples);
    if (fmtErr) return { error:fmtErr };
  }

  // 1. Check local verified skill memory first
  if (opts.storage) {
    const memHit = SYNTH_MOD.findSkill(opts.storage, prompt);
    if (memHit) {
      if (!examples) {
        return {
          mode: 'memory',
          prompt,
          selected: memHit,
          trace: SYNTH_MOD.autoAudit(memHit.tokens),
          candidatesCount: 1
        };
      }
      const v = SYNTH_MOD.verifyAST(memHit.tokens, examples);
      if (!v.error && v.passed) {
        return {
          mode: 'memory_verified',
          prompt,
          selected: memHit,
          verification: v,
          candidatesCount: 1
        };
      }
    }
  }

  // 2. Seq2Seq Cross-Attention + Value-Guided Beam Search (K=8)
  const model = await load(opts.fetcher);
  const beam = beamSearch(model, prompt, opts.beamWidth || 8);
  if (!beam.candidates.length) {
    return { error:'문법 제약을 만족하는 AST 후보를 생성하지 못했습니다.' };
  }

  if (!examples) {
    const top = beam.candidates[0];
    return {
      mode: 'neural_beam',
      prompt,
      selected: top,
      alternatives: beam.candidates.slice(1, 3),
      trace: SYNTH_MOD.autoAudit(top.parsed),
      candidatesCount: beam.candidates.length
    };
  }

  // 3. Neuro-Symbolic Beam Reranking against user examples (Pass@K)
  const verifiedBeams = [];
  let top1Verification = null;
  for (let i = 0; i < beam.candidates.length; i++) {
    const cand = beam.candidates[i];
    const v = SYNTH_MOD.verifyAST(cand.parsed, examples);
    if (i === 0) top1Verification = v;
    if (!v.error && v.passed) {
      verifiedBeams.push({ rank:i + 1, cand, verification:v });
    }
  }

  if (verifiedBeams.length > 0) {
    if (verifiedBeams.length >= 2 && !/정렬|오름차순|내림차순|sort/i.test(prompt)) {
      verifiedBeams.sort((a, b) => {
        const aUnreqSort = a.cand.tokens.includes('ARR_SORT_ASC') || a.cand.tokens.includes('ARR_SORT_DESC');
        const bUnreqSort = b.cand.tokens.includes('ARR_SORT_ASC') || b.cand.tokens.includes('ARR_SORT_DESC');
        if (aUnreqSort !== bUnreqSort) return aUnreqSort ? 1 : -1;
        return a.rank - b.rank;
      });
    }
    const winner = verifiedBeams[0];
    let disambiguation = null;
    if (verifiedBeams.length >= 2 && verifiedBeams[0].cand.parsed.sig.name === verifiedBeams[1].cand.parsed.sig.name) {
      disambiguation = SYNTH_MOD.findDistinguishingInput(verifiedBeams[0].cand.parsed, verifiedBeams[1].cand.parsed);
    }
    if (opts.storage && examples.length >= 2) {
      SYNTH_MOD.saveSkill(opts.storage, prompt, winner.cand.tokens, examples.length);
    }
    return {
      mode: winner.rank === 1 ? 'beam_top1_verified' : 'beam_rerank_verified',
      beamRank: winner.rank,
      prompt,
      selected: winner.cand,
      verification: winner.verification,
      top1Verification,
      disambiguation,
      candidatesCount: beam.candidates.length
    };
  }

  // 4. Autonomous AST Fault-Localizing Debugger on Top Neural Candidates (pooled with Joint Neural-Symbolic Reranker)
  const debugPool = [];
  let debugEvals = 0;
  if (DBG_MOD && typeof DBG_MOD.repairAST === 'function') {
    for (let i = 0; i < Math.min(3, beam.candidates.length); i++) {
      const cand = beam.candidates[i];
      const rep = DBG_MOD.repairAST(cand.tokens, examples, { maxCandidates:450, allowResynthesis:false });
      if (rep && Number.isFinite(rep.evaluatedEdits)) debugEvals += rep.evaluatedEdits;
      if (rep && rep.repaired && !rep.error) {
        const v = SYNTH_MOD.verifyAST(rep.tokens, examples);
        if (!v.error && v.passed) {
          const parsedRep = AST_MOD.parseAST(rep.tokens);
          const sc = parsedRep && !parsedRep.error ? scoreAST(model, beam.encCtx, parsedRep, rep.tokens.length) : null;
          debugPool.push({
            origin: 'debugger_repaired',
            tokens: rep.tokens,
            ast: rep.afterAST,
            js: rep.js,
            parsed: parsedRep && !parsedRep.error ? parsedRep : null,
            cost: rep.tokens.length,
            patchDetail: rep.patchDetail,
            evaluatedEdits: rep.evaluatedEdits,
            preScore: sc ? sc.jointScore : -50
          });
        }
      }
    }
  }

  if (debugPool.length > 0 && debugPool[0].preScore >= -2.15) {
    const fastRep = debugPool[0];
    const v = SYNTH_MOD.verifyAST(fastRep.tokens, examples);
    if (opts.storage && examples.length >= 2) {
      SYNTH_MOD.saveSkill(opts.storage, prompt, fastRep.tokens, examples.length);
    }
    return {
      mode: 'debugger_repaired',
      prompt,
      selected: { tokens:fastRep.tokens, ast:fastRep.ast, js:fastRep.js },
      beamTop1: beam.candidates[0],
      patchDetail: fastRep.patchDetail,
      top1Verification,
      verification: v,
      synthEvaluated: fastRep.evaluatedEdits,
      candidatesCount: beam.candidates.length
    };
  }

  // 5. Meet-in-the-Middle + STUN Conditional + Loop/Fold + Concept Library CEGIS + Joint Neural-Symbolic Reranker
  const learnedConcepts = (Array.isArray(opts.concepts) && opts.concepts.length)
    ? opts.concepts
    : ((LIB_MOD && typeof LIB_MOD.readConcepts === 'function') ? LIB_MOD.readConcepts(opts.storage) : []);
  const synth = SYNTH_MOD.synthesizeFromExamples(examples, {
    maxSize: 5,
    maxEvals: 7500,
    maxMatches: 12,
    tokenPrior: beam.tokenPrior,
    concepts: learnedConcepts
  });

  const combinedMatches = [];
  const seenAstKeys = new Set();
  for (const item of debugPool.concat(!synth.error && Array.isArray(synth.matches) ? synth.matches : [])) {
    const k = item.tokens.join(' ');
    if (!seenAstKeys.has(k)) {
      seenAstKeys.add(k);
      combinedMatches.push(item);
    }
  }

  if (combinedMatches.length > 0) {
    const reranked = rerankVerifiedCandidates(model, beam.encCtx, combinedMatches);
    const repaired = reranked[0];
    let disambiguation = synth.disambiguation;
    if (reranked.length >= 2 && reranked[0].parsed && reranked[1].parsed) {
      disambiguation = SYNTH_MOD.findDistinguishingInput(reranked[0].parsed, reranked[1].parsed);
    }
    const v = SYNTH_MOD.verifyAST(repaired.tokens, examples);
    if (opts.storage && examples.length >= 2) {
      SYNTH_MOD.saveSkill(opts.storage, prompt, repaired.tokens, examples.length);
      if (LIB_MOD && typeof LIB_MOD.extractConcepts === 'function' && repaired.tokens.length >= 5) {
        const allSkills = SYNTH_MOD.loadSkillMemory(opts.storage);
        if (allSkills.length >= 2) {
          const discovered = LIB_MOD.extractConcepts(allSkills, { minSupport:2, minSavedTokens:1 });
          if (discovered.length) LIB_MOD.saveConcepts(opts.storage, discovered);
        }
      }
    }
    if (repaired.origin === 'debugger_repaired') {
      return {
        mode: 'debugger_repaired',
        prompt,
        selected: { tokens:repaired.tokens, ast:repaired.ast, js:repaired.js, jointScore:repaired.jointScore },
        beamTop1: beam.candidates[0],
        patchDetail: repaired.patchDetail,
        top1Verification,
        verification: v,
        synthEvaluated: (repaired.evaluatedEdits || 0) + (synth.evaluated || 0),
        candidatesCount: beam.candidates.length
      };
    }
    return {
      mode: 'cegis_synthesized',
      prompt,
      selected: repaired,
      beamTop1: beam.candidates[0],
      top1Verification,
      verification: v,
      synthEvaluated: (synth.evaluated || 0) + debugEvals,
      synthMatches: combinedMatches.length,
      disambiguation,
      candidatesCount: beam.candidates.length
    };
  }

  return {
    mode: 'unverified_fallback',
    prompt,
    selected: beam.candidates[0],
    verification: top1Verification,
    synthEvaluated: synth.evaluated || 0,
    candidatesCount: beam.candidates.length
  };
}

async function requestMessage(raw, options){
  try {
    const r = await solve(raw, options);
    if (r.error) return '❌ ' + r.error;
    const lines = [`🧬 자비스 오메가 신경망-기호 코딩 엔진 v4 (Scoped LET·FOLD + Joint Reranker + CEGIS)`];
    lines.push(`· 요청: ${r.prompt}`);

    if (r.mode === 'memory' || r.mode === 'memory_verified') {
      lines.push(`· 경로: 로컬 검증 기억 저장소 적중 (${r.selected.examplesCount}개 예제로 검증된 스킬)`);
    } else if (r.mode === 'neural_beam') {
      lines.push(`· 경로: Seq2Seq 교차어텐션 + 가치함수(Value=${r.selected.value}) 스코프 문법 제약 Beam Search (상위 ${r.candidatesCount}후보 중 1순위, 종합 점수 ${r.selected.score})`);
    } else if (r.mode === 'beam_top1_verified') {
      lines.push(`· 경로: 교차어텐션 트랜스포머 1순위 후보가 모든 예제(${r.verification.pass}/${r.verification.total}) 즉시 통과`);
    } else if (r.mode === 'beam_rerank_verified') {
      lines.push(`· 경로: 신경망 1순위 실패 → Beam ${r.beamRank}순위 후보가 예제(${r.verification.pass}/${r.verification.total}) 통과하여 자동 승격`);
    } else if (r.mode === 'debugger_repaired') {
      lines.push(`· 경로: 신경망 후보 결함 감지 → 자율 AST 디버거가 최소 패치(${r.patchDetail})로 예제(${r.verification.pass}/${r.verification.total}) 즉시 수리`);
    } else if (r.mode === 'cegis_synthesized') {
      const rerankNote = r.selected && r.selected.rerankedFrom && r.selected.rerankedFrom > 1
        ? ` + 신경망-기호 결합 재순위화(${r.selected.rerankedFrom}→1위)`
        : '';
      lines.push(`· 경로: 신경망 Beam 불일치 → 루프·지역변수·조건부 CEGIS 합성기(${r.synthEvaluated.toLocaleString()}개 AST 탐색)${rerankNote}가 예제(${r.verification.pass}/${r.verification.total}) 통과 프로그램 자동 합성`);
    } else {
      const vText = r.verification && !r.verification.error ? `${r.verification.pass}/${r.verification.total}` : '보류';
      lines.push(`· 경로: 예제 일치 후보 미발견 (1순위 일치율 ${vText}, CEGIS ${r.synthEvaluated.toLocaleString()}개 탐색 실패)`);
    }

    lines.push(`· 구조 AST: ${r.selected.ast}`);

    if (r.verification && !r.verification.error) {
      lines.push('· 예제 검증: ' + r.verification.results.map((x, i) => `${x.ok ? '✅' : '❌'}#${i + 1}(${JSON.stringify(x.got)})`).join(' '));
    } else if (r.trace && r.trace.length) {
      lines.push('· 자동 경계값 추적: ' + r.trace.slice(0, 3).map(t => `${JSON.stringify(t.args)}→${JSON.stringify(t.output)}`).join(', '));
    }

    if (r.disambiguation) {
      lines.push(`· ⚠️ 반례 퍼징 알림: 입력 ${JSON.stringify(r.disambiguation.args)}에서 다른 통과 후보와 결과가 갈립니다 (${JSON.stringify(r.disambiguation.outA)} vs ${JSON.stringify(r.disambiguation.outB)}). 구별 예제를 추가하면 더 정확해집니다.`);
    }

    lines.push('');
    lines.push(r.selected.js);
    lines.push('');
    lines.push('※ 100% 자체 학습 Seq2Seq 교차어텐션 트랜스포머 v4 + 지역변수(LET)·제한루프(FOLD/LOOP) AST 검증기 + 실전 JS 역파서·디버거 결과입니다. 임의 JS를 자동 실행하지 않으며, 유한한 예제 통과가 모든 미지의 입력에 대한 수학적 증명을 뜻하지는 않습니다.');
    return lines.join('\n');
  } catch (e) {
    return '❌ ' + (e && e.message || '오메가 코딩 모델 처리 중 오류가 발생했습니다.');
  }
}

async function report(fetcher){
  try {
    const m = (await load(fetcher)).meta;
    const sp = m.selfplay || {};
    const ob = m.omega_benchmark || {};
    const hb = m.hard_benchmark || {};
    const lb = m.loops_benchmark || {};
    const v1b = m.v1_benchmark || {};
    return [
      '🧬 자비스 오메가 코딩 초지능 연구 보고 (v4 · LET·FOLD 스코프 AST + 실전 JS 디버거 + 개념학습·자율 챌린저)',
      `· 아키텍처: 양방향 인코더 ${m.enc_layers}층 + 렉시컬 스코프 교차어텐션 디코더 ${m.layers}층 + 가치헤드 + 결합 재순위화기 (차원 ${m.dimension}, 헤드 ${m.heads}, FF ${m.ff}), 가중치 ${m.parameters.toLocaleString()}개 (Int8 양자화)`,
      `· 표현 방식: ${m.vocab_tokens}종 타입·스코프 안전 전위 AST 토큰 (${AST_MOD.SIGNATURES.length}개 시그니처, LET 지역변수·FOLD/LOOP/SCAN 상태누산 루프 포함) + 문법 제약 Beam Search (문법·타입·미선언 변수 오류 0%)`,
      `· 1단계 조합·루프 문법 지도학습: 기초 ${m.supervised_tasks}종 + 조합·루프 ${m.compositional_tasks}종 = 총 ${(m.supervised_tasks + m.compositional_tasks).toLocaleString()}종 AST 과업 (${m.supervised_prompts.toLocaleString()}개 한국어 요청, 벤치마크 신유형 AST와 0% 중복)`,
      `· 2단계 자율 챌린저 Self-Play + 개념(매크로) 발견: 지정 문제 ${sp.challenges || 0}종(${sp.discovered_tasks || 0}종 해결) + 자율 창작 챌린지 ${sp.autonomous_challenges || 0}종(${sp.autonomous_solved || 0}종 해결) · 추출 재사용 개념 ${sp.discovered_concepts || 0}종`,
      `· 동결 오메가 v1 벤치마크 (72문제):`,
      `  - 학습 유형 새 표현(32): Pass@1 ${ob.tier1_pass1}/${ob.tier1_total} · Beam@8 ${ob.tier1_pass8}/${ob.tier1_total} · +디버거·CEGIS ${ob.tier1_cegis}/${ob.tier1_total}`,
      `  - Self-Play 자율 발견(20): 학습 전 ${ob.tier2_pre_sp_pass1}/${ob.tier2_total} → 자기개선 후 Pass@1 ${ob.tier2_pass1}/${ob.tier2_total} · Beam@8 ${ob.tier2_pass8}/${ob.tier2_total} · +CEGIS ${ob.tier2_cegis}/${ob.tier2_total}`,
      `  - 완전 미학습 신유형 조합(20): Pass@1 ${ob.tier3_pass1}/${ob.tier3_total} · Beam@8 ${ob.tier3_pass8}/${ob.tier3_total} · +양방향·조건부 CEGIS ${ob.tier3_cegis}/${ob.tier3_total}`,
      `· 동결 고난도 알고리즘·조건문 벤치마크 (40문제): Pass@1 ${(hb.tier4a_pass1 || 0) + (hb.tier4b_pass1 || 0)}/40 · Beam@8 ${(hb.tier4a_pass8 || 0) + (hb.tier4b_pass8 || 0)}/40 · +CEGIS ${(hb.tier4a_cegis || 0) + (hb.tier4b_cegis || 0)}/40`,
      `· 신규 Stage-4 스코프 변수(LET)·상태 루프(FOLD/LOOP/SCAN)·경계방어 벤치마크 (30문제):`,
      `  - 학습 루프·LET 새 표현(15): Pass@1 ${lb.tier5a_pass1 || 0}/${lb.tier5a_total || 15} · Beam@8 ${lb.tier5a_pass8 || 0}/${lb.tier5a_total || 15} · +루프·결합재순위 CEGIS ${lb.tier5a_cegis || 0}/${lb.tier5a_total || 15}`,
      `  - 미학습 루프·점화식·배열/문자열 분기(15): Pass@1 ${lb.tier5b_pass1 || 0}/${lb.tier5b_total || 15} · Beam@8 ${lb.tier5b_pass8 || 0}/${lb.tier5b_total || 15} · +루프·결합재순위 CEGIS ${lb.tier5b_cegis || 0}/${lb.tier5b_total || 15}`,
      `· 기존 50문제 벤치마크(세대 비교): Gen1 MLP 15/50 → Gen2 v1 30/50 → 오메가 v4 Pass@1 ${v1b.pass1 || 0}/50, +CEGIS ${v1b.cegis || 0}/50`,
      '· 명령: “자비스 코딩 오메가 도움말”, “자비스 코딩 디버그 [실제 JS 함수 또는 AST] | [예제]”, “자비스 코딩 진화”, “자비스 코딩 개념”',
      '※ 외부 AI·클라우드 API 무의존 100% 자체 가중치·엔진입니다. 표현 가능한 연산은 정의된 타입 안전 AST 어휘 안으로 제한되며 범용 시스템 프로그래밍 전체를 대체하지는 않습니다.'
    ].join('\n');
  } catch (_) {
    return '❌ 오메가 트랜스포머 가중치 파일을 불러오지 못했습니다. 첫 실행 시 파일 로드가 필요하며 이후 오프라인 캐시에서 동작합니다.';
  }
}

function selfTestMessage(){
  const checks = [
    ['짝수 제곱 합 파이프라인', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARR_FILTER','PRED_EVEN','ARG0'], [[-3, 2, 4, 1]], 20],
    ['LET 지역변수 재사용 (s=sum(a); s*s+s)', ['SIG_ARR_TO_INT','LET_INT','ARR_SUM','ARG0','ADD','MUL','VAR0','VAR0','VAR0'], [[1, 2, 3]], 42],
    ['FOLD_ARR 호너 다항식 누산 (acc*x+elem)', ['SIG_ARR_INT_TO_INT','FOLD_ARR','ARG0','C_0','ADD','MUL','VAR0','ARG1','VAR1'], [[2, 3, 5], 10], 235],
    ['LOOP_RANGE 약수의 합 (1..n 조건 누산)', ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','IF_INT','EQ_INT','MOD','ARG0','VAR1','C_0','ADD','VAR0','VAR1','VAR0'], [12], 28],
    ['SCAN_ARR 누적 접두합 배열 생성', ['SIG_ARR_TO_ARR','SCAN_ARR','ARG0','C_0','ADD','VAR0','VAR1'], [[2, 5, -1, 4]], [2, 7, 6, 10]],
    ['STUN 조건부 IF_INT + 루프 CEGIS 합성', null, null, null],
    ['실전 JS 함수 역파싱 버그 수리 & 리팩토링', 'js_debug', null, null],
    ['DreamCoder 개념 압축 + 자율 챌린저 진화', 'concept_evo', null, null]
  ];
  let ok = 0;
  const lines = [];
  for (const [label, toks, args, expected] of checks) {
    if (Array.isArray(toks)) {
      const got = AST_MOD.run(toks, args);
      const pass = AST_MOD.deepEqual(got, expected);
      if (pass) ok++;
      lines.push(`${pass ? '✅' : '❌'} ${label}: ${JSON.stringify(got)}`);
    } else if (toks === 'js_debug' && DBG_MOD && typeof DBG_MOD.repairJS === 'function') {
      const r = DBG_MOD.repairJS(
        'function solution(arr, k) { let s = 0; for (const x of arr) { if (x < k) s += x; } return s; }',
        [{ args:[[1, 5, 8, 2], 4], output:13 }, { args:[[10, 3, 7], 5], output:17 }]
      );
      const pass = Boolean(r && r.repaired && AST_MOD.run(r.tokens, [[2, 6, 9, 4], 5]) === 15);
      if (pass) ok++;
      lines.push(`${pass ? '✅' : '❌'} ${label}: ${r && r.repaired ? r.patchDetail : '실패'}`);
    } else if (toks === 'concept_evo' && LIB_MOD) {
      const evo = LIB_MOD.runEvolutionCycle({ count:2, seed:20261128 });
      const pass = Boolean(evo && evo.solvedCount === 2);
      if (pass) ok++;
      lines.push(`${pass ? '✅' : '❌'} ${label}: 자율 과업 ${evo ? evo.solvedCount : 0}/${evo ? (evo.challengesCount || 2) : 2} 해결`);
    } else {
      const s = SYNTH_MOD.synthesizeFromExamples([
        { args:[6], output:3 },
        { args:[5], output:16 },
        { args:[10], output:5 },
        { args:[3], output:10 }
      ], { maxSize:4, maxEvals:4500 });
      const pass = s.matches.length > 0 && AST_MOD.run(s.matches[0].tokens, [7]) === 22;
      if (pass) ok++;
      lines.push(`${pass ? '✅' : '❌'} ${label}: ${s.matches[0] ? s.matches[0].ast : '실패'}`);
    }
  }
  return `🧪 자비스 오메가 v4 신경망-기호·루프·JS역파서·자율진화 자체 점검 ${ok}/${checks.length}\n` + lines.join('\n') +
    '\n※ 제한된 안전 스코프 AST 인터프리터, 루프·조건부 CEGIS 합성기, 무실행 JS 역파서·디버거, 개념 학습기의 오프라인 즉시 검증입니다.';
}

function help(){
  return [
    '🧬 자비스 오메가 코딩 엔진 v4 (LET·FOLD 스코프 AST + 실전 JS 디버거 + 개념학습·자율진화)',
    '· 자연어+검증 생성: 자비스 코딩 오메가 배열 다항식을 호너 법칙으로 계산해줘 | [{"args":[[2,3,5],10],"output":235},{"args":[[1,-2,1],3],"output":4}]',
    '· 자연어 단독 생성: 자비스 코딩 오메가 자연수 n의 모든 약수의 합을 구해줘',
    '· 순수 입출력 합성(루프·IF 지원): 자비스 코딩 오메가 합성 [{"args":[[],0],"output":0},{"args":[[3,8,2],0],"output":8},{"args":[[-5,-1],0],"output":-1}]',
    '· 실전 JS 함수 버그 수리: 자비스 코딩 디버그 function solution(arr) { return arr.filter(x => x % 2 !== 0).reduce((a,b)=>a+b, 0); } | [{"args":[[1,2,3,4]],"output":6}]',
    '· 실전 JS 정적 리팩토링: 자비스 코딩 디버그 function solution(n) { let s = 0; for (let i = 1; i <= n; i++) s += i; return s; }',
    '· 자율 챌린저 진화 & 개념 사전: 자비스 코딩 진화 · 자비스 코딩 개념',
    '· 연구·성능 보고서: 자비스 코딩 오메가 보고 · 시험: 자비스 코딩 오메가 시험',
    '※ 외부 API·eval 없이 100% 자체 가중치, 안전 역파서, 제한 스코프 AST 인터프리터로만 동작합니다.'
  ].join('\n');
}

const api = {
  SHAPES,
  D, H, HD, F, ENC_L, L, Q, SUB_B, WORD_V, SRC_CTX, CTX, VAL_H, VOCAB_OUT, EMBED_N, EOS, BOS,
  validate,
  prepare,
  load,
  features,
  tokenizeSource,
  encodeSource,
  forwardStep,
  scoreAST,
  rerankVerifiedCandidates,
  beamSearch,
  generate,
  solve,
  requestMessage,
  report,
  selfTestMessage,
  help
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSCodingTransformerV2 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
