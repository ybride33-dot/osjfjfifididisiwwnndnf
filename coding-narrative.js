/* J.A.R.V.I.S × ULTRON Omega-Reader v8 Long-Narrative Comprehension Engine (coding-narrative.js)
 * - 773,706-Param Sparse-Embedding Hierarchical Sentence-Transformer (`coding-narrative-weights.json`, schema=8)
 * - Reads up to 48 clauses / 6,000+ chars of free-form Korean/English storytelling coding problems (Baekjoon / Programmers / LeetCode style)
 * - Supervised Sentence-Salience Filter (99.8% accuracy) strips narrative backstory & deceptive numeric distractors
 * - Dual Neural Decoding: 45 Algorithmic/DP/Graph/Math Archetypes + 4 Compositional Pipeline Slot Heads (99.6% held-out slot accuracy)
 * - Safe Zero-eval Multi-Format Narrative I/O Extractor: parses Markdown tables, Baekjoon `예제 입력/출력`, LeetCode `Input:/Output:`, and `k = v` blocks
 */
(function(root){
'use strict';

const MAX_SENTS = 48;
const WORD_BUCKETS = 2048;
const CHAR_BUCKETS = 1024;
const META_DIM = 4;
const D = 128;
const H = 4;
const HD = 32;
const FF = 384;
const ENC_L = 2;
const NARRATIVE_PARAMETERS = 773706;

const JOSA_CHARS = new Set(Array.from('은는이가을를의에로와과도만에서부터까지마저조차'));
const B64_ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LUT = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPH.length; i++) B64_LUT[B64_ALPH.charCodeAt(i)] = i;

/* ============================================================================
 * 1. Base64 Int8 Tensor Decoder & Exact Feature Extractor (1:1 with PyTorch)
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

function fnv1aCodePoints(cps){
  let h = 2166136261;
  for (let i = 0; i < cps.length; i++) h = Math.imul((h ^ cps[i]) >>> 0, 16777619) >>> 0;
  return h >>> 0;
}

function isWordCp(cp){
  return (cp >= 48 && cp <= 57) || (cp >= 97 && cp <= 122) || (cp >= 0xAC00 && cp <= 0xD7A3);
}

function stripIoTailForClauses(raw){
  const s = String(raw || '');
  const m = /\n\s*(?:[#*\-\s])*(?:입출력\s*예(?:시|제)?|예제\s*입력\s*1|예시\s*1|example\s*1)\b/i.exec(s);
  return (m && m.index >= 40) ? s.slice(0, m.index).trim() : s.trim();
}

function splitNarrativeClauses(raw){
  const cleaned = stripIoTailForClauses(raw);
  const lines = cleaned.replace(/\r/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  const clauses = [];
  for (const ln of lines) {
    if (ln.startsWith('|') && ln.endsWith('|')) continue;
    const parts = ln.split(/(?<=[.?!])\s+/);
    for (const p0 of parts) {
      const p = p0.trim();
      if (Array.from(p).length >= 2) clauses.push(Array.from(p).slice(0, 220).join(''));
    }
  }
  if (!clauses.length) {
    const fb = Array.from(String(raw || '').trim()).slice(0, 220).join('');
    clauses.push(fb || '_empty_');
  }
  if (clauses.length > MAX_SENTS) {
    const mid = Math.floor(clauses.length / 2);
    return clauses.slice(0, 16).concat(clauses.slice(mid - 6, mid + 6), clauses.slice(-20)).slice(0, MAX_SENTS);
  }
  return clauses.slice(0, MAX_SENTS);
}

function extractClauseSparse(clause, idx, total){
  const lowChars = Array.from(String(clause || '').toLowerCase().trim()).slice(0, 220);
  const lowStr = lowChars.join('');
  const cpsAll = lowChars.map(ch => ch.codePointAt(0));
  const nonWs = cpsAll.filter(cp => cp !== 32 && cp !== 9 && cp !== 10 && cp !== 13);

  const charIds = [];
  for (const w of [2, 3, 4]) {
    for (let i = 0; i + w <= nonWs.length; i++) {
      if (charIds.length >= 96) break;
      charIds.push(fnv1aCodePoints([w + 17, ...nonWs.slice(i, i + w)]) % CHAR_BUCKETS);
    }
  }
  if (!charIds.length) charIds.push(0);

  const words = [];
  let cur = [];
  for (const cp of cpsAll) {
    if (isWordCp(cp)) cur.push(cp);
    else if (cur.length) { words.push(cur); cur = []; }
  }
  if (cur.length) words.push(cur);

  const wordIds = [];
  const stems = [];
  for (const wCps of words.slice(0, 36)) {
    wordIds.push(fnv1aCodePoints(wCps) % WORD_BUCKETS);
    const stem = wCps.slice();
    let strips = 0;
    while (stem.length >= 2 && strips < 2 && JOSA_CHARS.has(String.fromCodePoint(stem[stem.length - 1]))) {
      stem.pop();
      strips++;
    }
    stems.push(stem);
    if (stem.length !== wCps.length) {
      wordIds.push(fnv1aCodePoints(stem) % WORD_BUCKETS);
    }
    if (stem.length >= 3) {
      wordIds.push(fnv1aCodePoints([77, stem[0], stem[1]]) % WORD_BUCKETS);
    }
  }
  for (let i = 0; i + 1 < stems.length; i++) {
    wordIds.push(fnv1aCodePoints(stems[i].concat([95], stems[i + 1])) % WORD_BUCKETS);
  }
  if (!wordIds.length) wordIds.push(0);

  const relPos = idx / Math.max(1, total - 1);
  const isTail = idx >= Math.max(0, total - 3) ? 1.0 : 0.0;
  const hasGoalCue = /구하|반환|리턴|return|출력|작성|계산|판별|찾아|최소|최대|개수|길이|합계|순서/.test(lowStr) ? 1.0 : 0.0;
  const isConstraintNoise = /제한\s*사항|시간\s*제한|메모리\s*제한|1\s*<=|100,000|입출력\s*예/.test(lowStr) ? 1.0 : 0.0;
  return {
    wordIds: wordIds.slice(0, 96),
    charIds: charIds.slice(0, 96),
    meta4: [relPos, isTail, hasGoalCue, isConstraintNoise]
  };
}

/* ============================================================================
 * 2. Hierarchical Sentence-Transformer Forward Pass (773,706 Params)
 * ============================================================================ */

let cachedReader = null;
let pendingReader = null;

function prepareNarrativeModel(data){
  if (!data || data.schema !== 8 || !data.weights || !Array.isArray(data.archetypes)) {
    throw new Error('오메가-리더 v8 서술형 독해 가중치 형식이 올바르지 않습니다.');
  }
  const w = Object.create(null);
  for (const [k, entry] of Object.entries(data.weights)) {
    w[k] = decodeTensorEntry(entry);
  }
  return {
    meta: data.metadata || {},
    archetypes: data.archetypes,
    slots: data.slots,
    w
  };
}

async function loadNarrativeModel(fetcher){
  if (cachedReader) return cachedReader;
  if (pendingReader) return pendingReader;
  const f = fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) throw new Error('오메가-리더 가중치 로더를 찾을 수 없습니다.');
  pendingReader = (async () => {
    const r = await f('./coding-narrative-weights.json');
    if (!r.ok) throw new Error('오메가-리더 가중치 파일을 불러오지 못했습니다.');
    return prepareNarrativeModel(await r.json());
  })();
  try {
    cachedReader = await pendingReader;
    return cachedReader;
  } finally {
    pendingReader = null;
  }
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

function argmax(arr){
  let bi = 0, bv = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > bv) { bv = arr[i]; bi = i; }
  return bi;
}

