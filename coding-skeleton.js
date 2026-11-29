/* J.A.R.V.I.S × ULTRON Omega-Genesis v9 — Compositional Skeleton VM, Counterexample Surgical Repair & Baekjoon Stdin Compiler
 * - 1,234,670-Param Sparse-Embedding ResMLP Neural Skeleton Composer (`coding-skeleton-weights.json`, schema=9)
 * - Axis 1: Parameterized Stateful Simulation, Greedy, Cipher, Ring, Ledger & Affine-Pipeline Slot VM (Zero eval / Zero new Function)
 * - Axis 2: Execution-Guided Counterexample Surgical Repair Engine (1-based index shift, sentinel remap, cell/edge +1, sort/reverse)
 * - Axis 3: Baekjoon / Codeforces Raw Multi-Line `stdin -> stdout` Schema Resolver & Ready-to-Submit Code Emitter (Node.js & Python 3)
 */
(function(root){
'use strict';

const WORD_BUCKETS = 3072;
const CHAR_BUCKETS = 1536;
const D = 160;
const FF = 512;
const ENC_L = 3;
const SKELETON_PARAMETERS = 1234670;

const JOSA_CHARS = new Set(Array.from('은는이가을를의에로와과도만에서부터까지마저조차'));
const B64_ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LUT = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPH.length; i++) B64_LUT[B64_ALPH.charCodeAt(i)] = i;

/* ============================================================================
 * 1. Int8 Weight Decoder & OmegaSkeletonComposerV9 Forward Pass (< 1e-5 Parity)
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
    const v0 = B64_LUT[clean.charCodeAt(i)];
    const v1 = B64_LUT[clean.charCodeAt(i + 1)];
    const v2 = (i + 2 < len) ? B64_LUT[clean.charCodeAt(i + 2)] : 0;
    const v3 = (i + 3 < len) ? B64_LUT[clean.charCodeAt(i + 3)] : 0;
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[o++] = (triple >> 16) & 0xFF;
    if (o < outLen) out[o++] = (triple >> 8) & 0xFF;
    if (o < outLen) out[o++] = triple & 0xFF;
  }
  return out;
}

function decodeTensor(w){
  if (Array.isArray(w.data)) return new Float32Array(w.data);
  const rows = w.shape[0], cols = w.shape[1];
  const bytes = base64ToUint8(w.q);
  const out = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const s = Math.fround(w.s[r]);
    const off = r * cols;
    for (let c = 0; c < cols; c++) {
      const u = bytes[off + c];
      out[off + c] = Math.fround((u > 127 ? u - 256 : u) * s);
    }
  }
  return out;
}

function fnv1aCps(cps){
  let h = 2166136261;
  for (let i = 0; i < cps.length; i++) h = Math.imul((h ^ cps[i]) >>> 0, 16777619) >>> 0;
  return h >>> 0;
}

function isWordCp(cp){
  return (cp >= 48 && cp <= 57) || (cp >= 97 && cp <= 122) || (cp >= 0xAC00 && cp <= 0xD7A3);
}

function extractSparseIds(text){
  const low = Array.from(String(text || '').toLowerCase().trim()).slice(0, 320);
  const cpsAll = low.map(ch => ch.codePointAt(0));
  const nonWs = cpsAll.filter(cp => cp !== 32 && cp !== 9 && cp !== 10 && cp !== 13);

  const charIds = [];
  for (const w of [2, 3, 4]) {
    for (let i = 0; i + w <= nonWs.length; i++) {
      if (charIds.length >= 128) break;
      charIds.push(fnv1aCps([w + 29, ...nonWs.slice(i, i + w)]) % CHAR_BUCKETS);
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
  for (const wCps of words.slice(0, 48)) {
    wordIds.push(fnv1aCps(wCps) % WORD_BUCKETS);
    const stem = wCps.slice();
    let strips = 0;
    while (stem.length >= 2 && strips < 2 && JOSA_CHARS.has(String.fromCodePoint(stem[stem.length - 1]))) {
      stem.pop();
      strips++;
    }
    stems.push(stem);
    if (stem.length !== wCps.length) wordIds.push(fnv1aCps(stem) % WORD_BUCKETS);
    if (stem.length >= 3) wordIds.push(fnv1aCps([83, stem[0], stem[1]]) % WORD_BUCKETS);
  }
  for (let i = 0; i + 1 < stems.length; i++) {
    wordIds.push(fnv1aCps(stems[i].concat([97], stems[i + 1])) % WORD_BUCKETS);
  }
  if (!wordIds.length) wordIds.push(0);
  return { wordIds: wordIds.slice(0, 128), charIds: charIds.slice(0, 128) };
}

let cachedSkelModel = null;
let pendingSkelModel = null;

function prepareSkeletonModel(data){
  if (!data || data.schema !== 9 || !data.weights) {
    throw new Error('오메가-제네시스 v9 골격 신경망 가중치 형식이 올바르지 않습니다.');
  }
  const w = Object.create(null);
  for (const [k, entry] of Object.entries(data.weights)) w[k] = decodeTensor(entry);
  return { meta: data.metadata || {}, skeletons: data.skeletons || [], w };
}

async function loadSkeletonModel(fetcher){
  if (cachedSkelModel) return cachedSkelModel;
  if (pendingSkelModel) return pendingSkelModel;
  const f = fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) throw new Error('오메가-제네시스 가중치 로더를 찾을 수 없습니다.');
  pendingSkelModel = (async () => {
    const r = await f('./coding-skeleton-weights.json');
    if (!r.ok) throw new Error('오메가-제네시스 가중치 파일을 불러오지 못했습니다.');
    return prepareSkeletonModel(await r.json());
  })();
  try {
    cachedSkelModel = await pendingSkelModel;
    return cachedSkelModel;
  } finally {
    pendingSkelModel = null;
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

function erfApprox(x){
  const sign = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return sign * y;
}

function geluInPlace(v){
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    v[i] = 0.5 * x * (1 + erfApprox(x * Math.SQRT1_2));
  }
}

function argmax(arr){
  let bi = 0, bv = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > bv) { bv = arr[i]; bi = i; }
  return bi;
}

function softmax(arr){
  let hi = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > hi) hi = arr[i];
  const out = new Float64Array(arr.length);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) { out[i] = Math.exp(arr[i] - hi); sum += out[i]; }
  for (let i = 0; i < arr.length; i++) out[i] /= sum;
  return out;
}

function forwardSkeletonModel(model, text){
  const w = model.w;
  const sp = extractSparseIds(text);
  const sum = new Float64Array(D);
  const wEmb = w['word_emb.weight'];
  const cEmb = w['char_emb.weight'];
  const invW = 1 / Math.sqrt(Math.max(1, sp.wordIds.length));
  for (const wid of sp.wordIds) {
    const off = wid * D;
    for (let i = 0; i < D; i++) sum[i] += wEmb[off + i] * invW;
  }
  const invC = 1 / Math.sqrt(Math.max(1, sp.charIds.length));
  for (const cid of sp.charIds) {
    const off = cid * D;
    for (let i = 0; i < D; i++) sum[i] += cEmb[off + i] * invC;
  }
  let x = layerNorm(sum, w['in_ln.weight'], w['in_ln.bias']);
  for (let l = 0; l < ENC_L; l++) {
    const p = `blocks.${l}.`;
    const u = layerNorm(x, w[p + 'ln.weight'], w[p + 'ln.bias']);
    const hid = linear(u, w[p + 'fc1.weight'], w[p + 'fc1.bias'], FF, D);
    geluInPlace(hid);
    const out = linear(hid, w[p + 'fc2.weight'], w[p + 'fc2.bias'], D, FF);
    for (let i = 0; i < D; i++) x[i] += out[i];
  }
  x = layerNorm(x, w['final_ln.weight'], w['final_ln.bias']);
  const skelLogits = linear(x, w['skel_head.weight'], w['skel_head.bias'], 10, D);
  const subLogits = linear(x, w['sub_head.weight'], w['sub_head.bias'], 4, D);
  const skelProbs = softmax(skelLogits);
  const skelId = argmax(skelLogits);
  const subId = argmax(subLogits);
  return {
    skelId,
    skelLogit: skelLogits[skelId],
    skelProb: skelProbs[skelId],
    subId,
    subLogit: subLogits[subId]
  };
}

/* ============================================================================
 * 2. Axis 1: Parameterized Safe Skeleton AST VM & Dual-Language Code Compiler
 *    100% Zero-eval / Zero-new-Function, Step-Bounded Execution
 * ============================================================================ */

const SKELETON_LIBRARY = {
  STREAK_OX_SCORE: {
    inTypes: ['str'], outType: 'num', paramNames: ['quiz'],
    samples: [['OOXXOXXOOO'], ['OXOXOX'], ['OOOO']],
    exec(args){
      const s = String(args[0] || '');
      let streak = 0, total = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === 'O' || s[i] === 'o') { streak++; total += streak; }
        else streak = 0;
      }
      return total;
    },
    js: () => `function solution(quiz) {\n  let streak = 0, total = 0;\n  for (const ch of String(quiz)) {\n    if (ch === 'O' || ch === 'o') {\n      streak += 1;\n      total += streak;\n    } else {\n      streak = 0;\n    }\n  }\n  return total;\n}`,
    py: () => `def solution(quiz):\n    streak = 0\n    total = 0\n    for ch in str(quiz):\n        if ch in ('O', 'o'):\n            streak += 1\n            total += streak\n        else:\n            streak = 0\n    return total`
  },
  STREAK_MAX_CONSEC_ONES: {
    inTypes: ['num_arr'], outType: 'num', paramNames: ['nums'],
    samples: [[[1, 1, 0, 1, 1, 1]], [[1, 0, 1, 1, 0, 1]]],
    exec(args){
      const a = args[0];
      if (!Array.isArray(a)) return null;
      let cur = 0, best = 0;
      for (const v of a) {
        if (v === 1) { cur++; if (cur > best) best = cur; }
        else cur = 0;
      }
      return best;
    },
    js: () => `function solution(nums) {\n  let cur = 0, best = 0;\n  for (const v of nums) {\n    if (v === 1) { cur += 1; if (cur > best) best = cur; }\n    else cur = 0;\n  }\n  return best;\n}`,
    py: () => `def solution(nums):\n    cur = best = 0\n    for v in nums:\n        if v == 1:\n            cur += 1\n            best = max(best, cur)\n        else:\n            cur = 0\n    return best`
  },
  RLE_ENCODE_ALWAYS: {
    inTypes: ['str'], outType: 'str', paramNames: ['s'],
    samples: [['aaabbcccc'], ['abcd'], ['zzzzz']],
    exec(args){
      const s = String(args[0] ?? '');
      if (!s.length) return '';
      let out = '', cnt = 1;
      for (let i = 1; i <= s.length; i++) {
        if (i < s.length && s[i] === s[i - 1]) cnt++;
        else { out += s[i - 1] + String(cnt); cnt = 1; }
      }
      return out;
    },
    js: () => `function solution(s) {\n  if (!s) return '';\n  let out = '', cnt = 1;\n  for (let i = 1; i <= s.length; i++) {\n    if (i < s.length && s[i] === s[i - 1]) cnt++;\n    else { out += s[i - 1] + cnt; cnt = 1; }\n  }\n  return out;\n}`,
    py: () => `def solution(s):\n    if not s:\n        return ''\n    out = []\n    cnt = 1\n    for i in range(1, len(s) + 1):\n        if i < len(s) and s[i] == s[i - 1]:\n            cnt += 1\n        else:\n            out.append(f'{s[i - 1]}{cnt}')\n            cnt = 1\n    return ''.join(out)`
  },
  RLE_ENCODE_GT1: {
    inTypes: ['str'], outType: 'str', paramNames: ['s'],
    samples: [['aaabbc'], ['abcd']],
    exec(args){
      const s = String(args[0] ?? '');
      if (!s.length) return '';
      let out = '', cnt = 1;
      for (let i = 1; i <= s.length; i++) {
        if (i < s.length && s[i] === s[i - 1]) cnt++;
        else { out += s[i - 1] + (cnt > 1 ? String(cnt) : ''); cnt = 1; }
      }
      return out;
    },
    js: () => `function solution(s) {\n  if (!s) return '';\n  let out = '', cnt = 1;\n  for (let i = 1; i <= s.length; i++) {\n    if (i < s.length && s[i] === s[i - 1]) cnt++;\n    else { out += s[i - 1] + (cnt > 1 ? cnt : ''); cnt = 1; }\n  }\n  return out;\n}`,
    py: () => `def solution(s):\n    if not s:\n        return ''\n    out, cnt = [], 1\n    for i in range(1, len(s) + 1):\n        if i < len(s) and s[i] == s[i - 1]:\n            cnt += 1\n        else:\n            out.append(s[i - 1] + (str(cnt) if cnt > 1 else ''))\n            cnt = 1\n    return ''.join(out)`
  },
  CIPHER_CAESAR_SHIFT: {
    inTypes: ['str', 'num'], outType: 'str', paramNames: ['s', 'k'],
    samples: [['Abc Z!', 2], ['xyz', 3]],
    exec(args){
      const s = String(args[0] ?? ''), k = ((Number(args[1]) || 0) % 26 + 26) % 26;
      let out = '';
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c >= 65 && c <= 90) out += String.fromCharCode(65 + ((c - 65 + k) % 26));
        else if (c >= 97 && c <= 122) out += String.fromCharCode(97 + ((c - 97 + k) % 26));
        else out += s[i];
      }
      return out;
    },
    js: () => `function solution(s, k) {\n  const shift = ((k % 26) + 26) % 26;\n  let out = '';\n  for (let i = 0; i < s.length; i++) {\n    const c = s.charCodeAt(i);\n    if (c >= 65 && c <= 90) out += String.fromCharCode(65 + ((c - 65 + shift) % 26));\n    else if (c >= 97 && c <= 122) out += String.fromCharCode(97 + ((c - 97 + shift) % 26));\n    else out += s[i];\n  }\n  return out;\n}`,
    py: () => `def solution(s, k):\n    shift = k % 26\n    out = []\n    for ch in s:\n        o = ord(ch)\n        if 65 <= o <= 90:\n            out.append(chr(65 + (o - 65 + shift) % 26))\n        elif 97 <= o <= 122:\n            out.append(chr(97 + (o - 97 + shift) % 26))\n        else:\n            out.append(ch)\n    return ''.join(out)`
  },
  PAREN_MAX_DEPTH: {
    inTypes: ['str'], outType: 'num', paramNames: ['s'],
    samples: [['(1+(2*3)+((8)/4))+1'], ['((()))()']],
    exec(args){
      const s = String(args[0] ?? '');
      let cur = 0, best = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '(') { cur++; if (cur > best) best = cur; }
        else if (s[i] === ')') cur = Math.max(0, cur - 1);
      }
      return best;
    },
    js: () => `function solution(s) {\n  let cur = 0, best = 0;\n  for (const ch of String(s)) {\n    if (ch === '(') { cur += 1; if (cur > best) best = cur; }\n    else if (ch === ')') cur = Math.max(0, cur - 1);\n  }\n  return best;\n}`,
    py: () => `def solution(s):\n    cur = best = 0\n    for ch in str(s):\n        if ch == '(':\n            cur += 1\n            best = max(best, cur)\n        elif ch == ')':\n            cur = max(0, cur - 1)\n    return best`
  },
  STOCK_MAX_PROFIT_ONCE: {
    inTypes: ['num_arr'], outType: 'num', paramNames: ['prices'],
    samples: [[[7, 1, 5, 3, 6, 4]], [[7, 6, 4, 3, 1]]],
    exec(args){
      const a = args[0];
      if (!Array.isArray(a) || !a.length) return 0;
      let minP = a[0], best = 0;
      for (let i = 1; i < a.length; i++) {
        if (a[i] - minP > best) best = a[i] - minP;
        if (a[i] < minP) minP = a[i];
      }
      return best;
    },
    js: () => `function solution(prices) {\n  if (!prices.length) return 0;\n  let minPrice = prices[0], maxProfit = 0;\n  for (let i = 1; i < prices.length; i++) {\n    if (prices[i] - minPrice > maxProfit) maxProfit = prices[i] - minPrice;\n    if (prices[i] < minPrice) minPrice = prices[i];\n  }\n  return maxProfit;\n}`,
    py: () => `def solution(prices):\n    if not prices:\n        return 0\n    min_price = prices[0]\n    max_profit = 0\n    for p in prices[1:]:\n        if p - min_price > max_profit:\n            max_profit = p - min_price\n        if p < min_price:\n            min_price = p\n    return max_profit`
  },
  MAX_PRODUCT_SUBARRAY: {
    inTypes: ['num_arr'], outType: 'num', paramNames: ['nums'],
    samples: [[[2, 3, -2, 4]], [[-2, 3, -4]]],
    exec(args){
      const a = args[0];
      if (!Array.isArray(a) || !a.length) return 0;
      let hi = a[0], lo = a[0], ans = a[0];
      for (let i = 1; i < a.length; i++) {
        const x = a[i];
        const c1 = hi * x, c2 = lo * x;
        hi = Math.max(x, c1, c2);
        lo = Math.min(x, c1, c2);
        if (hi > ans) ans = hi;
      }
      return Object.is(ans, -0) ? 0 : ans;
    },
    js: () => `function solution(nums) {\n  if (!nums.length) return 0;\n  let curMax = nums[0], curMin = nums[0], ans = nums[0];\n  for (let i = 1; i < nums.length; i++) {\n    const x = nums[i];\n    const a = curMax * x, b = curMin * x;\n    curMax = Math.max(x, a, b);\n    curMin = Math.min(x, a, b);\n    if (curMax > ans) ans = curMax;\n  }\n  return ans === 0 ? 0 : ans;\n}`,
    py: () => `def solution(nums):\n    if not nums:\n        return 0\n    cur_max = cur_min = ans = nums[0]\n    for x in nums[1:]:\n        cur_max, cur_min = max(x, cur_max * x, cur_min * x), min(x, cur_max * x, cur_min * x)\n        ans = max(ans, cur_max)\n    return ans`
  },
  COORD_UDLR_BOUNDED: {
    inTypes: ['str'], outType: 'num_arr', paramNames: ['dirs'],
    samples: [['UURRDDLL'], ['UUUUUUUU'], ['LLUUR']],
    exec(args, cfg){
      const B = (cfg && cfg.bound) || 5;
      const s = String(args[0] ?? '');
      let x = 0, y = 0;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        let nx = x, ny = y;
        if (ch === 'U') ny++;
        else if (ch === 'D') ny--;
        else if (ch === 'R') nx++;
        else if (ch === 'L') nx--;
        if (nx >= -B && nx <= B && ny >= -B && ny <= B) { x = nx; y = ny; }
      }
      return [x, y];
    },
    js: cfg => {
      const B = (cfg && cfg.bound) || 5;
      return `function solution(dirs) {\n  const BOUND = ${B};\n  let x = 0, y = 0;\n  for (const ch of String(dirs)) {\n    let nx = x, ny = y;\n    if (ch === 'U') ny += 1;\n    else if (ch === 'D') ny -= 1;\n    else if (ch === 'R') nx += 1;\n    else if (ch === 'L') nx -= 1;\n    if (nx >= -BOUND && nx <= BOUND && ny >= -BOUND && ny <= BOUND) {\n      x = nx; y = ny;\n    }\n  }\n  return [x, y];\n}`;
    },
    py: cfg => {
      const B = (cfg && cfg.bound) || 5;
      return `def solution(dirs):\n    bound = ${B}\n    x = y = 0\n    for ch in str(dirs):\n        nx, ny = x, y\n        if ch == 'U': ny += 1\n        elif ch == 'D': ny -= 1\n        elif ch == 'R': nx += 1\n        elif ch == 'L': nx -= 1\n        if -bound <= nx <= bound and -bound <= ny <= bound:\n            x, y = nx, ny\n    return [x, y]`;
    }
  },
  COORD_UDLR_UNIQUE_EDGES: {
    inTypes: ['str'], outType: 'num', paramNames: ['dirs'],
    samples: [['ULURRDLLU'], ['LULLLLLLU']],
    exec(args, cfg){
      const B = (cfg && cfg.bound) || 5;
      const s = String(args[0] ?? '');
      let x = 0, y = 0;
      const seen = new Set();
      for (let i = 0; i < s.length; i++) {
        let nx = x, ny = y;
        const ch = s[i];
        if (ch === 'U') ny++; else if (ch === 'D') ny--; else if (ch === 'R') nx++; else if (ch === 'L') nx--;
        else continue;
        if (nx >= -B && nx <= B && ny >= -B && ny <= B) {
          const a = `${x},${y}`, b = `${nx},${ny}`;
          seen.add(a < b ? `${a}:${b}` : `${b}:${a}`);
          x = nx; y = ny;
        }
      }
      return seen.size;
    },
    js: cfg => {
      const B = (cfg && cfg.bound) || 5;
      return `function solution(dirs) {\n  const BOUND = ${B}, seen = new Set();\n  let x = 0, y = 0;\n  for (const ch of String(dirs)) {\n    let nx = x, ny = y;\n    if (ch === 'U') ny++; else if (ch === 'D') ny--; else if (ch === 'R') nx++; else if (ch === 'L') nx--; else continue;\n    if (nx >= -BOUND && nx <= BOUND && ny >= -BOUND && ny <= BOUND) {\n      const a = x + ',' + y, b = nx + ',' + ny;\n      seen.add(a < b ? a + ':' + b : b + ':' + a);\n      x = nx; y = ny;\n    }\n  }\n  return seen.size;\n}`;
    },
    py: cfg => {
      const B = (cfg && cfg.bound) || 5;
      return `def solution(dirs):\n    bound, seen, x, y = ${B}, set(), 0, 0\n    for ch in str(dirs):\n        nx, ny = x, y\n        if ch == 'U': ny += 1\n        elif ch == 'D': ny -= 1\n        elif ch == 'R': nx += 1\n        elif ch == 'L': nx -= 1\n        else: continue\n        if -bound <= nx <= bound and -bound <= ny <= bound:\n            edge = tuple(sorted(((x, y), (nx, ny))))\n            seen.add(edge)\n            x, y = nx, ny\n    return len(seen)`;
    }
  },
  RING_JOSEPHUS_LAST: {
    inTypes: ['num', 'num'], outType: 'num', paramNames: ['n', 'k'],
    samples: [[7, 3], [5, 2], [1, 5]],
    exec(args){
      const n = Math.floor(Number(args[0])), k = Math.floor(Number(args[1]));
      if (n <= 0 || k <= 0 || n > 200000) return null;
      let res = 0;
      for (let i = 1; i <= n; i++) res = (res + k) % i;
      return res + 1;
    },
    js: () => `function solution(n, k) {\n  let survivor = 0;\n  for (let i = 1; i <= n; i++) {\n    survivor = (survivor + k) % i;\n  }\n  return survivor + 1;\n}`,
    py: () => `def solution(n, k):\n    survivor = 0\n    for i in range(1, n + 1):\n        survivor = (survivor + k) % i\n    return survivor + 1`
  },
  RING_CARD2_SURVIVOR: {
    inTypes: ['num'], outType: 'num', paramNames: ['n'],
    samples: [[6], [4], [7]],
    exec(args){
      const n = Math.floor(Number(args[0]));
      if (n <= 0 || n > 1000000) return null;
      if (n === 1) return 1;
      let p = 1;
      while (p * 2 < n) p *= 2;
      return (n - p) * 2;
    },
    js: () => `function solution(n) {\n  if (n <= 1) return 1;\n  let p = 1;\n  while (p * 2 < n) p *= 2;\n  return (n - p) * 2;\n}`,
    py: () => `def solution(n):\n    if n <= 1:\n        return 1\n    p = 1\n    while p * 2 < n:\n        p *= 2\n    return (n - p) * 2`
  },
  GREEDY_MAX_MEETINGS: {
    inTypes: ['mat2d'], outType: 'num', paramNames: ['meetings'],
    samples: [[[[1, 4], [3, 5], [0, 6], [5, 7]]], [[[1, 2], [2, 3], [3, 4]]]],
    exec(args){
      const m = args[0];
      if (!Array.isArray(m)) return null;
      const sorted = m.slice().sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
      let cnt = 0, lastEnd = -Infinity;
      for (const iv of sorted) {
        if (iv[0] >= lastEnd) { cnt++; lastEnd = iv[1]; }
      }
      return cnt;
    },
    js: () => `function solution(meetings) {\n  const sorted = meetings.slice().sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));\n  let count = 0, lastEnd = -Infinity;\n  for (const [start, end] of sorted) {\n    if (start >= lastEnd) {\n      count += 1;\n      lastEnd = end;\n    }\n  }\n  return count;\n}`,
    py: () => `def solution(meetings):\n    sorted_m = sorted(meetings, key=lambda x: (x[1], x[0]))\n    count = 0\n    last_end = float('-inf')\n    for start, end in sorted_m:\n        if start >= last_end:\n            count += 1\n            last_end = end\n    return count`
  },
  GREEDY_MIN_BOATS: {
    inTypes: ['num_arr', 'num'], outType: 'num', paramNames: ['people', 'limit'],
    samples: [[[70, 50, 80, 50], 100], [[70, 80, 50], 100]],
    exec(args){
      const p = args[0], lim = Number(args[1]);
      if (!Array.isArray(p) || !Number.isFinite(lim)) return null;
      const s = p.slice().sort((a, b) => a - b);
      let l = 0, r = s.length - 1, boats = 0;
      while (l <= r) {
        if (s[l] + s[r] <= lim) l++;
        r--;
        boats++;
      }
      return boats;
    },
    js: () => `function solution(people, limit) {\n  const sorted = people.slice().sort((a, b) => a - b);\n  let left = 0, right = sorted.length - 1, boats = 0;\n  while (left <= right) {\n    if (sorted[left] + sorted[right] <= limit) left += 1;\n    right -= 1;\n    boats += 1;\n  }\n  return boats;\n}`,
    py: () => `def solution(people, limit):\n    s = sorted(people)\n    left, right, boats = 0, len(s) - 1, 0\n    while left <= right:\n        if s[left] + s[right] <= limit:\n            left += 1\n        right -= 1\n        boats += 1\n    return boats`
  },
  LEDGER_BANK_NO_OVERDRAFT: {
    inTypes: ['num_arr'], outType: 'num', paramNames: ['txs'],
    samples: [[[1000, -300, -900, 500, -800]], [[-100, 200, -200]]],
    exec(args){
      const a = args[0];
      if (!Array.isArray(a)) return null;
      let bal = 0;
      for (const v of a) {
        if (bal + v >= 0) bal += v;
      }
      return bal;
    },
    js: () => `function solution(txs) {\n  let balance = 0;\n  for (const amt of txs) {\n    if (balance + amt >= 0) balance += amt;\n  }\n  return balance;\n}`,
    py: () => `def solution(txs):\n    balance = 0\n    for amt in txs:\n        if balance + amt >= 0:\n            balance += amt\n    return balance`
  },
  LEDGER_TIERED_PARKING_FEE: {
    inTypes: ['num'], outType: 'num', paramNames: ['minutes'],
    samples: [[45], [61], [85]],
    exec(args, cfg){
      const m = Number(args[0]);
      if (!Number.isFinite(m)) return null;
      const baseM = (cfg && cfg.baseMin) ?? 60;
      const baseF = (cfg && cfg.baseFee) ?? 2000;
      const unitM = (cfg && cfg.unitMin) ?? 10;
      const unitF = (cfg && cfg.unitFee) ?? 500;
      if (m <= baseM) return baseF;
      return baseF + Math.ceil((m - baseM) / unitM) * unitF;
    },
    js: cfg => {
      const baseM = (cfg && cfg.baseMin) ?? 60, baseF = (cfg && cfg.baseFee) ?? 2000;
      const unitM = (cfg && cfg.unitMin) ?? 10, unitF = (cfg && cfg.unitFee) ?? 500;
      return `function solution(minutes) {\n  const BASE_MIN = ${baseM}, BASE_FEE = ${baseF}, UNIT_MIN = ${unitM}, UNIT_FEE = ${unitF};\n  if (minutes <= BASE_MIN) return BASE_FEE;\n  return BASE_FEE + Math.ceil((minutes - BASE_MIN) / UNIT_MIN) * UNIT_FEE;\n}`;
    },
    py: cfg => {
      const baseM = (cfg && cfg.baseMin) ?? 60, baseF = (cfg && cfg.baseFee) ?? 2000;
      const unitM = (cfg && cfg.unitMin) ?? 10, unitF = (cfg && cfg.unitFee) ?? 500;
      return `import math\n\ndef solution(minutes):\n    if minutes <= ${baseM}:\n        return ${baseF}\n    return ${baseF} + math.ceil((minutes - ${baseM}) / ${unitM}) * ${unitF}`;
    }
  }
};

