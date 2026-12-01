/* J.A.R.V.I.S Omega-Scratch v14 — Multi-Clause Boolean (A and B and C / or / not) + Numeric + String Token & AST Generator
 * - Engine 1: OmegaScratchDecoderV14 (1,663,846 real learned parameters, 102-token atomic Python vocabulary)
 *   * Trained directly on 1-clause, 2-clause (`A and B`, `A or B`), AND 3-clause (`A and B and C`, `(A or B) and C`)
 *     multi-predicate compositional programs + String/Masking/Stack/Kadane algorithms.
 *   * 5 Pointer-Copy Constant Slots (<NUM_0..4>), 4 Modular Helpers (is_prime, digit_sum, is_palin, is_square),
 *     and Korean Morphological Connective Canonicalization (`and_op`, `or_op`, `not_pred`).
 * - Engine 1B: Recursive Arbitrary-N-Clause Boolean Predicate Parser, Neural Beam Auditor & AST Token Composer
 *   * Composes unbounded k-ary (`k = 2, 3, 4, 5+`) conjunctions, disjunctions, negations, and parenthesized precedence
 *     across Array, Index, Range, Divisor, Digit, String-Char, and Scalar-Boolean domains.
 * - Engine 2: Bitmask Set-Cover Compound I/O Synthesizer + String/Delimiter AST + Stateful Fold + DP Recurrence + STUN
 * - 100% Offline, Zero Cloud/API, Zero eval / Zero new Function.
 */