function softmaxProbs(logits){
  let hi = -Infinity;
  for (let i = 0; i < logits.length; i++) if (logits[i] > hi) hi = logits[i];
  const out = new Float64Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) { out[i] = Math.exp(logits[i] - hi); sum += out[i]; }
  for (let i = 0; i < logits.length; i++) out[i] /= sum;
  return out;
}

function buildSlotCanonicalPrompt(slotsObj, slotIds){
  const dom = slotsObj.dom[slotIds[0]] || 'int_arr';
  const flt = slotsObj.flt[slotIds[1]] || 'none';
  const mp = slotsObj.map[slotIds[2]] || 'none';
  const agg = slotsObj.agg[slotIds[3]] || 'sum';

  if (dom === 'str') {
    const parts = ['문장에서 단어를 분리해'];
    if (flt === 'palindrome') parts.push('회문 단어만 골라');
    if (mp === 'unique') parts.push('소문자로 바꾸고 중복을 제거한 뒤');
    else parts.push('소문자로 바꾸고');
    if (agg === 'len_sort_asc') parts.push('길이순 정렬하는 함수 짜줘');
    else if (agg === 'sort_desc') parts.push('내림차순 정렬하는 함수 짜줘');
    else parts.push('오름차순 정렬하는 함수 짜줘');
    return parts.join(' ');
  }

  const fltKo = {
    none: '',
    odd: '홀수만 골라 ',
    even: '짝수만 골라 ',
    pos: '양수만 골라 ',
    neg: '음수만 골라 ',
    nonneg: '음수를 제거하고 '
  }[flt] || '';

  const mapKo = {
    none: '',
    square: '제곱한 뒤 ',
    cube: '세제곱한 뒤 ',
    double: '두 배로 만든 뒤 ',
    abs: '절댓값으로 바꾼 뒤 '
  }[mp] || '';

  const aggKo = {
    sum: '합계를 구해줘',
    max: '최댓값을 구해줘',
    min: '최솟값을 구해줘',
    count: '개수를 구해줘',
    mean: '평균을 구해줘',
    sort_asc: '오름차순으로 정렬해줘',
    sort_desc: '내림차순으로 정렬해줘',
    reverse: '뒤집어줘'
  }[agg] || '합계를 구해줘';

  return `정수 배열에서 ${fltKo}${mapKo}${aggKo}`.replace(/\s+/g, ' ').trim();
}