function extractBillingConfig(prompt, examples){
  const t = String(prompt || '');
  const bm = t.match(/기본\s*(\d+)\s*분[\s\S]{0,20}?(\d+)\s*원/);
  const um = t.match(/(\d+)\s*분\s*(?:마다|당)[\s\S]{0,25}?(\d+)\s*원/);
  if (bm && um) {
    return { baseMin: Number(bm[1]), baseFee: Number(bm[2]), unitMin: Number(um[1]), unitFee: Number(um[2]) };
  }
  if (Array.isArray(examples) && examples.length >= 3) {
    const mins = examples.filter(e => typeof e.args[0] === 'number' && typeof e.output === 'number');
    if (mins.length >= 3) {
      const baseFee = Math.min(...mins.map(e => e.output));
      const baseCandidates = mins.filter(e => e.output === baseFee).map(e => e.args[0]);
      for (const baseMin of [Math.max(...baseCandidates), 30, 60, 120, 180]) {
        for (const unitMin of [5, 10, 15, 30, 60]) {
          for (const unitFee of [100, 200, 300, 400, 500, 600, 800, 1000, 1500]) {
            const cfg = { baseMin, baseFee, unitMin, unitFee };
            if (mins.every(e => SKELETON_LIBRARY.LEDGER_TIERED_PARKING_FEE.exec(e.args, cfg) === e.output)) {
              return cfg;
            }
          }
        }
      }
    }
  }
  return { baseMin: 60, baseFee: 2000, unitMin: 10, unitFee: 500 };
}