(function (root) {
  'use strict';

  const WEIGHTS_URL = './scratch-coder-weights.json';
  const SCRATCH_PARAMETERS = 1663846;
  const MAX_VM_STEPS = 12000;
  const JOSA_SET = new Set('은는이가을를의에로와과도만에서부터까지'.split(''));

  let _modelCache = null;
  let _loadingPromise = null;

  /* ---------------- Modular Helper Definitions ---------------- */
  const HELPER_PY = {
    is_prime: [
      'def is_prime(v):',
      '    if v < 2:',
      '        return False',
      '    d = 2',
      '    while d * d <= v:',
      '        if v % d == 0:',
      '            return False',
      '        d += 1',
      '    return True'
    ].join('\n'),
    digit_sum: [
      'def digit_sum(v):',
      '    s = 0',
      '    for ch in str(abs(v)):',
      '        s += int(ch)',
      '    return s'
    ].join('\n'),
    is_palin: [
      'def is_palin(v):',
      '    t = str(abs(v))',
      '    return t == t[::-1]'
    ].join('\n'),
    is_square: [
      'def is_square(v):',
      '    if v < 0:',
      '        return False',
      '    r = int(v ** 0.5)',
      '    return r * r == v'
    ].join('\n')
  };

  const HELPER_JS = {
    is_prime: [
      'function is_prime(v) {',
      '  if (v < 2) return false;',
      '  for (let d = 2; d * d <= v; d++) {',
      '    if (v % d === 0) return false;',
      '  }',
      '  return true;',
      '}'
    ].join('\n'),
    digit_sum: [
      'function digit_sum(v) {',
      '  let s = 0;',
      '  for (const ch of String(Math.abs(v))) s += parseInt(ch, 10);',
      '  return s;',
      '}'
    ].join('\n'),
    is_palin: [
      'function is_palin(v) {',
      '  const t = String(Math.abs(v));',
      "  return t === t.split('').reverse().join('');",
      '}'
    ].join('\n'),
    is_square: [
      'function is_square(v) {',
      '  if (v < 0) return false;',
      '  const r = Math.floor(Math.sqrt(v));',
      '  return r * r === v;',
      '}'
    ].join('\n')
  };

  function evalHelperBuiltin(fnName, v) {
    if (fnName === 'is_prime') {
      if (!Number.isInteger(v) || v < 2) return false;
      for (let d = 2; d * d <= v; d++) if (v % d === 0) return false;
      return true;
    }
    if (fnName === 'digit_sum') {
      let s = 0;
      const str = String(Math.abs(Math.trunc(v)));
      for (let i = 0; i < str.length; i++) s += str.charCodeAt(i) - 48;
      return s;
    }
    if (fnName === 'is_square') {
      if (!Number.isInteger(v) || v < 0) return false;
      const r = Math.floor(Math.sqrt(v));
      return r * r === v;
    }
    if (fnName === 'is_palin') {
      const str = String(Math.abs(Math.trunc(v)));
      let l = 0, r = str.length - 1;
      while (l < r) if (str[l++] !== str[r--]) return false;
      return true;
    }
    throw new Error('Unknown helper ' + fnName);
  }

  /* ---------------- Base64 & Int8 Per-Row Dequantization ---------------- */
  function decodeBase64Bytes(b64) {
    if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(b64, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function dequantEntry(entry) {
    if (Array.isArray(entry.data)) {
      return { shape: entry.shape, data: Float32Array.from(entry.data) };
    }
    const rows = entry.shape[0];
    const cols = entry.shape[1];
    const raw = decodeBase64Bytes(entry.q);
    const i8 = new Int8Array(raw.buffer, raw.byteOffset, rows * cols);
    const out = new Float32Array(rows * cols);
    const scales = entry.s;
    for (let r = 0; r < rows; r++) {
      const s = scales[r];
      const base = r * cols;
      for (let c = 0; c < cols; c++) out[base + c] = i8[base + c] * s;
    }
    return { shape: [rows, cols], data: out };
  }

  async function loadScratchModel(options) {
    if (_modelCache) return _modelCache;
    if (_loadingPromise) return _loadingPromise;
    _loadingPromise = (async () => {
      let json = null;
      const opts = options || {};
      if (opts.weightsJson) {
        json = opts.weightsJson;
      } else if (typeof opts.fetcher === 'function') {
        json = await opts.fetcher(WEIGHTS_URL);
        if (json && typeof json.json === 'function') json = await json.json();
      } else if (typeof require === 'function' && typeof window === 'undefined') {
        const fs = require('fs');
        const path = require('path');
        json = JSON.parse(fs.readFileSync(path.join(__dirname, 'scratch-coder-weights.json'), 'utf8'));
      } else if (typeof fetch === 'function') {
        const resp = await fetch(WEIGHTS_URL);
        json = await resp.json();
      }
      if (!json || !json.weights || !Array.isArray(json.vocab)) {
        throw new Error('Failed to load scratch-coder-weights.json');
      }
      const w = {};
      for (const k of Object.keys(json.weights)) w[k] = dequantEntry(json.weights[k]);
      const tok2id = Object.create(null);
      json.vocab.forEach((t, idx) => { tok2id[t] = idx; });
      _modelCache = { schema: json.schema, vocab: json.vocab, tok2id, meta: json.metadata || {}, w };
      return _modelCache;
    })();
    try {
      return await _loadingPromise;
    } catch (e) {
      _loadingPromise = null;
      throw e;
    }
  }

  /* ---------------- Pointer-Slot Extractor & Prompt Tokenizer (Exact Parity with Python v13 Trainer) ---------------- */
  function extractPromptNumSlots(rawText) {
    let masked = String(rawText || '');
    const shields = [
      [/1\s*부터\s*n/g, '__SH_1TON__'],
      [/1\s*이상\s*n/g, '__SH_1GEN__'],
      [/0\s*,\s*2\s*,\s*4\s*번째/g, '__SH_024__'],
      [/2\s*제곱/g, '__SH_POW2__'],
      [/3\s*제곱/g, '__SH_POW3__'],
      [/초기값\s*0/g, '__SH_INIT0__'],
      [/없으면\s*0/g, '__SH_NONE0__'],
      [/1\s*이\s*될\s*때까지/g, '__SH_UNTIL1__'],
      [/1\s*에\s*도달/g, '__SH_REACH1__'],
      [/10\s*미만이\s*될\s*때까지/g, '__SH_LT10__'],
      [/짝수\s*n\s*\/\/\s*2/g, '__SH_COL2__'],
      [/홀수\s*3\s*n\s*\+\s*1/g, '__SH_COL3__'],
      [/2\s*로\s*나누고\s*홀수면\s*3\s*배\s*후\s*1/g, '__SH_COL_KO__'],
      [/0\s*\/\s*1/g, '__SH_01KP__']
    ];
    for (const [pat, rep] of shields) masked = masked.replace(pat, rep);

    const slots = [];
    masked = masked.replace(/(-?\d+)\s*\*?\s*x\s*([+-])\s*(\d+)/g, (_, g1, op, g3) => {
      const aVal = parseInt(g1, 10);
      const bVal = parseInt(g3, 10);
      const idxA = slots.length;
      slots.push(aVal);
      const idxB = slots.length;
      slots.push(op === '+' ? bVal : -bVal);
      return ` numslot${idxA} axplus numslot${idxB} `;
    });

    masked = masked.replace(/(?<![a-zA-Z0-9_])-?\d+/g, (match, offset, fullStr) => {
      if (slots.length >= 5) return match;
      const idx = slots.length;
      let val = parseInt(match, 10);
      const after = String(fullStr || '').slice(offset + match.length);
      if (val > 0 && /^(?:\s*[을를])?\s*(?:빼|뺀|차감)/.test(after)) val = -val;
      slots.push(val);
      return ` numslot${idx} `;
    });

    const unshields = [
      ['__SH_1TON__', '1부터 n'],
      ['__SH_1GEN__', '1 이상 n'],
      ['__SH_024__', '0, 2, 4번째'],
      ['__SH_POW2__', '2제곱'],
      ['__SH_POW3__', '3제곱'],
      ['__SH_INIT0__', '초기값 0'],
      ['__SH_NONE0__', '없으면 0'],
      ['__SH_UNTIL1__', '1이 될 때까지'],
      ['__SH_REACH1__', '1에 도달'],
      ['__SH_LT10__', '10 미만이 될 때까지'],
      ['__SH_COL2__', '짝수 n//2'],
      ['__SH_COL3__', '홀수 3n+1'],
      ['__SH_COL_KO__', '2로 나누고 홀수면 3배 후 1'],
      ['__SH_01KP__', '0/1']
    ];
    for (const [k, v] of unshields) masked = masked.split(k).join(v);
    return { maskedText: masked, slots };
  }

  function resolveSlotTokens(toks, numSlots) {
    const sl = Array.isArray(numSlots) ? numSlots : [];
    const defaults = [2, 1, 0, 1, 0];
    return toks.map(t => {
      if (typeof t === 'string' && t.startsWith('<NUM_') && t.endsWith('>')) {
        const idx = parseInt(t.slice(5, -1), 10);
        if (!Number.isNaN(idx)) return String(idx < sl.length ? sl[idx] : (defaults[idx] || 0));
      }
      return t;
    });
  }

  function normalizeKoreanBooleanMorphology(text) {
    let s = String(text || '').toLowerCase().trim();
    s = s.replace(/\(/g, ' lparen ').replace(/\)/g, ' rparen ');
    s = s.replace(/대칭수|팰린드롬(?:\s*숫자|\s*수)?|회문수/g, ' 회문수 ');
    s = s.replace(/완전\s*제곱수|제곱수/g, ' 제곱수 ');
    s = s.replace(/나누어\s*떨어지지\s*않(?:고|으면서|으며)/g, ' 나누어떨어지 not_pred and_op ');
    s = s.replace(/나누어\s*떨어지지\s*않는/g, ' 나누어떨어지 not_pred ');
    s = s.replace(/아니(?:고|면서|며)(?:\s*동시에)?/g, ' not_pred and_op ');
    s = s.replace(/아니거나/g, ' not_pred or_op ');
    s = s.replace(/아닌/g, ' not_pred ');
    s = s.replace(/크거나\s*같/g, ' 이상 ');
    s = s.replace(/작거나\s*같/g, ' 이하 ');
    s = s.replace(/이거나|거나|(?<![가-힣0-9a-z_])또는(?![가-힣0-9a-z_])/g, ' or_op ');
    s = s.replace(/(?:이면서|이며|이고|면서)(?:\s*동시에)?/g, ' and_op ');
    s = s.replace(/(크|작|같|높|낮)고(?:\s*동시에)?(?![가-힣0-9a-z_])/g, '$1 and_op ');
    s = s.replace(/(?<![가-힣0-9a-z_])(?:그리고|동시에)(?![가-힣0-9a-z_])/g, ' and_op ');
    return s;
  }

  function fnv1aCps(cps) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < cps.length; i++) h = Math.imul((h ^ cps[i]) >>> 0, 16777619) >>> 0;
    return h >>> 0;
  }

  function encodePromptTokens(text, meta) {
    const encMax = (meta && meta.enc_max) || 56;
    const wordBuckets = (meta && meta.word_buckets) || 3072;
    const charBuckets = (meta && meta.char_buckets) || 1536;
    const { maskedText, slots } = extractPromptNumSlots(text);
    const low = normalizeKoreanBooleanMorphology(maskedText);
    const matches = low.match(/[0-9a-z가-힣%+@_-]+/g) || [];
    const words = matches.slice(0, encMax);
    const wIds = [], cIds = [];
    for (let i = 0; i < words.length; i++) {
      const cps = Array.from(words[i]).map(ch => ch.codePointAt(0));
      const stem = cps.slice();
      while (stem.length > 2 && JOSA_SET.has(String.fromCodePoint(stem[stem.length - 1]))) stem.pop();
      wIds.push(fnv1aCps(stem) % wordBuckets);
      cIds.push(fnv1aCps([cps.length].concat(cps.slice(0, 3))) % charBuckets);
    }
    if (wIds.length === 0) { wIds.push(0); cIds.push(0); }
    return { wIds: wIds.slice(0, encMax), cIds: cIds.slice(0, encMax), slots };
  }

  /* ---------------- Exact Tensor Math ---------------- */
  function geluExact(x) {
    const z = x * 0.7071067811865475;
    const sign = z < 0 ? -1 : 1;
    const az = Math.abs(z);
    const t = 1.0 / (1.0 + 0.3275911 * az);
    const poly = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    const erf = sign * (1.0 - poly * Math.exp(-az * az));
    return 0.5 * x * (1.0 + erf);
  }

  function layerNorm1D(vec, offset, D, weight, bias) {
    let mean = 0;
    for (let i = 0; i < D; i++) mean += vec[offset + i];
    mean /= D;
    let varSum = 0;
    for (let i = 0; i < D; i++) { const d = vec[offset + i] - mean; varSum += d * d; }
    const invStd = 1.0 / Math.sqrt(varSum / D + 1e-5);
    const out = new Float32Array(D);
    for (let i = 0; i < D; i++) out[i] = (vec[offset + i] - mean) * invStd * weight[i] + bias[i];
    return out;
  }

  function linear1D(inp, inDim, weight, bias, outDim) {
    const out = new Float32Array(outDim);
    for (let o = 0; o < outDim; o++) {
      let sum = bias ? bias[o] : 0;
      const base = o * inDim;
      for (let i = 0; i < inDim; i++) sum += weight[base + i] * inp[i];
      out[o] = sum;
    }
    return out;
  }

  function softmaxInPlace(arr, len) {
    let mx = -Infinity;
    for (let i = 0; i < len; i++) if (arr[i] > mx) mx = arr[i];
    let s = 0;
    for (let i = 0; i < len; i++) { arr[i] = Math.exp(arr[i] - mx); s += arr[i]; }
    const inv = 1.0 / (s || 1.0);
    for (let i = 0; i < len; i++) arr[i] *= inv;
  }

  /* ---------------- Encoder + Incremental KV-Cached Cross-Attention Decoder ---------------- */
  function encodeSource(model, promptText) {
    const meta = model.meta;
    const D = meta.d_model || 128, H = meta.heads || 4, HD = D / H, FF = meta.ff_dim || 384;
    const encLayers = meta.enc_layers || 2, decLayers = meta.dec_layers || 3;
    const scale = 1.0 / Math.sqrt(HD);
    const w = model.w;

    const { wIds, cIds, slots } = encodePromptTokens(promptText, meta);
    const S = wIds.length;
    const x = new Float32Array(S * D);
    const wEmb = w['src_word_emb.weight'].data, cEmb = w['src_char_emb.weight'].data, pEmb = w['src_pos_emb.weight'].data;

    for (let s = 0; s < S; s++) {
      const wOff = wIds[s] * D, cOff = cIds[s] * D, pOff = s * D, dst = s * D;
      for (let d = 0; d < D; d++) x[dst + d] = wEmb[wOff + d] + cEmb[cOff + d] + pEmb[pOff + d];
    }

    for (let l = 0; l < encLayers; l++) {
      const pfx = `enc_blocks.${l}.`;
      const ln1W = w[pfx + 'ln1.weight'].data, ln1B = w[pfx + 'ln1.bias'].data;
      const qkvW = w[pfx + 'qkv.weight'].data, qkvB = w[pfx + 'qkv.bias'].data;
      const prjW = w[pfx + 'proj.weight'].data, prjB = w[pfx + 'proj.bias'].data;
      const ln2W = w[pfx + 'ln2.weight'].data, ln2B = w[pfx + 'ln2.bias'].data;
      const fc1W = w[pfx + 'fc1.weight'].data, fc1B = w[pfx + 'fc1.bias'].data;
      const fc2W = w[pfx + 'fc2.weight'].data, fc2B = w[pfx + 'fc2.bias'].data;

      const Q = new Float32Array(S * D), K = new Float32Array(S * D), V = new Float32Array(S * D);
      for (let s = 0; s < S; s++) {
        const u = layerNorm1D(x, s * D, D, ln1W, ln1B);
        const qkv = linear1D(u, D, qkvW, qkvB, 3 * D);
        Q.set(qkv.subarray(0, D), s * D);
        K.set(qkv.subarray(D, 2 * D), s * D);
        V.set(qkv.subarray(2 * D, 3 * D), s * D);
      }

      const attOut = new Float32Array(S * D), scores = new Float32Array(S);
      for (let h = 0; h < H; h++) {
        const hOff = h * HD;
        for (let qi = 0; qi < S; qi++) {
          const qBase = qi * D + hOff;
          for (let ki = 0; ki < S; ki++) {
            const kBase = ki * D + hOff;
            let dot = 0;
            for (let d = 0; d < HD; d++) dot += Q[qBase + d] * K[kBase + d];
            scores[ki] = dot * scale;
          }
          softmaxInPlace(scores, S);
          const oBase = qi * D + hOff;
          for (let ki = 0; ki < S; ki++) {
            const wt = scores[ki], vBase = ki * D + hOff;
            for (let d = 0; d < HD; d++) attOut[oBase + d] += wt * V[vBase + d];
          }
        }
      }

      for (let s = 0; s < S; s++) {
        const proj = linear1D(attOut.subarray(s * D, (s + 1) * D), D, prjW, prjB, D);
        const base = s * D;
        for (let d = 0; d < D; d++) x[base + d] += proj[d];
        const u2 = layerNorm1D(x, base, D, ln2W, ln2B);
        const hid = linear1D(u2, D, fc1W, fc1B, FF);
        for (let f = 0; f < FF; f++) hid[f] = geluExact(hid[f]);
        const fOut = linear1D(hid, FF, fc2W, fc2B, D);
        for (let d = 0; d < D; d++) x[base + d] += fOut[d];
      }
    }

    const encLnW = w['enc_ln.weight'].data, encLnB = w['enc_ln.bias'].data;
    const enc = new Float32Array(S * D);
    for (let s = 0; s < S; s++) enc.set(layerNorm1D(x, s * D, D, encLnW, encLnB), s * D);

    const crossK = [], crossV = [];
    for (let l = 0; l < decLayers; l++) {
      const ckvW = w[`dec_blocks.${l}.cross_kv.weight`].data, ckvB = w[`dec_blocks.${l}.cross_kv.bias`].data;
      const ck = new Float32Array(S * D), cv = new Float32Array(S * D);
      for (let s = 0; s < S; s++) {
        const kv = linear1D(enc.subarray(s * D, (s + 1) * D), D, ckvW, ckvB, 2 * D);
        ck.set(kv.subarray(0, D), s * D);
        cv.set(kv.subarray(D, 2 * D), s * D);
      }
      crossK.push(ck); crossV.push(cv);
    }

    return { S, D, H, HD, FF, decLayers, enc, crossK, crossV, slots };
  }

  function createEmptyKVCache(decLayers) {
    const selfK = [], selfV = [];
    for (let l = 0; l < decLayers; l++) { selfK.push([]); selfV.push([]); }
    return { selfK, selfV };
  }

  function cloneKVCache(kv) {
    return { selfK: kv.selfK.map(a => a.slice()), selfV: kv.selfV.map(a => a.slice()) };
  }

  function decodeNextTokenLogits(model, encCtx, tokenId, posIdx, kvCache) {
    const { S, D, H, HD, FF, decLayers, crossK, crossV } = encCtx;
    const V = model.vocab.length, scale = 1.0 / Math.sqrt(HD), w = model.w;

    const tokEmb = w['tok_emb.weight'].data, posEmb = w['dec_pos_emb.weight'].data;
    const y = new Float32Array(D);
    const tOff = tokenId * D, pOff = posIdx * D;
    for (let d = 0; d < D; d++) y[d] = tokEmb[tOff + d] + posEmb[pOff + d];

    for (let l = 0; l < decLayers; l++) {
      const pfx = `dec_blocks.${l}.`;
      const u1 = layerNorm1D(y, 0, D, w[pfx + 'ln1.weight'].data, w[pfx + 'ln1.bias'].data);
      const sqkv = linear1D(u1, D, w[pfx + 'self_qkv.weight'].data, w[pfx + 'self_qkv.bias'].data, 3 * D);
      const sq = sqkv.subarray(0, D);
      kvCache.selfK[l].push(Float32Array.from(sqkv.subarray(D, 2 * D)));
      kvCache.selfV[l].push(Float32Array.from(sqkv.subarray(2 * D, 3 * D)));
      const T = kvCache.selfK[l].length;

      const sOut = new Float32Array(D), sScores = new Float32Array(T);
      for (let h = 0; h < H; h++) {
        const hOff = h * HD;
        for (let ti = 0; ti < T; ti++) {
          const kt = kvCache.selfK[l][ti];
          let dot = 0;
          for (let d = 0; d < HD; d++) dot += sq[hOff + d] * kt[hOff + d];
          sScores[ti] = dot * scale;
        }
        softmaxInPlace(sScores, T);
        for (let ti = 0; ti < T; ti++) {
          const wt = sScores[ti], vt = kvCache.selfV[l][ti];
          for (let d = 0; d < HD; d++) sOut[hOff + d] += wt * vt[hOff + d];
        }
      }
      const sProj = linear1D(sOut, D, w[pfx + 'self_proj.weight'].data, w[pfx + 'self_proj.bias'].data, D);
      for (let d = 0; d < D; d++) y[d] += sProj[d];

      const u2 = layerNorm1D(y, 0, D, w[pfx + 'ln2.weight'].data, w[pfx + 'ln2.bias'].data);
      const cq = linear1D(u2, D, w[pfx + 'cross_q.weight'].data, w[pfx + 'cross_q.bias'].data, D);
      const ck = crossK[l], cv = crossV[l];
      const cOut = new Float32Array(D), cScores = new Float32Array(S);
      for (let h = 0; h < H; h++) {
        const hOff = h * HD;
        for (let si = 0; si < S; si++) {
          const kBase = si * D + hOff;
          let dot = 0;
          for (let d = 0; d < HD; d++) dot += cq[hOff + d] * ck[kBase + d];
          cScores[si] = dot * scale;
        }
        softmaxInPlace(cScores, S);
        for (let si = 0; si < S; si++) {
          const wt = cScores[si], vBase = si * D + hOff;
          for (let d = 0; d < HD; d++) cOut[hOff + d] += wt * cv[vBase + d];
        }
      }
      const cProj = linear1D(cOut, D, w[pfx + 'cross_proj.weight'].data, w[pfx + 'cross_proj.bias'].data, D);
      for (let d = 0; d < D; d++) y[d] += cProj[d];

      const u3 = layerNorm1D(y, 0, D, w[pfx + 'ln3.weight'].data, w[pfx + 'ln3.bias'].data);
      const hid = linear1D(u3, D, w[pfx + 'fc1.weight'].data, w[pfx + 'fc1.bias'].data, FF);
      for (let f = 0; f < FF; f++) hid[f] = geluExact(hid[f]);
      const fOut = linear1D(hid, FF, w[pfx + 'fc2.weight'].data, w[pfx + 'fc2.bias'].data, D);
      for (let d = 0; d < D; d++) y[d] += fOut[d];
    }

    const fin = layerNorm1D(y, 0, D, w['dec_ln.weight'].data, w['dec_ln.bias'].data);
    return linear1D(fin, D, w['lm_head.weight'].data, w['lm_head.bias'].data, V);
  }

  function applyGrammarMask(logits, vocab, state, numSlotsCount) {
    for (let v = 0; v < vocab.length; v++) {
      const tok = vocab[v];
      if (tok === '<PAD>' || tok === '<BOS>') { logits[v] = -1e9; continue; }
      if (state.step === 0 && tok !== 'def') { logits[v] = -1e9; continue; }
      if (tok === '<DED>' && state.indent <= 0) { logits[v] = -1e9; continue; }
      if (tok === ')' && state.paren <= 0) { logits[v] = -1e9; continue; }
      if (tok === ']' && state.bracket <= 0) { logits[v] = -1e9; continue; }
      if (tok === '<NL>' && (state.paren > 0 || state.bracket > 0)) { logits[v] = -1e9; continue; }
      // Note: ':' IS legal inside `[...]` for Python slice `x[:2]` or `a[1:]`!
      if (tok === ':' && state.paren > 0 && state.bracket === 0) { logits[v] = -1e9; continue; }
      if (tok === '<IND>' && state.prevTok !== '<NL>') { logits[v] = -1e9; continue; }
      if (tok === '<EOS>' && (state.paren > 0 || state.bracket > 0 || !state.hasReturn)) { logits[v] = -1e9; continue; }
      if (tok === '<NUM_0>' && numSlotsCount < 1) { logits[v] = -1e9; continue; }
      if (tok === '<NUM_1>' && numSlotsCount < 2) { logits[v] = -1e9; continue; }
      if (tok === '<NUM_2>' && numSlotsCount < 3) { logits[v] = -1e9; continue; }
      if (tok === '<NUM_3>' && numSlotsCount < 4) { logits[v] = -1e9; continue; }
      if (tok === '<NUM_4>' && numSlotsCount < 5) { logits[v] = -1e9; continue; }
    }
  }

  function advanceGrammarState(state, tok) {
    return {
      step: state.step + 1,
      indent: tok === '<IND>' ? state.indent + 1 : (tok === '<DED>' ? Math.max(0, state.indent - 1) : state.indent),
      paren: tok === '(' ? state.paren + 1 : (tok === ')' ? Math.max(0, state.paren - 1) : state.paren),
      bracket: tok === '[' ? state.bracket + 1 : (tok === ']' ? Math.max(0, state.bracket - 1) : state.bracket),
      hasReturn: state.hasReturn || tok === 'return',
      prevTok: tok
    };
  }

  function beamGenerateTokens(model, promptText, beamWidth, options) {
    const opts = options || {};
    const useGrammar = opts.grammar !== false;
    const K = Math.max(1, beamWidth || 1);
    const decMax = model.meta.dec_max || 104;
    const bosId = model.tok2id['<BOS>'], eosId = model.tok2id['<EOS>'], padId = model.tok2id['<PAD>'];
    const encCtx = encodeSource(model, promptText);
    const numSlotsCount = encCtx.slots.length;

    let beams = [{
      ids: [bosId], logProb: 0.0,
      kv: createEmptyKVCache(encCtx.decLayers),
      gState: { step: 0, indent: 0, paren: 0, bracket: 0, hasReturn: false, prevTok: '<BOS>' },
      done: false, firstStepTopLogit: null, firstStepTopId: null
    }];

    for (let step = 0; step < decMax - 1; step++) {
      if (beams.every(b => b.done)) break;
      const nextCandidates = [];
      for (let bi = 0; bi < beams.length; bi++) {
        const b = beams[bi];
        if (b.done) { nextCandidates.push(b); continue; }
        const kvCopy = K === 1 ? b.kv : cloneKVCache(b.kv);
        const rawLogits = decodeNextTokenLogits(model, encCtx, b.ids[b.ids.length - 1], step, kvCopy);

        let rawTopId = 0;
        for (let v = 1; v < rawLogits.length; v++) if (rawLogits[v] > rawLogits[rawTopId]) rawTopId = v;
        const firstTopId = step === 0 ? rawTopId : b.firstStepTopId;
        const firstTopVal = step === 0 ? rawLogits[rawTopId] : b.firstStepTopLogit;

        const logits = Float32Array.from(rawLogits);
        if (useGrammar) applyGrammarMask(logits, model.vocab, b.gState, numSlotsCount);

        let mx = -Infinity;
        for (let v = 0; v < logits.length; v++) if (logits[v] > mx) mx = logits[v];
        let sumExp = 0;
        for (let v = 0; v < logits.length; v++) sumExp += Math.exp(logits[v] - mx);
        const logZ = mx + Math.log(sumExp);

        const topIdx = [];
        for (let v = 0; v < logits.length; v++) {
          if (v === padId || v === bosId || logits[v] <= -1e8) continue;
          topIdx.push(v);
        }
        topIdx.sort((a, c) => logits[c] - logits[a]);

        const expandCount = Math.min(K, topIdx.length);
        for (let ei = 0; ei < expandCount; ei++) {
          const tid = topIdx[ei], tokStr = model.vocab[tid];
          nextCandidates.push({
            ids: b.ids.concat([tid]),
            logProb: b.logProb + (logits[tid] - logZ),
            kv: ei === 0 ? kvCopy : cloneKVCache(kvCopy),
            gState: advanceGrammarState(b.gState, tokStr),
            done: tid === eosId,
            firstStepTopId: firstTopId,
            firstStepTopLogit: firstTopVal
          });
        }
      }
      nextCandidates.sort((a, c) => {
        const na = a.logProb / Math.pow(Math.max(1, a.ids.length - 1), 0.7);
        const nc = c.logProb / Math.pow(Math.max(1, c.ids.length - 1), 0.7);
        return nc - na;
      });
      beams = nextCandidates.slice(0, K);
    }

    return beams.map(b => {
      const rawToks = [];
      for (let i = 1; i < b.ids.length; i++) {
        if (b.ids[i] === eosId) break;
        rawToks.push(model.vocab[b.ids[i]]);
      }
      const resolvedToks = resolveSlotTokens(rawToks, encCtx.slots);
      const nToks = Math.max(1, b.ids.length - 1);
      return {
        rawTokens: rawToks,
        tokens: resolvedToks,
        slots: encCtx.slots,
        logProb: b.logProb,
        avgProb: Math.exp(b.logProb / nToks),
        tokenCount: resolvedToks.length,
        firstStepTopId: b.firstStepTopId,
        firstStepTopLogit: b.firstStepTopLogit
      };
    });
  }

  /* ---------------- Token-Stream -> Structured Python AST Parser (with Slices & String/Stack Methods) ---------------- */
  function collectUsedHelpers(toks) {
    const used = [];
    for (const h of ['is_prime', 'digit_sum', 'is_palin', 'is_square']) if (toks.includes(h)) used.push(h);
    return used;
  }

  function renderTokensToPython(toks, numSlots) {
    const resolved = numSlots ? resolveSlotTokens(toks, numSlots) : toks;
    const usedHelpers = collectUsedHelpers(resolved);
    const lines = [];
    let cur = [];
    let indent = 0;
    const METHODS = new Set(['.append', '.lower', '.upper', '.isalpha', '.isdigit', '.split', '.join', '.pop']);
    const CALLABLES = new Set(['solution', 'range', 'enumerate', 'str', 'int', 'abs', 'len', 'sum', 'max', 'min', 'sorted', 'is_prime', 'digit_sum', 'is_palin', 'is_square', ...METHODS]);
    const NO_BEFORE = new Set([')', ':', ',', ...METHODS]);
    const NO_AFTER = new Set(['(', '[', ...CALLABLES]);
    for (let i = 0; i < resolved.length; i++) {
      const t = resolved[i];
      if (t === '<PAD>' || t === '<BOS>') continue;
      if (t === '<EOS>') break;
      if (t === '<IND>') { indent++; continue; }
      if (t === '<DED>') { indent = Math.max(0, indent - 1); continue; }
      if (t === '<NL>') {
        const s = cur.join('').trim();
        if (s) lines.push('    '.repeat(indent) + s);
        cur = [];
        continue;
      }
      if (cur.length === 0) {
        cur.push(t);
      } else {
        const prev = cur[cur.length - 1].trimStart();
        const openB = cur.filter(x => x.trim() === '[').length;
        const closeB = cur.filter(x => x.trim() === ']').length;
        const isCallParen = t === '(' && CALLABLES.has(prev);
        const isIdxBracket = t === '[' && !['=', 'return', 'in', ','].includes(prev);
        if (NO_BEFORE.has(t) || isCallParen || isIdxBracket || NO_AFTER.has(prev) || (openB > closeB && prev === ':')) cur.push(t);
        else cur.push(' ' + t);
      }
    }
    if (cur.length > 0) {
      const s = cur.join('').trim();
      if (s) lines.push('    '.repeat(indent) + s);
    }
    const mainPy = lines.join('\n');
    return usedHelpers.length > 0
      ? usedHelpers.map(h => HELPER_PY[h]).join('\n\n') + '\n\n' + mainPy
      : mainPy;
  }

  function parseScratchTokenAST(rawTokens) {
    const toks = rawTokens.filter(t => t !== '<PAD>' && t !== '<BOS>' && t !== '<EOS>');
    let pos = 0;
    const peek = (off = 0) => toks[pos + off];
    const next = () => toks[pos++];
    const skipNL = () => { while (peek() === '<NL>') pos++; };
    const METHODS = new Set(['.lower', '.upper', '.isalpha', '.isdigit', '.split', '.join', '.pop']);

    function expect(tok) {
      const got = next();
      if (got !== tok) throw new Error(`Expected '${tok}' got '${got}'`);
    }

    function parseExpr() { return parseOr(); }

    function parseOr() {
      let left = parseAnd();
      while (peek() === 'or') { next(); left = { kind: 'Logic', op: 'or', left, right: parseAnd() }; }
      return left;
    }

    function parseAnd() {
      let left = parseNot();
      while (peek() === 'and') { next(); left = { kind: 'Logic', op: 'and', left, right: parseNot() }; }
      return left;
    }

    function parseNot() {
      if (peek() === 'not') { next(); return { kind: 'Not', arg: parseNot() }; }
      return parseCmp();
    }

    function parseCmp() {
      let left = parseAdd();
      const CMP_OPS = new Set(['==', '!=', '<', '<=', '>', '>=', 'in']);
      while (CMP_OPS.has(peek()) || (peek() === 'not' && peek(1) === 'in')) {
        let op = next();
        if (op === 'not') { next(); op = 'not in'; }
        left = { kind: 'Cmp', op, left, right: parseAdd() };
      }
      return left;
    }

    function parseAdd() {
      let left = parseMul();
      while (peek() === '+' || peek() === '-') {
        const op = next();
        left = { kind: 'Bin', op, left, right: parseMul() };
      }
      return left;
    }

    function parseMul() {
      let left = parsePow();
      while (peek() === '*' || peek() === '//' || peek() === '%') {
        const op = next();
        left = { kind: 'Bin', op, left, right: parsePow() };
      }
      return left;
    }

    function parsePow() {
      const left = parseUnary();
      if (peek() === '**') { next(); return { kind: 'Bin', op: '**', left, right: parsePow() }; }
      return left;
    }

    function parseUnary() {
      if (peek() === '-') { next(); return { kind: 'Neg', arg: parseUnary() }; }
      return parsePostfix();
    }

    function parsePostfix() {
      let base = parsePrimary();
      while (METHODS.has(peek()) || peek() === '[') {
        if (METHODS.has(peek())) {
          const mName = next().slice(1);
          expect('(');
          const args = [];
          if (peek() !== ')') {
            args.push(parseExpr());
            while (peek() === ',') { next(); args.push(parseExpr()); }
          }
          expect(')');
          base = { kind: 'Method', name: mName, obj: base, args };
        } else {
          next(); // '['
          if (peek() === ':') {
            next();
            const hi = peek() === ']' ? null : parseExpr();
            expect(']');
            base = { kind: 'Slice', obj: base, lo: null, hi };
          } else {
            const first = parseExpr();
            if (peek() === ':') {
              next();
              const hi = peek() === ']' ? null : parseExpr();
              expect(']');
              base = { kind: 'Slice', obj: base, lo: first, hi };
            } else {
              expect(']');
              base = { kind: 'Index', obj: base, idx: first };
            }
          }
        }
      }
      return base;
    }

    function parsePrimary() {
      const t = peek();
      if (t === undefined) throw new Error('Unexpected EOF');
      if (t === '(') { next(); const inner = parseExpr(); expect(')'); return inner; }
      if (t === '[') {
        next();
        const items = [];
        if (peek() !== ']') {
          items.push(parseExpr());
          while (peek() === ',') { next(); items.push(parseExpr()); }
        }
        expect(']');
        return { kind: 'ListLit', items };
      }
      if (t === 'True' || t === 'False') { next(); return { kind: 'Bool', value: t === 'True' }; }
      if (/^-?\d+$/.test(t)) { next(); return { kind: 'Num', value: Number(t) }; }
      if (t.startsWith("'") && t.endsWith("'")) { next(); return { kind: 'Str', value: t.slice(1, -1) }; }
      const CALLS = new Set(['str', 'int', 'abs', 'len', 'sum', 'max', 'min', 'sorted', 'is_prime', 'digit_sum', 'is_palin', 'is_square']);
      if (CALLS.has(t)) {
        const fn = next();
        expect('(');
        const args = [];
        if (peek() !== ')') {
          args.push(parseExpr());
          while (peek() === ',') { next(); args.push(parseExpr()); }
        }
        expect(')');
        return { kind: 'Call', fn, args };
      }
      if (/^[A-Za-z_]\w*$/.test(t)) { next(); return { kind: 'Var', name: t }; }
      throw new Error(`Unexpected token '${t}'`);
    }

    function parseBlock() {
      skipNL();
      expect('<IND>');
      const stmts = [];
      skipNL();
      while (pos < toks.length && peek() !== '<DED>') {
        stmts.push(parseStmt());
        skipNL();
      }
      if (peek() === '<DED>') next();
      return stmts;
    }

    function parseStmt() {
      skipNL();
      const t = peek();
      if (t === 'return') {
        next();
        const expr = (peek() === '<NL>' || peek() === '<DED>' || peek() === undefined) ? { kind: 'Num', value: 0 } : parseExpr();
        skipNL();
        return { kind: 'Return', expr };
      }
      if (t === 'if') {
        next();
        const cond = parseExpr();
        expect(':');
        const thenBody = parseBlock();
        skipNL();
        let elseBody = null;
        if (peek() === 'else') { next(); expect(':'); elseBody = parseBlock(); }
        return { kind: 'If', cond, thenBody, elseBody };
      }
      if (t === 'while') {
        next();
        const cond = parseExpr();
        expect(':');
        return { kind: 'While', cond, body: parseBlock() };
      }
      if (t === 'for') {
        next();
        const v1 = next();
        if (peek() === ',') {
          next();
          const v2 = next();
          expect('in'); expect('enumerate'); expect('(');
          const iter = parseExpr();
          expect(')'); expect(':');
          return { kind: 'ForEnum', idxVar: v1, valVar: v2, iter, body: parseBlock() };
        }
        expect('in');
        if (peek() === 'range') {
          next(); expect('(');
          const a1 = parseExpr();
          let start = { kind: 'Num', value: 0 }, stop = a1;
          if (peek() === ',') { next(); start = a1; stop = parseExpr(); }
          expect(')'); expect(':');
          return { kind: 'ForRange', varName: v1, start, stop, body: parseBlock() };
        }
        const iter = parseExpr();
        expect(':');
        return { kind: 'ForIter', varName: v1, iter, body: parseBlock() };
      }
      if (/^[A-Za-z_]\w*$/.test(t)) {
        const name = next();
        if (peek() === '.append') {
          next(); expect('(');
          const val = parseExpr();
          expect(')'); skipNL();
          return { kind: 'Append', target: name, expr: val };
        }
        const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '//=']);
        const op = next();
        if (!ASSIGN_OPS.has(op)) throw new Error(`Invalid assignment op '${op}'`);
        const expr = parseExpr();
        skipNL();
        return { kind: 'Assign', op, target: name, expr };
      }
      throw new Error(`Unsupported statement token '${t}'`);
    }

    skipNL();
    expect('def');
    const fnName = next();
    expect('(');
    const params = [];
    if (peek() !== ')') {
      params.push(next());
      while (peek() === ',') { next(); params.push(next()); }
    }
    expect(')'); expect(':');
    return { kind: 'FuncDef', name: fnName, params, body: parseBlock(), helpers: collectUsedHelpers(toks) };
  }

  /* ---------------- Zero-Eval Safe Python-Semantics AST Interpreter ---------------- */
  function pyMod(a, b) {
    if (b === 0) throw new Error('Modulo by zero');
    return ((a % b) + b) % b;
  }

  function pyFloorDiv(a, b) {
    if (b === 0) throw new Error('Division by zero');
    return Math.floor(a / b);
  }

  function deepEq(a, b) {
    if (a === b) return true;
    if (typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) <= 1e-9;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!deepEq(a[i], b[i])) return false;
      return true;
    }
    return false;
  }

  function cloneArg(v) { return Array.isArray(v) ? v.map(cloneArg) : v; }

  function isPyAlpha(s) {
    const str = String(s);
    return str.length > 0 && /^[A-Za-z가-힣]+$/.test(str);
  }

  function isPyDigit(s) {
    const str = String(s);
    return str.length > 0 && /^\d+$/.test(str);
  }

  function executeScratchAST(funcAst, rawArgs) {
    const env = Object.create(null);
    const args = Array.isArray(rawArgs) ? rawArgs.map(cloneArg) : [];
    for (let i = 0; i < funcAst.params.length; i++) env[funcAst.params[i]] = args[i];
    let steps = 0;
    const tick = () => { if (++steps > MAX_VM_STEPS) throw new Error('VM step budget exceeded'); };

    function evalExpr(node) {
      tick();
      switch (node.kind) {
        case 'Num': case 'Bool': case 'Str': return node.value;
        case 'ListLit': return node.items.map(evalExpr);
        case 'Var':
          if (!(node.name in env)) throw new Error(`Undefined variable '${node.name}'`);
          return env[node.name];
        case 'Neg': return -evalExpr(node.arg);
        case 'Not': return !evalExpr(node.arg);
        case 'Logic':
          return node.op === 'or' ? Boolean(evalExpr(node.left) || evalExpr(node.right)) : Boolean(evalExpr(node.left) && evalExpr(node.right));
        case 'Bin': {
          const l = evalExpr(node.left), r = evalExpr(node.right);
          if (node.op === '+') return Array.isArray(l) && Array.isArray(r) ? l.concat(r) : l + r;
          if (node.op === '-') return l - r;
          if (node.op === '*') {
            if (typeof l === 'string' && typeof r === 'number') return l.repeat(Math.max(0, Math.min(2000, r)));
            if (typeof r === 'string' && typeof l === 'number') return r.repeat(Math.max(0, Math.min(2000, l)));
            return l * r;
          }
          if (node.op === '//') return pyFloorDiv(l, r);
          if (node.op === '%') return pyMod(l, r);
          if (node.op === '**') {
            if (Math.abs(r) > 30) throw new Error('Exponent bound');
            return Math.pow(l, r);
          }
          throw new Error(`Unknown Bin op ${node.op}`);
        }
        case 'Cmp': {
          const l = evalExpr(node.left), r = evalExpr(node.right);
          if (node.op === '==') return deepEq(l, r);
          if (node.op === '!=') return !deepEq(l, r);
          if (node.op === '<') return l < r;
          if (node.op === '<=') return l <= r;
          if (node.op === '>') return l > r;
          if (node.op === '>=') return l >= r;
          if (node.op === 'in') return typeof r === 'string' ? r.includes(String(l)) : (Array.isArray(r) && r.some(x => deepEq(x, l)));
          if (node.op === 'not in') return typeof r === 'string' ? !r.includes(String(l)) : (!Array.isArray(r) || !r.some(x => deepEq(x, l)));
          throw new Error(`Unknown Cmp op ${node.op}`);
        }
        case 'Index': {
          const obj = evalExpr(node.obj), idx = evalExpr(node.idx);
          const realIdx = idx < 0 ? obj.length + idx : idx;
          if (realIdx < 0 || realIdx >= obj.length) throw new Error('Index out of range');
          return obj[realIdx];
        }
        case 'Slice': {
          const obj = evalExpr(node.obj);
          const lo = node.lo ? evalExpr(node.lo) : 0;
          const hi = node.hi ? evalExpr(node.hi) : obj.length;
          return obj.slice(lo, hi);
        }
        case 'Method': {
          const obj = evalExpr(node.obj);
          if (node.name === 'lower') return String(obj).toLowerCase();
          if (node.name === 'upper') return String(obj).toUpperCase();
          if (node.name === 'isalpha') return isPyAlpha(obj);
          if (node.name === 'isdigit') return isPyDigit(obj);
          if (node.name === 'split') {
            const sep = node.args.length ? String(evalExpr(node.args[0])) : null;
            return sep !== null ? String(obj).split(sep) : String(obj).trim().split(/\s+/).filter(Boolean);
          }
          if (node.name === 'join') {
            const arr = evalExpr(node.args[0]);
            return arr.join(String(obj));
          }
          if (node.name === 'pop') {
            if (!Array.isArray(obj) || !obj.length) throw new Error('pop from empty list');
            return obj.pop();
          }
          throw new Error(`Unknown method ${node.name}`);
        }
        case 'Call': {
          const a0 = node.args.length ? evalExpr(node.args[0]) : undefined;
          if (node.fn === 'is_prime' || node.fn === 'digit_sum' || node.fn === 'is_palin' || node.fn === 'is_square') return evalHelperBuiltin(node.fn, a0);
          if (node.fn === 'str') return String(a0);
          if (node.fn === 'int') { const n = parseInt(String(a0), 10); if (Number.isNaN(n)) throw new Error('Invalid int()'); return n; }
          if (node.fn === 'abs') return Math.abs(a0);
          if (node.fn === 'len') return a0.length;
          if (node.fn === 'sum') return a0.reduce((s, v) => s + v, 0);
          if (node.fn === 'max') return node.args.length >= 2 ? Math.max(a0, evalExpr(node.args[1])) : Math.max(...a0);
          if (node.fn === 'min') return node.args.length >= 2 ? Math.min(a0, evalExpr(node.args[1])) : Math.min(...a0);
          if (node.fn === 'sorted') return a0.slice().sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
          throw new Error(`Unknown builtin ${node.fn}`);
        }
        default: throw new Error(`Unknown expr kind ${node.kind}`);
      }
    }

    function execBlock(stmts) {
      for (let i = 0; i < stmts.length; i++) {
        tick();
        const st = stmts[i];
        if (st.kind === 'Return') return { returned: true, value: evalExpr(st.expr) };
        if (st.kind === 'Assign') {
          const val = evalExpr(st.expr);
          if (st.op === '=') env[st.target] = val;
          else if (st.op === '+=') env[st.target] = env[st.target] + val;
          else if (st.op === '-=') env[st.target] = env[st.target] - val;
          else if (st.op === '*=') env[st.target] = env[st.target] * val;
          else if (st.op === '//=') env[st.target] = pyFloorDiv(env[st.target], val);
          continue;
        }
        if (st.kind === 'Append') {
          const arr = env[st.target];
          if (!Array.isArray(arr) || arr.length > 5000) throw new Error('Append bound');
          arr.push(evalExpr(st.expr));
          continue;
        }
        if (st.kind === 'If') {
          if (evalExpr(st.cond)) { const r = execBlock(st.thenBody); if (r.returned) return r; }
          else if (st.elseBody) { const r = execBlock(st.elseBody); if (r.returned) return r; }
          continue;
        }
        if (st.kind === 'While') {
          while (evalExpr(st.cond)) { tick(); const r = execBlock(st.body); if (r.returned) return r; }
          continue;
        }
        if (st.kind === 'ForRange') {
          const lo = evalExpr(st.start), hi = evalExpr(st.stop);
          if (hi - lo > MAX_VM_STEPS) throw new Error('Range bound');
          for (let v = lo; v < hi; v++) { tick(); env[st.varName] = v; const r = execBlock(st.body); if (r.returned) return r; }
          continue;
        }
        if (st.kind === 'ForIter') {
          const seq = evalExpr(st.iter);
          const items = typeof seq === 'string' ? Array.from(seq) : seq;
          if (!Array.isArray(items)) throw new Error('Not iterable');
          for (let k = 0; k < items.length; k++) { tick(); env[st.varName] = items[k]; const r = execBlock(st.body); if (r.returned) return r; }
          continue;
        }
        if (st.kind === 'ForEnum') {
          const seq = evalExpr(st.iter);
          const items = typeof seq === 'string' ? Array.from(seq) : seq;
          if (!Array.isArray(items)) throw new Error('Not iterable');
          for (let k = 0; k < items.length; k++) { tick(); env[st.idxVar] = k; env[st.valVar] = items[k]; const r = execBlock(st.body); if (r.returned) return r; }
          continue;
        }
      }
      return { returned: false, value: undefined };
    }

    try {
      const res = execBlock(funcAst.body);
      return { ok: true, value: res.value, steps };
    } catch (err) {
      return { ok: false, error: err.message, steps };
    }
  }

  function tryBoundaryTokenRepair(tokens, examples) {
    const swaps = [['>', '>='], ['>=', '>'], ['<', '<='], ['<=', '<'], ['==', '!=']];
    for (let i = 0; i < tokens.length; i++) {
      for (const [fromOp, toOp] of swaps) {
        if (tokens[i] === fromOp) {
          const candToks = tokens.slice();
          candToks[i] = toOp;
          try {
            const ast = parseScratchTokenAST(candToks);
            if (examples.every(ex => { const r = executeScratchAST(ast, ex.args); return r.ok && deepEq(r.value, ex.output); })) {
              return { tokens: candToks, ast };
            }
          } catch (_) {}
        }
      }
    }
    return null;
  }

  /* ---------------- Deterministic AST -> ES2020 JavaScript Compiler ---------------- */
  function isLikelyStringNode(node) {
    if (!node) return false;
    if (node.kind === 'Str') return true;
    if (node.kind === 'Var' && (node.name === 'ch' || node.name === 's')) return true;
    if (node.kind === 'Method' && (node.name === 'upper' || node.name === 'lower' || node.name === 'join')) return true;
    if (node.kind === 'Call' && node.fn === 'str') return true;
    return false;
  }

  function compileScratchASTToJS(funcAst) {
    const declared = new Set(funcAst.params);
    const usedHelpers = Array.isArray(funcAst.helpers) ? funcAst.helpers : [];

    function emitExpr(node, parentPrec = 0) {
      switch (node.kind) {
        case 'Num': return String(node.value);
        case 'Bool': return node.value ? 'true' : 'false';
        case 'Str': return JSON.stringify(node.value);
        case 'ListLit': return '[' + node.items.map(x => emitExpr(x, 0)).join(', ') + ']';
        case 'Var': return node.name;
        case 'Neg': return '-' + emitExpr(node.arg, 14);
        case 'Not': return '!(' + emitExpr(node.arg, 0) + ')';
        case 'Logic': {
          const op = node.op === 'or' ? '||' : '&&';
          const prec = node.op === 'or' ? 4 : 5;
          const s = `${emitExpr(node.left, prec)} ${op} ${emitExpr(node.right, prec + 1)}`;
          return parentPrec > prec ? `(${s})` : s;
        }
        case 'Cmp': {
          if (node.op === 'in') return `${emitExpr(node.right, 15)}.includes(${emitExpr(node.left, 0)})`;
          if (node.op === 'not in') return `!${emitExpr(node.right, 15)}.includes(${emitExpr(node.left, 0)})`;
          const jsOp = node.op === '==' ? '===' : node.op === '!=' ? '!==' : node.op;
          const s = `${emitExpr(node.left, 8)} ${jsOp} ${emitExpr(node.right, 8)}`;
          return parentPrec > 8 ? `(${s})` : s;
        }
        case 'Bin': {
          if (node.op === '//') return `Math.floor(${emitExpr(node.left, 12)} / ${emitExpr(node.right, 13)})`;
          if (node.op === '*') {
            if (isLikelyStringNode(node.left)) return `${emitExpr(node.left, 16)}.repeat(Math.max(0, ${emitExpr(node.right, 0)}))`;
            if (isLikelyStringNode(node.right)) return `${emitExpr(node.right, 16)}.repeat(Math.max(0, ${emitExpr(node.left, 0)}))`;
          }
          if (node.op === '**') return `Math.pow(${emitExpr(node.left, 0)}, ${emitExpr(node.right, 0)})`;
          const prec = (node.op === '+' || node.op === '-') ? 11 : 12;
          const s = `${emitExpr(node.left, prec)} ${node.op} ${emitExpr(node.right, prec + 1)}`;
          return parentPrec > prec ? `(${s})` : s;
        }
        case 'Index': return `${emitExpr(node.obj, 16)}[${emitExpr(node.idx, 0)}]`;
        case 'Slice': {
          const lo = node.lo ? emitExpr(node.lo, 0) : '0';
          return node.hi ? `${emitExpr(node.obj, 16)}.slice(${lo}, ${emitExpr(node.hi, 0)})` : `${emitExpr(node.obj, 16)}.slice(${lo})`;
        }
        case 'Method': {
          const obj = emitExpr(node.obj, 16);
          if (node.name === 'lower') return `${obj}.toLowerCase()`;
          if (node.name === 'upper') return `${obj}.toUpperCase()`;
          if (node.name === 'isalpha') return `/^[A-Za-z가-힣]+$/.test(${emitExpr(node.obj, 0)})`;
          if (node.name === 'isdigit') return `/^\\d+$/.test(${emitExpr(node.obj, 0)})`;
          if (node.name === 'split') return node.args.length ? `${obj}.split(${emitExpr(node.args[0], 0)})` : `${obj}.trim().split(/\\s+/).filter(Boolean)`;
          if (node.name === 'join') return `${emitExpr(node.args[0], 16)}.join(${emitExpr(node.obj, 0)})`;
          if (node.name === 'pop') return `${obj}.pop()`;
          return `${obj}.${node.name}()`;
        }
        case 'Call': {
          const a = node.args.map(x => emitExpr(x, 0));
          if (node.fn === 'is_prime' || node.fn === 'digit_sum' || node.fn === 'is_palin' || node.fn === 'is_square') return `${node.fn}(${a.join(', ')})`;
          if (node.fn === 'str') return `String(${a[0]})`;
          if (node.fn === 'int') return `parseInt(${a[0]}, 10)`;
          if (node.fn === 'abs') return `Math.abs(${a[0]})`;
          if (node.fn === 'len') return `${emitExpr(node.args[0], 16)}.length`;
          if (node.fn === 'sum') return `${emitExpr(node.args[0], 16)}.reduce((acc, v) => acc + v, 0)`;
          if (node.fn === 'max') return a.length >= 2 ? `Math.max(${a[0]}, ${a[1]})` : `Math.max(...${a[0]})`;
          if (node.fn === 'min') return a.length >= 2 ? `Math.min(${a[0]}, ${a[1]})` : `Math.min(...${a[0]})`;
          if (node.fn === 'sorted') return `[...${a[0]}].sort((x, y) => x - y)`;
          return `${node.fn}(${a.join(', ')})`;
        }
        default: return '0';
      }
    }

    function emitBlock(stmts, indent) {
      const pad = '  '.repeat(indent), lines = [];
      for (const st of stmts) {
        if (st.kind === 'Return') lines.push(`${pad}return ${emitExpr(st.expr)};`);
        else if (st.kind === 'Assign') {
          if (st.op === '=') {
            const kw = declared.has(st.target) ? '' : (declared.add(st.target), 'let ');
            lines.push(`${pad}${kw}${st.target} = ${emitExpr(st.expr)};`);
          } else if (st.op === '//=') {
            lines.push(`${pad}${st.target} = Math.floor(${st.target} / (${emitExpr(st.expr)}));`);
          } else lines.push(`${pad}${st.target} ${st.op} ${emitExpr(st.expr)};`);
        } else if (st.kind === 'Append') lines.push(`${pad}${st.target}.push(${emitExpr(st.expr)});`);
        else if (st.kind === 'If') {
          lines.push(`${pad}if (${emitExpr(st.cond)}) {`, ...emitBlock(st.thenBody, indent + 1));
          if (st.elseBody) lines.push(`${pad}} else {`, ...emitBlock(st.elseBody, indent + 1));
          lines.push(`${pad}}`);
        } else if (st.kind === 'While') {
          lines.push(`${pad}while (${emitExpr(st.cond)}) {`, ...emitBlock(st.body, indent + 1), `${pad}}`);
        } else if (st.kind === 'ForRange') {
          declared.add(st.varName);
          lines.push(`${pad}for (let ${st.varName} = ${emitExpr(st.start)}; ${st.varName} < ${emitExpr(st.stop)}; ${st.varName}++) {`, ...emitBlock(st.body, indent + 1), `${pad}}`);
        } else if (st.kind === 'ForIter') {
          declared.add(st.varName);
          lines.push(`${pad}for (const ${st.varName} of ${emitExpr(st.iter)}) {`, ...emitBlock(st.body, indent + 1), `${pad}}`);
        } else if (st.kind === 'ForEnum') {
          declared.add(st.idxVar); declared.add(st.valVar);
          const seqExpr = emitExpr(st.iter, 16);
          lines.push(`${pad}for (let ${st.idxVar} = 0; ${st.idxVar} < ${seqExpr}.length; ${st.idxVar}++) {`, `${pad}  const ${st.valVar} = ${seqExpr}[${st.idxVar}];`, ...emitBlock(st.body, indent + 1), `${pad}}`);
        }
      }
      return lines;
    }

    const mainJS = [`function ${funcAst.name}(${funcAst.params.join(', ')}) {`, ...emitBlock(funcAst.body, 1), `}`].join('\n');
    return usedHelpers.length > 0 ? usedHelpers.map(h => HELPER_JS[h]).join('\n\n') + '\n\n' + mainJS : mainJS;
  }

  /* ---------------- Engine 2C: Bottom-Up Observational String & Delimiter AST Synthesizer ---------------- */
  function synthesizeStringASTByIO(examples) {
    if (!Array.isArray(examples) || examples.length < 2) return null;
    if (examples[0].args.length !== 1 || typeof examples[0].args[0] !== 'string' || typeof examples[0].output !== 'string') return null;
    if (!examples.every(e => e.args.length === 1 && typeof e.args[0] === 'string' && typeof e.output === 'string')) return null;

    // Collect candidate separator/mask characters observed in outputs/inputs
    const sepSet = new Set(['', '-', '_', ' ', '.', ':', '/', ',']);
    for (const ex of examples) {
      for (const ch of ex.output) {
        if (!/[A-Za-z0-9가-힣]/.test(ch)) sepSet.add(ch);
      }
    }
    const seps = Array.from(sepSet).slice(0, 12);

    const charFilters = [
      { id: 'all', py: null, js: null, fn: () => true },
      { id: 'alpha', py: 'ch.isalpha()', js: '/^[A-Za-z가-힣]$/.test(ch)', fn: ch => /^[A-Za-z가-힣]$/.test(ch) },
      { id: 'digit', py: 'ch.isdigit()', js: '/^\\d$/.test(ch)', fn: ch => /^\d$/.test(ch) },
      { id: 'alnum', py: 'ch.isalnum()', js: '/^[A-Za-z0-9가-힣]$/.test(ch)', fn: ch => /^[A-Za-z0-9가-힣]$/.test(ch) },
      { id: 'no_space', py: "ch != ' '", js: "ch !== ' '", fn: ch => ch !== ' ' },
      { id: 'no_vowel', py: "ch.lower() not in 'aeiou'", js: "!'aeiou'.includes(ch.toLowerCase())", fn: ch => !'aeiou'.includes(ch.toLowerCase()) }
    ];

    const charMaps = [
      { id: 'id', py: 'ch', js: 'ch', fn: ch => ch },
      { id: 'up', py: 'ch.upper()', js: 'ch.toUpperCase()', fn: ch => ch.toUpperCase() },
      { id: 'lo', py: 'ch.lower()', js: 'ch.toLowerCase()', fn: ch => ch.toLowerCase() },
      { id: 'swap', py: 'ch.swapcase()', js: '(ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase())', fn: ch => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()) },
      { id: 'dup2', py: 'ch * 2', js: 'ch.repeat(2)', fn: ch => ch.repeat(2) }
    ];

    let evaluated = 0;

    // 1. Character-stream filter -> transform -> [optional reverse] -> join(sep)
    for (const rev of [false, true]) {
      for (const cf of charFilters) {
        for (const cm of charMaps) {
          for (const sep of seps) {
            evaluated++;
            const ok = examples.every(ex => {
              let chars = Array.from(ex.args[0]).filter(cf.fn).map(cm.fn);
              if (rev) chars = chars.reverse();
              return chars.join(sep) === ex.output;
            });
            if (ok) {
              const sepLit = JSON.stringify(sep);
              const pySeq = cf.py ? `[${cm.py} for ch in s if ${cf.py}]` : `[${cm.py} for ch in s]`;
              const pyFinal = rev ? `${sepLit}.join(reversed(${pySeq}))` : `${sepLit}.join(${pySeq})`;
              const jsChain = `Array.from(s)` + (cf.js ? `.filter(ch => ${cf.js})` : '') + (cm.id !== 'id' ? `.map(ch => ${cm.js})` : '') + (rev ? `.reverse()` : '') + `.join(${sepLit})`;
              return {
                ok: true,
                engine: 'string_ast_v13',
                note: `문자열 문자-파이프라인 AST 합성 (탐색 ${evaluated}노드)`,
                distinctBehaviors: evaluated,
                params: ['s'],
                pyExpr: pyFinal,
                pyCode: `def solution(s):\n    return ${pyFinal}`,
                jsCode: `function solution(s) {\n  return ${jsChain};\n}`,
                exec: a => {
                  let chars = Array.from(String(a[0])).filter(cf.fn).map(cm.fn);
                  if (rev) chars = chars.reverse();
                  return chars.join(sep);
                }
              };
            }
          }
        }
      }
    }

    // 2. Word-stream split -> transform (upper / lower / capitalize / acronym / reverse-word) -> join(sep)
    const splitters = [
      { py: 's.split()', js: 's.trim().split(/\\s+/).filter(Boolean)', fn: s => s.trim().split(/\s+/).filter(Boolean) },
      { py: "s.split('_')", js: "s.split('_')", fn: s => s.split('_') },
      { py: "s.split('-')", js: "s.split('-')", fn: s => s.split('-') }
    ];
    const wordMaps = [
      { py: 'w', js: 'w', fn: w => w },
      { py: 'w.upper()', js: 'w.toUpperCase()', fn: w => w.toUpperCase() },
      { py: 'w.lower()', js: 'w.toLowerCase()', fn: w => w.toLowerCase() },
      { py: 'w.capitalize()', js: '(w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)', fn: w => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w) },
      { py: 'w[0].upper()', js: 'w[0].toUpperCase()', fn: w => (w ? w[0].toUpperCase() : '') },
      { py: 'w[::-1]', js: "Array.from(w).reverse().join('')", fn: w => Array.from(w).reverse().join('') }
    ];
    for (const sp of splitters) {
      for (const wm of wordMaps) {
        for (const sep of seps) {
          evaluated++;
          const ok = examples.every(ex => {
            const words = sp.fn(ex.args[0]);
            if (wm.py === 'w[0].upper()' && words.some(w => !w.length)) return false;
            return words.map(wm.fn).join(sep) === ex.output;
          });
          if (ok) {
            const sepLit = JSON.stringify(sep);
            const pyFinal = `${sepLit}.join([${wm.py} for w in ${sp.py}])`;
            const jsFinal = `${sp.js}.map(w => ${wm.js}).join(${sepLit})`;
            return {
              ok: true,
              engine: 'string_ast_v13',
              note: `단어 토큰 변환 AST 합성 (탐색 ${evaluated}노드)`,
              distinctBehaviors: evaluated,
              params: ['s'],
              pyExpr: pyFinal,
              pyCode: `def solution(s):\n    return ${pyFinal}`,
              jsCode: `function solution(s) {\n  return ${jsFinal};\n}`,
              exec: a => sp.fn(String(a[0])).map(wm.fn).join(sep)
            };
          }
        }
      }
    }

    // 3. Prefix/Delimiter Masking Synthesis (e.g. "12345678" -> "1234****", "jarvis@test.com" -> "ja****@test.com")
    for (const maskCh of ['*', '#']) {
      for (let k = 1; k <= 5; k++) {
        evaluated++;
        if (examples.every(ex => ex.args[0].slice(0, k) + maskCh.repeat(Math.max(0, ex.args[0].length - k)) === ex.output)) {
          const mLit = JSON.stringify(maskCh);
          return {
            ok: true,
            engine: 'string_ast_v13',
            note: `접두사 ${k}글자 보존 마스킹 AST 합성`,
            distinctBehaviors: evaluated,
            params: ['s'],
            pyExpr: `s[:${k}] + ${mLit} * max(0, len(s) - ${k})`,
            pyCode: `def solution(s):\n    return s[:${k}] + ${mLit} * max(0, len(s) - ${k})`,
            jsCode: `function solution(s) {\n  return s.slice(0, ${k}) + ${mLit}.repeat(Math.max(0, s.length - ${k}));\n}`,
            exec: a => String(a[0]).slice(0, k) + maskCh.repeat(Math.max(0, String(a[0]).length - k))
          };
        }
        for (const delim of ['@', '-']) {
          if (examples.every(ex => {
            const idx = ex.args[0].indexOf(delim);
            if (idx < 0) return false;
            const p0 = ex.args[0].slice(0, idx), p1 = ex.args[0].slice(idx + 1);
            return p0.slice(0, k) + maskCh.repeat(Math.max(0, p0.length - k)) + delim + p1 === ex.output;
          })) {
            const mLit = JSON.stringify(maskCh), dLit = JSON.stringify(delim);
            return {
              ok: true,
              engine: 'string_ast_v13',
              note: `구분자(${delim}) 기반 로컬 마스킹 AST 합성`,
              distinctBehaviors: evaluated,
              params: ['s'],
              pyExpr: `s.split(${dLit}, 1)[0][:${k}] + ${mLit} * ...`,
              pyCode: [
                'def solution(s):',
                `    p0, p1 = s.split(${dLit}, 1)`,
                `    return p0[:${k}] + ${mLit} * max(0, len(p0) - ${k}) + ${dLit} + p1`
              ].join('\n'),
              jsCode: [
                'function solution(s) {',
                `  const idx = s.indexOf(${dLit});`,
                '  const p0 = s.slice(0, idx), p1 = s.slice(idx + 1);',
                `  return p0.slice(0, ${k}) + ${mLit}.repeat(Math.max(0, p0.length - ${k})) + ${dLit} + p1;`,
                '}'
              ].join('\n'),
              exec: a => {
                const str = String(a[0]), idx = str.indexOf(delim);
                const p0 = str.slice(0, idx), p1 = str.slice(idx + 1);
                return p0.slice(0, k) + maskCh.repeat(Math.max(0, p0.length - k)) + delim + p1;
              }
            };
          }
        }
      }
    }

    return null;
  }

  /* ---------------- Engine 2B: Stateful Loop Fold & Iterative DP Recurrence Discovery ---------------- */
  function synthesizeStatefulFoldOrRecurrence(examples) {
    if (!Array.isArray(examples) || examples.length < 3) return null;
    const arity = examples[0].args.length;

    if (arity === 1 && examples.every(e => Array.isArray(e.args[0]) && e.args[0].every(v => typeof v === 'number') && typeof e.output === 'number')) {
      const inits = [0, 1];
      const stepRules = [
        { desc: '하한 클램핑 상태 누적 max(0, acc + x)', pyStep: 'acc = max(0, acc + x)', jsStep: 'acc = Math.max(0, acc + x);', fn: (acc, x) => Math.max(0, acc + x) },
        ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16].map(b => ({
          desc: `호너/진법 누적 폴드 acc * ${b} + x`,
          pyStep: `acc = acc * ${b} + x`,
          jsStep: `acc = acc * ${b} + x;`,
          fn: (acc, x) => acc * b + x
        })),
        { desc: '절댓값 편차 폴드 abs(acc - x)', pyStep: 'acc = abs(acc - x)', jsStep: 'acc = Math.abs(acc - x);', fn: (acc, x) => Math.abs(acc - x) },
        { desc: '양수 연속 스트릭 리셋 폴드', pyStep: 'acc = acc + 1 if x > 0 else 0', jsStep: 'acc = x > 0 ? acc + 1 : 0;', fn: (acc, x) => (x > 0 ? acc + 1 : 0) }
      ];

      for (const initVal of inits) {
        for (const rule of stepRules) {
          let ok = true;
          for (const ex of examples) {
            let acc = initVal;
            for (const x of ex.args[0]) {
              acc = rule.fn(acc, x);
              if (!Number.isFinite(acc) || Math.abs(acc) > 1e12) { ok = false; break; }
            }
            if (!ok || !deepEq(acc, ex.output)) { ok = false; break; }
          }
          if (ok) {
            return {
              ok: true,
              engine: 'stateful_fold_loop_v12',
              note: `상태 누적 루프 발견 (${rule.desc}, 초기값 ${initVal})`,
              params: ['arr'],
              pyExpr: `${rule.pyStep} (init=${initVal})`,
              pyCode: ['def solution(arr):', `    acc = ${initVal}`, '    for x in arr:', `        ${rule.pyStep}`, '    return acc'].join('\n'),
              jsCode: ['function solution(arr) {', `  let acc = ${initVal};`, '  for (const x of arr) {', `    ${rule.jsStep}`, '  }', '  return acc;', '}'].join('\n'),
              exec: (callArgs) => { let acc = initVal; for (const x of callArgs[0]) acc = rule.fn(acc, x); return acc; }
            };
          }
        }
      }
    }

    if (arity === 1 && examples.length >= 4 && examples.every(e => Number.isInteger(e.args[0]) && e.args[0] >= 0 && e.args[0] <= 40 && Number.isInteger(e.output))) {
      const sortedEx = examples.slice().sort((a, b) => a.args[0] - b.args[0]);
      const baseN = sortedEx[0].args[0];
      if ((baseN === 0 || baseN === 1) && sortedEx[1].args[0] === baseN + 1) {
        const fBase0 = sortedEx[0].output, fBase1 = sortedEx[1].output;

        for (let c1 = -3; c1 <= 5; c1++) {
          if (c1 === 0) continue;
          for (let c2 = -3; c2 <= 3; c2++) {
            for (let c3 = -5; c3 <= 5; c3++) {
              if (c1 === 1 && c2 === 0) continue;
              const evalRec1 = (n) => {
                if (n === baseN) return fBase0;
                let prev = fBase0;
                for (let i = baseN + 1; i <= n; i++) {
                  prev = c1 * prev + c2 * i + c3;
                  if (Math.abs(prev) > 1e13) return NaN;
                }
                return prev;
              };
              if (sortedEx.every(ex => evalRec1(ex.args[0]) === ex.output)) {
                const terms = [];
                if (c1 !== 0) terms.push(c1 === 1 ? 'dp' : `${c1} * dp`);
                if (c2 !== 0) terms.push(c2 === 1 ? 'i' : (c2 === -1 ? '-i' : `${c2} * i`));
                if (c3 !== 0) terms.push(String(c3));
                const rhs = terms.join(' + ').replace(/\+ -/g, '- ') || '0';
                return {
                  ok: true,
                  engine: 'dp_recurrence_v12',
                  note: `1차 점화식 DP 루프 발견: f(i) = ${rhs} (f(${baseN})=${fBase0})`,
                  params: ['n'],
                  pyExpr: `dp = ${rhs}`,
                  pyCode: ['def solution(n):', `    dp = ${fBase0}`, `    for i in range(${baseN + 1}, n + 1):`, `        dp = ${rhs}`, '    return dp'].join('\n'),
                  jsCode: ['function solution(n) {', `  let dp = ${fBase0};`, `  for (let i = ${baseN + 1}; i <= n; i++) {`, `    dp = ${rhs};`, '  }', '  return dp;', '}'].join('\n'),
                  exec: a => evalRec1(a[0])
                };
              }
            }
          }
        }

        if (examples.length >= 5) {
          for (let c1 = -3; c1 <= 4; c1++) {
            for (let c2 = -3; c2 <= 4; c2++) {
              if (c2 === 0) continue;
              for (let c3 = -3; c3 <= 3; c3++) {
                const evalRec2 = (n) => {
                  if (n === baseN) return fBase0;
                  if (n === baseN + 1) return fBase1;
                  let p2 = fBase0, p1 = fBase1;
                  for (let i = baseN + 2; i <= n; i++) {
                    const nxt = c1 * p1 + c2 * p2 + c3;
                    if (Math.abs(nxt) > 1e13) return NaN;
                    p2 = p1; p1 = nxt;
                  }
                  return p1;
                };
                if (sortedEx.every(ex => evalRec2(ex.args[0]) === ex.output)) {
                  const terms = [];
                  if (c1 !== 0) terms.push(c1 === 1 ? 'prev1' : (c1 === -1 ? '-prev1' : `${c1} * prev1`));
                  if (c2 !== 0) terms.push(c2 === 1 ? 'prev2' : (c2 === -1 ? '-prev2' : `${c2} * prev2`));
                  if (c3 !== 0) terms.push(String(c3));
                  const rhs = terms.join(' + ').replace(/\+ -/g, '- ');
                  return {
                    ok: true,
                    engine: 'dp_recurrence_v12',
                    note: `2차 점화식 DP 루프 발견: f(i) = ${rhs} (초기값 ${fBase0}, ${fBase1})`,
                    params: ['n'],
                    pyExpr: `cur = ${rhs}`,
                    pyCode: ['def solution(n):', `    if n <= ${baseN}:`, `        return ${fBase0}`, `    prev2, prev1 = ${fBase0}, ${fBase1}`, `    for _ in range(${baseN + 2}, n + 1):`, `        prev2, prev1 = prev1, ${rhs}`, '    return prev1'].join('\n'),
                    jsCode: ['function solution(n) {', `  if (n <= ${baseN}) return ${fBase0};`, `  let prev2 = ${fBase0}, prev1 = ${fBase1};`, `  for (let i = ${baseN + 2}; i <= n; i++) {`, `    const nxt = ${rhs};`, '    prev2 = prev1;', '    prev1 = nxt;', '  }', '  return prev1;', '}'].join('\n'),
                    exec: a => evalRec2(a[0])
                  };
                }
              }
            }
          }
        }
      }
    }
    return null;
  }

  /* ---------------- Engine 2A: Unified Bottom-Up Observational + String + Recurrence + STUN Synthesizer ---------------- */
  function obsSignature(vals) {
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (v === undefined || v === null) return null;
      if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v) > 1e12)) return null;
      if (Array.isArray(v) && v.length > 200) return null;
      if (typeof v === 'string' && v.length > 500) return null;
    }
    try { return JSON.stringify(vals); } catch (_) { return null; }
  }

  function extractHintConstants(examples, promptText) {
    const set = new Set([0, 1, 2, 3, 4, 5, 7, 10]);
    const nums = String(promptText || '').match(/-?\d+/g) || [];
    for (const ns of nums) {
      const v = Number(ns);
      if (Number.isInteger(v) && Math.abs(v) <= 1000) set.add(v);
    }
    return Array.from(set).slice(0, 12);
  }

  function digitsOfInt(n) { return Number.isInteger(n) ? String(Math.abs(n)).split('').map(Number) : null; }
  function divisorsOfInt(n) {
    if (!Number.isInteger(n) || n <= 0 || n > 5000) return null;
    const out = [];
    for (let i = 1; i <= n; i++) if (n % i === 0) out.push(i);
    return out;
  }

  /* ---------------- Engine 2D: Bitmask Set-Cover Compound Boolean (A and B / A and B and C) I/O Synthesizer ---------------- */
  function buildAtomicPredPoolForIO(varName, sampleNums) {
    const v = varName;
    const preds = [
      { id: 'even', helpers: [], py: `${v} % 2 == 0`, js: `${v} % 2 === 0`, fn: x => x % 2 === 0, cost: 2 },
      { id: 'odd', helpers: [], py: `${v} % 2 != 0`, js: `${v} % 2 !== 0`, fn: x => x % 2 !== 0, cost: 2 },
      { id: 'pos', helpers: [], py: `${v} > 0`, js: `${v} > 0`, fn: x => x > 0, cost: 2 },
      { id: 'neg', helpers: [], py: `${v} < 0`, js: `${v} < 0`, fn: x => x < 0, cost: 2 },
      { id: 'm3', helpers: [], py: `${v} % 3 == 0`, js: `${v} % 3 === 0`, fn: x => x % 3 === 0, cost: 2 },
      { id: 'nm3', helpers: [], py: `${v} % 3 != 0`, js: `${v} % 3 !== 0`, fn: x => x % 3 !== 0, cost: 2 },
      { id: 'm5', helpers: [], py: `${v} % 5 == 0`, js: `${v} % 5 === 0`, fn: x => x % 5 === 0, cost: 2 },
      { id: 'nm5', helpers: [], py: `${v} % 5 != 0`, js: `${v} % 5 !== 0`, fn: x => x % 5 !== 0, cost: 2 },
      { id: 'm7', helpers: [], py: `${v} % 7 == 0`, js: `${v} % 7 === 0`, fn: x => x % 7 === 0, cost: 2 },
      { id: 'prime', helpers: ['is_prime'], py: `is_prime(${v})`, js: `is_prime(${v})`, fn: x => evalHelperBuiltin('is_prime', x), cost: 3 },
      { id: 'nprime', helpers: ['is_prime'], py: `not is_prime(${v})`, js: `!is_prime(${v})`, fn: x => !evalHelperBuiltin('is_prime', x), cost: 3 },
      { id: 'palin', helpers: ['is_palin'], py: `is_palin(${v})`, js: `is_palin(${v})`, fn: x => evalHelperBuiltin('is_palin', x), cost: 3 },
      { id: 'square', helpers: ['is_square'], py: `is_square(${v})`, js: `is_square(${v})`, fn: x => evalHelperBuiltin('is_square', x), cost: 3 },
      { id: 'dsum_ge5', helpers: ['digit_sum'], py: `digit_sum(${v}) >= 5`, js: `digit_sum(${v}) >= 5`, fn: x => evalHelperBuiltin('digit_sum', x) >= 5, cost: 3 },
      { id: 'dsum_ge10', helpers: ['digit_sum'], py: `digit_sum(${v}) >= 10`, js: `digit_sum(${v}) >= 10`, fn: x => evalHelperBuiltin('digit_sum', x) >= 10, cost: 3 },
      { id: 'dsum_even', helpers: ['digit_sum'], py: `digit_sum(${v}) % 2 == 0`, js: `digit_sum(${v}) % 2 === 0`, fn: x => evalHelperBuiltin('digit_sum', x) % 2 === 0, cost: 4 }
    ];
    const thresholds = new Set([5, 10, 15, 20, 50, 100]);
    for (const n of sampleNums) {
      if (Number.isInteger(n) && Math.abs(n) <= 500) {
        thresholds.add(n);
      }
    }
    for (const k of Array.from(thresholds).slice(0, 10)) {
      preds.push(
        { id: `gt_${k}`, helpers: [], py: `${v} > ${k}`, js: `${v} > ${k}`, fn: x => x > k, cost: 2 },
        { id: `ge_${k}`, helpers: [], py: `${v} >= ${k}`, js: `${v} >= ${k}`, fn: x => x >= k, cost: 2 },
        { id: `lt_${k}`, helpers: [], py: `${v} < ${k}`, js: `${v} < ${k}`, fn: x => x < k, cost: 2 },
        { id: `le_${k}`, helpers: [], py: `${v} <= ${k}`, js: `${v} <= ${k}`, fn: x => x <= k, cost: 2 }
      );
    }
    return preds;
  }

  function findExactBooleanCover(items, targetBits, preds) {
    const N = items.length;
    if (N === 0) return null;
    const allOnes = (1n << BigInt(N)) - 1n;
    let targetMask = 0n;
    for (let i = 0; i < N; i++) if (targetBits[i]) targetMask |= (1n << BigInt(i));
    if (targetMask === 0n || targetMask === allOnes) return null;

    // Deduplicate observationally identical atomic masks (keep lowest cost)
    const byMask = new Map();
    for (const p of preds) {
      let m = 0n;
      for (let i = 0; i < N; i++) if (p.fn(items[i])) m |= (1n << BigInt(i));
      if (m === 0n || m === allOnes) continue;
      if (m === targetMask) return { py: p.py, js: p.js, helpers: p.helpers, fn: p.fn, clauses: 1 };
      const prev = byMask.get(m);
      if (!prev || p.cost < prev.cost) byMask.set(m, Object.assign({ mask: m }, p));
    }
    const uniq = Array.from(byMask.values()).sort((a, b) => a.cost - b.cost);
    const M = uniq.length;

    // 2-clause: A and B / A or B
    for (let i = 0; i < M; i++) {
      const A = uniq[i];
      for (let j = i + 1; j < M; j++) {
        const B = uniq[j];
        if ((A.mask & B.mask) === targetMask) {
          return {
            py: `${A.py} and ${B.py}`, js: `${A.js} && ${B.js}`,
            helpers: Array.from(new Set([...A.helpers, ...B.helpers])),
            fn: x => A.fn(x) && B.fn(x), clauses: 2
          };
        }
        if ((A.mask | B.mask) === targetMask) {
          return {
            py: `${A.py} or ${B.py}`, js: `${A.js} || ${B.js}`,
            helpers: Array.from(new Set([...A.helpers, ...B.helpers])),
            fn: x => A.fn(x) || B.fn(x), clauses: 2
          };
        }
      }
    }

    // 3-clause: A and B and C / (A or B) and C
    for (let i = 0; i < M; i++) {
      const A = uniq[i];
      for (let j = i + 1; j < M; j++) {
        const B = uniq[j];
        const abAnd = A.mask & B.mask;
        const abOr = A.mask | B.mask;
        for (let k = j + 1; k < M; k++) {
          const C = uniq[k];
          if ((abAnd & C.mask) === targetMask) {
            return {
              py: `${A.py} and ${B.py} and ${C.py}`, js: `${A.js} && ${B.js} && ${C.js}`,
              helpers: Array.from(new Set([...A.helpers, ...B.helpers, ...C.helpers])),
              fn: x => A.fn(x) && B.fn(x) && C.fn(x), clauses: 3
            };
          }
          if ((abOr & C.mask) === targetMask) {
            return {
              py: `(${A.py} or ${B.py}) and ${C.py}`, js: `(${A.js} || ${B.js}) && ${C.js}`,
              helpers: Array.from(new Set([...A.helpers, ...B.helpers, ...C.helpers])),
              fn: x => (A.fn(x) || B.fn(x)) && C.fn(x), clauses: 3
            };
          }
        }
      }
    }
    return null;
  }

  function synthesizeCompoundFilterByIO(examples) {
    if (!Array.isArray(examples) || examples.length < 2) return null;
    if (examples[0].args.length !== 1) return null;

    // 1. Subsequence array filter: arr -> arr (where output is an exact order-preserving subsequence with unique-per-value membership)
    if (examples.every(e => Array.isArray(e.args[0]) && e.args[0].every(Number.isInteger) && Array.isArray(e.output) && e.output.every(Number.isInteger))) {
      const items = [], bits = [];
      let validSubseq = true;
      for (const ex of examples) {
        const inp = ex.args[0], out = ex.output;
        let oi = 0;
        const keptIdx = new Set();
        for (let ii = 0; ii < inp.length; ii++) {
          if (oi < out.length && inp[ii] === out[oi]) { keptIdx.add(ii); oi++; }
        }
        if (oi !== out.length) { validSubseq = false; break; }
        // Check value consistency (if same value v is both kept and dropped, it's positional, not a value predicate!)
        const valState = new Map();
        for (let ii = 0; ii < inp.length; ii++) {
          const keep = keptIdx.has(ii);
          if (valState.has(inp[ii]) && valState.get(inp[ii]) !== keep) { validSubseq = false; break; }
          valState.set(inp[ii], keep);
          items.push(inp[ii]);
          bits.push(keep);
        }
        if (!validSubseq) break;
      }
      if (validSubseq && items.length >= 4) {
        const preds = buildAtomicPredPoolForIO('x', items);
        const cov = findExactBooleanCover(items, bits, preds);
        if (cov) {
          const pyHelpers = cov.helpers.length ? cov.helpers.map(h => HELPER_PY[h]).join('\n\n') + '\n\n' : '';
          const jsHelpers = cov.helpers.length ? cov.helpers.map(h => HELPER_JS[h]).join('\n\n') + '\n\n' : '';
          return {
            ok: true,
            engine: 'compound_bool_io_v14',
            note: `다중 조건 비트마스크 집합덮개 합성 (${cov.clauses}-조건)`,
            distinctBehaviors: preds.length,
            params: ['arr'],
            pyExpr: `[x for x in arr if ${cov.py}]`,
            pyCode: `${pyHelpers}def solution(arr):\n    return [x for x in arr if ${cov.py}]`,
            jsCode: `${jsHelpers}function solution(arr) {\n  return arr.filter(x => ${cov.js});\n}`,
            exec: a => a[0].filter(cov.fn)
          };
        }
      }
    }

    // 2. Scalar boolean classification: int -> bool
    if (examples.length >= 4 && examples.every(e => Number.isInteger(e.args[0]) && typeof e.output === 'boolean')) {
      const items = examples.map(e => e.args[0]);
      const bits = examples.map(e => e.output);
      const preds = buildAtomicPredPoolForIO('n', items);
      const cov = findExactBooleanCover(items, bits, preds);
      if (cov) {
        const pyHelpers = cov.helpers.length ? cov.helpers.map(h => HELPER_PY[h]).join('\n\n') + '\n\n' : '';
        const jsHelpers = cov.helpers.length ? cov.helpers.map(h => HELPER_JS[h]).join('\n\n') + '\n\n' : '';
        return {
          ok: true,
          engine: 'compound_bool_io_v14',
          note: `스칼라 다중 불리언 규칙 합성 (${cov.clauses}-조건)`,
          distinctBehaviors: preds.length,
          params: ['n'],
          pyExpr: cov.py,
          pyCode: `${pyHelpers}def solution(n):\n    return ${cov.py}`,
          jsCode: `${jsHelpers}function solution(n) {\n  return Boolean(${cov.js});\n}`,
          exec: a => Boolean(cov.fn(a[0]))
        };
      }
    }

    return null;
  }

  function synthesizeFromScratchByIO(examples, promptText) {
    if (!Array.isArray(examples) || examples.length < 2) return null;

    // String-to-String synthesis first when examples map string -> string!
    if (examples[0].args.length === 1 && typeof examples[0].args[0] === 'string' && typeof examples[0].output === 'string') {
      const strSynth = synthesizeStringASTByIO(examples);
      if (strSynth && strSynth.ok) return strSynth;
    }

    // Compound Boolean Bitmask Set-Cover (A and B / A and B and C) on array filter or scalar bool!
    if (examples[0].args.length === 1 && (Array.isArray(examples[0].output) || typeof examples[0].output === 'boolean')) {
      const boolSynth = synthesizeCompoundFilterByIO(examples);
      if (boolSynth && boolSynth.ok) return boolSynth;
    }

    const arity = examples[0].args.length;
    if (arity < 1 || arity > 4) return null;
    if (!examples.every(e => Array.isArray(e.args) && e.args.length === arity)) return null;

    const paramNames = ['a', 'b', 'c', 'd'].slice(0, arity);
    if (arity === 1) {
      const a0 = examples[0].args[0];
      paramNames[0] = Array.isArray(a0) ? 'arr' : (typeof a0 === 'string' ? 's' : 'n');
    }

    const targetVals = examples.map(e => e.output);
    const seen = new Map();
    const pool = [];
    let evaluatedNodes = 0;

    function usesAllParams(pyCodeExpr) {
      if (arity <= 1) return true;
      return paramNames.every(p => new RegExp('\\b' + p + '\\b').test(pyCodeExpr));
    }

    function register(exprObj) {
      evaluatedNodes++;
      const sig = obsSignature(exprObj.vals);
      if (!sig) return false;
      const prev = seen.get(sig);
      if (!prev || exprObj.cost < prev.cost) {
        seen.set(sig, exprObj);
        if (!prev) pool.push(exprObj);
      }
      return examples.every((ex, idx) => deepEq(exprObj.vals[idx], targetVals[idx])) && usesAllParams(exprObj.py);
    }

    function wrapMatch(exprObj, note) {
      const paramsStr = paramNames.join(', ');
      return {
        ok: true,
        engine: 'bottom_up_stun_ast',
        note: note || 'Bottom-Up Observational AST',
        evaluatedNodes,
        distinctBehaviors: seen.size,
        params: paramNames,
        pyExpr: exprObj.py,
        jsExpr: exprObj.js,
        pyCode: `def solution(${paramsStr}):\n    return ${exprObj.py}`,
        jsCode: `function solution(${paramsStr}) {\n  return ${exprObj.js};\n}`,
        exec: (callArgs) => exprObj.evalFn(callArgs)
      };
    }

    for (let i = 0; i < arity; i++) {
      const pName = paramNames[i], vals = examples.map(e => e.args[i]);
      const tp = Array.isArray(vals[0]) ? 'arr' : typeof vals[0];
      const obj = { vals, cost: 1, type: tp, py: pName, js: pName, evalFn: a => a[i] };
      if (register(obj)) return wrapMatch(obj);
    }

    const consts = extractHintConstants(examples, promptText);
    for (const c of consts) {
      const obj = { vals: examples.map(() => c), cost: 1, type: 'number', isConst: true, py: String(c), js: String(c), evalFn: () => c };
      if (register(obj)) return wrapMatch(obj);
    }

    const baseItems = pool.filter(u => !u.isConst);
    for (const u of baseItems) {
      if (u.type === 'number' && u.vals.every(v => Number.isInteger(v))) {
        const absObj = { vals: u.vals.map(v => Math.abs(v)), cost: u.cost + 1, type: 'number', py: `abs(${u.py})`, js: `Math.abs(${u.js})`, evalFn: a => Math.abs(u.evalFn(a)) };
        if (register(absObj)) return wrapMatch(absObj);

        const dVals = u.vals.map(digitsOfInt);
        if (dVals.every(Boolean)) {
          const digObj = { vals: dVals, cost: u.cost + 2, type: 'arr', py: `[int(ch) for ch in str(abs(${u.py}))]`, js: `String(Math.abs(${u.js})).split('').map(Number)`, evalFn: a => digitsOfInt(u.evalFn(a)) };
          if (register(digObj)) return wrapMatch(digObj);
        }

        if (u.vals.every(v => v > 0 && v <= 5000)) {
          const divVals = u.vals.map(divisorsOfInt);
          if (divVals.every(Boolean)) {
            const divObj = { vals: divVals, cost: u.cost + 3, type: 'arr', py: `[d for d in range(1, ${u.py} + 1) if ${u.py} % d == 0]`, js: `Array.from({ length: ${u.js} }, (_, i) => i + 1).filter(d => (${u.js}) % d === 0)`, evalFn: a => divisorsOfInt(u.evalFn(a)) };
            if (register(divObj)) return wrapMatch(divObj);
          }
        }
      }
      if (u.type === 'string') {
        const lenObj = { vals: u.vals.map(s => String(s).length), cost: u.cost + 1, type: 'number', py: `len(${u.py})`, js: `${u.js}.length`, evalFn: a => String(u.evalFn(a)).length };
        if (register(lenObj)) return wrapMatch(lenObj);
      }
    }

    const arrNodes = pool.filter(x => x.type === 'arr' && x.vals.every(v => Array.isArray(v) && v.every(e => typeof e === 'number')));
    const elemFilters = [
      { id: 'all', py: null, js: null, fn: () => true, cost: 0 },
      { id: 'even', py: 'x % 2 == 0', js: 'x % 2 === 0', fn: x => x % 2 === 0, cost: 2 },
      { id: 'odd', py: 'x % 2 != 0', js: 'x % 2 !== 0', fn: x => x % 2 !== 0, cost: 2 },
      { id: 'pos', py: 'x > 0', js: 'x > 0', fn: x => x > 0, cost: 2 },
      { id: 'mult3', py: 'x % 3 == 0', js: 'x % 3 === 0', fn: x => x % 3 === 0, cost: 2 }
    ];
    const elemMaps = [
      { id: 'id', py: 'x', js: 'x', fn: x => x, cost: 0 },
      { id: 'sq', py: 'x * x', js: 'x * x', fn: x => x * x, cost: 1 },
      { id: 'cube', py: 'x * x * x', js: 'x * x * x', fn: x => x * x * x, cost: 2 },
      { id: 'abs', py: 'abs(x)', js: 'Math.abs(x)', fn: x => Math.abs(x), cost: 1 },
      { id: 'dbl1', py: '2 * x + 1', js: '2 * x + 1', fn: x => 2 * x + 1, cost: 2 }
    ];

    for (const an of arrNodes) {
      if (register({ vals: an.vals.map(a => a.length), cost: an.cost + 1, type: 'number', py: `len(${an.py})`, js: `(${an.js}).length`, evalFn: a => an.evalFn(a).length })) {
        return wrapMatch(seen.get(obsSignature(an.vals.map(a => a.length))));
      }
      for (const fl of elemFilters) {
        for (const mp of elemMaps) {
          const listVals = an.vals.map(arr => arr.filter(fl.fn).map(mp.fn));
          const pyComp = fl.py ? `[${mp.py} for x in ${an.py} if ${fl.py}]` : (mp.id === 'id' ? `${an.py}` : `[${mp.py} for x in ${an.py}]`);
          const jsComp = `(${an.js})` + (fl.js ? `.filter(x => ${fl.js})` : '') + (mp.id !== 'id' ? `.map(x => ${mp.js})` : '');
          const listObj = { vals: listVals, cost: an.cost + fl.cost + mp.cost + 1, type: 'arr', py: pyComp, js: jsComp, evalFn: a => an.evalFn(a).filter(fl.fn).map(mp.fn) };
          if (register(listObj)) return wrapMatch(listObj);

          const sumVals = listVals.map(arr => arr.reduce((s, v) => s + v, 0));
          const sumObj = { vals: sumVals, cost: listObj.cost + 1, type: 'number', py: `sum(${pyComp})`, js: `${jsComp}.reduce((acc, v) => acc + v, 0)`, evalFn: a => listObj.evalFn(a).reduce((s, v) => s + v, 0) };
          if (register(sumObj)) return wrapMatch(sumObj);
        }
      }
    }

    const BIN_OPS = [
      { op: '+', comm: true, py: (l, r) => `(${l} + ${r})`, js: (l, r) => `(${l} + ${r})`, fn: (l, r) => l + r, cost: 1 },
      { op: '-', comm: false, py: (l, r) => `(${l} - ${r})`, js: (l, r) => `(${l} - ${r})`, fn: (l, r) => l - r, cost: 1 },
      { op: '*', comm: true, py: (l, r) => `(${l} * ${r})`, js: (l, r) => `(${l} * ${r})`, fn: (l, r) => l * r, cost: 1 },
      { op: '//', comm: false, py: (l, r) => `(${l} // ${r})`, js: (l, r) => `Math.floor(${l} / ${r})`, fn: (l, r) => (r === 0 ? null : pyFloorDiv(l, r)), cost: 2 },
      { op: '%', comm: false, py: (l, r) => `(${l} % ${r})`, js: (l, r) => `(((${l} % ${r}) + ${r}) % ${r})`, fn: (l, r) => (r <= 0 ? null : pyMod(l, r)), cost: 2 },
      { op: '^', comm: true, py: (l, r) => `(${l} ^ ${r})`, js: (l, r) => `(${l} ^ ${r})`, fn: (l, r) => (Number.isInteger(l) && Number.isInteger(r) ? (l ^ r) : null), cost: 3 },
      { op: '&', comm: true, py: (l, r) => `(${l} & ${r})`, js: (l, r) => `(${l} & ${r})`, fn: (l, r) => (Number.isInteger(l) && Number.isInteger(r) ? (l & r) : null), cost: 3 },
      { op: 'max', comm: true, py: (l, r) => `max(${l}, ${r})`, js: (l, r) => `Math.max(${l}, ${r})`, fn: (l, r) => Math.max(l, r), cost: 3 },
      { op: 'min', comm: true, py: (l, r) => `min(${l}, ${r})`, js: (l, r) => `Math.min(${l}, ${r})`, fn: (l, r) => Math.min(l, r), cost: 3 }
    ];

    for (let round = 0; round < 3; round++) {
      const allNums = Array.from(seen.values())
        .filter(e => e.type === 'number' && e.cost <= (round === 0 ? 2 : round === 1 ? 4 : 6))
        .sort((a, b) => a.cost - b.cost || a.py.length - b.py.length);
      const leftPool = round === 2
        ? allNums.filter(e => !e.isConst && e.cost >= 5 && e.cost <= 6).slice(0, 450)
        : allNums.slice(0, round === 0 ? 32 : 110);
      const rightPool = round === 2 ? allNums.filter(e => e.cost <= 2).slice(0, 16) : leftPool;

      for (let i = 0; i < leftPool.length; i++) {
        const L = leftPool[i];
        for (let j = 0; j < rightPool.length; j++) {
          const R = rightPool[j];
          if (L.isConst && R.isConst) continue;
          if (L.cost + R.cost > (round === 2 ? 8 : 7)) continue;
          for (const bop of BIN_OPS) {
            if (round < 2 && bop.comm && j < i) continue;
            let valid = true;
            const outVals = new Array(examples.length);
            for (let k = 0; k < examples.length; k++) {
              const v = bop.fn(L.vals[k], R.vals[k]);
              if (v === null || !Number.isFinite(v) || Math.abs(v) > 1e11) { valid = false; break; }
              outVals[k] = v;
            }
            if (!valid) continue;
            const cand = {
              vals: outVals, cost: L.cost + R.cost + bop.cost, type: 'number', isConst: false,
              py: bop.py(L.py, R.py), js: bop.js(L.js, R.js), evalFn: a => bop.fn(L.evalFn(a), R.evalFn(a))
            };
            if (register(cand)) return wrapMatch(cand);
          }
        }
      }
    }

    const loopSynth = synthesizeStatefulFoldOrRecurrence(examples);
    if (loopSynth && loopSynth.ok) {
      loopSynth.distinctBehaviors = seen.size;
      return loopSynth;
    }

    if (examples.length >= 3) {
      const sortedPool = Array.from(seen.values()).sort((a, b) => a.cost - b.cost);
      const predicates = [];
      for (let i = 0; i < arity; i++) {
        const pn = paramNames[i], v0 = examples[0].args[i];
        if (typeof v0 === 'number') {
          predicates.push(
            { py: `${pn} % 2 == 0`, js: `${pn} % 2 === 0`, fn: a => a[i] % 2 === 0 },
            { py: `${pn} % 3 == 0`, js: `${pn} % 3 === 0`, fn: a => a[i] % 3 === 0 },
            { py: `${pn} >= 0`, js: `${pn} >= 0`, fn: a => a[i] >= 0 },
            { py: `${pn} > 0`, js: `${pn} > 0`, fn: a => a[i] > 0 }
          );
          for (const k of consts) {
            if (k !== 0) {
              predicates.push({ py: `${pn} >= ${k}`, js: `${pn} >= ${k}`, fn: a => a[i] >= k });
              predicates.push({ py: `${pn} == ${k}`, js: `${pn} === ${k}`, fn: a => a[i] === k });
            }
          }
          if (arity >= 2 && typeof examples[0].args[(i + 1) % arity] === 'number') {
            const j = (i + 1) % arity, pn2 = paramNames[j];
            predicates.push(
              { py: `${pn} >= ${pn2}`, js: `${pn} >= ${pn2}`, fn: a => a[i] >= a[j] },
              { py: `${pn} == ${pn2}`, js: `${pn} === ${pn2}`, fn: a => a[i] === a[j] }
            );
          }
        }
      }

      for (const pred of predicates) {
        const mask = examples.map(ex => Boolean(pred.fn(ex.args)));
        const tCount = mask.filter(Boolean).length;
        if (tCount === 0 || tCount === examples.length) continue;

        let thenExpr = null, elseExpr = null;
        for (const expr of sortedPool) {
          if (!thenExpr && examples.every((ex, idx) => !mask[idx] || deepEq(expr.vals[idx], targetVals[idx]))) thenExpr = expr;
          if (!elseExpr && examples.every((ex, idx) => mask[idx] || deepEq(expr.vals[idx], targetVals[idx]))) elseExpr = expr;
          if (thenExpr && elseExpr) break;
        }

        if (thenExpr && elseExpr) {
          const paramsStr = paramNames.join(', ');
          return {
            ok: true,
            engine: 'bottom_up_stun_ast',
            note: `STUN 조건 분기 합성 (if ${pred.py})`,
            evaluatedNodes,
            distinctBehaviors: seen.size,
            params: paramNames,
            pyExpr: `${thenExpr.py} if ${pred.py} else ${elseExpr.py}`,
            jsExpr: `(${pred.js}) ? (${thenExpr.js}) : (${elseExpr.js})`,
            pyCode: [`def solution(${paramsStr}):`, `    if ${pred.py}:`, `        return ${thenExpr.py}`, `    else:`, `        return ${elseExpr.py}`].join('\n'),
            jsCode: [`function solution(${paramsStr}) {`, `  if (${pred.js}) {`, `    return ${thenExpr.js};`, `  } else {`, `    return ${elseExpr.js};`, `  }`, `}`].join('\n'),
            exec: (callArgs) => (pred.fn(callArgs) ? thenExpr.evalFn(callArgs) : elseExpr.evalFn(callArgs))
          };
        }
      }
    }

    return null;
  }

  /* ---------------- Engine 1B: Unbounded N-ary Boolean Clause Parser, Neural Auditor & AST Composer ---------------- */
  function parseAtomicKoreanClause(rawClause, varTok, isStringDom) {
    const c = String(rawClause || '').trim();
    if (!c) return null;
    const neg = /(?:아니|아닌|않|제외)/.test(c);

    if (isStringDom) {
      if (/자음/.test(c)) {
        const base = ['ch', '.isalpha', '(', ')', 'and', 'ch', '.lower', '(', ')', 'not', 'in', "'aeiou'"];
        return { sig: neg ? 'not_cons' : 'cons', toks: neg ? ['not', '(', ...base, ')'] : base };
      }
      if (/모음/.test(c)) {
        return {
          sig: neg ? 'not_vowel' : 'vowel',
          toks: neg ? ['ch', '.lower', '(', ')', 'not', 'in', "'aeiou'"] : ['ch', '.lower', '(', ')', 'in', "'aeiou'"]
        };
      }
      if (/영문자|알파벳/.test(c)) {
        return { sig: neg ? 'not_alpha' : 'alpha', toks: neg ? ['not', 'ch', '.isalpha', '(', ')'] : ['ch', '.isalpha', '(', ')'] };
      }
      if (/숫자/.test(c)) {
        return { sig: neg ? 'not_digit' : 'digit', toks: neg ? ['not', 'ch', '.isdigit', '(', ')'] : ['ch', '.isdigit', '(', ')'] };
      }
      if (/소문자/.test(c)) {
        return { sig: neg ? 'not_lower' : 'lower', toks: ['ch', neg ? '!=' : '==', 'ch', '.lower', '(', ')'] };
      }
      if (/대문자/.test(c)) {
        return { sig: neg ? 'not_upper' : 'upper', toks: ['ch', neg ? '!=' : '==', 'ch', '.upper', '(', ')'] };
      }
      if (/공백/.test(c)) {
        return { sig: neg ? 'not_space' : 'space', toks: ['ch', neg ? '!=' : '==', "' '"] };
      }
      return null;
    }

    const v = varTok;
    // 1. digit_sum(x) predicates
    if (/자릿수\s*합|자리\s*숫자.*합/.test(c)) {
      if (/짝수/.test(c)) return { sig: 'dsum_even', toks: ['digit_sum', '(', v, ')', '%', '2', neg ? '!=' : '==', '0'] };
      if (/홀수/.test(c)) return { sig: 'dsum_odd', toks: ['digit_sum', '(', v, ')', '%', '2', neg ? '==' : '!=', '0'] };
      const km = c.match(/-?\d+/);
      if (km) {
        const k = km[0];
        let op = neg ? '!=' : '==';
        if (/이상|크거나\s*같/.test(c)) op = neg ? '<' : '>=';
        else if (/이하|작거나\s*같/.test(c)) op = neg ? '>' : '<=';
        else if (/초과|보다\s*(?:크|큰)/.test(c)) op = neg ? '<=' : '>';
        else if (/미만|보다\s*(?:작|작은)/.test(c)) op = neg ? '>=' : '<';
        return { sig: `dsum_${op}_${k}`, toks: ['digit_sum', '(', v, ')', op, k] };
      }
    }

    // 2. Remainder modulo: K로 나눈 나머지가 R
    const remM = c.match(/(-?\d+)\s*(?:으로|로)\s*나눈\s*나머지가?\s*(-?\d+)/);
    if (remM) {
      const op = neg ? '!=' : '==';
      return { sig: `rem_${remM[1]}_${op}_${remM[2]}`, toks: [v, '%', remM[1], op, remM[2]] };
    }

    // 3. Divisibility / Multiple: K의 배수 / K로 나누어떨어지
    const multM = c.match(/(-?\d+)\s*(?:의\s*배수|(?:으로|로)\s*나누어\s*떨어지)/);
    if (multM) {
      const op = neg ? '!=' : '==';
      return { sig: `mult_${multM[1]}_${op}`, toks: [v, '%', multM[1], op, '0'] };
    }

    // 4. Numeric comparison bounds
    const numM = c.match(/-?\d+/);
    if (numM) {
      const k = numM[0];
      if (/이상|크거나\s*같/.test(c)) { const op = neg ? '<' : '>='; return { sig: `cmp_${op}_${k}`, toks: [v, op, k] }; }
      if (/이하|작거나\s*같/.test(c)) { const op = neg ? '>' : '<='; return { sig: `cmp_${op}_${k}`, toks: [v, op, k] }; }
      if (/초과|보다\s*(?:크|큰)/.test(c)) { const op = neg ? '<=' : '>'; return { sig: `cmp_${op}_${k}`, toks: [v, op, k] }; }
      if (/미만|보다\s*(?:작|작은)/.test(c)) { const op = neg ? '>=' : '<'; return { sig: `cmp_${op}_${k}`, toks: [v, op, k] }; }
      if (/같|동일/.test(c)) { const op = neg ? '!=' : '=='; return { sig: `cmp_${op}_${k}`, toks: [v, op, k] }; }
      if (neg && /^\s*-?\d+\s*(?:이|가)?\s*(?:아니|아닌)/.test(c)) { return { sig: `cmp_!=_${k}`, toks: [v, '!=', k] }; }
    }

    // 5. Parity / Sign / Number-theoretic helpers
    if (/짝수/.test(c)) { const op = neg ? '!=' : '=='; return { sig: `parity_${op}`, toks: [v, '%', '2', op, '0'] }; }
    if (/홀수/.test(c)) { const op = neg ? '==' : '!='; return { sig: `parity_${op}`, toks: [v, '%', '2', op, '0'] }; }
    if (/양수/.test(c)) { const op = neg ? '<=' : '>'; return { sig: `sign_${op}`, toks: [v, op, '0'] }; }
    if (/음수/.test(c)) { const op = neg ? '>=' : '<'; return { sig: `sign_${op}`, toks: [v, op, '0'] }; }
    if (/소수/.test(c)) return { sig: neg ? 'not_prime' : 'prime', toks: neg ? ['not', 'is_prime', '(', v, ')'] : ['is_prime', '(', v, ')'] };
    if (/회문수|대칭수|팰린드롬/.test(c)) return { sig: neg ? 'not_palin' : 'palin', toks: neg ? ['not', 'is_palin', '(', v, ')'] : ['is_palin', '(', v, ')'] };
    if (/완전\s*제곱수|제곱수/.test(c)) return { sig: neg ? 'not_square' : 'square', toks: neg ? ['not', 'is_square', '(', v, ')'] : ['is_square', '(', v, ')'] };
    return null;
  }

  function tokenizeBooleanClauseSpan(spanText) {
    let s = String(spanText || '').trim();
    if (!s) return [];
    // Protect compound comparison words containing '거나'
    s = s.replace(/크거나\s*같/g, '이상').replace(/작거나\s*같/g, '이하');
    s = s.replace(/\(/g, ' \x01(\x01 ').replace(/\)/g, ' \x01)\x01 ');
    // Preserve negation stem on left side when splitting negated connectives!
    s = s.replace(/(아니|않)(?:고|으면서|면서|며)(?:\s*동시에)?/g, '$1 \x01AND\x01 ');
    s = s.replace(/(아니|않)거나/g, '$1 \x01OR\x01 ');
    s = s.replace(/(크|작|같|높|낮)고(?:\s*동시에)?(?![가-힣])/g, '$1 \x01AND\x01 ');
    s = s.replace(/(?:이거나|거나|(?<![가-힣0-9a-z_])또는(?![가-힣0-9a-z_])|\|\||\bor\b)/gi, ' \x01OR\x01 ');
    s = s.replace(/(?:이면서|이며|이고|면서|(?<![가-힣0-9a-z_])(?:그리고|동시에)(?![가-힣0-9a-z_])|&&|\band\b)/gi, ' \x01AND\x01 ');

    const rawParts = s.split('\x01').map(p => p.trim()).filter(Boolean);
    return rawParts;
  }

  function parseBooleanExprTokens(lexParts, varTok, isStringDom) {
    let p = 0;
    const atomicSigs = [];
    const opsUsed = [];

    function peek() { return lexParts[p]; }
    function next() { return lexParts[p++]; }

    function parseOrExpr() {
      let left = parseAndExpr();
      if (!left) return null;
      while (peek() === 'OR') {
        next();
        opsUsed.push('or');
        const right = parseAndExpr();
        if (!right) return null;
        left = { kind: 'or', toks: [...left.toks, 'or', ...right.toks] };
      }
      return left;
    }

    function parseAndExpr() {
      let left = parseFactor();
      if (!left) return null;
      while (peek() === 'AND') {
        next();
        opsUsed.push('and');
        const right = parseFactor();
        if (!right) return null;
        const lToks = left.kind === 'or' ? ['(', ...left.toks, ')'] : left.toks;
        const rToks = right.kind === 'or' ? ['(', ...right.toks, ')'] : right.toks;
        left = { kind: 'and', toks: [...lToks, 'and', ...rToks] };
      }
      return left;
    }

    function parseFactor() {
      if (peek() === '(') {
        next();
        const inner = parseOrExpr();
        if (!inner) return null;
        if (peek() === ')') next();
        return inner;
      }
      const raw = next();
      if (!raw || raw === ')' || raw === 'AND' || raw === 'OR') return null;
      const parsed = parseAtomicKoreanClause(raw, varTok, isStringDom);
      if (!parsed) return null;
      atomicSigs.push(parsed);
      return { kind: 'atom', toks: parsed.toks };
    }

    const root = parseOrExpr();
    if (!root || p < lexParts.length) return null;
    return { condToks: root.toks, atomicSigs, opsUsed };
  }

  function parseMultiClauseSpec(rawPrompt) {
    const t = String(rawPrompt || '').trim();
    if (!t) return null;
    if (/연속|카데인|마스킹|괄호|콜라츠|디지털\s*루트|최대공약수|유클리드/.test(t)) return null;

    // 1. Scalar Boolean Predicate: "정수 n이 10보다 크고 소수이면서 회문수인지 판별하는 함수"
    const scalarMatch = t.match(/^(?:파이썬으로\s*|자바스크립트로\s*)?(?:정수|자연수|숫자)\s*(?:n|x)?[이가은는]?\s+(.+?)(?:인지\s*(?:판별|검사|확인)|여부를?\s*(?:반환|구하))/);
    if (scalarMatch) {
      const lex = tokenizeBooleanClauseSpan(scalarMatch[1]);
      const parsed = parseBooleanExprTokens(lex, 'n', false);
      if (parsed && parsed.atomicSigs.length >= 2) {
        return {
          dom: 'SCALAR_BOOL',
          params: ['n'],
          condToks: parsed.condToks,
          atomicSigs: parsed.atomicSigs,
          opsUsed: parsed.opsUsed,
          trnToks: null,
          reducer: 'BOOL'
        };
      }
    }

    // 2. Detect Loop Domain
    let dom = null;
    let isStr = false;
    if (/(?:문자열|텍스트)\s*s?/.test(t) && /(?:글자|문자|알파벳|영문자|모음|자음)/.test(t)) {
      dom = 'STRING_S';
      isStr = true;
    } else if (/짝수\s*(?:번째\s*)?인덱스|0\s*,\s*2\s*,\s*4\s*번째/.test(t)) dom = 'EVEN_IDX_A';
    else if (/홀수\s*(?:번째\s*)?인덱스|1\s*,\s*3\s*,\s*5\s*번째/.test(t)) dom = 'ODD_IDX_A';
    else if (/약수/.test(t)) dom = 'DIVISORS_N';
    else if (/(?:n|정수|자연수|숫자)의\s*(?:각\s*)?(?:자릿수|자리\s*숫자)/.test(t)) dom = 'DIGITS_N';
    else if (/1\s*(?:부터|이상)\s*n/.test(t)) dom = 'RANGE_N';
    else if (/배열|리스트/.test(t)) dom = 'ARRAY_A';
    if (!dom) return null;

    // 3. Split Filter Span vs Tail Action Span
    const startMatch = t.match(/(?:중에서|가운데|(?:원소|숫자|자연수|정수|약수|자릿수|문자|글자)들?\s*중\s+|(?:배열|리스트|문자열|텍스트)\s*[as]?(?:의\s*(?:원소|각\s*숫자|원소들|문자))?\s*(?:중에서|에서)\s+)/);
    if (!startMatch) return null;
    const afterDomain = t.slice(startMatch.index + startMatch[0].length);

    const tailMatch = afterDomain.match(/\s*(?:인\s+|에\s*해당하는\s+|하는\s+)?(?:수|원소|값|숫자|것|항목|글자|문자)들?(?:만|을|를|의|이|가)?\s*(?:골라|추려|추출해|찾아|선별해|모두\s*|그대로\s*|각각\s*|제곱|세제곱|2제곱|3제곱|절댓값|각\s*자리|자릿수\s*합|-?\d+\s*배|-?\d+\s*\*?\s*x|대문자|소문자|\d+\s*(?:번|회)|더한|더해|합계|합산|합을|총합|개수|몇\s*개|몇\s*글자|리스트|배열|최댓값|최솟값|가장\s*(?:큰|작은)|하이픈|언더스코어|공백으로|이어붙|합친)/);
    if (!tailMatch || tailMatch.index <= 0) return null;

    let condSpan = afterDomain.slice(0, tailMatch.index).trim();
    // Strip trailing attributive suffix ('인', '하는', '되는', '같은' protected!)
    condSpan = condSpan.replace(/(?:에\s*해당하는|인)$/, '').trim();
    const tailSpan = afterDomain.slice(tailMatch.index);

    const lex = tokenizeBooleanClauseSpan(condSpan);
    const varTok = isStr ? 'ch' : 'x';
    const parsed = parseBooleanExprTokens(lex, varTok, isStr);
    if (!parsed) return null;

    // Determine Transform & Reducer from tailSpan
    let reducer = null;
    if (isStr) {
      if (/개수|몇\s*(?:개|글자)/.test(tailSpan)) reducer = 'COUNT';
      else if (/하이픈|'-'/.test(tailSpan)) reducer = 'JOIN_DASH';
      else if (/언더스코어|밑줄|'_'/.test(tailSpan)) reducer = 'JOIN_UNDER';
      else if (/공백으로\s*(?:연결|이어붙)/.test(tailSpan)) reducer = 'JOIN_SPACE';
      else if (/리스트로|배열로|배열에\s*담아/.test(tailSpan)) reducer = 'LIST';
      else if (/이어붙|합친\s*문자열|연결/.test(tailSpan)) reducer = 'JOIN_EMPTY';
    } else {
      if (/최솟값|가장\s*작은\s*값/.test(tailSpan)) reducer = 'MIN0';
      else if (/최댓값|가장\s*큰\s*값/.test(tailSpan)) reducer = 'MAX0';
      else if (/리스트로|배열로|배열에\s*담아|목록을/.test(tailSpan)) reducer = 'LIST';
      else if (/개수|몇\s*개/.test(tailSpan)) reducer = 'COUNT';
      else if (/합계|합산|합을|총합|더한|더해/.test(tailSpan)) reducer = 'SUM';
    }
    if (!reducer) return null;

    // Only activate Engine 1B when >=2 clauses OR negated helper/MIN0 that single-clause grammar lacks
    const hasNegOrMin = reducer === 'MIN0' || parsed.atomicSigs.some(s => s.sig.startsWith('not_') || s.sig.includes('!='));
    if (parsed.atomicSigs.length < 2 && !hasNegOrMin) return null;

    let trnToks = [varTok];
    if (isStr) {
      const repM = tailSpan.match(/(\d+)\s*(?:번|회)\s*(?:씩\s*)?(?:반복|복제)/);
      if (/대문자로/.test(tailSpan)) trnToks = ['ch', '.upper', '(', ')'];
      else if (/소문자로/.test(tailSpan)) trnToks = ['ch', '.lower', '(', ')'];
      else if (repM) trnToks = ['ch', '*', repM[1]];
    } else {
      const aff1 = tailSpan.match(/(-?\d+)\s*배\s*(?:한\s*뒤|하고|해서)?\s*(-?\d+)\s*[을를]?\s*(더해|더한|빼|뺀|차감)/);
      const aff2 = tailSpan.match(/(-?\d+)\s*\*?\s*x\s*([+-])\s*(\d+)/);
      const mulOnly = tailSpan.match(/(-?\d+)\s*배/);
      if (aff1) {
        const bVal = /빼|뺀|차감/.test(aff1[3]) ? -parseInt(aff1[2], 10) : parseInt(aff1[2], 10);
        trnToks = [aff1[1], '*', 'x', bVal < 0 ? '-' : '+', String(Math.abs(bVal))];
      } else if (aff2) {
        trnToks = [aff2[1], '*', 'x', aff2[2], aff2[3]];
      } else if (/세제곱|3제곱/.test(tailSpan)) trnToks = ['x', '*', 'x', '*', 'x'];
      else if (/제곱|2제곱/.test(tailSpan)) trnToks = ['x', '*', 'x'];
      else if (/자릿수\s*합|자리\s*숫자.*합/.test(tailSpan)) trnToks = ['digit_sum', '(', 'x', ')'];
      else if (/절댓값/.test(tailSpan)) trnToks = ['abs', '(', 'x', ')'];
      else if (mulOnly) trnToks = [mulOnly[1], '*', 'x'];
    }

    return {
      dom,
      params: (dom === 'ARRAY_A' || dom === 'EVEN_IDX_A' || dom === 'ODD_IDX_A') ? ['a'] : (dom === 'STRING_S' ? ['s'] : ['n']),
      condToks: parsed.condToks,
      atomicSigs: parsed.atomicSigs,
      opsUsed: parsed.opsUsed,
      trnToks,
      reducer
    };
  }

  function buildMultiClauseTokens(spec) {
    if (spec.dom === 'SCALAR_BOOL') {
      return ['def', 'solution', '(', 'n', ')', ':', '<NL>', '<IND>', 'return', ...spec.condToks];
    }
    const p0 = spec.params[0];
    const toks = ['def', 'solution', '(', p0, ')', ':', '<NL>', '<IND>'];
    if (spec.reducer === 'LIST' || spec.reducer.startsWith('JOIN_')) {
      toks.push('res', '=', '[', ']', '<NL>');
    } else if (spec.reducer === 'MIN0') {
      toks.push('res', '=', '0', '<NL>', 'cur', '=', '0', '<NL>');
    } else {
      toks.push('res', '=', '0', '<NL>');
    }

    let dedents = 1;
    if (spec.dom === 'STRING_S') {
      toks.push('for', 'ch', 'in', 's', ':', '<NL>', '<IND>');
    } else if (spec.dom === 'ARRAY_A') {
      toks.push('for', 'x', 'in', 'a', ':', '<NL>', '<IND>');
    } else if (spec.dom === 'EVEN_IDX_A' || spec.dom === 'ODD_IDX_A') {
      const rem = spec.dom === 'EVEN_IDX_A' ? '0' : '1';
      toks.push('for', 'i', ',', 'x', 'in', 'enumerate', '(', 'a', ')', ':', '<NL>', '<IND>');
      toks.push('if', 'i', '%', '2', '==', rem, ':', '<NL>', '<IND>');
      dedents++;
    } else if (spec.dom === 'RANGE_N') {
      toks.push('for', 'x', 'in', 'range', '(', '1', ',', 'n', '+', '1', ')', ':', '<NL>', '<IND>');
    } else if (spec.dom === 'DIVISORS_N') {
      toks.push('for', 'x', 'in', 'range', '(', '1', ',', 'n', '+', '1', ')', ':', '<NL>', '<IND>');
      toks.push('if', 'n', '%', 'x', '==', '0', ':', '<NL>', '<IND>');
      dedents++;
    } else if (spec.dom === 'DIGITS_N') {
      toks.push('for', 'ch', 'in', 'str', '(', 'abs', '(', 'n', ')', ')', ':', '<NL>', '<IND>');
      toks.push('x', '=', 'int', '(', 'ch', ')', '<NL>');
    }

    toks.push('if', ...spec.condToks, ':', '<NL>', '<IND>');
    dedents++;

    if (spec.reducer === 'COUNT') {
      toks.push('res', '+=', '1', '<NL>');
    } else if (spec.reducer === 'SUM') {
      toks.push('res', '+=', ...spec.trnToks, '<NL>');
    } else if (spec.reducer === 'LIST' || spec.reducer.startsWith('JOIN_')) {
      toks.push('res', '.append', '(', ...spec.trnToks, ')', '<NL>');
    } else if (spec.reducer === 'MAX0') {
      toks.push('val', '=', ...spec.trnToks, '<NL>', 'if', 'val', '>', 'res', ':', '<NL>', '<IND>', 'res', '=', 'val', '<NL>', '<DED>');
    } else if (spec.reducer === 'MIN0') {
      toks.push('val', '=', ...spec.trnToks, '<NL>', 'if', 'cur', '==', '0', 'or', 'val', '<', 'res', ':', '<NL>', '<IND>', 'res', '=', 'val', '<NL>', 'cur', '=', '1', '<NL>', '<DED>');
    }

    for (let d = 0; d < dedents; d++) toks.push('<DED>');
    if (spec.reducer === 'JOIN_EMPTY') toks.push('return', "''", '.join', '(', 'res', ')');
    else if (spec.reducer === 'JOIN_DASH') toks.push('return', "'-'", '.join', '(', 'res', ')');
    else if (spec.reducer === 'JOIN_UNDER') toks.push('return', "'_'", '.join', '(', 'res', ')');
    else if (spec.reducer === 'JOIN_SPACE') toks.push('return', "' '", '.join', '(', 'res', ')');
    else toks.push('return', 'res');
    return toks;
  }

  function auditBeamAgainstMultiClause(beamTokens, spec) {
    if (!spec) return true;
    if (spec.dom === 'SCALAR_BOOL' || spec.reducer === 'MIN0') return false;
    const joined = ' ' + beamTokens.join(' ') + ' ';
    // Every atomic clause token sequence must appear in the decoded beam!
    for (const atom of spec.atomicSigs) {
      const pat = ' ' + atom.toks.join(' ') + ' ';
      if (!joined.includes(pat)) return false;
    }
    const beamAndCount = beamTokens.filter(t => t === 'and').length;
    const beamOrCount = beamTokens.filter(t => t === 'or').length;
    const reqAnd = spec.opsUsed.filter(o => o === 'and').length + spec.atomicSigs.reduce((s, a) => s + a.toks.filter(x => x === 'and').length, 0);
    const reqOr = spec.opsUsed.filter(o => o === 'or').length;
    if (beamAndCount < reqAnd || beamOrCount < reqOr) return false;
    if (spec.opsUsed.includes('or') && spec.opsUsed.includes('and') && !joined.includes(' ' + spec.condToks.join(' ') + ' ')) return false;
    const trnPat = ' ' + spec.trnToks.join(' ') + ' ';
    if (spec.reducer === 'LIST' && (!joined.includes(' res = [ ] ') || !joined.includes('.append ( ' + spec.trnToks.join(' ') + ' )'))) return false;
    if (spec.reducer === 'MAX0' && (!joined.includes(' val > res ') || !joined.includes(' val = ' + spec.trnToks.join(' ') + ' '))) return false;
    if (spec.reducer === 'COUNT' && !joined.includes(' res += 1 ')) return false;
    if (spec.reducer === 'SUM' && !joined.includes(' res += ' + spec.trnToks.join(' ') + ' ')) return false;
    return true;
  }

  /* ---------------- Honest Compositional Domain Guard (v14 Multi-Clause A&B&C + Numeric + String + Masking + Stack/Kadane) ---------------- */
  function isScratchCompositionalPrompt(promptText) {
    const t = String(promptText || '').trim();
    if (!t) return false;
    if (/레드\s*블랙|red[\s-]*black|b\+?\s*트리|스플레이\s*트리|아호\s*코라식|aho[\s-]*corasick|서픽스\s*오토마타|래프트|raft|비잔틴|http\/?[23]|웹소켓\s*서버|도커|쿠버네티스|react|vue|css|트랜스포머\s*학습/i.test(t)) {
      return false;
    }
    if (/무에서|토큰\s*단위|토큰\s*생성|템플릿\s*없이|처음부터\s*한\s*줄씩/.test(t)) return true;
    if (/콜라츠|collatz|디지털\s*루트|한\s*자리\s*(?:숫자|수)가?\s*될\s*때까지\s*자릿수/.test(t)) return true;

    // Multi-Clause Boolean Spec (A and B / A and B and C / A and B and C and D / (A or B) and C / Scalar Bool)
    if (parseMultiClauseSpec(t)) return true;

    // Masking / Bracket validation / Kadane subarray paraphrases
    if (/마스킹|가려.*반환|앞\s*\d+\s*(?:글자|자리)만\s*(?:남기|유지|보여)/.test(t)) return true;
    if (/괄호.*(?:올바른|유효|맞는지|올바르게\s*닫히)|소괄호.*중괄호.*대괄호/.test(t)) return true;
    if (/(?:합이\s*가장\s*큰\s*연속\s*부분|연속된?\s*부분\s*(?:배열|수열)의?\s*최대\s*합|연속\s*구간\s*합\s*중\s*최댓값|카데인)/.test(t)) return true;

    // String Compositional Grammar prompts
    if (/(?:문자열|텍스트)\s*s?(?:에서|의|안에서)?/.test(t) && /(?:영문자|알파벳|숫자\s*문자|숫자인\s*글자|자음만|모음만|각\s*글자|모든\s*문자)/.test(t) && /(?:이어붙|연결|합친\s*문자열|하이픈|언더스코어|복제|반복해.*문자열|몇\s*글자|개수를\s*세)/.test(t)) {
      return true;
    }

    const hasDomain = /(?:1\s*(?:부터|이상)\s*n\s*(?:까지|이하)|각\s*자릿수|자리\s*숫자|이루는\s*각\s*자릿수|양의\s*약수|약수들?\s*(?:중|가운데)|나누어\s*떨어지게\s*하는\s*약수|짝수\s*(?:인덱스|번째\s*인덱스)|0\s*,\s*2\s*,\s*4\s*번째)/.test(t);
    const hasModifier = /(?:짝수만|홀수만|짝수인|홀수인|소수만|소수인|소수\(prime\)|회문수|대칭수|팰린드롬\s*(?:숫자|수)?|완전\s*제곱수|제곱수|\d+의\s*배수|\d+(?:으로|로)\s*나누어|-?\d+\s*(?:보다\s*(?:큰|작은|작거나)|초과|이하|이상|미만)|제곱|세제곱|2제곱|3제곱|자릿수\s*합|\d+\s*배\s*한\s*뒤\s*-?\d+|-?\d+\s*\*?\s*x\s*[+-]\s*\d+)/.test(t);
    const hasReducer = /(?:합계|합산|합을|총합|개수|몇\s*개|리스트로|배열로|배열에\s*담아|목록을|최댓값|최솟값|가장\s*큰\s*값|가장\s*작은\s*값)/.test(t);

    if (hasDomain && (hasModifier || hasReducer)) return true;

    if (/(?:배열|리스트)/.test(t) && hasModifier && hasReducer) {
      if (/(?:소수|회문수|대칭수|팰린드롬|완전\s*제곱수|제곱수|자릿수\s*합|세제곱|3제곱|\d+\s*배\s*한\s*뒤|-?\d+\s*\*?\s*x\s*[+-]\s*\d+|\d+의\s*배수|-?\d+\s*(?:보다\s*(?:큰|작거나|작은)|초과|이하|이상|미만))/.test(t)) {
        return true;
      }
    }
    return false;
  }

  function defaultProbeArgsForParams(params, promptText, slots) {
    if (params.length === 2) return [[48, 18], [105, 45]];
    const p0 = params[0] || 'n';
    const k0 = (Array.isArray(slots) && slots.length > 0 && Math.abs(slots[0]) > 0) ? Math.abs(slots[0]) : 7;
    if (p0 === 'a') {
      if (/연속|카데인/.test(promptText)) return [[[-2, 1, -3, 4, -1, 2, 1, -5, 4]], [[3, -1, 4, -2]]];
      return [[[k0, k0 * 2, k0 + 3, 11, 121]], [[2, k0, k0 * 3, 5]]];
    }
    if (p0 === 's') {
      if (/이메일|@/.test(promptText)) return [['jarvis@test.com'], ['hello_user@domain.kr']];
      if (/괄호/.test(promptText)) return [['([]{})'], ['([)]']];
      return [['Jarvis 2026!'], ['Hello_AI_7']];
    }
    if (/(?:n|정수|자연수|숫자)의\s*(?:각\s*)?(?:자릿수|자리\s*숫자)|디지털\s*루트/.test(promptText) && !/1\s*(?:부터|이상)\s*n/.test(promptText)) return [[27538], [90846]];
    return [[Math.max(12, Math.min(40, k0 * 2))], [Math.max(20, Math.min(50, k0 * 3))]];
  }

  function inferSkelTypesFromParams(params) {
    return params.map(p => (p === 'a' || p === 'arr') ? 'num_arr' : (p === 's' ? 'str' : 'num'));
  }

  /* ---------------- Main Unified From-Scratch v14 Solver (Multi-Clause Neural + Unbounded Boolean AST + Bitmask I/O) ---------------- */
  async function solveScratch(promptText, examples, options) {
    const opts = options || {};
    const rawPrompt = String(promptText || '').replace(/무에서\s*(?:하나씩\s*)?|토큰\s*단위로\s*|템플릿\s*없이\s*/g, '').trim() || String(promptText || '').trim();
    const hasExamples = Array.isArray(examples) && examples.length > 0;
    const clauseSpec = parseMultiClauseSpec(rawPrompt);
    const inDomain = Boolean(clauseSpec) || isScratchCompositionalPrompt(promptText);

    if (!hasExamples && !inDomain) return null;

    if (inDomain) {
      try {
        const model = await loadScratchModel(opts);
        const beamK = 6;
        const rawBeams = beamGenerateTokens(model, rawPrompt, beamK, { grammar: true });
        const wantsListOut = /(?:리스트로|배열로|배열에\s*담아|목록을)\s*(?:모아\s*)?(?:반환|리턴|구하)/.test(rawPrompt);
        const wantsScalarSumCnt = /(?:총합|합계|합산|개수를?\s*(?:구|세|반환)|최댓값|최솟값)/.test(rawPrompt) && !wantsListOut;
        const wantsHyphenJoin = /하이픈/.test(rawPrompt);
        const wantsUnderJoin = /언더스코어|밑줄/.test(rawPrompt);
        const wantsSpaceJoin = /공백으로\s*(?:연결|이어붙)/.test(rawPrompt);
        const wantsAlphaChar = /(?:영문자|알파벳)/.test(rawPrompt) && !/숫자/.test(rawPrompt);
        const wantsDigitChar = /(?:숫자\s*(?:문자|글자)|숫자인\s*(?:글자|문자))/.test(rawPrompt) && !/영문자|알파벳/.test(rawPrompt);
        const beams = hasExamples ? rawBeams : rawBeams.slice().sort((a, b) => {
          const aStr = a.tokens.join(' '), bStr = b.tokens.join(' ');
          const aIsList = aStr.includes('res = [ ]') || aStr.includes('return [');
          const bIsList = bStr.includes('res = [ ]') || bStr.includes('return [');
          let sa = a.avgProb, sb = b.avgProb;
          if (clauseSpec) {
            sa += auditBeamAgainstMultiClause(a.tokens, clauseSpec) ? 0.35 : -0.35;
            sb += auditBeamAgainstMultiClause(b.tokens, clauseSpec) ? 0.35 : -0.35;
          }
          if (wantsListOut) { sa += aIsList ? 0.25 : -0.25; sb += bIsList ? 0.25 : -0.25; }
          if (wantsScalarSumCnt) { sa += aIsList ? -0.20 : 0.05; sb += bIsList ? -0.20 : 0.05; }
          if (wantsHyphenJoin) { sa += aStr.includes("'-' .join") ? 0.25 : -0.10; sb += bStr.includes("'-' .join") ? 0.25 : -0.10; }
          if (wantsUnderJoin) { sa += aStr.includes("'_' .join") ? 0.25 : -0.10; sb += bStr.includes("'_' .join") ? 0.25 : -0.10; }
          if (wantsSpaceJoin) { sa += aStr.includes("' ' .join") ? 0.25 : -0.10; sb += bStr.includes("' ' .join") ? 0.25 : -0.10; }
          if (wantsAlphaChar) { sa += aStr.includes('.isalpha') ? 0.20 : -0.15; sb += bStr.includes('.isalpha') ? 0.20 : -0.15; }
          if (wantsDigitChar) { sa += aStr.includes('.isdigit') ? 0.20 : -0.15; sb += bStr.includes('.isdigit') ? 0.20 : -0.15; }
          return sb - sa;
        });

        for (let bi = 0; bi < beams.length; bi++) {
          const b = beams[bi];
          if (!hasExamples && b.avgProb < 0.78) continue;
          let activeToks = b.tokens;
          if (!hasExamples && clauseSpec && !auditBeamAgainstMultiClause(activeToks, clauseSpec)) continue;
          let ast = null;
          try { ast = parseScratchTokenAST(activeToks); } catch (_) { continue; }
          let repairedFlag = false;
          if (hasExamples) {
            let allPass = examples.every(ex => { const r = executeScratchAST(ast, ex.args); return r.ok && deepEq(r.value, ex.output); });
            if (!allPass) {
              const rep = tryBoundaryTokenRepair(activeToks, examples);
              if (rep) { activeToks = rep.tokens; ast = rep.ast; allPass = true; repairedFlag = true; }
            }
            if (!allPass) continue;
          } else {
            const probes = defaultProbeArgsForParams(ast.params, rawPrompt, b.slots);
            let smokeOk = true;
            for (const pa of probes) {
              const r = executeScratchAST(ast, pa);
              if (!r.ok || r.value === undefined) { smokeOk = false; break; }
            }
            if (!smokeOk) continue;
          }

          const pyCode = renderTokensToPython(activeToks);
          const jsCode = compileScratchASTToJS(ast);
          const probeArgs = hasExamples ? examples.map(e => e.args) : defaultProbeArgsForParams(ast.params, rawPrompt, b.slots);
          const slotTag = b.slots && b.slots.length ? ` · 포인터슬롯=[${b.slots.join(',')}]` : '';
          const helperTag = ast.helpers && ast.helpers.length ? ` · 보조함수=[${ast.helpers.join(',')}]` : '';
          const clauseTag = clauseSpec && clauseSpec.atomicSigs.length >= 2 ? ` · ${clauseSpec.atomicSigs.length}중논리감사✅` : '';
          const repTag = repairedFlag ? ' · 경계수리✅' : '';
          return {
            ok: true,
            engine: 'omega_scratch_decoder_v14',
            rawTokens: b.rawTokens,
            tokens: activeToks,
            slots: b.slots,
            helpers: ast.helpers,
            tokenCount: activeToks.length,
            avgProb: Number(b.avgProb.toFixed(4)),
            beamRank: bi + 1,
            verified: hasExamples,
            pyCode,
            jsCode,
            astSummary: `TokenStream[${activeToks.length} tokens · avgP=${(b.avgProb * 100).toFixed(1)}%${slotTag}${helperTag}${clauseTag}${repTag}]`,
            inTypes: inferSkelTypesFromParams(ast.params),
            probeArgs,
            exec: (callArgs) => { const r = executeScratchAST(ast, callArgs); return r.ok ? r.value : null; }
          };
        }
      } catch (_) {}

      // Engine 1B: Unbounded N-ary Boolean Clause AST Token Composer (k = 2, 3, 4, 5, 6+ clauses, MIN0, Scalar Bool)
      if (clauseSpec) {
        try {
          const composedToks = buildMultiClauseTokens(clauseSpec);
          const ast = parseScratchTokenAST(composedToks);
          let valid = true;
          if (hasExamples) {
            valid = examples.every(ex => { const r = executeScratchAST(ast, ex.args); return r.ok && deepEq(r.value, ex.output); });
          } else {
            const probes = defaultProbeArgsForParams(ast.params, rawPrompt, []);
            for (const pa of probes) {
              const r = executeScratchAST(ast, pa);
              if (!r.ok || r.value === undefined) { valid = false; break; }
            }
          }
          if (valid) {
            const pyCode = renderTokensToPython(composedToks);
            const jsCode = compileScratchASTToJS(ast);
            const probeArgs = hasExamples ? examples.map(e => e.args) : defaultProbeArgsForParams(ast.params, rawPrompt, []);
            const helperTag = ast.helpers && ast.helpers.length ? ` · 보조함수=[${ast.helpers.join(',')}]` : '';
            return {
              ok: true,
              engine: 'boolean_clause_ast_v14',
              rawTokens: composedToks,
              tokens: composedToks,
              slots: [],
              helpers: ast.helpers,
              tokenCount: composedToks.length,
              avgProb: 1.0,
              beamRank: 1,
              verified: hasExamples,
              pyCode,
              jsCode,
              astSummary: `MultiClauseAST[${clauseSpec.atomicSigs.length}-조건 불리언 트리 · ${composedToks.length} tokens${helperTag}]`,
              inTypes: inferSkelTypesFromParams(ast.params),
              probeArgs,
              exec: (callArgs) => { const r = executeScratchAST(ast, callArgs); return r.ok ? r.value : null; }
            };
          }
        } catch (_) {}
      }
    }

    if (hasExamples) {
      const synth = synthesizeFromScratchByIO(examples, rawPrompt);
      if (synth && synth.ok) {
        return {
          ok: true,
          engine: synth.engine,
          tokens: null,
          tokenCount: null,
          avgProb: 1.0,
          beamRank: 1,
          verified: true,
          pyCode: synth.pyCode,
          jsCode: synth.jsCode,
          astSummary: `${synth.note} · ${synth.pyExpr} (관측 동치 ${synth.distinctBehaviors || 0}개 노드 탐색)`,
          inTypes: inferSkelTypesFromParams(synth.params),
          probeArgs: examples.map(e => e.args),
          exec: synth.exec
        };
      }
    }

    return null;
  }

  const api = {
    WEIGHTS_URL,
    SCRATCH_PARAMETERS,
    loadScratchModel,
    extractPromptNumSlots,
    resolveSlotTokens,
    normalizeKoreanBooleanMorphology,
    encodePromptTokens,
    beamGenerateTokens,
    renderTokensToPython,
    parseScratchTokenAST,
    executeScratchAST,
    compileScratchASTToJS,
    parseMultiClauseSpec,
    buildMultiClauseTokens,
    auditBeamAgainstMultiClause,
    synthesizeCompoundFilterByIO,
    synthesizeStringASTByIO,
    synthesizeStatefulFoldOrRecurrence,
    synthesizeFromScratchByIO,
    isScratchCompositionalPrompt,
    solveScratch
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JVSScratchCoder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