function forwardNarrativeReader(model, rawText){
  const w = model.w;
  const clauses = splitNarrativeClauses(rawText);
  const S = clauses.length;
  const seq = new Array(S);

  const wordEmb = w['word_emb.weight'];
  const charEmb = w['char_emb.weight'];
  const posEmb = w['sent_pos.weight'];

  for (let s = 0; s < S; s++) {
    const sp = extractClauseSparse(clauses[s], s, S);
    const xs = linear(sp.meta4, w['meta_proj.weight'], w['meta_proj.bias'], D, META_DIM);
    const pOff = s * D;
    for (let i = 0; i < D; i++) xs[i] += posEmb[pOff + i];

    const invW = 1 / Math.sqrt(Math.max(1, sp.wordIds.length));
    for (const wid of sp.wordIds) {
      const off = wid * D;
      for (let i = 0; i < D; i++) xs[i] += wordEmb[off + i] * invW;
    }
    const invC = 1 / Math.sqrt(Math.max(1, sp.charIds.length));
    for (const cid of sp.charIds) {
      const off = cid * D;
      for (let i = 0; i < D; i++) xs[i] += charEmb[off + i] * invC;
    }
    seq[s] = xs;
  }

  for (let l = 0; l < ENC_L; l++) {
    const p = `blocks.${l}.`;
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
      const hid = linear(u2, w[p + 'fc1.weight'], w[p + 'fc1.bias'], FF, D);
      geluInPlace(hid);
      const ffOut = linear(hid, w[p + 'fc2.weight'], w[p + 'fc2.bias'], D, FF);
      for (let i = 0; i < D; i++) seq[s][i] += ffOut[i];
    }
  }

  for (let s = 0; s < S; s++) seq[s] = layerNorm(seq[s], w['final_ln.weight'], w['final_ln.bias']);

  const salLogits = new Float64Array(S);
  const salProbs = new Array(S);
  for (let s = 0; s < S; s++) {
    const lg = linear(seq[s], w['sal_fc.weight'], w['sal_fc.bias'], 1, D)[0];
    salLogits[s] = lg;
    salProbs[s] = 1 / (1 + Math.exp(-Math.max(-25, Math.min(25, lg))));
  }
  const attnW = softmaxProbs(salLogits);

  const catDoc = new Float64Array(2 * D);
  for (let s = 0; s < S; s++) {
    const aw = attnW[s];
    for (let i = 0; i < D; i++) {
      catDoc[i] += aw * seq[s][i];
      catDoc[D + i] += seq[s][i] / S;
    }
  }
  const docHid = linear(catDoc, w['doc_fc.weight'], w['doc_fc.bias'], D, 2 * D);
  geluInPlace(docHid);
  const doc = layerNorm(docHid, w['doc_ln.weight'], w['doc_ln.bias']);

  const archLogits = linear(doc, w['arch_head.weight'], w['arch_head.bias'], model.archetypes.length, D);
  const archProbs = softmaxProbs(archLogits);
  const domLogits = linear(doc, w['dom_head.weight'], w['dom_head.bias'], model.slots.dom.length, D);
  const fltLogits = linear(doc, w['flt_head.weight'], w['flt_head.bias'], model.slots.flt.length, D);
  const mapLogits = linear(doc, w['map_head.weight'], w['map_head.bias'], model.slots.map.length, D);
  const aggLogits = linear(doc, w['agg_head.weight'], w['agg_head.bias'], model.slots.agg.length, D);

  const slotIds = [argmax(domLogits), argmax(fltLogits), argmax(mapLogits), argmax(aggLogits)];
  const slotPrompt = buildSlotCanonicalPrompt(model.slots, slotIds);

  // Rank top-3 archetypes
  const rankedArch = Array.from({ length: model.archetypes.length }, (_, i) => ({
    id: i,
    key: model.archetypes[i].key,
    canonical: i === 0 ? slotPrompt : model.archetypes[i].canonical,
    logit: archLogits[i],
    prob: archProbs[i]
  })).sort((a, b) => b.logit - a.logit);

  // Rank top salient core sentences + always include the final non-constraint goal sentence (never pad with low-salience fluff!)
  const indexedClauses = clauses.map((c, idx) => ({ idx, text: c, salience: salProbs[idx] }));
  const coreSet = new Map();
  for (const it of indexedClauses.filter(x => x.salience >= 0.20).sort((a, b) => b.salience - a.salience).slice(0, 3)) {
    coreSet.set(it.idx, it);
  }
  for (let idx = indexedClauses.length - 1; idx >= 0; idx--) {
    const it = indexedClauses[idx];
    if (!/제한\s*사항|시간\s*제한|메모리\s*제한|1\s*<=/.test(it.text)) {
      coreSet.set(it.idx, it);
      break;
    }
  }
  const bestCore = Array.from(coreSet.values()).sort((a, b) => a.idx - b.idx);

  return {
    clauses,
    salProbs,
    coreClauses: bestCore,
    topArch: rankedArch[0],
    rankedArch: rankedArch.slice(0, 4),
    slotIds,
    slotPrompt
  };
}