function extractCoordBound(prompt){
  const m = String(prompt || '').match(/-\s*(\d+)\s*(?:이상|~|부터)\s*(\d+)/);
  if (m && Number(m[1]) === Number(m[2]) && Number(m[1]) > 0) return { bound: Number(m[1]) };
  return { bound: 5 };
}

/* Parameterized Filter -> Affine/Power -> Aggregate Synthesizer from Examples (Axis 1 + Axis 2) */
function synthesizeParamPipelineFromExamples(examples){
  if (!Array.isArray(examples) || examples.length < 2) return null;
  if (!examples.every(e => Array.isArray(e.args) && e.args.length === 1 && Array.isArray(e.args[0]) && e.args[0].every(v => typeof v === 'number'))) {
    return null;
  }
  const outIsNum = examples.every(e => typeof e.output === 'number');
  if (!outIsNum) return null;

  const preds = [
    { id: 'all', js: '', py: '', fn: () => true },
    { id: 'pos', js: 'x => x > 0', py: 'x > 0', fn: x => x > 0 },
    { id: 'even', js: 'x => x % 2 === 0', py: 'x % 2 == 0', fn: x => x % 2 === 0 },
    { id: 'odd', js: 'x => Math.abs(x % 2) === 1', py: 'x % 2 != 0', fn: x => Math.abs(x % 2) === 1 }
  ];
  for (let k = -3; k <= 12; k++) {
    preds.push({ id: `ge_${k}`, js: `x => x >= ${k}`, py: `x >= ${k}`, fn: x => x >= k });
    preds.push({ id: `gt_${k}`, js: `x => x > ${k}`, py: `x > ${k}`, fn: x => x > k });
    preds.push({ id: `le_${k}`, js: `x => x <= ${k}`, py: `x <= ${k}`, fn: x => x <= k });
  }

  for (const pred of preds) {
    for (const pow of [1, 2]) {
      for (let a = 1; a <= 5; a++) {
        for (let b = -4; b <= 5; b++) {
          let ok = true;
          for (const ex of examples) {
            let sum = 0;
            for (const x of ex.args[0]) {
              if (!pred.fn(x)) continue;
              const xp = pow === 2 ? x * x : x;
              sum += a * xp + b;
            }
            if (sum !== ex.output) { ok = false; break; }
          }
          if (ok) {
            const mapExprJS = `${a === 1 ? '' : a + ' * '}${pow === 2 ? 'x * x' : 'x'}${b === 0 ? '' : (b > 0 ? ' + ' + b : ' - ' + Math.abs(b))}`;
            const mapExprPy = `${a === 1 ? '' : a + ' * '}${pow === 2 ? '(x * x)' : 'x'}${b === 0 ? '' : (b > 0 ? ' + ' + b : ' - ' + Math.abs(b))}`;
            const filterChainJS = pred.js ? `.filter(${pred.js})` : '';
            const filterClausePy = pred.py ? ` if ${pred.py}` : '';
            return {
              key: `SKEL_PARAM_PIPELINE(${pred.id}, a=${a}, p=${pow}, b=${b})`,
              inTypes: ['num_arr'],
              outType: 'num',
              exec: args => args[0].filter(pred.fn).reduce((s, x) => s + a * (pow === 2 ? x * x : x) + b, 0),
              jsCode: `function solution(arr) {\n  return arr${filterChainJS}.map(x => ${mapExprJS}).reduce((acc, v) => acc + v, 0);\n}`,
              pyCode: `def solution(arr):\n    return sum(${mapExprPy} for x in arr${filterClausePy})`,
              samples: examples.map(e => e.args)
            };
          }
        }
      }
    }
  }
  return null;
}

async function planSkeletonProgram(prompt, examples, options){
  const t = String(prompt || '').trim();
  const opts = options || {};
  let skelKey = null;

  // High-precision semantic skeleton cues + Neural OmegaSkeletonComposerV9 (1.23M params)
  if (/(?:ox\s*퀴즈|정오표|연속된?\s*o의?\s*개수|연속.*맞히.*(?:1점|가산점))/i.test(t)) skelKey = 'STREAK_OX_SCORE';
  else if (/연속.*1의?\s*최대\s*(?:개수|길이)|max\s*consecutive\s*ones/i.test(t)) skelKey = 'STREAK_MAX_CONSEC_ONES';
  else if (/런렝스|rle|연속.*문자.*(?:문자\s*\+\s*개수|압축)/i.test(t)) {
    skelKey = /1(?:개|번).*생략|2개\s*이상일\s*때만/.test(t) ? 'RLE_ENCODE_GT1' : 'RLE_ENCODE_ALWAYS';
  }
  else if (/시저\s*암호|카이사르|알파벳.*k칸.*밀/i.test(t)) skelKey = 'CIPHER_CAESAR_SHIFT';
  else if (/괄호.*(?:최대\s*(?:중첩\s*)?깊이|nesting\s*depth|몇\s*겹)/i.test(t)) skelKey = 'PAREN_MAX_DEPTH';
  else if (/(?:주식|주가|prices).*(?:한\s*번\s*사서|단\s*1회|최대\s*(?:이익|차익|수익))/i.test(t)) skelKey = 'STOCK_MAX_PROFIT_ONCE';
  else if (/연속.*부분\s*(?:배열|수열).*곱.*최댓값|최대\s*(?:연속\s*)?부분곱|maximum\s*product\s*subarray/i.test(t)) skelKey = 'MAX_PRODUCT_SUBARRAY';
  else if (/(?:원점|\(\s*0\s*,\s*0\s*\)).*(?:u.*d.*l.*r|상하좌우)/i.test(t)) {
    skelKey = /처음\s*걸어본|방문\s*길이|선분\s*개수/.test(t) ? 'COORD_UDLR_UNIQUE_EDGES' : 'COORD_UDLR_BOUNDED';
  }
  else if (/요세푸스|원형으로\s*앉아.*k번째.*제거|원을\s*이루.*k번째/i.test(t)) skelKey = 'RING_JOSEPHUS_LAST';
  else if (/카드.*(?:버리고|버린\s*뒤).*(?:맨\s*아래|맨\s*밑).*마지막\s*(?:남는\s*)?카드/i.test(t)) skelKey = 'RING_CARD2_SURVIVOR';
  else if (/회의.*(?:겹치지\s*않게|최대\s*개수|회의실\s*사용표)/i.test(t)) skelKey = 'GREEDY_MAX_MEETINGS';
  else if (/구명보트|보트.*최대\s*2명|2명씩\s*태워.*보트/i.test(t)) skelKey = 'GREEDY_MIN_BOATS';
  else if (/(?:초기\s*잔액|잔고\s*0).*입출금.*(?:음수가\s*되는\s*출금|잔액.*부족.*무시)/i.test(t)) skelKey = 'LEDGER_BANK_NO_OVERDRAFT';
  else if (/주차\s*(?:시간|요금).*(?:기본.*초과|올림)/i.test(t)) skelKey = 'LEDGER_TIERED_PARKING_FEE';

  // Neural OmegaSkeletonComposerV9 inference when domain cues appear
  const hasSkelDomainCue = /퀴즈|정오표|런렝스|rle|연속.*압축|시저|카이사르|암호|중첩\s*깊이|몇\s*겹|주식|주가|매수|매도|차익|부분곱|원점|상하좌우|명령어.*좌표|방문\s*길이|요세푸스|원형.*제거|카드.*버리|회의실|겹치지\s*않|구명보트|보트|입출금|잔액|잔고|주차.*요금|초과.*요금|연속.*1의/i.test(t);
  if (!skelKey && hasSkelDomainCue) {
    try {
      const model = await loadSkeletonModel(opts.fetcher);
      const pred = forwardSkeletonModel(model, t);
      if (pred.skelId > 0 && pred.skelProb >= 0.90) {
        const hit = model.skeletons.find(s => s.skel === pred.skelId && s.sub === pred.subId)
          || model.skeletons.find(s => s.skel === pred.skelId);
        if (hit && SKELETON_LIBRARY[hit.key]) skelKey = hit.key;
      }
    } catch (_) {}
  }

  if (skelKey && SKELETON_LIBRARY[skelKey]) {
    const spec = SKELETON_LIBRARY[skelKey];
    const cfg = skelKey === 'LEDGER_TIERED_PARKING_FEE'
      ? extractBillingConfig(t, examples)
      : (skelKey.startsWith('COORD_UDLR') ? extractCoordBound(t) : {});

    // Verify against examples if present
    if (Array.isArray(examples) && examples.length > 0) {
      const okAll = examples.every(ex => {
        const got = spec.exec(ex.args, cfg);
        return JSON.stringify(got) === JSON.stringify(ex.output);
      });
      if (!okAll) {
        const paramSynth = synthesizeParamPipelineFromExamples(examples);
        if (paramSynth) return paramSynth;
        return null;
      }
    }
    return {
      key: skelKey,
      inTypes: spec.inTypes,
      outType: spec.outType,
      exec: args => spec.exec(args, cfg),
      jsCode: spec.js(cfg),
      pyCode: spec.py(cfg),
      samples: (Array.isArray(examples) && examples.length) ? examples.map(e => e.args) : spec.samples
    };
  }

  // Fallback: Parameterized Filter -> Affine/Power -> Sum directly from I/O examples!
  if (!opts.skipExampleOnly && Array.isArray(examples) && examples.length >= 2) {
    const paramSynth = synthesizeParamPipelineFromExamples(examples);
    if (paramSynth) return paramSynth;
  }
  return null;
}