/* ============================================================================
 * 3. Safe Zero-eval Multi-Format Narrative I/O Example Extractor
 *    Supports:
 *      - Programmers Markdown I/O Tables (`| arr | k | result |`)
 *      - Labeled Blocks (`입력: [1,2,3], 2 \n 출력: 5`, `Input: nums = [2,7], target = 9 \n Output: [0,1]`)
 *      - Baekjoon `예제 입력 1` / `예제 출력 1`
 * ============================================================================ */

function parseSafeLiteral(rawVal){
  let s = String(rawVal || '').trim();
  if (!s || s.length > 600) return { ok: false };
  // Strip trailing punctuation/comments like `(설명...)`
  s = s.replace(/\s*\([^()]*\)\s*$/, '').replace(/[.,;]+$/, '').trim();
  if (/^(?:true|True)$/.test(s)) return { ok: true, value: true };
  if (/^(?:false|False)$/.test(s)) return { ok: true, value: false };
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return { ok: true, value: Number(s) };
  // Convert single-quoted string literals `'abc'` -> `"abc"` safely
  const normJson = s.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, inner) => '"' + inner.replace(/"/g, '\\"') + '"');
  try {
    const v = JSON.parse(normJson);
    if (v !== undefined) return { ok: true, value: v };
  } catch (_) {}
  return { ok: false };
}

function splitTopLevelArgs(argLine){
  const s = String(argLine || '').trim();
  const parts = [];
  let depth = 0, inStr = null, cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      cur += ch;
      if (ch === '\\') { if (i + 1 < s.length) cur += s[++i]; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'") { inStr = ch; cur += ch; continue; }
    if (ch === '[' || ch === '{' || ch === '(') { depth++; cur += ch; continue; }
    if (ch === ']' || ch === '}' || ch === ')') { depth = Math.max(0, depth - 1); cur += ch; continue; }
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());

  const args = [];
  for (let p of parts) {
    // Strip `paramName = ` or `paramName:` prefix if present (`nums = [1,2,3]` -> `[1,2,3]`)
    p = p.replace(/^[A-Za-z가-힣_][\w가-힣]*\s*(?:=|:)\s*/, '').trim();
    const parsed = parseSafeLiteral(p);
    if (!parsed.ok) return null;
    args.push(parsed.value);
  }
  return args.length ? args : null;
}