/* ============================================================================
 * 3. Axis 2: Execution-Guided Counterexample Surgical Repair Engine
 *    Repairs near-miss programs (0-based->1-based, edge->cell +1, -1->0 sentinel, sort/reverse)
 * ============================================================================ */

const POST_MUTATIONS = [
  {
    id: 'ARR_1BASED_SHIFT',
    desc: '0-based → 1-based 인덱스 +1 보정',
    appliesTo: v => Array.isArray(v) && v.length > 0 && v.every(x => typeof x === 'number'),
    fn: v => v.map(x => x + 1),
    wrapJS: '_r.map(v => v + 1)',
    wrapPy: '[v + 1 for v in _r]'
  },
  {
    id: 'ARR_SORT_DESC',
    desc: '결과 배열 내림차순 정렬 보정',
    appliesTo: v => Array.isArray(v) && v.every(x => typeof x === 'number'),
    fn: v => v.slice().sort((a, b) => b - a),
    wrapJS: '_r.slice().sort((a, b) => b - a)',
    wrapPy: 'sorted(_r, reverse=True)'
  },
  {
    id: 'ARR_SORT_ASC',
    desc: '결과 배열 오름차순 정렬 보정',
    appliesTo: v => Array.isArray(v) && v.every(x => typeof x === 'number'),
    fn: v => v.slice().sort((a, b) => a - b),
    wrapJS: '_r.slice().sort((a, b) => a - b)',
    wrapPy: 'sorted(_r)'
  },
  {
    id: 'ARR_REVERSE',
    desc: '결과 배열 역순 뒤집기 보정',
    appliesTo: v => Array.isArray(v),
    fn: v => v.slice().reverse(),
    wrapJS: '_r.slice().reverse()',
    wrapPy: 'list(reversed(_r))'
  },
  {
    id: 'NUM_CELL_PLUS_ONE_KEEP_NEG1',
    desc: '간선 수 → 방문 칸 수(+1, 도달 불가 -1 유지) 보정',
    appliesTo: v => typeof v === 'number',
    fn: v => (v < 0 ? -1 : v + 1),
    wrapJS: '(_r < 0 ? -1 : _r + 1)',
    wrapPy: '(-1 if _r < 0 else _r + 1)'
  },
  {
    id: 'NUM_NEG1_TO_ZERO',
    desc: '불가능 반환값 센티넬(-1 → 0) 보정',
    appliesTo: v => typeof v === 'number',
    fn: v => (v === -1 ? 0 : v),
    wrapJS: '(_r === -1 ? 0 : _r)',
    wrapPy: '(0 if _r == -1 else _r)'
  },
  {
    id: 'NUM_PLUS_ONE',
    desc: 'Off-by-one (+1) 경계 보정',
    appliesTo: v => typeof v === 'number',
    fn: v => v + 1,
    wrapJS: '(_r + 1)',
    wrapPy: '(_r + 1)'
  },
  {
    id: 'NUM_MINUS_ONE',
    desc: 'Off-by-one (-1) 경계 보정',
    appliesTo: v => typeof v === 'number',
    fn: v => v - 1,
    wrapJS: '(_r - 1)',
    wrapPy: '(_r - 1)'
  }
];