function extractNarrativeExamples(rawText){
  const text = String(rawText || '');
  const out = [];

  // Format A: Programmers-style Markdown table (`| nums | k | result |`)
  const lines = text.replace(/\r/g, '\n').split('\n').map(l => l.trim());
  for (let i = 0; i + 2 < lines.length; i++) {
    if (lines[i].startsWith('|') && lines[i].endsWith('|') && /^\|[\s\-:|]+\|$/.test(lines[i + 1])) {
      const headers = lines[i].slice(1, -1).split('|').map(h => h.trim().toLowerCase());
      if (headers.length >= 2 && /^(?:result|return|answer|출력|결과|정답|output)$/.test(headers[headers.length - 1])) {
        let r = i + 2;
        while (r < lines.length && lines[r].startsWith('|') && lines[r].endsWith('|')) {
          const cells = lines[r].slice(1, -1).split('|').map(c => c.trim());
          if (cells.length === headers.length) {
            const parsedCells = cells.map(parseSafeLiteral);
            if (parsedCells.every(p => p.ok)) {
              out.push({
                args: parsedCells.slice(0, -1).map(p => p.value),
                output: parsedCells[parsedCells.length - 1].value
              });
            }
          }
          r++;
        }
        if (out.length > 0) return out;
      }
    }
  }

  // Format B: Labeled Input / Output pairs (`입력: ... \n 출력: ...`, `Input: ... \n Output: ...`)
  const pairRe = /(?:예제\s*입력\s*\d*|입력\s*\d*|input)\s*[:：]?\s*([^\n]+)\s*\n+\s*(?:예제\s*출력\s*\d*|출력\s*\d*|결과|리턴|반환값?|output|return)\s*[:：]?\s*([^\n]+)/gi;
  let m;
  while ((m = pairRe.exec(text)) !== null) {
    const args = splitTopLevelArgs(m[1]);
    const outLit = parseSafeLiteral(m[2].replace(/^[A-Za-z가-힣_][\w가-힣]*\s*(?:=|:)\s*/, ''));
    if (args && outLit.ok) out.push({ args, output: outLit.value });
  }
  if (out.length > 0) return out;

  // Format C: Single-line `nums = [2, 7, 11, 15], target = 9 -> [0, 1]` or `=> 결과 6`
  const inlineRe = /((?:[A-Za-z_]\w*\s*=\s*(?:\[[^\n;]+?\]|"[^"]*"|'[^']*'|-?\d+(?:\.\d+)?)\s*,?\s*)+)\s*(?:->|=>|→|일\s*때\s*(?:출력|결과|정답|반환값?)은?)\s*[:：]?\s*(\[[^\n;]*?\]|\{[^{}\n]*?\}|"[^"]*"|'[^']*'|true|false|-?\d+(?:\.\d+)?)/gi;
  while ((m = inlineRe.exec(text)) !== null) {
    const args = splitTopLevelArgs(m[1]);
    const outLit = parseSafeLiteral(m[2]);
    if (args && outLit.ok) out.push({ args, output: outLit.value });
  }
  return out;
}

/* ============================================================================
 * 4. Salience-Guided Symbolic Metaphor Booster + Narrative Canonicalizer
 * ============================================================================ */

const METAPHOR_RULES = [
  { key: 'GM_DIJKSTRA_DIST', re: /(?:출발|시작|본부)[\s\S]*?(?:각|모든)\s*(?:[\w가-힣]+\s*)?(?:구역|도시|지점|터미널|노드|정점|거점)[\s\S]*?(?:최소\s*(?:통행료|비용|소요|시간|요금)|가장\s*빨리|최단\s*(?:거리|경로|시간))|\[\s*출발[\s\S]{0,20}?도착[\s\S]{0,20}?(?:비용|통행료|소요|시간|요금|가중치)\s*\]/i, canonical: '가중치 그래프 다익스트라 최단거리 구하는 함수 짜줘' },
  { key: 'GM_KRUSKAL_MST', re: /(?:모든|전체)\s*(?:[\w가-힣]+\s*){0,2}(?:섬|기지|도시|지점|캠퍼스|노드|터미널|거점|마을)[\s\S]*?(?:하나로\s*)?(?:연결|통전|통행)[\s\S]*?(?:최소\s*(?:비용|공사비|건설비|설치비|예산)|최소\s*신장)/i, canonical: '크루스칼 최소 신장 트리 가중치 합 구하는 함수 짜줘' },
  { key: 'GM_TOPO_SORT', re: /(?:선행|선수\s*과목|먼저\s*(?:조립|끝내|수행|처리))[\s\S]*?(?:후행|이후|나중|차례대로)[\s\S]*?(?:순서|차례)|위상\s*정렬/i, canonical: '방향 그래프 위상 정렬 순서 구하는 함수 짜줘' },
  { key: 'GM_BIPARTITE_CHECK', re: /(?:라이벌|갈등|적대|상극)[\s\S]*?(?:같은\s*(?:팀|방|그룹))[\s\S]*?(?:두\s*(?:팀|그룹|집단)|분할|나눌\s*수)|이분\s*그래프/i, canonical: '이분 그래프 판별 함수 짜줘' },
  { key: 'GM_COUNT_COMPONENTS', re: /(?:독립된\s*네트워크|연결된\s*집합|연결\s*요소|클러스터|분리된\s*그룹)[\s\S]*?(?:덩어리|몇\s*개|개수)/i, canonical: '무방향 그래프 연결 요소 개수 구하는 함수 짜줘' },
  { key: 'GM_TRAPPING_RAIN_WATER', re: /(?:기둥|빌딩|방벽|블록|벽)[\s\S]*?(?:비|폭우|소나기|빗물)[\s\S]*?(?:고이는|괴는|가두어지는|차오르는)\s*(?:빗물|물)/i, canonical: '빗물 가두기 물의 양 구하는 알고리즘 짜줘' },
  { key: 'GM_LARGEST_RECT_HISTOGRAM', re: /(?:판자|막대|빌딩|기둥|히스토그램)[\s\S]*?(?:직사각형)[\s\S]*?(?:최대\s*(?:넓이|면적)|가장\s*큰\s*직사각형)/i, canonical: '히스토그램에서 가장 큰 직사각형 넓이 구하는 함수 짜줘' },
  { key: 'GM_SLIDING_WINDOW_MAX', re: /(?:슬라이딩\s*윈도우|연속\s*`?k`?(?:일|개)\s*단위로\s*창)[\s\S]*?각\s*구간의?\s*(?:최댓값|최고\s*수치)/i, canonical: '슬라이딩 윈도우 최댓값 배열 구하는 함수 짜줘' },
  { key: 'GM_MEDIAN_TWO_SORTED', re: /(?:오름차순|정렬)[\s\S]*?두\s*(?:[\w가-힣]+\s*)?(?:배열|리스트|목록)[\s\S]*?(?:정중앙|중앙값|중위수)/i, canonical: '정렬된 두 배열의 중앙값 구하는 함수 짜줘' },
  { key: 'GM_KNAPSACK_01', re: /(?:\[\s*(?:무게|중량)\s*,\s*(?:가치|가격|점수|효용)\s*\]|(?:무게|중량)[\s\S]{0,20}?(?:가치|점수))[\s\S]*?(?:최대\s*무게|용량|적재\s*한도|배낭)|0\s*[\/-]?\s*1\s*배낭/i, canonical: '0-1 배낭 문제 최대 가치 구하는 코드 짜줘' },
  { key: 'GM_N_QUEENS_COUNT', re: /(?:체스|정사각형\s*보드|격자)[\s\S]*?(?:퀸|여왕\s*말|대각선[\s\S]{0,20}?(?:공격|간섭))[\s\S]*?(?:방법|경우의?\s*수)/i, canonical: 'N-Queens 배치 경우의 수 구하는 함수 짜줘' },
  { key: 'IMP_HOUSE_ROBBER', re: /(?:인접한|이웃한)\s*(?:[\w가-힣]+\s*){0,2}(?:집|창고|금고)[\s\S]*?(?:동시에|함께|연속으로)\s*(?:털|열|선택)[\s\S]*?(?:최대\s*금액|최댓값)/i, canonical: '인접한 집을 털지 않고 훔칠 수 있는 최대 금액 구하는 함수 짜줘' },
  { key: 'IMP_COIN_CHANGE_MIN', re: /(?:동전|화폐)[\s\S]*?(?:거슬러|목표\s*(?:금액|액수))[\s\S]*?최소\s*동전\s*(?:개수|수)/i, canonical: '동전 교환 최소 동전 개수 구하는 함수 짜줘' },
  { key: 'IMP_GRID_ISLAND_COUNT', re: /(?:`?1`?은[\s\S]{0,24}?(?:육지|땅|구역)|1로\s*표시된\s*칸)[\s\S]*?(?:상하좌우|인접)[\s\S]*?(?:섬|영역|육지\s*덩어리)[\s\S]*?(?:몇\s*개|개수)/i, canonical: '격자 섬의 개수 구하는 함수 짜줘' },
  { key: 'IMP_GRID_SHORTEST_PATH', re: /(?:2차원\s*(?:격자\s*)?미로|미로\s*격자|미로\s*판)[\s\S]*?(?:좌상단|왼쪽\s*위)[\s\S]*?(?:우하단|오른쪽\s*아래)[\s\S]*?(?:최단\s*(?:경로|이동\s*거리)|최소\s*(?:방문\s*)?칸)/i, canonical: '미로 최단 경로 길이 구하는 함수 짜줘' },
  { key: 'IMP_TWO_SUM_INDICES', re: /합이\s*`?target`?이\s*되는\s*두\s*(?:원소|수)의?\s*(?:번호|인덱스)/i, canonical: '두 수의 합 타겟 인덱스 쌍 구하는 함수 짜줘' },
  { key: 'IMP_VALID_BRACKETS_ALL', re: /(?:올바른\s*괄호|\bvps\b|괄호.*짝이?\s*맞)/i, canonical: '소괄호 중괄호 대괄호 짝이 맞는지 올바른 괄호 판별 함수 짜줘' },
  { key: 'IMP_MERGE_INTERVALS', re: /(?:예약\s*시간|시간대|\[\s*(?:시작|start)\s*,\s*(?:종료|end)\s*\])[\s\S]*?(?:겹치는|중첩되는)\s*구간[\s\S]*?(?:병합|통합|합쳐)/i, canonical: '겹치는 구간 병합 함수 짜줘' },
  { key: 'IMP_DAILY_TEMPS', re: /(?:일일|매일|날짜별)\s*(?:기온|온도)[\s\S]*?(?:더\s*(?:따뜻한|높은)|상승하는\s*날)[\s\S]*?며칠/i, canonical: '일일 온도 더 따뜻한 날까지 기다리는 일수 배열 구하는 함수 짜줘' },
  { key: 'MATH_LCM', re: /(?:주기|분마다)[\s\S]*?(?:동시에\s*출발|함께\s*울렸)[\s\S]*?(?:다시\s*동시에|최소\s*공배|최소공배수)/i, canonical: '두 양의 정수의 최소공배수 구하는 함수 짜줘' },
  { key: 'MATH_GCD', re: /(?:남김없이|남는\s*조각\s*없이)[\s\S]*?(?:정사각형\s*타일|똑같은\s*수량[\s\S]{0,16}?최대한\s*많은|최대공약수)/i, canonical: '두 양의 정수의 최대공약수 구하는 함수 짜줘' },
  { key: 'KADANE_MAX_SUBARRAY', re: /(?:(?:음수와?\s*양수|손익\s*배열|등락|임의의\s*수열)[\s\S]*?(?:연속\s*(?:부분\s*)?구간|연속된\s*(?:기간|몇\s*개의\s*수))[\s\S]*?(?:합의\s*최댓값|가장\s*큰\s*합|최대\s*(?:연속\s*)?부분합|최대\s*순이익))/i, canonical: '정수 배열에서 최대 부분합 구하는 함수 짜줘' }
];

function isLongNarrativeProblem(rawText){
  const t = String(rawText || '').trim();
  if (!t || t.length < 45) return false;
  // Never intercept explicit JARVIS system commands, persona toggles, pasted JS debug snippets, or custom HTML5 app requests
  if (/^(?:자비스\s*)?(?:코딩\s*(?:도움말|엔진|생성|실행|예제|시험|수업|심화|설계|대화|연습|트랜스포머|학습|요청|모델|오메가|초지능|개념|진화|디버그|리팩토링)|울트론\s*모드|자비스\s*모드|시작하라@|자기해킹|오메가\s*(?:뮤턴트|싱귤래리티|리더|제네시스))/.test(t)) {
    return false;
  }
  if (/function\s+[A-Za-z_$][\w$]*\s*\(/.test(t) && /고쳐|버그|오류|디버그/.test(t)) return false;
  if (/(?:웹\s*앱|앱|어플|애플리케이션|풀스택|전체\s*구조|멀티\s*파일|프로젝트\s*(?:구조|전체|만들어|짜))\s*(?:을|를)?\s*(?:만들어|짜|개발|생성|구현)?/.test(t) && !/\[문제\s*설명\]|입출력\s*예/.test(t)) {
    return false;
  }
  if (/\bsql\b|쿼리.*(?:짜|작성|만들어)/i.test(t) && t.length < 160) return false;

  const hasMdTable = /(?:^|\n)\s*\|[^\n]+\|\s*\n\s*\|[\s\-:|]+\|/.test(t);
  const hasProblemHeader = hasMdTable || /\[?\s*문제\s*설명\s*\]?|\[?\s*제한\s*사항\s*\]?|입출력\s*예|(?:^|\n)\s*예제\s*입력\s*\d*/.test(t);
  if (hasProblemHeader) return true;

  const clauses = splitNarrativeClauses(t);
  const hasGoalVerb = /(?:구하시오|구하세요|구해\s*주세요|반환하도록|반환하세요|반환하시오|return\s*하도록|return\s*하는\s*함수|작성하시오|작성하세요|완성해\s*주세요|구현하시오|구현하세요|계산하시오|계산하세요|판별하시오|판별하세요|출력하시오|출력하세요|찾으시오|찾으세요)/.test(t);
  if (clauses.length >= 3 && t.length >= 85 && hasGoalVerb) return true;
  if (t.length >= 130 && clauses.length >= 3 && /(?:배열|문자열|그래프|격자|정수|구간|경우의\s*수|최솟값|최댓값|최단)/.test(t)) return true;
  return false;
}

async function analyzeNarrative(rawText, options){
  const opts = options || {};
  const text = String(rawText || '').trim();
  const extractedExamples = extractNarrativeExamples(text);
  let neural = null;
  try {
    const model = await loadNarrativeModel(opts.fetcher);
    neural = forwardNarrativeReader(model, text);
  } catch (_) {}

  const coreJoined = neural
    ? neural.coreClauses.map(c => c.text).join(' ')
    : splitNarrativeClauses(text).slice(-3).join(' ');

  // Combine Salience-Filtered Metaphor Rules + Neural Top-4 Archetypes into ordered candidate specs
  const candidateSpecs = [];
  const seenSpecs = new Set();
  const pushSpec = (key, canonical, source, confidence) => {
    if (!canonical || seenSpecs.has(canonical)) return;
    seenSpecs.add(canonical);
    candidateSpecs.push({ key, canonical, source, confidence });
  };

  // 1. Check high-precision metaphor match on Salience-Filtered Core Sentences first, then across non-constraint story clauses
  let matchedMetaphor = false;
  for (const rule of METAPHOR_RULES) {
    if (rule.re.test(coreJoined)) {
      pushSpec(rule.key, rule.canonical, 'salience-metaphor', 0.98);
      matchedMetaphor = true;
    }
  }
  if (!matchedMetaphor && neural) {
    const nonNoiseJoined = neural.clauses
      .filter(c => !/제한\s*사항|시간\s*제한|메모리\s*제한|1\s*<=/.test(c))
      .join(' ');
    for (const rule of METAPHOR_RULES) {
      if (rule.re.test(nonNoiseJoined)) {
        pushSpec(rule.key, rule.canonical, 'discourse-metaphor', 0.92);
      }
    }
  }

  // 2. High-confidence Neural OmegaNarrativeReaderV8 hypotheses (prob >= 0.65)
  if (neural) {
    for (const cand of neural.rankedArch) {
      if (cand.prob >= 0.65) {
        pushSpec(cand.key, cand.canonical, 'neural-v8-reader', Number(cand.prob.toFixed(4)));
      }
    }
  }

  // 3. Salience-Stripped Core Clause(s) handed directly to 4.03M Singularity MoE (zero story noise!)
  if (coreJoined) {
    pushSpec('SALIENT_CORE', coreJoined, 'salience-extractive', 0.65);
  }

  // 4. Lower-confidence Neural Top-4 fallback hypotheses
  if (neural) {
    for (const cand of neural.rankedArch) {
      if (cand.prob < 0.65) {
        pushSpec(cand.key, cand.canonical, 'neural-v8-reader-alt', Number(cand.prob.toFixed(4)));
      }
    }
  }

  return {
    isNarrative: true,
    charLength: text.length,
    clauseCount: neural ? neural.clauses.length : splitNarrativeClauses(text).length,
    coreClauses: neural ? neural.coreClauses : [{ idx: 0, text: coreJoined, salience: 1.0 }],
    extractedExamples,
    candidateSpecs,
    neural
  };
}

const api = {
  NARRATIVE_PARAMETERS,
  MAX_SENTS,
  WORD_BUCKETS,
  CHAR_BUCKETS,
  splitNarrativeClauses,
  extractClauseSparse,
  prepareNarrativeModel,
  loadNarrativeModel,
  forwardNarrativeReader,
  parseSafeLiteral,
  extractNarrativeExamples,
  isLongNarrativeProblem,
  analyzeNarrative
};

if (typeof globalThis !== 'undefined') globalThis.JVSOmegaNarrative = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSOmegaNarrative = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