function repairWithCounterexamples(baseRunner, baseJsCode, basePyCode, baseAst, examples){
  if (!Array.isArray(examples) || examples.length < 2 || typeof baseRunner !== 'function') return null;
  const baseOuts = [];
  for (const ex of examples) {
    const r = baseRunner(ex.args);
    if (!r || !r.ok) return null;
    baseOuts.push(r.value);
  }
  // Reject trivial constant base programs from spurious repair
  const distinctBase = new Set(baseOuts.map(v => JSON.stringify(v)));
  const distinctExp = new Set(examples.map(e => JSON.stringify(e.output)));
  if (distinctExp.size >= 2 && distinctBase.size < 2) return null;

  for (const mut of POST_MUTATIONS) {
    if (!baseOuts.every(mut.appliesTo)) continue;
    let allMatch = true;
    for (let i = 0; i < examples.length; i++) {
      const repairedVal = mut.fn(baseOuts[i]);
      if (JSON.stringify(repairedVal) !== JSON.stringify(examples[i].output)) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      const renamedJS = String(baseJsCode).replace(/function\s+solution\s*\(/, 'function _baseSolution(');
      const jsCode = `${renamedJS}\n\nfunction solution(...args) {\n  const _r = _baseSolution(...args);\n  return ${mut.wrapJS};\n}`;
      const renamedPy = basePyCode
        ? String(basePyCode).replace(/def\s+solution\s*\(/, 'def _base_solution(') + `\n\ndef solution(*args):\n    _r = _base_solution(*args)\n    return ${mut.wrapPy}`
        : null;
      return {
        mutationId: mut.id,
        desc: mut.desc,
        ast: `${mut.id}(${baseAst})`,
        jsCode,
        pyCode: renamedPy,
        exec: args => {
          const r = baseRunner(args);
          return r && r.ok ? { ok: true, value: mut.fn(r.value) } : { ok: false };
        }
      };
    }
  }
  return null;
}

/* ============================================================================
 * 4. Axis 3: Baekjoon / Codeforces Raw Multi-Line `stdin -> stdout` Compiler
 * ============================================================================ */

function extractBaekjoonRawIO(rawText){
  const text = String(rawText || '').replace(/\r/g, '\n');
  const pairs = [];
  const re = /예제\s*입력\s*(\d*)\s*\n+([\s\S]+?)\n+\s*예제\s*출력\s*\1\s*\n+([^\n]+(?:\n(?!\s*예제\s*입력|\s*\[|\s*#)[^\n]+)*)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const rawIn = m[2].trim();
    const rawOut = m[3].trim();
    if (rawIn && rawOut && !rawIn.startsWith('[')) {
      pairs.push({ rawIn, rawOut });
    }
  }
  return pairs;
}

const STDIN_SCHEMAS = [
  {
    id: 'SINGLE_STR',
    matchSig: sig => sig.length === 1 && sig[0] === 'str',
    parse(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length >= 2 && /^\d+$/.test(lines[0]) && !/^\d+$/.test(lines[1])) return [lines[1]];
      return [lines[0] || ''];
    },
    jsParse: `const _lines = _raw.split(/\\n+/).map(s => s.trim()).filter(Boolean);\nconst _arg0 = (_lines.length >= 2 && /^\\d+$/.test(_lines[0]) && !/^\\d+$/.test(_lines[1])) ? _lines[1] : (_lines[0] || '');\nconst _ans = solution(_arg0);`,
    pyParse: `_lines = [s.strip() for s in _raw.splitlines() if s.strip()]\n_arg0 = _lines[1] if len(_lines) >= 2 and _lines[0].isdigit() and not _lines[1].isdigit() else (_lines[0] if _lines else '')\n_ans = solution(_arg0)`
  },
  {
    id: 'SINGLE_INT',
    matchSig: sig => sig.length === 1 && sig[0] === 'num',
    parse: raw => [Number(raw.trim().split(/\s+/)[0])],
    jsParse: `const _ans = solution(Number(_raw.trim().split(/\\s+/)[0]));`,
    pyParse: `_ans = solution(int(_raw.split()[0]))`
  },
  {
    id: 'TWO_INTS',
    matchSig: sig => sig.length === 2 && sig[0] === 'num' && sig[1] === 'num',
    parse: raw => { const t = raw.trim().split(/\s+/).map(Number); return [t[0], t[1]]; },
    jsParse: `const _t = _raw.trim().split(/\\s+/).map(Number);\nconst _ans = solution(_t[0], _t[1]);`,
    pyParse: `_t = list(map(int, _raw.split()))\n_ans = solution(_t[0], _t[1])`
  },
  {
    id: 'COUNT_AND_INT_ARR',
    matchSig: sig => sig.length === 1 && sig[0] === 'num_arr',
    parse(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length >= 2) {
        const h = lines[0].split(/\s+/).map(Number);
        const rest = lines.slice(1).join(' ').trim().split(/\s+/).map(Number);
        if (h.length === 1 && h[0] === rest.length) return [rest];
      }
      return [raw.trim().split(/\s+/).map(Number)];
    },
    jsParse: `const _lines = _raw.trim().split(/\\n+/).map(s => s.trim()).filter(Boolean);\nlet _arr;\nif (_lines.length >= 2) {\n  const _h = _lines[0].split(/\\s+/).map(Number);\n  const _rest = _lines.slice(1).join(' ').trim().split(/\\s+/).map(Number);\n  _arr = (_h.length === 1 && _h[0] === _rest.length) ? _rest : _raw.trim().split(/\\s+/).map(Number);\n} else {\n  _arr = _raw.trim().split(/\\s+/).map(Number);\n}\nconst _ans = solution(_arr);`,
    pyParse: `_lines = [s.strip() for s in _raw.splitlines() if s.strip()]\nif len(_lines) >= 2:\n    _h = list(map(int, _lines[0].split()))\n    _rest = list(map(int, ' '.join(_lines[1:]).split()))\n    _arr = _rest if len(_h) == 1 and _h[0] == len(_rest) else list(map(int, _raw.split()))\nelse:\n    _arr = list(map(int, _raw.split()))\n_ans = solution(_arr)`
  },
  {
    id: 'INT_ARR_AND_K',
    matchSig: sig => sig.length === 2 && sig[0] === 'num_arr' && sig[1] === 'num',
    parse(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length >= 2) {
        const h = lines[0].split(/\s+/).map(Number);
        const arr = lines[1].split(/\s+/).map(Number);
        if (h.length === 2 && h[0] === arr.length) return [arr, h[1]];
        if (lines.length >= 3 && h.length === 1) return [arr, Number(lines[2].trim())];
      }
      return null;
    },
    jsParse: `const _lines = _raw.trim().split(/\\n+/).map(s => s.trim()).filter(Boolean);\nconst _h = _lines[0].split(/\\s+/).map(Number);\nconst _arr = _lines[1].split(/\\s+/).map(Number);\nconst _k = _h.length >= 2 ? _h[1] : Number(_lines[2]);\nconst _ans = solution(_arr, _k);`,
    pyParse: `_lines = [s.strip() for s in _raw.splitlines() if s.strip()]\n_h = list(map(int, _lines[0].split()))\n_arr = list(map(int, _lines[1].split()))\n_k = _h[1] if len(_h) >= 2 else int(_lines[2])\n_ans = solution(_arr, _k)`
  },
  {
    id: 'MAT2D_HEADER_ROWS',
    matchSig: sig => sig.length === 1 && sig[0] === 'mat2d',
    parse(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) return null;
      const h = lines[0].split(/\s+/).map(Number);
      if (h.length === 1 && lines.length === h[0] + 1) {
        return [lines.slice(1).map(r => r.split(/\s+/).map(Number))];
      }
      if (h.length === 2 && lines.length === h[0] + 1) {
        return [lines.slice(1).map(r => r.includes(' ') ? r.split(/\s+/).map(Number) : Array.from(r).map(Number))];
      }
      return [lines.map(r => r.split(/\s+/).map(Number))];
    },
    jsParse: `const _lines = _raw.trim().split(/\\n+/).map(s => s.trim()).filter(Boolean);\nconst _h = _lines[0].split(/\\s+/).map(Number);\nconst _body = (_h.length <= 2 && _lines.length === _h[0] + 1) ? _lines.slice(1) : _lines;\nconst _mat = _body.map(r => r.includes(' ') ? r.split(/\\s+/).map(Number) : Array.from(r).map(Number));\nconst _ans = solution(_mat);`,
    pyParse: `_lines = [s.strip() for s in _raw.splitlines() if s.strip()]\n_h = list(map(int, _lines[0].split()))\n_body = _lines[1:] if len(_h) <= 2 and len(_lines) == _h[0] + 1 else _lines\n_mat = [list(map(int, r.split())) if ' ' in r else [int(ch) for ch in r] for r in _body]\n_ans = solution(_mat)`
  },
  {
    id: 'MAT2D_AND_CAP',
    matchSig: sig => sig.length === 2 && sig[0] === 'mat2d' && sig[1] === 'num',
    parse(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) return null;
      const h = lines[0].split(/\s+/).map(Number);
      if (h.length === 2 && lines.length === h[0] + 1) {
        return [lines.slice(1).map(r => r.split(/\s+/).map(Number)), h[1]];
      }
      return null;
    },
    jsParse: `const _lines = _raw.trim().split(/\\n+/).map(s => s.trim()).filter(Boolean);\nconst [_n, _cap] = _lines[0].split(/\\s+/).map(Number);\nconst _items = _lines.slice(1, _n + 1).map(r => r.split(/\\s+/).map(Number));\nconst _ans = solution(_items, _cap);`,
    pyParse: `_lines = [s.strip() for s in _raw.splitlines() if s.strip()]\n_n, _cap = map(int, _lines[0].split())\n_items = [list(map(int, r.split())) for r in _lines[1:_n + 1]]\n_ans = solution(_items, _cap)`
  },
  {
    id: 'V_AND_EDGES',
    matchSig: sig => sig.length === 2 && sig[0] === 'num' && sig[1] === 'mat2d',
    parse(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 1) return null;
      const h = lines[0].split(/\s+/).map(Number);
      if (h.length >= 2 && lines.length === h[1] + 1) {
        return [h[0], lines.slice(1).map(r => r.split(/\s+/).map(Number))];
      }
      return null;
    },
    jsParse: `const _lines = _raw.trim().split(/\\n+/).map(s => s.trim()).filter(Boolean);\nconst [_v, _e] = _lines[0].split(/\\s+/).map(Number);\nconst _edges = _lines.slice(1, _e + 1).map(r => r.split(/\\s+/).map(Number));\nconst _ans = solution(_v, _edges);`,
    pyParse: `_lines = [s.strip() for s in _raw.splitlines() if s.strip()]\n_v, _e = map(int, _lines[0].split()[:2])\n_edges = [list(map(int, r.split())) for r in _lines[1:_e + 1]]\n_ans = solution(_v, _edges)`
  },
  {
    id: 'V_EDGES_START',
    matchSig: sig => sig.length === 3 && sig[0] === 'num' && sig[1] === 'mat2d' && sig[2] === 'num',
    parse(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) return null;
      const h = lines[0].split(/\s+/).map(Number);
      if (h.length === 3 && lines.length === h[1] + 1) {
        return [h[0], lines.slice(1).map(r => r.split(/\s+/).map(Number)), h[2]];
      }
      if (h.length === 2 && lines.length === h[1] + 2) {
        return [h[0], lines.slice(2).map(r => r.split(/\s+/).map(Number)), Number(lines[1])];
      }
      return null;
    },
    jsParse: `const _lines = _raw.trim().split(/\\n+/).map(s => s.trim()).filter(Boolean);\nconst _h = _lines[0].split(/\\s+/).map(Number);\nlet _v = _h[0], _e = _h[1], _s, _edges;\nif (_h.length >= 3) { _s = _h[2]; _edges = _lines.slice(1, _e + 1).map(r => r.split(/\\s+/).map(Number)); }\nelse { _s = Number(_lines[1]); _edges = _lines.slice(2, _e + 2).map(r => r.split(/\\s+/).map(Number)); }\nconst _ans = solution(_v, _edges, _s);`,
    pyParse: `_lines = [s.strip() for s in _raw.splitlines() if s.strip()]\n_h = list(map(int, _lines[0].split()))\nif len(_h) >= 3:\n    _v, _e, _s = _h[0], _h[1], _h[2]\n    _edges = [list(map(int, r.split())) for r in _lines[1:_e + 1]]\nelse:\n    _v, _e = _h[0], _h[1]\n    _s = int(_lines[1])\n    _edges = [list(map(int, r.split())) for r in _lines[2:_e + 2]]\n_ans = solution(_v, _edges, _s)`
  },
  {
    id: 'TC_LINES_STR',
    isMultiCase: true,
    matchSig: sig => sig.length === 1 && sig[0] === 'str',
    parseCases(raw){
      const lines = raw.trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 2 || !/^\d+$/.test(lines[0])) return null;
      const t = Number(lines[0]);
      if (t <= 0 || lines.length !== t + 1) return null;
      return lines.slice(1).map(s => [s]);
    }
  }
];

function formatAtom(val, boolMode){
  if (typeof val === 'boolean') {
    if (boolMode === 'YES_NO') return val ? 'YES' : 'NO';
    if (boolMode === 'Yes_No') return val ? 'Yes' : 'No';
    return val ? 'true' : 'false';
  }
  return String(val);
}

function formatStdoutValue(val, sep, boolMode){
  if (Array.isArray(val)) {
    if (Array.isArray(val[0])) return val.map(r => r.join(' ')).join('\n');
    return val.join(sep || ' ');
  }
  return formatAtom(val, boolMode);
}

function buildStdinSubmission(inTypes, runnerFn, jsCode, pyCode, rawPairs){
  if (!Array.isArray(inTypes) || !Array.isArray(rawPairs) || !rawPairs.length) return null;
  for (const schema of STDIN_SCHEMAS) {
    if (!schema.matchSig(inTypes)) continue;
    if (schema.isMultiCase) {
      for (const boolMode of ['RAW', 'YES_NO', 'Yes_No']) {
        let okAll = true;
        const structuredExamples = [];
        for (const pair of rawPairs) {
          const caseList = schema.parseCases(pair.rawIn);
          if (!caseList) { okAll = false; break; }
          const outs = [];
          for (const cArgs of caseList) {
            const r = runnerFn(cArgs);
            if (!r || !r.ok) { okAll = false; break; }
            outs.push(formatStdoutValue(r.value, ' ', boolMode));
            structuredExamples.push({ args: cArgs, output: r.value });
          }
          if (!okAll || outs.join('\n').trim() !== pair.rawOut.trim()) { okAll = false; break; }
        }
        if (okAll) {
          const fmtJS = boolMode === 'YES_NO'
            ? `(typeof _v === 'boolean' ? (_v ? 'YES' : 'NO') : String(_v))`
            : (boolMode === 'Yes_No' ? `(typeof _v === 'boolean' ? (_v ? 'Yes' : 'No') : String(_v))` : `String(_v)`);
          const fmtPy = boolMode === 'YES_NO'
            ? `('YES' if _v else 'NO') if isinstance(_v, bool) else str(_v)`
            : (boolMode === 'Yes_No' ? `('Yes' if _v else 'No') if isinstance(_v, bool) else str(_v)` : `str(_v)`);
          const stdinJsCode = [
            `const fs = require('fs');`,
            jsCode,
            `const _lines = fs.readFileSync(0, 'utf8').trim().split(/\\n+/).map(s => s.trim()).filter(Boolean);`,
            `if (_lines.length >= 2) {`,
            `  const _t = Number(_lines[0]);`,
            `  const _out = [];`,
            `  for (let _i = 1; _i <= _t && _i < _lines.length; _i++) {`,
            `    const _v = solution(_lines[_i]);`,
            `    _out.push(${fmtJS});`,
            `  }`,
            `  console.log(_out.join('\\n'));`,
            `}`
          ].join('\n');
          const stdinPyCode = pyCode ? [
            `import sys`,
            pyCode,
            `_lines = [s.strip() for s in sys.stdin.read().splitlines() if s.strip()]`,
            `if len(_lines) >= 2:`,
            `    _t = int(_lines[0])`,
            `    _out = []`,
            `    for _s in _lines[1:_t + 1]:`,
            `        _v = solution(_s)`,
            `        _out.append(${fmtPy})`,
            `    print('\\n'.join(_out))`
          ].join('\n') : null;
          return {
            schema: schema.id,
            schemaId: schema.id,
            structuredExamples,
            stdinJsCode,
            stdinPyCode
          };
        }
      }
      continue;
    }
    for (const sep of [' ', '\n']) {
      for (const boolMode of ['RAW', 'YES_NO']) {
        let okAll = true;
        const structuredExamples = [];
        for (const pair of rawPairs) {
          const args = schema.parse(pair.rawIn);
          if (!args || args.some(a => a === null || a === undefined || (typeof a === 'number' && Number.isNaN(a)))) {
            okAll = false;
            break;
          }
          const r = runnerFn(args);
          if (!r || !r.ok) { okAll = false; break; }
          const formatted = formatStdoutValue(r.value, sep, boolMode).trim();
          if (formatted !== pair.rawOut.trim()) { okAll = false; break; }
          structuredExamples.push({ args, output: r.value });
        }
        if (okAll) {
          const sepLit = JSON.stringify(sep);
          const atomJS = boolMode === 'YES_NO' ? `(typeof _ans === 'boolean' ? (_ans ? 'YES' : 'NO') : String(_ans))` : `String(_ans)`;
          const atomPy = boolMode === 'YES_NO' ? `(('YES' if _ans else 'NO') if isinstance(_ans, bool) else str(_ans))` : `str(_ans)`;
          const stdinJsCode = [
            `const fs = require('fs');`,
            jsCode,
            `const _raw = fs.readFileSync(0, 'utf8').trim();`,
            `if (_raw) {`,
            `  ${schema.jsParse.replace(/\n/g, '\n  ')}`,
            `  if (Array.isArray(_ans)) console.log(Array.isArray(_ans[0]) ? _ans.map(r => r.join(' ')).join('\\n') : _ans.join(${sepLit}));`,
            `  else console.log(${atomJS});`,
            `}`
          ].join('\n');

          const stdinPyCode = pyCode ? [
            `import sys`,
            pyCode,
            `_raw = sys.stdin.read().strip()`,
            `if _raw:`,
            `    ${schema.pyParse.replace(/\n/g, '\n    ')}`,
            `    if isinstance(_ans, list):`,
            `        print('\\n'.join(' '.join(map(str, r)) for r in _ans) if (_ans and isinstance(_ans[0], list)) else ${sepLit}.join(map(str, _ans)))`,
            `    else:`,
            `        print(${atomPy})`
          ].join('\n') : null;

          return {
            schema: schema.id,
            schemaId: schema.id,
            structuredExamples,
            stdinJsCode,
            stdinPyCode
          };
        }
      }
    }
  }
  return null;
}

const api = {
  SKELETON_PARAMETERS,
  SKELETON_LIBRARY,
  extractSparseIds,
  prepareSkeletonModel,
  loadSkeletonModel,
  forwardSkeletonModel,
  planSkeletonProgram,
  synthesizeParamPipelineFromExamples,
  repairWithCounterexamples,
  extractBaekjoonRawIO,
  buildStdinSubmission
};

if (typeof globalThis !== 'undefined') globalThis.JVSOmegaSkeleton = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSOmegaSkeleton = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
