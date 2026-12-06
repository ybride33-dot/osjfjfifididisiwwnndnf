/* J.A.R.V.I.S Omega v5 Free-Form Offline Coding & Compositional App Synthesizer (coding-freeform.js)
 * - 100% Offline, Zero Cloud/API, Zero eval / Zero new Function execution
 * - Poly-Type Step-Bounded Safe AST VM: string[], float/float[], Record/Object, number[][] (2D Matrix), Multi-Function Modules
 * - Example-Free Auto-Oracle Spec Verifier + Dual-Language Compiler (ES2020 JavaScript & Python 3)
 * - Natural Conversation Coding/Debugging Router + Dynamic Single-File HTML5 Mobile App Synthesizer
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

const PARSER_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-js-parser.js')
  : root.JVSCodeParser;

const OMEGA_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-transformer-v2.js')
  : root.JVSCodingTransformerV2;

function getNarMod(){
  if (root && root.JVSOmegaNarrative) return root.JVSOmegaNarrative;
  if (typeof module !== 'undefined' && module.exports) {
    try { return require('./coding-narrative.js'); } catch (_) {}
  }
  return null;
}

function getSkelMod(){
  if (root && root.JVSOmegaSkeleton) return root.JVSOmegaSkeleton;
  if (typeof module !== 'undefined' && module.exports) {
    try { return require('./coding-skeleton.js'); } catch (_) {}
  }
  return null;
}

function getApexMod(){
  if (root && root.JVSOmegaApex) return root.JVSOmegaApex;
  if (typeof module !== 'undefined' && module.exports) {
    try { return require('./coding-apex.js'); } catch (_) {}
  }
  return null;
}

function getScratchMod(){
  if (root && root.JVSScratchCoder) return root.JVSScratchCoder;
  if (typeof module !== 'undefined' && module.exports) {
    try { return require('./jarvis-scratch-coder.js'); } catch (_) {}
  }
  return null;
}

const MAX_VM_STEPS = 20000;
const MAX_ITEMS = 256;
const MAX_STR = 2000;

function roundTo(v, digits){
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const f = Math.pow(10, digits);
  const r = Math.round((v + Number.EPSILON) * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

function isNumArr(a){
  return Array.isArray(a) && a.length <= MAX_ITEMS && a.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e9);
}

function isStrArr(a){
  return Array.isArray(a) && a.length <= MAX_ITEMS && a.every(x => typeof x === 'string' && x.length <= MAX_STR);
}

function isMat2D(m){
  if (!Array.isArray(m) || m.length === 0 || m.length > 32) return false;
  if (!Array.isArray(m[0]) || m[0].length === 0 || m[0].length > 32) return false;
  const cols = m[0].length;
  return m.every(row => Array.isArray(row) && row.length === cols && row.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e7));
}

function polyEqual(a, b){
  if (typeof a === 'number' && typeof b === 'number') {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    return Math.abs(a - b) <= 1e-6;
  }
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!polyEqual(a[i], b[i])) return false;
    return true;
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, k) || !polyEqual(a[k], b[k])) return false;
    }
    return true;
  }
  return a === b;
}

/* ============================================================================
 * 1. Poly-Type Safe Step-Bounded AST Operations (str_arr, float, obj, mat2d)
 * ============================================================================ */

const POLY_OPS = {
  // --- String -> String[] Splitters / Extractors ---
  SPLIT_WS: {
    inTypes: ['str'], outType: 'str_arr',
    exec(args, ctx){
      const s = String(args[0] || '').trim();
      ctx.steps += s.length + 1;
      return s ? s.split(/\s+/).slice(0, MAX_ITEMS) : [];
    },
    js: a => `(${a[0]}.trim() ? ${a[0]}.trim().split(/\\s+/) : [])`,
    py: a => `${a[0]}.split()`
  },
  SPLIT_COMMA: {
    inTypes: ['str'], outType: 'str_arr',
    exec(args, ctx){
      const s = String(args[0] || '');
      ctx.steps += s.length + 1;
      if (!s.trim()) return [];
      return s.split(',').map(w => w.trim()).filter(Boolean).slice(0, MAX_ITEMS);
    },
    js: a => `${a[0]}.split(',').map(w => w.trim()).filter(Boolean)`,
    py: a => `[w.strip() for w in ${a[0]}.split(',') if w.strip()]`
  },
  SPLIT_LINES: {
    inTypes: ['str'], outType: 'str_arr',
    exec(args, ctx){
      const s = String(args[0] || '');
      ctx.steps += s.length + 1;
      if (!s.trim()) return [];
      return s.split(/\r?\n/).map(w => w.trim()).filter(Boolean).slice(0, MAX_ITEMS);
    },
    js: a => `${a[0]}.split(/\\r?\\n/).map(w => w.trim()).filter(Boolean)`,
    py: a => `[w.strip() for w in ${a[0]}.splitlines() if w.strip()]`
  },
  WORDS_CLEAN: {
    inTypes: ['str'], outType: 'str_arr',
    exec(args, ctx){
      const s = String(args[0] || '');
      ctx.steps += s.length + 1;
      const m = s.match(/[A-Za-z0-9가-힣_]+/g);
      return m ? m.slice(0, MAX_ITEMS) : [];
    },
    js: a => `(${a[0]}.match(/[A-Za-z0-9가-힣_]+/g) || [])`,
    py: a => `re.findall(r'[A-Za-z0-9가-힣_]+', ${a[0]})`
  },
  EXTRACT_EMAIL_DOMAINS: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){
      const arr = args[0];
      if (!isStrArr(arr)) return null;
      ctx.steps += arr.length + 1;
      const out = [];
      for (const s of arr) {
        const at = s.indexOf('@');
        if (at >= 0 && at < s.length - 1) out.push(s.slice(at + 1).trim().toLowerCase());
      }
      return out;
    },
    js: a => `${a[0]}.filter(s => s.includes('@')).map(s => s.slice(s.indexOf('@') + 1).trim().toLowerCase())`,
    py: a => `[s.split('@', 1)[1].strip().lower() for s in ${a[0]} if '@' in s and s.split('@', 1)[1].strip()]`
  },
  EXTRACT_HASHTAGS: {
    inTypes: ['str'], outType: 'str_arr',
    exec(args, ctx){
      const s = String(args[0] || '');
      ctx.steps += s.length + 1;
      const m = s.match(/#[A-Za-z0-9가-힣_]+/g);
      return m ? m.map(t => t.slice(1)).slice(0, MAX_ITEMS) : [];
    },
    js: a => `(${a[0]}.match(/#[A-Za-z0-9가-힣_]+/g) || []).map(t => t.slice(1))`,
    py: a => `[t[1:] for t in re.findall(r'#[A-Za-z0-9가-힣_]+', ${a[0]})]`
  },
  EXTRACT_INTS: {
    inTypes: ['str'], outType: 'num_arr',
    exec(args, ctx){
      const s = String(args[0] || '');
      ctx.steps += s.length + 1;
      const m = s.match(/-?\d+/g);
      return m ? m.slice(0, MAX_ITEMS).map(Number).filter(Number.isSafeInteger) : [];
    },
    js: a => `(${a[0]}.match(/-?\\d+/g) || []).map(Number)`,
    py: a => `[int(x) for x in re.findall(r'-?\\d+', ${a[0]})]`
  },

  // --- String[] -> String[] / String / Int Transforms ---
  SA_LOWER: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].map(w => w.toLowerCase()); },
    js: a => `${a[0]}.map(w => w.toLowerCase())`,
    py: a => `[w.lower() for w in ${a[0]}]`
  },
  SA_UPPER: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].map(w => w.toUpperCase()); },
    js: a => `${a[0]}.map(w => w.toUpperCase())`,
    py: a => `[w.upper() for w in ${a[0]}]`
  },
  SA_TRIM: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].map(w => w.trim()).filter(Boolean); },
    js: a => `${a[0]}.map(w => w.trim()).filter(Boolean)`,
    py: a => `[w.strip() for w in ${a[0]} if w.strip()]`
  },
  SA_UNIQUE: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return [...new Set(args[0])]; },
    js: a => `[...new Set(${a[0]})]`,
    py: a => `list(dict.fromkeys(${a[0]}))`
  },
  SA_REVERSE: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].slice().reverse(); },
    js: a => `${a[0]}.slice().reverse()`,
    py: a => `list(reversed(${a[0]}))`
  },
  SA_SORT_ASC: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length * 2 + 1; return args[0].slice().sort((x, y) => x < y ? -1 : (x > y ? 1 : 0)); },
    js: a => `${a[0]}.slice().sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))`,
    py: a => `sorted(${a[0]})`
  },
  SA_SORT_DESC: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length * 2 + 1; return args[0].slice().sort((x, y) => x > y ? -1 : (x < y ? 1 : 0)); },
    js: a => `${a[0]}.slice().sort((x, y) => (x > y ? -1 : x < y ? 1 : 0))`,
    py: a => `sorted(${a[0]}, reverse=True)`
  },
  SA_SORT_LEN_ASC: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){
      if (!isStrArr(args[0])) return null;
      ctx.steps += args[0].length * 2 + 1;
      return args[0].slice().sort((x, y) => Array.from(x).length - Array.from(y).length || (x < y ? -1 : (x > y ? 1 : 0)));
    },
    js: a => `${a[0]}.slice().sort((x, y) => [...x].length - [...y].length || (x < y ? -1 : x > y ? 1 : 0))`,
    py: a => `sorted(${a[0]}, key=lambda w: (len(w), w))`
  },
  SA_SORT_LEN_DESC: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){
      if (!isStrArr(args[0])) return null;
      ctx.steps += args[0].length * 2 + 1;
      return args[0].slice().sort((x, y) => Array.from(y).length - Array.from(x).length || (x < y ? -1 : (x > y ? 1 : 0)));
    },
    js: a => `${a[0]}.slice().sort((x, y) => [...y].length - [...x].length || (x < y ? -1 : x > y ? 1 : 0))`,
    py: a => `sorted(${a[0]}, key=lambda w: (-len(w), w))`
  },
  SA_FILTER_PALINDROME: {
    inTypes: ['str_arr'], outType: 'str_arr',
    exec(args, ctx){
      if (!isStrArr(args[0])) return null;
      ctx.steps += args[0].length * 3 + 1;
      return args[0].filter(w => {
        const ch = Array.from(w.toLowerCase());
        return ch.length > 0 && ch.join('') === ch.slice().reverse().join('');
      });
    },
    js: a => `${a[0]}.filter(w => { const c = [...w.toLowerCase()]; return c.length > 0 && c.join('') === c.slice().reverse().join(''); })`,
    py: a => `[w for w in ${a[0]} if w and w.lower() == w.lower()[::-1]]`
  },
  SA_MAP_LEN: {
    inTypes: ['str_arr'], outType: 'num_arr',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].map(w => Array.from(w).length); },
    js: a => `${a[0]}.map(w => [...w].length)`,
    py: a => `[len(w) for w in ${a[0]}]`
  },
  SA_JOIN_SPACE: {
    inTypes: ['str_arr'], outType: 'str',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].join(' '); },
    js: a => `${a[0]}.join(' ')`,
    py: a => `' '.join(${a[0]})`
  },
  SA_JOIN_COMMA: {
    inTypes: ['str_arr'], outType: 'str',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].join(', '); },
    js: a => `${a[0]}.join(', ')`,
    py: a => `', '.join(${a[0]})`
  },
  SA_JOIN_HYPHEN: {
    inTypes: ['str_arr'], outType: 'str',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].join('-'); },
    js: a => `${a[0]}.join('-')`,
    py: a => `'-'.join(${a[0]})`
  },
  SA_LONGEST: {
    inTypes: ['str_arr'], outType: 'str',
    exec(args, ctx){
      if (!isStrArr(args[0])) return null;
      ctx.steps += args[0].length + 1;
      let best = '';
      for (const w of args[0]) if (Array.from(w).length > Array.from(best).length) best = w;
      return best;
    },
    js: a => `${a[0]}.reduce((best, w) => ([...w].length > [...best].length ? w : best), '')`,
    py: a => `(max(${a[0]}, key=len) if ${a[0]} else '')`
  },
  SA_SHORTEST: {
    inTypes: ['str_arr'], outType: 'str',
    exec(args, ctx){
      if (!isStrArr(args[0])) return null;
      ctx.steps += args[0].length + 1;
      if (!args[0].length) return '';
      let best = args[0][0];
      for (const w of args[0]) if (Array.from(w).length < Array.from(best).length) best = w;
      return best;
    },
    js: a => `(${a[0]}.length ? ${a[0]}.reduce((best, w) => ([...w].length < [...best].length ? w : best)) : '')`,
    py: a => `(min(${a[0]}, key=len) if ${a[0]} else '')`
  },
  SA_COUNT: {
    inTypes: ['str_arr'], outType: 'num',
    exec(args, ctx){ if (!isStrArr(args[0])) return null; ctx.steps += 1; return args[0].length; },
    js: a => `${a[0]}.length`,
    py: a => `len(${a[0]})`
  },

  // --- Float / Numeric Array & Scientific Operations ---
  NA_FILTER_POS: {
    inTypes: ['num_arr'], outType: 'num_arr',
    exec(args, ctx){ if (!isNumArr(args[0])) return null; ctx.steps += args[0].length + 1; return args[0].filter(x => x > 0); },
    js: a => `${a[0]}.filter(x => x > 0)`,
    py: a => `[x for x in ${a[0]} if x > 0]`
  },
  NA_UNIQUE_SORT: {
    inTypes: ['num_arr'], outType: 'num_arr',
    exec(args, ctx){ if (!isNumArr(args[0])) return null; ctx.steps += args[0].length * 2 + 1; return [...new Set(args[0])].sort((x, y) => x - y); },
    js: a => `[...new Set(${a[0]})].sort((x, y) => x - y)`,
    py: a => `sorted(set(${a[0]}))`
  },
  FL_SUM: {
    inTypes: ['num_arr'], outType: 'num',
    exec(args, ctx){
      if (!isNumArr(args[0])) return null;
      ctx.steps += args[0].length + 1;
      let s = 0;
      for (const x of args[0]) s += x;
      return roundTo(s, 6);
    },
    js: a => `${a[0]}.reduce((acc, x) => acc + x, 0)`,
    py: a => `sum(${a[0]})`
  },
  FL_MEAN: {
    inTypes: ['num_arr'], outType: 'num',
    exec(args, ctx){
      if (!isNumArr(args[0]) || !args[0].length) return 0;
      ctx.steps += args[0].length + 1;
      let s = 0;
      for (const x of args[0]) s += x;
      return s / args[0].length;
    },
    js: a => `(${a[0]}.length ? ${a[0]}.reduce((acc, x) => acc + x, 0) / ${a[0]}.length : 0)`,
    py: a => `(sum(${a[0]}) / len(${a[0]}) if ${a[0]} else 0.0)`
  },
  FL_VARIANCE: {
    inTypes: ['num_arr'], outType: 'num',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr) || !arr.length) return 0;
      ctx.steps += arr.length * 2 + 1;
      const m = arr.reduce((s, x) => s + x, 0) / arr.length;
      return arr.reduce((s, x) => s + (x - m) * (x - m), 0) / arr.length;
    },
    js: a => `(() => { if (!${a[0]}.length) return 0; const m = ${a[0]}.reduce((s, x) => s + x, 0) / ${a[0]}.length; return ${a[0]}.reduce((s, x) => s + (x - m) ** 2, 0) / ${a[0]}.length; })()`,
    py: a => `(sum((x - (sum(${a[0]}) / len(${a[0]}))) ** 2 for x in ${a[0]}) / len(${a[0]}) if ${a[0]} else 0.0)`
  },
  FL_STDDEV: {
    inTypes: ['num_arr'], outType: 'num',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr) || !arr.length) return 0;
      ctx.steps += arr.length * 2 + 1;
      const m = arr.reduce((s, x) => s + x, 0) / arr.length;
      const v = arr.reduce((s, x) => s + (x - m) * (x - m), 0) / arr.length;
      return Math.sqrt(v);
    },
    js: a => `(() => { if (!${a[0]}.length) return 0; const m = ${a[0]}.reduce((s, x) => s + x, 0) / ${a[0]}.length; return Math.sqrt(${a[0]}.reduce((s, x) => s + (x - m) ** 2, 0) / ${a[0]}.length); })()`,
    py: a => `((sum((x - (sum(${a[0]}) / len(${a[0]}))) ** 2 for x in ${a[0]}) / len(${a[0]})) ** 0.5 if ${a[0]} else 0.0)`
  },
  FL_MEDIAN: {
    inTypes: ['num_arr'], outType: 'num',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr) || !arr.length) return 0;
      ctx.steps += arr.length * 2 + 1;
      const s = arr.slice().sort((x, y) => x - y);
      const mid = s.length >> 1;
      return (s.length % 2 === 1) ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    },
    js: a => `(() => { if (!${a[0]}.length) return 0; const s = ${a[0]}.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; })()`,
    py: a => `((lambda s: s[len(s)//2] if len(s) % 2 else (s[len(s)//2 - 1] + s[len(s)//2]) / 2)(sorted(${a[0]})) if ${a[0]} else 0.0)`
  },
  FL_MINMAX_NORM: {
    inTypes: ['num_arr'], outType: 'num_arr',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr)) return null;
      ctx.steps += arr.length * 2 + 1;
      if (!arr.length) return [];
      const lo = Math.min(...arr), hi = Math.max(...arr);
      if (hi === lo) return arr.map(() => 0);
      return arr.map(x => roundTo((x - lo) / (hi - lo), 4));
    },
    js: a => `(() => { if (!${a[0]}.length) return []; const lo = Math.min(...${a[0]}), hi = Math.max(...${a[0]}); return hi === lo ? ${a[0]}.map(() => 0) : ${a[0]}.map(x => Number(((x - lo) / (hi - lo)).toFixed(4))); })()`,
    py: a => `([] if not ${a[0]} else ([0.0 for _ in ${a[0]}] if max(${a[0]}) == min(${a[0]}) else [round((x - min(${a[0]})) / (max(${a[0]}) - min(${a[0]})), 4) for x in ${a[0]}]))`
  },
  FL_BMI: {
    inTypes: ['num', 'num'], outType: 'num',
    exec(args, ctx){
      ctx.steps += 2;
      const w = args[0], hCm = args[1];
      if (typeof w !== 'number' || typeof hCm !== 'number' || w <= 0 || hCm <= 0) return 0;
      const hM = hCm > 3 ? hCm / 100 : hCm;
      return w / (hM * hM);
    },
    js: a => `(() => { const h = ${a[1]} > 3 ? ${a[1]} / 100 : ${a[1]}; return h > 0 ? ${a[0]} / (h * h) : 0; })()`,
    py: a => `(${a[0]} / (((${a[1]} / 100.0) if ${a[1]} > 3 else ${a[1]}) ** 2) if ${a[1]} > 0 else 0.0)`
  },
  FL_C_TO_F: {
    inTypes: ['num'], outType: 'num',
    exec(args, ctx){ ctx.steps += 1; return args[0] * 9 / 5 + 32; },
    js: a => `(${a[0]} * 9 / 5 + 32)`,
    py: a => `(${a[0]} * 9.0 / 5.0 + 32.0)`
  },
  FL_F_TO_C: {
    inTypes: ['num'], outType: 'num',
    exec(args, ctx){ ctx.steps += 1; return (args[0] - 32) * 5 / 9; },
    js: a => `((${a[0]} - 32) * 5 / 9)`,
    py: a => `((${a[0]} - 32.0) * 5.0 / 9.0)`
  },
  FL_HYPOT: {
    inTypes: ['num', 'num'], outType: 'num',
    exec(args, ctx){ ctx.steps += 2; return Math.hypot(args[0], args[1]); },
    js: a => `Math.hypot(${a[0]}, ${a[1]})`,
    py: a => `math.hypot(${a[0]}, ${a[1]})`
  },
  FL_COMPOUND: {
    inTypes: ['num', 'num', 'num'], outType: 'num',
    exec(args, ctx){
      ctx.steps += 3;
      const [p, ratePct, years] = args;
      if (years < 0 || years > 200) return null;
      return p * Math.pow(1 + ratePct / 100, years);
    },
    js: a => `(${a[0]} * Math.pow(1 + ${a[1]} / 100, ${a[2]}))`,
    py: a => `(${a[0]} * ((1.0 + ${a[1]} / 100.0) ** ${a[2]}))`
  },
  FL_DISCOUNT: {
    inTypes: ['num', 'num'], outType: 'num',
    exec(args, ctx){ ctx.steps += 2; return args[0] * (1 - args[1] / 100); },
    js: a => `(${a[0]} * (1 - ${a[1]} / 100))`,
    py: a => `(${a[0]} * (1.0 - ${a[1]} / 100.0))`
  },
  FL_ROUND_0: {
    inTypes: ['num'], outType: 'num',
    exec(args, ctx){ ctx.steps += 1; return roundTo(args[0], 0); },
    js: a => `Math.round(${a[0]})`,
    py: a => `round(${a[0]})`
  },
  FL_ROUND_1: {
    inTypes: ['num'], outType: 'num',
    exec(args, ctx){ ctx.steps += 1; return roundTo(args[0], 1); },
    js: a => `(Math.round((${a[0]} + Number.EPSILON) * 10) / 10)`,
    py: a => `round(${a[0]}, 1)`
  },
  FL_ROUND_2: {
    inTypes: ['num'], outType: 'num',
    exec(args, ctx){ ctx.steps += 1; return roundTo(args[0], 2); },
    js: a => `(Math.round((${a[0]} + Number.EPSILON) * 100) / 100)`,
    py: a => `round(${a[0]}, 2)`
  },

  // --- Structured Objects / Frequency Maps / Groupings ---
  OBJ_WORD_FREQ: {
    inTypes: ['str_arr'], outType: 'obj',
    exec(args, ctx){
      const arr = args[0];
      if (!isStrArr(arr)) return null;
      ctx.steps += arr.length + 1;
      const out = {};
      for (const w of arr) if (w) out[w] = (out[w] || 0) + 1;
      return out;
    },
    js: a => `${a[0]}.reduce((freq, w) => { if (w) freq[w] = (freq[w] || 0) + 1; return freq; }, {})`,
    py: a => `dict(Counter(w for w in ${a[0]} if w))`
  },
  OBJ_CHAR_FREQ: {
    inTypes: ['str'], outType: 'obj',
    exec(args, ctx){
      const s = String(args[0] || '');
      ctx.steps += s.length + 1;
      const out = {};
      for (const ch of Array.from(s)) {
        if (!/\s/.test(ch)) out[ch] = (out[ch] || 0) + 1;
      }
      return out;
    },
    js: a => `[...${a[0]}].reduce((freq, ch) => { if (!/\\s/.test(ch)) freq[ch] = (freq[ch] || 0) + 1; return freq; }, {})`,
    py: a => `dict(Counter(ch for ch in ${a[0]} if not ch.isspace()))`
  },
  OBJ_INT_FREQ: {
    inTypes: ['num_arr'], outType: 'obj',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr)) return null;
      ctx.steps += arr.length + 1;
      const out = {};
      for (const n of arr) {
        const k = String(n);
        out[k] = (out[k] || 0) + 1;
      }
      return out;
    },
    js: a => `${a[0]}.reduce((freq, n) => { freq[n] = (freq[n] || 0) + 1; return freq; }, {})`,
    py: a => `{str(k): v for k, v in Counter(${a[0]}).items()}`
  },
  OBJ_ARRAY_STATS: {
    inTypes: ['num_arr'], outType: 'obj',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr)) return null;
      ctx.steps += arr.length * 2 + 1;
      if (!arr.length) return { count:0, sum:0, mean:0, min:null, max:null, median:null };
      const sum = roundTo(arr.reduce((s, x) => s + x, 0), 4);
      const mean = roundTo(sum / arr.length, 2);
      const sorted = arr.slice().sort((x, y) => x - y);
      const mid = sorted.length >> 1;
      const median = roundTo(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2, 2);
      return { count:arr.length, sum, mean, min:sorted[0], max:sorted[sorted.length - 1], median };
    },
    js: a => `(() => { if (!${a[0]}.length) return { count: 0, sum: 0, mean: 0, min: null, max: null, median: null }; const sum = ${a[0]}.reduce((s, x) => s + x, 0); const s = ${a[0]}.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2); const med = s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; return { count: ${a[0]}.length, sum: Math.round(sum * 10000) / 10000, mean: Math.round((sum / ${a[0]}.length) * 100) / 100, min: s[0], max: s[s.length - 1], median: Math.round(med * 100) / 100 }; })()`,
    py: a => `({'count': 0, 'sum': 0, 'mean': 0, 'min': None, 'max': None, 'median': None} if not ${a[0]} else (lambda s: {'count': len(s), 'sum': round(sum(s), 4), 'mean': round(sum(s)/len(s), 2), 'min': s[0], 'max': s[-1], 'median': round(s[len(s)//2] if len(s)%2 else (s[len(s)//2-1]+s[len(s)//2])/2, 2)})(sorted(${a[0]})))`
  },
  OBJ_TEXT_STATS: {
    inTypes: ['str'], outType: 'obj',
    exec(args, ctx){
      const s = String(args[0] || '');
      ctx.steps += s.length + 1;
      const chars = Array.from(s);
      const noSpace = chars.filter(c => !/\s/.test(c)).length;
      const words = s.trim() ? s.trim().split(/\s+/).length : 0;
      const lines = s.length ? s.split(/\r?\n/).length : 0;
      const digits = chars.filter(c => c >= '0' && c <= '9').length;
      return { chars:chars.length, noSpace, words, lines, digits };
    },
    js: a => `({ chars: [...${a[0]}].length, noSpace: [...${a[0]}].filter(c => !/\\s/.test(c)).length, words: ${a[0]}.trim() ? ${a[0]}.trim().split(/\\s+/).length : 0, lines: ${a[0]}.length ? ${a[0]}.split(/\\r?\\n/).length : 0, digits: [...${a[0]}].filter(c => c >= '0' && c <= '9').length })`,
    py: a => `{'chars': len(${a[0]}), 'noSpace': sum(1 for c in ${a[0]} if not c.isspace()), 'words': len(${a[0]}.split()), 'lines': (len(${a[0]}.splitlines()) if ${a[0]} else 0), 'digits': sum(1 for c in ${a[0]} if c.isdigit())}`
  },
  OBJ_GROUP_EVEN_ODD: {
    inTypes: ['num_arr'], outType: 'obj',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr)) return null;
      ctx.steps += arr.length + 1;
      const even = [], odd = [];
      for (const n of arr) {
        if (Math.trunc(n) % 2 === 0) even.push(n); else odd.push(n);
      }
      return { even, odd };
    },
    js: a => `({ even: ${a[0]}.filter(n => Math.trunc(n) % 2 === 0), odd: ${a[0]}.filter(n => Math.trunc(n) % 2 !== 0) })`,
    py: a => `{'even': [n for n in ${a[0]} if int(n) % 2 == 0], 'odd': [n for n in ${a[0]} if int(n) % 2 != 0]}`
  },
  OBJ_GROUP_SIGN: {
    inTypes: ['num_arr'], outType: 'obj',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr)) return null;
      ctx.steps += arr.length + 1;
      return {
        positive: arr.filter(n => n > 0),
        negative: arr.filter(n => n < 0),
        zero: arr.filter(n => n === 0)
      };
    },
    js: a => `({ positive: ${a[0]}.filter(n => n > 0), negative: ${a[0]}.filter(n => n < 0), zero: ${a[0]}.filter(n => n === 0) })`,
    py: a => `{'positive': [n for n in ${a[0]} if n > 0], 'negative': [n for n in ${a[0]} if n < 0], 'zero': [n for n in ${a[0]} if n == 0]}`
  },
  OBJ_GROUP_BY_LEN: {
    inTypes: ['str_arr'], outType: 'obj',
    exec(args, ctx){
      const arr = args[0];
      if (!isStrArr(arr)) return null;
      ctx.steps += arr.length + 1;
      const out = {};
      for (const w of arr) {
        const k = String(Array.from(w).length);
        if (!out[k]) out[k] = [];
        out[k].push(w);
      }
      return out;
    },
    js: a => `${a[0]}.reduce((g, w) => { const k = String([...w].length); (g[k] = g[k] || []).push(w); return g; }, {})`,
    py: a => `((lambda g: ([g.setdefault(str(len(w)), []).append(w) for w in ${a[0]}], g)[1])({}))`
  },

  // --- 2D Matrix / Grid Operations ---
  MAT_TRANSPOSE: {
    inTypes: ['mat2d'], outType: 'mat2d',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      const R = m.length, C = m[0].length;
      ctx.steps += R * C + 1;
      const out = [];
      for (let c = 0; c < C; c++) {
        const row = [];
        for (let r = 0; r < R; r++) row.push(m[r][c]);
        out.push(row);
      }
      return out;
    },
    js: a => `${a[0]}[0].map((_, c) => ${a[0]}.map(row => row[c]))`,
    py: a => `[list(col) for col in zip(*${a[0]})]`
  },
  MAT_ROTATE_90_CW: {
    inTypes: ['mat2d'], outType: 'mat2d',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      const R = m.length, C = m[0].length;
      ctx.steps += R * C + 1;
      const out = [];
      for (let c = 0; c < C; c++) {
        const row = [];
        for (let r = R - 1; r >= 0; r--) row.push(m[r][c]);
        out.push(row);
      }
      return out;
    },
    js: a => `${a[0]}[0].map((_, c) => ${a[0]}.map(row => row[c]).reverse())`,
    py: a => `[list(reversed(col)) for col in zip(*${a[0]})]`
  },
  MAT_TRACE: {
    inTypes: ['mat2d'], outType: 'num',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      const n = Math.min(m.length, m[0].length);
      ctx.steps += n + 1;
      let s = 0;
      for (let i = 0; i < n; i++) s += m[i][i];
      return s;
    },
    js: a => `${a[0]}.reduce((s, row, i) => s + (i < row.length ? row[i] : 0), 0)`,
    py: a => `sum(${a[0]}[i][i] for i in range(min(len(${a[0]}), len(${a[0]}[0]))))`
  },
  MAT_ANTI_TRACE: {
    inTypes: ['mat2d'], outType: 'num',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      const R = m.length, C = m[0].length, n = Math.min(R, C);
      ctx.steps += n + 1;
      let s = 0;
      for (let i = 0; i < n; i++) s += m[i][C - 1 - i];
      return s;
    },
    js: a => `${a[0]}.reduce((s, row, i) => s + (row.length - 1 - i >= 0 ? row[row.length - 1 - i] : 0), 0)`,
    py: a => `sum(${a[0]}[i][len(${a[0]}[0]) - 1 - i] for i in range(min(len(${a[0]}), len(${a[0]}[0]))))`
  },
  MAT_ROW_SUMS: {
    inTypes: ['mat2d'], outType: 'num_arr',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      ctx.steps += m.length * m[0].length + 1;
      return m.map(row => row.reduce((s, x) => s + x, 0));
    },
    js: a => `${a[0]}.map(row => row.reduce((s, x) => s + x, 0))`,
    py: a => `[sum(row) for row in ${a[0]}]`
  },
  MAT_COL_SUMS: {
    inTypes: ['mat2d'], outType: 'num_arr',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      ctx.steps += m.length * m[0].length + 1;
      return m[0].map((_, c) => m.reduce((s, row) => s + row[c], 0));
    },
    js: a => `${a[0]}[0].map((_, c) => ${a[0]}.reduce((s, row) => s + row[c], 0))`,
    py: a => `[sum(col) for col in zip(*${a[0]})]`
  },
  MAT_ROW_MAXS: {
    inTypes: ['mat2d'], outType: 'num_arr',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      ctx.steps += m.length * m[0].length + 1;
      return m.map(row => Math.max(...row));
    },
    js: a => `${a[0]}.map(row => Math.max(...row))`,
    py: a => `[max(row) for row in ${a[0]}]`
  },
  MAT_FLATTEN: {
    inTypes: ['mat2d'], outType: 'num_arr',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      ctx.steps += m.length * m[0].length + 1;
      const out = [];
      for (const row of m) for (const v of row) out.push(v);
      return out;
    },
    js: a => `${a[0]}.flat()`,
    py: a => `[v for row in ${a[0]} for v in row]`
  },
  MAT_TOTAL_SUM: {
    inTypes: ['mat2d'], outType: 'num',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      ctx.steps += m.length * m[0].length + 1;
      let s = 0;
      for (const row of m) for (const v of row) s += v;
      return s;
    },
    js: a => `${a[0]}.reduce((s, row) => s + row.reduce((r, v) => r + v, 0), 0)`,
    py: a => `sum(sum(row) for row in ${a[0]})`
  },
  MAT_IS_SYMMETRIC: {
    inTypes: ['mat2d'], outType: 'bool',
    exec(args, ctx){
      const m = args[0];
      if (!isMat2D(m)) return null;
      const R = m.length, C = m[0].length;
      ctx.steps += R * C + 1;
      if (R !== C) return false;
      for (let r = 0; r < R; r++) for (let c = r + 1; c < C; c++) if (m[r][c] !== m[c][r]) return false;
      return true;
    },
    js: a => `(${a[0]}.length === ${a[0]}[0].length && ${a[0]}.every((row, r) => row.every((v, c) => v === ${a[0]}[c][r])))`,
    py: a => `(len(${a[0]}) == len(${a[0]}[0]) and all(${a[0]}[r][c] == ${a[0]}[c][r] for r in range(len(${a[0]})) for c in range(len(${a[0]}))))`
  },

  /* ==========================================================================
   * Omega-Mutant v6 Imperative Algorithm Blocks (Two-Pointer, Sliding Window,
   * Stack / Monotonic Stack, HashMap, 1D/2D DP, Interval Merge, Grid BFS, BSearch)
   * ========================================================================== */
  IMP_TWO_SUM_INDICES: {
    inTypes: ['num_arr', 'num'], outType: 'num_arr',
    exec(args, ctx){
      const arr = args[0], target = args[1];
      if (!isNumArr(arr) || typeof target !== 'number') return null;
      const seen = new Map();
      for (let i = 0; i < arr.length; i++) {
        ctx.steps += 2;
        const need = target - arr[i];
        if (seen.has(need)) return [seen.get(need), i];
        seen.set(arr[i], i);
      }
      return [];
    },
    js: a => `(() => { const seen = new Map(); for (let i = 0; i < ${a[0]}.length; i++) { const need = ${a[1]} - ${a[0]}[i]; if (seen.has(need)) return [seen.get(need), i]; seen.set(${a[0]}[i], i); } return []; })()`,
    jsBlock: p => [
      `function solution(${p[0]}, ${p[1]}) {`,
      `  const seen = new Map();`,
      `  for (let i = 0; i < ${p[0]}.length; i++) {`,
      `    const need = ${p[1]} - ${p[0]}[i];`,
      `    if (seen.has(need)) return [seen.get(need), i];`,
      `    seen.set(${p[0]}[i], i);`,
      `  }`,
      `  return [];`,
      `}`
    ].join('\n'),
    py: a => `next(([i, j] for i in range(len(${a[0]})) for j in range(i + 1, len(${a[0]})) if ${a[0]}[i] + ${a[0]}[j] == ${a[1]}), [])`,
    pyBlock: p => [
      `def solution(${p[0]}, ${p[1]}):`,
      `    seen = {}`,
      `    for i, val in enumerate(${p[0]}):`,
      `        need = ${p[1]} - val`,
      `        if need in seen:`,
      `            return [seen[need], i]`,
      `        seen[val] = i`,
      `    return []`
    ].join('\n')
  },
  IMP_LONGEST_UNIQUE_SUBSTR: {
    inTypes: ['str'], outType: 'num',
    exec(args, ctx){
      const s = String(args[0] ?? '');
      if (s.length > MAX_STR) return null;
      const last = new Map();
      let left = 0, best = 0;
      for (let right = 0; right < s.length; right++) {
        ctx.steps += 2;
        const ch = s[right];
        if (last.has(ch) && last.get(ch) >= left) left = last.get(ch) + 1;
        last.set(ch, right);
        if (right - left + 1 > best) best = right - left + 1;
      }
      return best;
    },
    js: a => `(() => { const last = new Map(); let l = 0, best = 0; for (let r = 0; r < ${a[0]}.length; r++) { const c = ${a[0]}[r]; if (last.has(c) && last.get(c) >= l) l = last.get(c) + 1; last.set(c, r); if (r - l + 1 > best) best = r - l + 1; } return best; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const lastSeen = new Map();`,
      `  let left = 0;`,
      `  let best = 0;`,
      `  for (let right = 0; right < ${p[0]}.length; right++) {`,
      `    const ch = ${p[0]}[right];`,
      `    if (lastSeen.has(ch) && lastSeen.get(ch) >= left) {`,
      `      left = lastSeen.get(ch) + 1;`,
      `    }`,
      `    lastSeen.set(ch, right);`,
      `    best = Math.max(best, right - left + 1);`,
      `  }`,
      `  return best;`,
      `}`
    ].join('\n'),
    py: a => `max([0] + [j - i for i in range(len(${a[0]})) for j in range(i + 1, len(${a[0]}) + 1) if len(set(${a[0]}[i:j])) == j - i])`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    last_seen = {}`,
      `    left = 0`,
      `    best = 0`,
      `    for right, ch in enumerate(${p[0]}):`,
      `        if ch in last_seen and last_seen[ch] >= left:`,
      `            left = last_seen[ch] + 1`,
      `        last_seen[ch] = right`,
      `        best = max(best, right - left + 1)`,
      `    return best`
    ].join('\n')
  },
  IMP_SUBARRAY_SUM_K: {
    inTypes: ['num_arr', 'num'], outType: 'num',
    exec(args, ctx){
      const arr = args[0], k = args[1];
      if (!isNumArr(arr) || typeof k !== 'number') return null;
      const pref = new Map([[0, 1]]);
      let sum = 0, count = 0;
      for (let i = 0; i < arr.length; i++) {
        ctx.steps += 2;
        sum += arr[i];
        if (pref.has(sum - k)) count += pref.get(sum - k);
        pref.set(sum, (pref.get(sum) || 0) + 1);
      }
      return count;
    },
    js: a => `(() => { const m = new Map([[0, 1]]); let s = 0, c = 0; for (const v of ${a[0]}) { s += v; c += (m.get(s - ${a[1]}) || 0); m.set(s, (m.get(s) || 0) + 1); } return c; })()`,
    jsBlock: p => [
      `function solution(${p[0]}, ${p[1]}) {`,
      `  const prefixCounts = new Map([[0, 1]]);`,
      `  let prefix = 0;`,
      `  let count = 0;`,
      `  for (const val of ${p[0]}) {`,
      `    prefix += val;`,
      `    count += prefixCounts.get(prefix - ${p[1]}) || 0;`,
      `    prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);`,
      `  }`,
      `  return count;`,
      `}`
    ].join('\n'),
    py: a => `sum(1 for i in range(len(${a[0]})) for j in range(i + 1, len(${a[0]}) + 1) if sum(${a[0]}[i:j]) == ${a[1]})`,
    pyBlock: p => [
      `def solution(${p[0]}, ${p[1]}):`,
      `    prefix_counts = {0: 1}`,
      `    prefix = 0`,
      `    count = 0`,
      `    for val in ${p[0]}:`,
      `        prefix += val`,
      `        count += prefix_counts.get(prefix - ${p[1]}, 0)`,
      `        prefix_counts[prefix] = prefix_counts.get(prefix, 0) + 1`,
      `    return count`
    ].join('\n')
  },
  IMP_MIN_SUBARRAY_LEN: {
    inTypes: ['num_arr', 'num'], outType: 'num',
    exec(args, ctx){
      const arr = args[0], target = args[1];
      if (!isNumArr(arr) || typeof target !== 'number' || target <= 0) return null;
      let left = 0, sum = 0, best = Infinity;
      for (let right = 0; right < arr.length; right++) {
        ctx.steps += 2;
        if (arr[right] < 0) return null;
        sum += arr[right];
        while (sum >= target && left <= right) {
          ctx.steps++;
          if (right - left + 1 < best) best = right - left + 1;
          sum -= arr[left++];
        }
      }
      return best === Infinity ? 0 : best;
    },
    js: a => `(() => { let l = 0, s = 0, best = Infinity; for (let r = 0; r < ${a[0]}.length; r++) { s += ${a[0]}[r]; while (s >= ${a[1]}) { best = Math.min(best, r - l + 1); s -= ${a[0]}[l++]; } } return best === Infinity ? 0 : best; })()`,
    jsBlock: p => [
      `function solution(${p[0]}, ${p[1]}) {`,
      `  let left = 0, sum = 0, best = Infinity;`,
      `  for (let right = 0; right < ${p[0]}.length; right++) {`,
      `    sum += ${p[0]}[right];`,
      `    while (sum >= ${p[1]}) {`,
      `      best = Math.min(best, right - left + 1);`,
      `      sum -= ${p[0]}[left++];`,
      `    }`,
      `  }`,
      `  return best === Infinity ? 0 : best;`,
      `}`
    ].join('\n'),
    py: a => `min([len(${a[0]}) + 1] + [j - i for i in range(len(${a[0]})) for j in range(i + 1, len(${a[0]}) + 1) if sum(${a[0]}[i:j]) >= ${a[1]}]) % (len(${a[0]}) + 1)`,
    pyBlock: p => [
      `def solution(${p[0]}, ${p[1]}):`,
      `    left = 0`,
      `    window_sum = 0`,
      `    best = float('inf')`,
      `    for right, val in enumerate(${p[0]}):`,
      `        window_sum += val`,
      `        while window_sum >= ${p[1]}:`,
      `            best = min(best, right - left + 1)`,
      `            window_sum -= ${p[0]}[left]`,
      `            left += 1`,
      `    return 0 if best == float('inf') else best`
    ].join('\n')
  },
  IMP_CONTAINER_MOST_WATER: {
    inTypes: ['num_arr'], outType: 'num',
    exec(args, ctx){
      const h = args[0];
      if (!isNumArr(h)) return null;
      let l = 0, r = h.length - 1, best = 0;
      while (l < r) {
        ctx.steps += 2;
        const area = Math.min(h[l], h[r]) * (r - l);
        if (area > best) best = area;
        if (h[l] <= h[r]) l++; else r--;
      }
      return best;
    },
    js: a => `(() => { let l = 0, r = ${a[0]}.length - 1, best = 0; while (l < r) { best = Math.max(best, Math.min(${a[0]}[l], ${a[0]}[r]) * (r - l)); if (${a[0]}[l] <= ${a[0]}[r]) l++; else r--; } return best; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  let left = 0, right = ${p[0]}.length - 1, best = 0;`,
      `  while (left < right) {`,
      `    const area = Math.min(${p[0]}[left], ${p[0]}[right]) * (right - left);`,
      `    if (area > best) best = area;`,
      `    if (${p[0]}[left] <= ${p[0]}[right]) left++;`,
      `    else right--;`,
      `  }`,
      `  return best;`,
      `}`
    ].join('\n'),
    py: a => `max([0] + [min(${a[0]}[i], ${a[0]}[j]) * (j - i) for i in range(len(${a[0]})) for j in range(i + 1, len(${a[0]}))])`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    left, right, best = 0, len(${p[0]}) - 1, 0`,
      `    while left < right:`,
      `        best = max(best, min(${p[0]}[left], ${p[0]}[right]) * (right - left))`,
      `        if ${p[0]}[left] <= ${p[0]}[right]:`,
      `            left += 1`,
      `        else:`,
      `            right -= 1`,
      `    return best`
    ].join('\n')
  },
  IMP_MOVE_ZEROES: {
    inTypes: ['num_arr'], outType: 'num_arr',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr)) return null;
      ctx.steps += arr.length + 1;
      const nonZero = arr.filter(x => x !== 0);
      return nonZero.concat(new Array(arr.length - nonZero.length).fill(0));
    },
    js: a => `${a[0]}.filter(x => x !== 0).concat(Array(${a[0]}.filter(x => x === 0).length).fill(0))`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const out = ${p[0]}.slice();`,
      `  let write = 0;`,
      `  for (let read = 0; read < out.length; read++) {`,
      `    if (out[read] !== 0) out[write++] = out[read];`,
      `  }`,
      `  while (write < out.length) out[write++] = 0;`,
      `  return out;`,
      `}`
    ].join('\n'),
    py: a => `[x for x in ${a[0]} if x != 0] + [0] * ${a[0]}.count(0)`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    non_zero = [x for x in ${p[0]} if x != 0]`,
      `    return non_zero + [0] * (len(${p[0]}) - len(non_zero))`
    ].join('\n')
  },
  IMP_VALID_BRACKETS_ALL: {
    inTypes: ['str'], outType: 'bool',
    exec(args, ctx){
      const s = String(args[0] ?? '');
      if (s.length > MAX_STR) return null;
      const pairs = { ')':'(', ']':'[', '}':'{' };
      const st = [];
      for (let i = 0; i < s.length; i++) {
        ctx.steps++;
        const ch = s[i];
        if (ch === '(' || ch === '[' || ch === '{') st.push(ch);
        else if (pairs[ch]) {
          if (st.length === 0 || st.pop() !== pairs[ch]) return false;
        }
      }
      return st.length === 0;
    },
    js: a => `(() => { const p = { ')':'(', ']':'[', '}':'{' }, st = []; for (const c of ${a[0]}) { if (c === '(' || c === '[' || c === '{') st.push(c); else if (p[c] && st.pop() !== p[c]) return false; } return st.length === 0; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const pairs = { ')': '(', ']': '[', '}': '{' };`,
      `  const stack = [];`,
      `  for (const ch of ${p[0]}) {`,
      `    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);`,
      `    else if (pairs[ch]) {`,
      `      if (stack.pop() !== pairs[ch]) return false;`,
      `    }`,
      `  }`,
      `  return stack.length === 0;`,
      `}`
    ].join('\n'),
    py: a => `bool((lambda s: (st := [], ok := all(st.append(c) or True if c in '([{' else (bool(st) and st.pop() == {')':'(',']':'[','}':'{'}[c]) for c in s if c in '()[]{}'), ok and not st)[2])(${a[0]}))`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    pairs = {')': '(', ']': '[', '}': '{'}`,
      `    stack = []`,
      `    for ch in ${p[0]}:`,
      `        if ch in '([{':`,
      `            stack.append(ch)`,
      `        elif ch in pairs:`,
      `            if not stack or stack.pop() != pairs[ch]:`,
      `                return False`,
      `    return len(stack) == 0`
    ].join('\n')
  },
  IMP_NEXT_GREATER: {
    inTypes: ['num_arr'], outType: 'num_arr',
    exec(args, ctx){
      const arr = args[0];
      if (!isNumArr(arr)) return null;
      const out = new Array(arr.length).fill(-1);
      const st = [];
      for (let i = 0; i < arr.length; i++) {
        ctx.steps += 2;
        while (st.length && arr[st[st.length - 1]] < arr[i]) {
          ctx.steps++;
          out[st.pop()] = arr[i];
        }
        st.push(i);
      }
      return out;
    },
    js: a => `(() => { const out = Array(${a[0]}.length).fill(-1), st = []; for (let i = 0; i < ${a[0]}.length; i++) { while (st.length && ${a[0]}[st[st.length - 1]] < ${a[0]}[i]) out[st.pop()] = ${a[0]}[i]; st.push(i); } return out; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const result = new Array(${p[0]}.length).fill(-1);`,
      `  const stack = [];`,
      `  for (let i = 0; i < ${p[0]}.length; i++) {`,
      `    while (stack.length && ${p[0]}[stack[stack.length - 1]] < ${p[0]}[i]) {`,
      `      result[stack.pop()] = ${p[0]}[i];`,
      `    }`,
      `    stack.push(i);`,
      `  }`,
      `  return result;`,
      `}`
    ].join('\n'),
    py: a => `[next((${a[0]}[j] for j in range(i + 1, len(${a[0]})) if ${a[0]}[j] > ${a[0]}[i]), -1) for i in range(len(${a[0]}))]`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    result = [-1] * len(${p[0]})`,
      `    stack = []`,
      `    for i, val in enumerate(${p[0]}):`,
      `        while stack and ${p[0]}[stack[-1]] < val:`,
      `            result[stack.pop()] = val`,
      `        stack.append(i)`,
      `    return result`
    ].join('\n')
  },
  IMP_DAILY_TEMPS: {
    inTypes: ['num_arr'], outType: 'num_arr',
    exec(args, ctx){
      const t = args[0];
      if (!isNumArr(t)) return null;
      const out = new Array(t.length).fill(0);
      const st = [];
      for (let i = 0; i < t.length; i++) {
        ctx.steps += 2;
        while (st.length && t[st[st.length - 1]] < t[i]) {
          ctx.steps++;
          const prev = st.pop();
          out[prev] = i - prev;
        }
        st.push(i);
      }
      return out;
    },
    js: a => `(() => { const out = Array(${a[0]}.length).fill(0), st = []; for (let i = 0; i < ${a[0]}.length; i++) { while (st.length && ${a[0]}[st[st.length - 1]] < ${a[0]}[i]) { const idx = st.pop(); out[idx] = i - idx; } st.push(i); } return out; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const days = new Array(${p[0]}.length).fill(0);`,
      `  const stack = [];`,
      `  for (let i = 0; i < ${p[0]}.length; i++) {`,
      `    while (stack.length && ${p[0]}[stack[stack.length - 1]] < ${p[0]}[i]) {`,
      `      const idx = stack.pop();`,
      `      days[idx] = i - idx;`,
      `    }`,
      `    stack.push(i);`,
      `  }`,
      `  return days;`,
      `}`
    ].join('\n'),
    py: a => `[next((j - i for j in range(i + 1, len(${a[0]})) if ${a[0]}[j] > ${a[0]}[i]), 0) for i in range(len(${a[0]}))]`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    days = [0] * len(${p[0]})`,
      `    stack = []`,
      `    for i, temp in enumerate(${p[0]}):`,
      `        while stack and ${p[0]}[stack[-1]] < temp:`,
      `            idx = stack.pop()`,
      `            days[idx] = i - idx`,
      `        stack.append(i)`,
      `    return days`
    ].join('\n')
  },
  IMP_REMOVE_ADJ_DUP_STR: {
    inTypes: ['str'], outType: 'str',
    exec(args, ctx){
      const s = String(args[0] ?? '');
      if (s.length > MAX_STR) return null;
      const st = [];
      for (let i = 0; i < s.length; i++) {
        ctx.steps++;
        if (st.length && st[st.length - 1] === s[i]) st.pop();
        else st.push(s[i]);
      }
      return st.join('');
    },
    js: a => `(() => { const st = []; for (const c of ${a[0]}) { if (st.length && st[st.length - 1] === c) st.pop(); else st.push(c); } return st.join(''); })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const stack = [];`,
      `  for (const ch of ${p[0]}) {`,
      `    if (stack.length && stack[stack.length - 1] === ch) stack.pop();`,
      `    else stack.push(ch);`,
      `  }`,
      `  return stack.join('');`,
      `}`
    ].join('\n'),
    py: a => `(lambda s: (st := [], [st.pop() if st and st[-1] == c else st.append(c) for c in s], ''.join(st))[2])(${a[0]})`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    stack = []`,
      `    for ch in ${p[0]}:`,
      `        if stack and stack[-1] == ch:`,
      `            stack.pop()`,
      `        else:`,
      `            stack.append(ch)`,
      `    return ''.join(stack)`
    ].join('\n')
  },
  IMP_CLIMB_STAIRS: {
    inTypes: ['num'], outType: 'num',
    exec(args, ctx){
      const n = args[0];
      if (!Number.isInteger(n) || n < 0 || n > 60) return null;
      if (n <= 1) return 1;
      let a = 1, b = 1;
      for (let i = 2; i <= n; i++) {
        ctx.steps++;
        const next = a + b;
        a = b;
        b = next;
      }
      return b;
    },
    js: a => `(() => { if (${a[0]} <= 1) return 1; let p1 = 1, p2 = 1; for (let i = 2; i <= ${a[0]}; i++) [p1, p2] = [p2, p1 + p2]; return p2; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  if (${p[0]} <= 1) return 1;`,
      `  let prev2 = 1, prev1 = 1;`,
      `  for (let i = 2; i <= ${p[0]}; i++) {`,
      `    const cur = prev1 + prev2;`,
      `    prev2 = prev1;`,
      `    prev1 = cur;`,
      `  }`,
      `  return prev1;`,
      `}`
    ].join('\n'),
    py: a => `(lambda n: 1 if n <= 1 else (dp := [1, 1], [dp.append(dp[-1] + dp[-2]) for _ in range(2, n + 1)], dp[-1])[2])(${a[0]})`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    if ${p[0]} <= 1:`,
      `        return 1`,
      `    prev2, prev1 = 1, 1`,
      `    for _ in range(2, ${p[0]} + 1):`,
      `        prev2, prev1 = prev1, prev1 + prev2`,
      `    return prev1`
    ].join('\n')
  },
  IMP_HOUSE_ROBBER: {
    inTypes: ['num_arr'], outType: 'num',
    exec(args, ctx){
      const nums = args[0];
      if (!isNumArr(nums)) return null;
      let prev2 = 0, prev1 = 0;
      for (let i = 0; i < nums.length; i++) {
        ctx.steps++;
        const cur = Math.max(prev1, prev2 + Math.max(0, nums[i]));
        prev2 = prev1;
        prev1 = cur;
      }
      return prev1;
    },
    js: a => `(() => { let p2 = 0, p1 = 0; for (const v of ${a[0]}) [p2, p1] = [p1, Math.max(p1, p2 + Math.max(0, v))]; return p1; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  let robPrev2 = 0, robPrev1 = 0;`,
      `  for (const val of ${p[0]}) {`,
      `    const cur = Math.max(robPrev1, robPrev2 + Math.max(0, val));`,
      `    robPrev2 = robPrev1;`,
      `    robPrev1 = cur;`,
      `  }`,
      `  return robPrev1;`,
      `}`
    ].join('\n'),
    py: a => `(lambda arr: (dp := [0, 0], [dp.append(max(dp[-1], dp[-2] + max(0, v))) for v in arr], dp[-1])[2])(${a[0]})`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    prev2, prev1 = 0, 0`,
      `    for val in ${p[0]}:`,
      `        prev2, prev1 = prev1, max(prev1, prev2 + max(0, val))`,
      `    return prev1`
    ].join('\n')
  },
  IMP_COIN_CHANGE_MIN: {
    inTypes: ['num_arr', 'num'], outType: 'num',
    exec(args, ctx){
      const coins = args[0], amount = args[1];
      if (!isNumArr(coins) || !Number.isInteger(amount) || amount < 0 || amount > 2000) return null;
      if (amount === 0) return 0;
      const valid = coins.filter(c => Number.isInteger(c) && c > 0);
      if (!valid.length) return -1;
      const dp = new Array(amount + 1).fill(Infinity);
      dp[0] = 0;
      for (let a = 1; a <= amount; a++) {
        for (let j = 0; j < valid.length; j++) {
          ctx.steps++;
          if (ctx.steps > MAX_VM_STEPS) throw new Error('STEP_LIMIT');
          const c = valid[j];
          if (c <= a && dp[a - c] + 1 < dp[a]) dp[a] = dp[a - c] + 1;
        }
      }
      return dp[amount] === Infinity ? -1 : dp[amount];
    },
    js: a => `(() => { const dp = Array(${a[1]} + 1).fill(Infinity); dp[0] = 0; for (let i = 1; i <= ${a[1]}; i++) for (const c of ${a[0]}) if (c > 0 && c <= i) dp[i] = Math.min(dp[i], dp[i - c] + 1); return dp[${a[1]}] === Infinity ? -1 : dp[${a[1]}]; })()`,
    jsBlock: p => [
      `function solution(${p[0]}, ${p[1]}) {`,
      `  const dp = new Array(${p[1]} + 1).fill(Infinity);`,
      `  dp[0] = 0;`,
      `  for (let amt = 1; amt <= ${p[1]}; amt++) {`,
      `    for (const coin of ${p[0]}) {`,
      `      if (coin > 0 && coin <= amt) {`,
      `        dp[amt] = Math.min(dp[amt], dp[amt - coin] + 1);`,
      `      }`,
      `    }`,
      `  }`,
      `  return dp[${p[1]}] === Infinity ? -1 : dp[${p[1]}];`,
      `}`
    ].join('\n'),
    py: a => `(lambda cs, amt: (dp := [0] + [amt + 1] * amt, [dp.__setitem__(x, min(dp[x], dp[x - c] + 1)) for x in range(1, amt + 1) for c in cs if 0 < c <= x], -1 if dp[amt] > amt else dp[amt])[2])(${a[0]}, ${a[1]})`,
    pyBlock: p => [
      `def solution(${p[0]}, ${p[1]}):`,
      `    dp = [0] + [${p[1]} + 1] * ${p[1]}`,
      `    for amt in range(1, ${p[1]} + 1):`,
      `        for coin in ${p[0]}:`,
      `            if 0 < coin <= amt:`,
      `                dp[amt] = min(dp[amt], dp[amt - coin] + 1)`,
      `    return -1 if dp[${p[1]}] > ${p[1]} else dp[${p[1]}]`
    ].join('\n')
  },
  IMP_LCS_LEN: {
    inTypes: ['str', 'str'], outType: 'num',
    exec(args, ctx){
      const a = String(args[0] ?? ''), b = String(args[1] ?? '');
      if (a.length > 120 || b.length > 120) return null;
      const m = a.length, n = b.length;
      let prev = new Array(n + 1).fill(0);
      for (let i = 1; i <= m; i++) {
        const cur = new Array(n + 1).fill(0);
        for (let j = 1; j <= n; j++) {
          ctx.steps++;
          if (ctx.steps > MAX_VM_STEPS) throw new Error('STEP_LIMIT');
          cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
        }
        prev = cur;
      }
      return prev[n];
    },
    js: a => `(() => { let prev = Array(${a[1]}.length + 1).fill(0); for (let i = 1; i <= ${a[0]}.length; i++) { const cur = Array(${a[1]}.length + 1).fill(0); for (let j = 1; j <= ${a[1]}.length; j++) cur[j] = ${a[0]}[i - 1] === ${a[1]}[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]); prev = cur; } return prev[${a[1]}.length]; })()`,
    jsBlock: p => [
      `function solution(${p[0]}, ${p[1]}) {`,
      `  const m = ${p[0]}.length, n = ${p[1]}.length;`,
      `  let prev = new Array(n + 1).fill(0);`,
      `  for (let i = 1; i <= m; i++) {`,
      `    const cur = new Array(n + 1).fill(0);`,
      `    for (let j = 1; j <= n; j++) {`,
      `      cur[j] = ${p[0]}[i - 1] === ${p[1]}[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);`,
      `    }`,
      `    prev = cur;`,
      `  }`,
      `  return prev[n];`,
      `}`
    ].join('\n'),
    py: a => `(lambda x, y: (dp := [[0] * (len(y) + 1) for _ in range(len(x) + 1)], [dp[i].__setitem__(j, dp[i - 1][j - 1] + 1 if x[i - 1] == y[j - 1] else max(dp[i - 1][j], dp[i][j - 1])) for i in range(1, len(x) + 1) for j in range(1, len(y) + 1)], dp[-1][-1])[2])(${a[0]}, ${a[1]})`,
    pyBlock: p => [
      `def solution(${p[0]}, ${p[1]}):`,
      `    m, n = len(${p[0]}), len(${p[1]})`,
      `    prev = [0] * (n + 1)`,
      `    for i in range(1, m + 1):`,
      `        cur = [0] * (n + 1)`,
      `        for j in range(1, n + 1):`,
      `            if ${p[0]}[i - 1] == ${p[1]}[j - 1]:`,
      `                cur[j] = prev[j - 1] + 1`,
      `            else:`,
      `                cur[j] = max(prev[j], cur[j - 1])`,
      `        prev = cur`,
      `    return prev[n]`
    ].join('\n')
  },
  IMP_EDIT_DISTANCE: {
    inTypes: ['str', 'str'], outType: 'num',
    exec(args, ctx){
      const a = String(args[0] ?? ''), b = String(args[1] ?? '');
      if (a.length > 120 || b.length > 120) return null;
      const m = a.length, n = b.length;
      let prev = Array.from({ length: n + 1 }, (_, j) => j);
      for (let i = 1; i <= m; i++) {
        const cur = new Array(n + 1);
        cur[0] = i;
        for (let j = 1; j <= n; j++) {
          ctx.steps++;
          if (ctx.steps > MAX_VM_STEPS) throw new Error('STEP_LIMIT');
          cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);
        }
        prev = cur;
      }
      return prev[n];
    },
    js: a => `(() => { let prev = Array.from({ length: ${a[1]}.length + 1 }, (_, j) => j); for (let i = 1; i <= ${a[0]}.length; i++) { const cur = [i]; for (let j = 1; j <= ${a[1]}.length; j++) cur[j] = ${a[0]}[i - 1] === ${a[1]}[j - 1] ? prev[j - 1] : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]); prev = cur; } return prev[${a[1]}.length]; })()`,
    jsBlock: p => [
      `function solution(${p[0]}, ${p[1]}) {`,
      `  const m = ${p[0]}.length, n = ${p[1]}.length;`,
      `  let prev = Array.from({ length: n + 1 }, (_, j) => j);`,
      `  for (let i = 1; i <= m; i++) {`,
      `    const cur = new Array(n + 1);`,
      `    cur[0] = i;`,
      `    for (let j = 1; j <= n; j++) {`,
      `      cur[j] = ${p[0]}[i - 1] === ${p[1]}[j - 1]`,
      `        ? prev[j - 1]`,
      `        : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);`,
      `    }`,
      `    prev = cur;`,
      `  }`,
      `  return prev[n];`,
      `}`
    ].join('\n'),
    py: a => `(lambda x, y: (dp := [[i + j if i * j == 0 else 0 for j in range(len(y) + 1)] for i in range(len(x) + 1)], [dp[i].__setitem__(j, dp[i - 1][j - 1] if x[i - 1] == y[j - 1] else 1 + min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])) for i in range(1, len(x) + 1) for j in range(1, len(y) + 1)], dp[-1][-1])[2])(${a[0]}, ${a[1]})`,
    pyBlock: p => [
      `def solution(${p[0]}, ${p[1]}):`,
      `    m, n = len(${p[0]}), len(${p[1]})`,
      `    prev = list(range(n + 1))`,
      `    for i in range(1, m + 1):`,
      `        cur = [i] + [0] * n`,
      `        for j in range(1, n + 1):`,
      `            if ${p[0]}[i - 1] == ${p[1]}[j - 1]:`,
      `                cur[j] = prev[j - 1]`,
      `            else:`,
      `                cur[j] = 1 + min(prev[j], cur[j - 1], prev[j - 1])`,
      `        prev = cur`,
      `    return prev[n]`
    ].join('\n')
  },
  IMP_GRID_MIN_PATH_SUM: {
    inTypes: ['mat2d'], outType: 'num',
    exec(args, ctx){
      const g = args[0];
      if (!isMat2D(g)) return null;
      const R = g.length, C = g[0].length;
      const dp = g.map(r => r.slice());
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          ctx.steps++;
          if (r === 0 && c === 0) continue;
          if (r === 0) dp[r][c] += dp[r][c - 1];
          else if (c === 0) dp[r][c] += dp[r - 1][c];
          else dp[r][c] += Math.min(dp[r - 1][c], dp[r][c - 1]);
        }
      }
      return dp[R - 1][C - 1];
    },
    js: a => `(() => { const dp = ${a[0]}.map(r => r.slice()); for (let r = 0; r < dp.length; r++) for (let c = 0; c < dp[0].length; c++) if (r || c) dp[r][c] += r === 0 ? dp[r][c - 1] : c === 0 ? dp[r - 1][c] : Math.min(dp[r - 1][c], dp[r][c - 1]); return dp[dp.length - 1][dp[0].length - 1]; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const R = ${p[0]}.length, C = ${p[0]}[0].length;`,
      `  const dp = ${p[0]}.map(row => row.slice());`,
      `  for (let r = 0; r < R; r++) {`,
      `    for (let c = 0; c < C; c++) {`,
      `      if (r === 0 && c === 0) continue;`,
      `      if (r === 0) dp[r][c] += dp[r][c - 1];`,
      `      else if (c === 0) dp[r][c] += dp[r - 1][c];`,
      `      else dp[r][c] += Math.min(dp[r - 1][c], dp[r][c - 1]);`,
      `    }`,
      `  }`,
      `  return dp[R - 1][C - 1];`,
      `}`
    ].join('\n'),
    py: a => `(lambda g: (dp := [r[:] for r in g], [dp[r].__setitem__(c, dp[r][c] + (dp[r][c - 1] if r == 0 else dp[r - 1][c] if c == 0 else min(dp[r - 1][c], dp[r][c - 1]))) for r in range(len(g)) for c in range(len(g[0])) if r or c], dp[-1][-1])[2])(${a[0]})`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    rows, cols = len(${p[0]}), len(${p[0]}[0])`,
      `    dp = [row[:] for row in ${p[0]}]`,
      `    for r in range(rows):`,
      `        for c in range(cols):`,
      `            if r == 0 and c == 0:`,
      `                continue`,
      `            if r == 0:`,
      `                dp[r][c] += dp[r][c - 1]`,
      `            elif c == 0:`,
      `                dp[r][c] += dp[r - 1][c]`,
      `            else:`,
      `                dp[r][c] += min(dp[r - 1][c], dp[r][c - 1])`,
      `    return dp[rows - 1][cols - 1]`
    ].join('\n')
  },
  IMP_MERGE_INTERVALS: {
    inTypes: ['mat2d'], outType: 'mat2d',
    exec(args, ctx){
      const ivs = args[0];
      if (!isMat2D(ivs) || ivs[0].length !== 2) return null;
      ctx.steps += ivs.length * 2 + 1;
      const sorted = ivs.map(x => [x[0], x[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const merged = [sorted[0]];
      for (let i = 1; i < sorted.length; i++) {
        ctx.steps++;
        const last = merged[merged.length - 1];
        if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);
        else merged.push(sorted[i]);
      }
      return merged;
    },
    js: a => `(() => { const s = ${a[0]}.map(x => [x[0], x[1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]); const m = [s[0]]; for (let i = 1; i < s.length; i++) { const last = m[m.length - 1]; if (s[i][0] <= last[1]) last[1] = Math.max(last[1], s[i][1]); else m.push(s[i]); } return m; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  if (!${p[0]}.length) return [];`,
      `  const sorted = ${p[0]}.map(([s, e]) => [s, e]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);`,
      `  const merged = [sorted[0]];`,
      `  for (let i = 1; i < sorted.length; i++) {`,
      `    const last = merged[merged.length - 1];`,
      `    if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);`,
      `    else merged.push(sorted[i]);`,
      `  }`,
      `  return merged;`,
      `}`
    ].join('\n'),
    py: a => `(lambda iv: (s := sorted([x[0], x[1]] for x in iv), m := [s[0]], [m[-1].__setitem__(1, max(m[-1][1], cur[1])) if cur[0] <= m[-1][1] else m.append(cur) for cur in s[1:]], m)[3])(${a[0]})`,
    pyBlock: p => [
      `def solution(${p[0]}):`,
      `    if not ${p[0]}:`,
      `        return []`,
      `    sorted_iv = sorted([s, e] for s, e in ${p[0]})`,
      `    merged = [sorted_iv[0]]`,
      `    for start, end in sorted_iv[1:]:`,
      `        if start <= merged[-1][1]:`,
      `            merged[-1][1] = max(merged[-1][1], end)`,
      `        else:`,
      `            merged.append([start, end])`,
      `    return merged`
    ].join('\n')
  },
  IMP_GRID_ISLAND_COUNT: {
    inTypes: ['mat2d'], outType: 'num',
    exec(args, ctx){
      const g = args[0];
      if (!isMat2D(g)) return null;
      const R = g.length, C = g[0].length;
      const vis = Array.from({ length: R }, () => new Array(C).fill(false));
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      let islands = 0;
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          ctx.steps++;
          if (g[r][c] === 1 && !vis[r][c]) {
            islands++;
            const q = [[r, c]];
            vis[r][c] = true;
            let head = 0;
            while (head < q.length) {
              ctx.steps += 2;
              const [cr, cc] = q[head++];
              for (const [dr, dc] of dirs) {
                const nr = cr + dr, nc = cc + dc;
                if (nr >= 0 && nr < R && nc >= 0 && nc < C && g[nr][nc] === 1 && !vis[nr][nc]) {
                  vis[nr][nc] = true;
                  q.push([nr, nc]);
                }
              }
            }
          }
        }
      }
      return islands;
    },
    js: a => `(() => { const R = ${a[0]}.length, C = ${a[0]}[0].length, vis = Array.from({ length: R }, () => Array(C).fill(false)); let cnt = 0; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (${a[0]}[r][c] === 1 && !vis[r][c]) { cnt++; const q = [[r, c]]; vis[r][c] = true; while (q.length) { const [cr, cc] = q.shift(); for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nr = cr + dr, nc = cc + dc; if (nr >= 0 && nr < R && nc >= 0 && nc < C && ${a[0]}[nr][nc] === 1 && !vis[nr][nc]) { vis[nr][nc] = true; q.push([nr, nc]); } } } } return cnt; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const R = ${p[0]}.length, C = ${p[0]}[0].length;`,
      `  const visited = Array.from({ length: R }, () => new Array(C).fill(false));`,
      `  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];`,
      `  let islands = 0;`,
      `  for (let r = 0; r < R; r++) {`,
      `    for (let c = 0; c < C; c++) {`,
      `      if (${p[0]}[r][c] === 1 && !visited[r][c]) {`,
      `        islands++;`,
      `        const queue = [[r, c]];`,
      `        visited[r][c] = true;`,
      `        for (let head = 0; head < queue.length; head++) {`,
      `          const [cr, cc] = queue[head];`,
      `          for (const [dr, dc] of dirs) {`,
      `            const nr = cr + dr, nc = cc + dc;`,
      `            if (nr >= 0 && nr < R && nc >= 0 && nc < C && ${p[0]}[nr][nc] === 1 && !visited[nr][nc]) {`,
      `              visited[nr][nc] = true;`,
      `              queue.push([nr, nc]);`,
      `            }`,
      `          }`,
      `        }`,
      `      }`,
      `    }`,
      `  }`,
      `  return islands;`,
      `}`
    ].join('\n'),
    py: a => `0`,
    pyBlock: p => [
      `from collections import deque`,
      ``,
      `def solution(${p[0]}):`,
      `    rows, cols = len(${p[0]}), len(${p[0]}[0])`,
      `    visited = [[False] * cols for _ in range(rows)]`,
      `    islands = 0`,
      `    for r in range(rows):`,
      `        for c in range(cols):`,
      `            if ${p[0]}[r][c] == 1 and not visited[r][c]:`,
      `                islands += 1`,
      `                q = deque([(r, c)])`,
      `                visited[r][c] = True`,
      `                while q:`,
      `                    cr, cc = q.popleft()`,
      `                    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):`,
      `                        nr, nc = cr + dr, cc + dc`,
      `                        if 0 <= nr < rows and 0 <= nc < cols and ${p[0]}[nr][nc] == 1 and not visited[nr][nc]:`,
      `                            visited[nr][nc] = True`,
      `                            q.append((nr, nc))`,
      `    return islands`
    ].join('\n')
  },
  IMP_GRID_SHORTEST_PATH: {
    inTypes: ['mat2d'], outType: 'num',
    exec(args, ctx){
      const g = args[0];
      if (!isMat2D(g)) return null;
      const R = g.length, C = g[0].length;
      if (g[0][0] !== 0 || g[R - 1][C - 1] !== 0) return -1;
      if (R === 1 && C === 1) return 0;
      const vis = Array.from({ length: R }, () => new Array(C).fill(false));
      vis[0][0] = true;
      const q = [[0, 0, 0]];
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      let head = 0;
      while (head < q.length) {
        ctx.steps += 2;
        const [r, c, d] = q[head++];
        if (r === R - 1 && c === C - 1) return d;
        for (const [dr, dc] of dirs) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < R && nc >= 0 && nc < C && g[nr][nc] === 0 && !vis[nr][nc]) {
            vis[nr][nc] = true;
            q.push([nr, nc, d + 1]);
          }
        }
      }
      return -1;
    },
    js: a => `(() => { const R = ${a[0]}.length, C = ${a[0]}[0].length; if (${a[0]}[0][0] !== 0 || ${a[0]}[R - 1][C - 1] !== 0) return -1; const vis = Array.from({ length: R }, () => Array(C).fill(false)); vis[0][0] = true; const q = [[0, 0, 0]]; for (let h = 0; h < q.length; h++) { const [r, c, d] = q[h]; if (r === R - 1 && c === C - 1) return d; for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < R && nc >= 0 && nc < C && ${a[0]}[nr][nc] === 0 && !vis[nr][nc]) { vis[nr][nc] = true; q.push([nr, nc, d + 1]); } } } return -1; })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const R = ${p[0]}.length, C = ${p[0]}[0].length;`,
      `  if (${p[0]}[0][0] !== 0 || ${p[0]}[R - 1][C - 1] !== 0) return -1;`,
      `  const visited = Array.from({ length: R }, () => new Array(C).fill(false));`,
      `  visited[0][0] = true;`,
      `  const queue = [[0, 0, 0]];`,
      `  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];`,
      `  for (let head = 0; head < queue.length; head++) {`,
      `    const [r, c, dist] = queue[head];`,
      `    if (r === R - 1 && c === C - 1) return dist;`,
      `    for (const [dr, dc] of dirs) {`,
      `      const nr = r + dr, nc = c + dc;`,
      `      if (nr >= 0 && nr < R && nc >= 0 && nc < C && ${p[0]}[nr][nc] === 0 && !visited[nr][nc]) {`,
      `        visited[nr][nc] = true;`,
      `        queue.push([nr, nc, dist + 1]);`,
      `      }`,
      `    }`,
      `  }`,
      `  return -1;`,
      `}`
    ].join('\n'),
    py: a => `-1`,
    pyBlock: p => [
      `from collections import deque`,
      ``,
      `def solution(${p[0]}):`,
      `    rows, cols = len(${p[0]}), len(${p[0]}[0])`,
      `    if ${p[0]}[0][0] != 0 or ${p[0]}[rows - 1][cols - 1] != 0:`,
      `        return -1`,
      `    visited = [[False] * cols for _ in range(rows)]`,
      `    visited[0][0] = True`,
      `    q = deque([(0, 0, 0)])`,
      `    while q:`,
      `        r, c, dist = q.popleft()`,
      `        if r == rows - 1 and c == cols - 1:`,
      `            return dist`,
      `        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):`,
      `            nr, nc = r + dr, c + dc`,
      `            if 0 <= nr < rows and 0 <= nc < cols and ${p[0]}[nr][nc] == 0 and not visited[nr][nc]:`,
      `                visited[nr][nc] = True`,
      `                q.append((nr, nc, dist + 1))`,
      `    return -1`
    ].join('\n')
  },
  IMP_LOWER_BOUND: {
    inTypes: ['num_arr', 'num'], outType: 'num',
    exec(args, ctx){
      const arr = args[0], target = args[1];
      if (!isNumArr(arr) || typeof target !== 'number') return null;
      let lo = 0, hi = arr.length;
      while (lo < hi) {
        ctx.steps++;
        const mid = (lo + hi) >> 1;
        if (arr[mid] < target) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    },
    js: a => `(() => { let lo = 0, hi = ${a[0]}.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (${a[0]}[mid] < ${a[1]}) lo = mid + 1; else hi = mid; } return lo; })()`,
    jsBlock: p => [
      `function solution(${p[0]}, ${p[1]}) {`,
      `  let lo = 0, hi = ${p[0]}.length;`,
      `  while (lo < hi) {`,
      `    const mid = (lo + hi) >> 1;`,
      `    if (${p[0]}[mid] < ${p[1]}) lo = mid + 1;`,
      `    else hi = mid;`,
      `  }`,
      `  return lo;`,
      `}`
    ].join('\n'),
    py: a => `sum(1 for x in ${a[0]} if x < ${a[1]})`,
    pyBlock: p => [
      `import bisect`,
      ``,
      `def solution(${p[0]}, ${p[1]}):`,
      `    return bisect.bisect_left(${p[0]}, ${p[1]})`
    ].join('\n')
  }
};

const EXTRA_SEMANTIC_OPS = {
  IMP_PARSE_CSV_QUOTED: {
    inTypes: ['str'], outType: 'obj',
    exec(args, ctx){
      const text = String(args[0] == null ? '' : args[0]);
      const rows = [];
      let row = [], cur = '', inQ = false;
      for (let i = 0; i < text.length; i++) {
        ctx.steps++;
        const ch = text[i];
        if (inQ) {
          if (ch === '"') {
            if (text[i + 1] === '"') { cur += '"'; i++; }
            else inQ = false;
          } else cur += ch;
        } else {
          if (ch === '"') inQ = true;
          else if (ch === ',') { row.push(cur); cur = ''; }
          else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
          else if (ch !== '\r') cur += ch;
        }
      }
      if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); }
      const clean = rows.filter(r => r.length > 1 || (r.length === 1 && r[0] !== ''));
      if (clean.length < 2) return [];
      const headers = clean[0];
      return clean.slice(1).map(r => {
        const obj = {};
        for (let j = 0; j < headers.length; j++) obj[headers[j]] = j < r.length ? r[j] : '';
        return obj;
      });
    },
    js: a => `(() => { const rows = []; let row = [], cur = '', inQ = false; for (let i = 0; i < ${a[0]}.length; i++) { const ch = ${a[0]}[i]; if (inQ) { if (ch === '"') { if (${a[0]}[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += ch; } else if (ch === '"') inQ = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (ch !== '\\r') cur += ch; } if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); } const clean = rows.filter(r => r.length > 1 || (r.length === 1 && r[0] !== '')); if (clean.length < 2) return []; const h = clean[0]; return clean.slice(1).map(r => Object.fromEntries(h.map((k, j) => [k, j < r.length ? r[j] : '']))); })()`,
    jsBlock: p => [
      `function solution(${p[0]}) {`,
      `  const rows = [];`,
      `  let row = [], cur = '', inQuotes = false;`,
      `  for (let i = 0; i < ${p[0]}.length; i++) {`,
      `    const ch = ${p[0]}[i];`,
      `    if (inQuotes) {`,
      `      if (ch === '"') {`,
      `        if (${p[0]}[i + 1] === '"') { cur += '"'; i++; }`,
      `        else inQuotes = false;`,
      `      } else cur += ch;`,
      `    } else if (ch === '"') {`,
      `      inQuotes = true;`,
      `    } else if (ch === ',') {`,
      `      row.push(cur); cur = '';`,
      `    } else if (ch === '\\n') {`,
      `      row.push(cur); rows.push(row); row = []; cur = '';`,
      `    } else if (ch !== '\\r') {`,
      `      cur += ch;`,
      `    }`,
      `  }`,
      `  if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); }`,
      `  const clean = rows.filter(r => r.length > 1 || (r.length === 1 && r[0] !== ''));`,
      `  if (clean.length < 2) return [];`,
      `  const headers = clean[0];`,
      `  return clean.slice(1).map(r => {`,
      `    const obj = {};`,
      `    for (let j = 0; j < headers.length; j++) obj[headers[j]] = j < r.length ? r[j] : '';`,
      `    return obj;`,
      `  });`,
      `}`
    ].join('\n'),
    py: a => `[dict(zip(rows[0], r)) for rows in [[r for r in __import__('csv').reader(${a[0]}.splitlines()) if r]] for r in rows[1:]]`,
    pyBlock: p => [
      `import csv`,
      `import io`,
      ``,
      `def solution(${p[0]}):`,
      `    rows = [r for r in csv.reader(io.StringIO(${p[0]})) if r]`,
      `    if len(rows) < 2:`,
      `        return []`,
      `    headers = rows[0]`,
      `    return [{headers[j]: (r[j] if j < len(r) else '') for j in range(len(headers))} for r in rows[1:]]`
    ].join('\n')
  }
};

function getPolyOpSpec(op){
  return POLY_OPS[op] || EXTRA_SEMANTIC_OPS[op] || null;
}

/* Execute a PolyVM tree node safely with bounded step budget */
function evalPolyNode(node, envArgs, ctx){
  if (++ctx.steps > MAX_VM_STEPS) throw new Error('STEP_LIMIT');
  if (!node) return null;
  if (node.kind === 'arg') {
    return envArgs[node.index];
  }
  const spec = getPolyOpSpec(node.op);
  if (!spec) throw new Error('UNKNOWN_POLY_OP:' + node.op);
  const vals = [];
  for (const ch of (node.children || [])) {
    const v = evalPolyNode(ch, envArgs, ctx);
    if (v === null && ch.kind !== 'const_null') return null;
    vals.push(v);
  }
  const out = spec.exec(vals, ctx);
  if (ctx.steps > MAX_VM_STEPS) throw new Error('STEP_LIMIT');
  return out;
}

function inferPolyInTypes(prog){
  if (!prog) return null;
  if (Array.isArray(prog.inTypes)) return prog.inTypes;
  const r = prog.root;
  if (r && r.kind === 'op' && POLY_OPS[r.op] && Array.isArray(POLY_OPS[r.op].inTypes)
    && (r.children || []).every((c, idx) => c.kind === 'arg' && c.index === idx)) {
    return POLY_OPS[r.op].inTypes;
  }
  return null;
}

function permutePolyHeteroArgs(inTypes, args){
  if (!Array.isArray(inTypes) || inTypes.length !== 2 || !Array.isArray(args) || args.length !== 2) return args;
  const isArrT = t => t === 'num_arr' || t === 'str_arr' || t === 'float_arr' || t === 'mat2d' || t === 'obj_arr';
  const isNumT = t => t === 'num' || t === 'float';
  if (isArrT(inTypes[0]) && isNumT(inTypes[1]) && !Array.isArray(args[0]) && Array.isArray(args[1])) return [args[1], args[0]];
  if (isNumT(inTypes[0]) && isArrT(inTypes[1]) && Array.isArray(args[0]) && !Array.isArray(args[1])) return [args[1], args[0]];
  if (inTypes[0] === 'str' && isNumT(inTypes[1]) && typeof args[0] === 'number' && typeof args[1] === 'string') return [args[1], args[0]];
  if (isNumT(inTypes[0]) && inTypes[1] === 'str' && typeof args[0] === 'string' && typeof args[1] === 'number') return [args[1], args[0]];
  return args;
}

function injectPolyHeteroJS(jsCode, inTypes){
  if (!Array.isArray(inTypes) || inTypes.length !== 2) return jsCode;
  const m = jsCode.match(/function\s+solution\s*\(\s*([A-Za-z_$][\w$]*)\s*,\s*([A-Za-z_$][\w$]*)\s*\)\s*\{/);
  if (!m) return jsCode;
  const p0 = m[1], p1 = m[2];
  const isArrT = t => t === 'num_arr' || t === 'str_arr' || t === 'float_arr' || t === 'mat2d' || t === 'obj_arr';
  const isNumT = t => t === 'num' || t === 'float';
  let guard = '';
  if (isArrT(inTypes[0]) && isNumT(inTypes[1])) {
    guard = `\n  if (!Array.isArray(${p0}) && Array.isArray(${p1})) { const _sw = ${p0}; ${p0} = ${p1}; ${p1} = _sw; }`;
  } else if (isNumT(inTypes[0]) && isArrT(inTypes[1])) {
    guard = `\n  if (Array.isArray(${p0}) && !Array.isArray(${p1})) { const _sw = ${p0}; ${p0} = ${p1}; ${p1} = _sw; }`;
  } else if (inTypes[0] === 'str' && isNumT(inTypes[1])) {
    guard = `\n  if (typeof ${p0} === 'number' && typeof ${p1} === 'string') { const _sw = ${p0}; ${p0} = ${p1}; ${p1} = _sw; }`;
  } else if (isNumT(inTypes[0]) && inTypes[1] === 'str') {
    guard = `\n  if (typeof ${p0} === 'string' && typeof ${p1} === 'number') { const _sw = ${p0}; ${p0} = ${p1}; ${p1} = _sw; }`;
  }
  const idx = m.index + m[0].length;
  return guard ? (jsCode.slice(0, idx) + guard + jsCode.slice(idx)) : jsCode;
}

function injectPolyHeteroPy(pyCode, inTypes){
  if (!Array.isArray(inTypes) || inTypes.length !== 2) return pyCode;
  const m = pyCode.match(/^def\s+solution\s*\(\s*([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s*\)\s*:/m);
  if (!m) return pyCode;
  const p0 = m[1], p1 = m[2];
  const isArrT = t => t === 'num_arr' || t === 'str_arr' || t === 'float_arr' || t === 'mat2d' || t === 'obj_arr';
  const isNumT = t => t === 'num' || t === 'float';
  let guard = '';
  if (isArrT(inTypes[0]) && isNumT(inTypes[1])) {
    guard = `\n    if not isinstance(${p0}, (list, tuple)) and isinstance(${p1}, (list, tuple)): ${p0}, ${p1} = ${p1}, ${p0}`;
  } else if (isNumT(inTypes[0]) && isArrT(inTypes[1])) {
    guard = `\n    if isinstance(${p0}, (list, tuple)) and not isinstance(${p1}, (list, tuple)): ${p0}, ${p1} = ${p1}, ${p0}`;
  } else if (inTypes[0] === 'str' && isNumT(inTypes[1])) {
    guard = `\n    if isinstance(${p0}, (int, float)) and isinstance(${p1}, str): ${p0}, ${p1} = ${p1}, ${p0}`;
  } else if (isNumT(inTypes[0]) && inTypes[1] === 'str') {
    guard = `\n    if isinstance(${p0}, str) and isinstance(${p1}, (int, float)): ${p0}, ${p1} = ${p1}, ${p0}`;
  }
  const idx = m.index + m[0].length;
  return guard ? (pyCode.slice(0, idx) + guard + pyCode.slice(idx)) : pyCode;
}

function executePolyProgram(prog, args){
  const ctx = { steps:0 };
  try {
    const normArgs = permutePolyHeteroArgs(inferPolyInTypes(prog), args);
    const out = evalPolyNode(prog.root, normArgs, ctx);
    return { ok: out !== null, value: out, steps: ctx.steps };
  } catch (err) {
    return { ok:false, value:null, error:err.message, steps:ctx.steps };
  }
}

function compilePolyExprJS(node, paramNames){
  if (node.kind === 'arg') return paramNames[node.index];
  const spec = getPolyOpSpec(node.op);
  const ch = (node.children || []).map(c => compilePolyExprJS(c, paramNames));
  return spec.js(ch);
}

function compilePolyExprPy(node, paramNames){
  if (node.kind === 'arg') return paramNames[node.index];
  const spec = getPolyOpSpec(node.op);
  const ch = (node.children || []).map(c => compilePolyExprPy(c, paramNames));
  return spec.py(ch);
}

function collectPolyOps(node, bag){
  if (!node) return bag;
  if (node.op) bag.add(node.op);
  for (const ch of (node.children || [])) collectPolyOps(ch, bag);
  return bag;
}

/* Multi-function modular JS/Python emitter when chain depth >= 2 or modular requested */
function compilePolyProgramJS(prog, options){
  const opts = options || {};
  const params = prog.paramNames || ['x'];
  const r = prog.root;
  const inTypes = inferPolyInTypes(prog);
  const rSpec = r && r.kind === 'op' ? getPolyOpSpec(r.op) : null;
  if (rSpec && rSpec.jsBlock && (r.children || []).every((c, idx) => c.kind === 'arg' && c.index === idx)) {
    return injectPolyHeteroJS(rSpec.jsBlock(params), inTypes);
  }
  const depth = polyDepth(r);
  if ((opts.modular || depth >= 3) && r.kind === 'op' && r.children && r.children.length === 1 && r.children[0].kind === 'op') {
    const inner = r.children[0];
    const outerSpec = getPolyOpSpec(r.op);
    if (inner.children && inner.children.length === 1 && inner.children[0].kind === 'op') {
      const base = inner.children[0];
      const midSpec = getPolyOpSpec(inner.op);
      return injectPolyHeteroJS([
        `function extractStage(${params.join(', ')}) {`,
        `  return ${compilePolyExprJS(base, params)};`,
        `}`,
        ``,
        `function transformStage(stage1) {`,
        `  return ${midSpec.js(['stage1'])};`,
        `}`,
        ``,
        `function solution(${params.join(', ')}) {`,
        `  const stage1 = extractStage(${params.join(', ')});`,
        `  const stage2 = transformStage(stage1);`,
        `  return ${outerSpec.js(['stage2'])};`,
        `}`
      ].join('\n'), inTypes);
    }
    return injectPolyHeteroJS([
      `function prepareStage(${params.join(', ')}) {`,
      `  return ${compilePolyExprJS(inner, params)};`,
      `}`,
      ``,
      `function solution(${params.join(', ')}) {`,
      `  const prepared = prepareStage(${params.join(', ')});`,
      `  return ${outerSpec.js(['prepared'])};`,
      `}`
    ].join('\n'), inTypes);
  }
  return injectPolyHeteroJS(`function solution(${params.join(', ')}) {\n  return ${compilePolyExprJS(r, params)};\n}`, inTypes);
}

function compilePolyProgramPy(prog){
  const params = prog.paramNames || ['x'];
  const inTypes = inferPolyInTypes(prog);
  const r0 = prog.root;
  const r0Spec = r0 && r0.kind === 'op' ? getPolyOpSpec(r0.op) : null;
  if (r0Spec && r0Spec.pyBlock && (r0.children || []).every((c, idx) => c.kind === 'arg' && c.index === idx)) {
    return injectPolyHeteroPy(r0Spec.pyBlock(params), inTypes);
  }
  const ops = collectPolyOps(prog.root, new Set());
  const imports = [];
  if (ops.has('WORDS_CLEAN') || ops.has('EXTRACT_HASHTAGS') || ops.has('EXTRACT_INTS')) imports.push('import re');
  if (ops.has('FL_HYPOT')) imports.push('import math');
  if (ops.has('OBJ_WORD_FREQ') || ops.has('OBJ_CHAR_FREQ') || ops.has('OBJ_INT_FREQ')) imports.push('from collections import Counter');
  const r = prog.root;
  const depth = polyDepth(r);
  const lines = imports.length ? imports.concat(['']) : [];
  if (depth >= 3 && r.kind === 'op' && r.children && r.children.length === 1 && r.children[0].kind === 'op') {
    const inner = r.children[0];
    const outerSpec = getPolyOpSpec(r.op);
    lines.push(`def prepare_stage(${params.join(', ')}):`);
    lines.push(`    return ${compilePolyExprPy(inner, params)}`);
    lines.push('');
    lines.push(`def solution(${params.join(', ')}):`);
    lines.push(`    prepared = prepare_stage(${params.join(', ')})`);
    lines.push(`    return ${outerSpec.py(['prepared'])}`);
    return injectPolyHeteroPy(lines.join('\n'), inTypes);
  }
  lines.push(`def solution(${params.join(', ')}):`);
  lines.push(`    return ${compilePolyExprPy(r, params)}`);
  return injectPolyHeteroPy(lines.join('\n'), inTypes);
}

function polyDepth(node){
  if (!node || node.kind === 'arg') return 0;
  let m = 0;
  for (const ch of (node.children || [])) m = Math.max(m, polyDepth(ch));
  return 1 + m;
}

function formatPolyAST(node){
  if (!node) return '';
  if (node.kind === 'arg') return 'ARG' + node.index;
  return node.op + '(' + (node.children || []).map(formatPolyAST).join(', ') + ')';
}

/* ============================================================================
 * 2. Dual-Language Python 3 Emitter for Omega v4 Typed ASTs (JVSNeuroSymbolicAST)
 * ============================================================================ */

function compileOmegaNodePy(node, paramNames){
  if (!node) return 'None';
  const op = node.op;
  const ch = (node.children || []).map(c => (c.type === 'fn1' || c.type === 'pred1') ? c.op : compileOmegaNodePy(c, paramNames));
  // Never interpolate an unsupported child as the string 'null' in generated Python.
  if (ch.some(x => x === null)) return null;
  // Existing generic operators do not all implement nullable-child semantics; fail closed.
  if ((node.children || []).some(c => c.nullable) && op !== 'SCAN_ARR') return null;
  if (op === 'ARG0') return paramNames[0] || 'a';
  if (op === 'ARG1') return paramNames[1] || 'b';
  if (op === 'ARG2') return paramNames[2] || 'c';
  if (op === 'VAR0') return 'v0';
  if (op === 'VAR1') return 'v1';
  if (/^C_NEG(\d+)$/.test(op)) return '-' + op.slice(5);
  if (/^C_(\d+)$/.test(op)) return op.slice(2);
  if (op === 'C_TRUE') return 'True';
  if (op === 'C_FALSE') return 'False';
  if (op === 'C_EMPTY_ARR') return '[]';
  if (op === 'C_EMPTY_STR') return "''";
  if (op === 'C_SPACE') return "' '";

  const SIMPLE = {
    ADD: `(${ch[0]} + ${ch[1]})`, SUB: `(${ch[0]} - ${ch[1]})`, MUL: `(${ch[0]} * ${ch[1]})`,
    DIV: `(0 if ${ch[1]} == 0 else int(${ch[0]} / ${ch[1]}))`,
    MOD: `(0 if ${ch[1]} == 0 else ${ch[0]} % ${ch[1]})`,
    ABS: `abs(${ch[0]})`, NEG: `(-${ch[0]})`, INC: `(${ch[0]} + 1)`, DEC: `(${ch[0]} - 1)`,
    SQ: `(${ch[0]} * ${ch[0]})`, CUBE: `(${ch[0]} ** 3)`, DBL: `(${ch[0]} * 2)`, HALF: `(${ch[0]} // 2)`,
    MAX2: `max(${ch[0]}, ${ch[1]})`, MIN2: `min(${ch[0]}, ${ch[1]})`,
    CLAMP: `min(max(${ch[0]}, ${ch[1]}), ${ch[2]})`,
    GCD: `math.gcd(abs(${ch[0]}), abs(${ch[1]}))`,
    LCM: `(0 if (${ch[0]} == 0 or ${ch[1]} == 0) else abs(${ch[0]} * ${ch[1]}) // math.gcd(abs(${ch[0]}), abs(${ch[1]})))`,
    POW2: `(1 << max(0, ${ch[0]}))`,
    SUM_1_TO_N: `((${ch[0]} * (${ch[0]} + 1) // 2) if ${ch[0]} > 0 else 0)`,
    FACTORIAL: `math.factorial(max(0, ${ch[0]}))`,
    IS_EVEN: `(${ch[0]} % 2 == 0)`, IS_ODD: `(${ch[0]} % 2 != 0)`,
    IS_POS: `(${ch[0]} > 0)`, IS_NEG: `(${ch[0]} < 0)`, IS_ZERO: `(${ch[0]} == 0)`,
    EQ_INT: `(${ch[0]} == ${ch[1]})`, NEQ_INT: `(${ch[0]} != ${ch[1]})`,
    GT_INT: `(${ch[0]} > ${ch[1]})`, LT_INT: `(${ch[0]} < ${ch[1]})`,
    GTE_INT: `(${ch[0]} >= ${ch[1]})`, LTE_INT: `(${ch[0]} <= ${ch[1]})`,
    DIVIDES: `(${ch[0]} != 0 and ${ch[1]} % ${ch[0]} == 0)`,
    AND: `(${ch[0]} and ${ch[1]})`, OR: `(${ch[0]} or ${ch[1]})`, NOT: `(not ${ch[0]})`,
    IF_INT: `(${ch[1]} if ${ch[0]} else ${ch[2]})`,
    IF_BOOL: `(${ch[1]} if ${ch[0]} else ${ch[2]})`,
    IF_ARR: `(${ch[1]} if ${ch[0]} else ${ch[2]})`,
    IF_STR: `(${ch[1]} if ${ch[0]} else ${ch[2]})`,
    FIB: `_omega_fib(${ch[0]})`,
    DIGIT_SUM: `sum(int(c) for c in str(abs(${ch[0]})))`,
    ARR_PROD: `math.prod(${ch[0]})`,
    ARR_SECOND_MAX: `(lambda v: v[1] if len(v) >= 2 else None)(sorted(set(${ch[0]}), reverse=True))`,
    STR_ANAGRAM: `(_omega_anagram_key(${ch[0]}) == _omega_anagram_key(${ch[1]}))`,
    ARR_LEN: `len(${ch[0]})`, ARR_SUM: `sum(${ch[0]})`,
    ARR_MAX: `(max(${ch[0]}) if ${ch[0]} else 0)`, ARR_MIN: `(min(${ch[0]}) if ${ch[0]} else 0)`,
    ARR_FIRST: `(${ch[0]}[0] if ${ch[0]} else 0)`, ARR_LAST: `(${ch[0]}[-1] if ${ch[0]} else 0)`,
    ARR_REV: `list(reversed(${ch[0]}))`, ARR_SORT_ASC: `sorted(${ch[0]})`, ARR_SORT_DESC: `sorted(${ch[0]}, reverse=True)`,
    ARR_UNIQUE: `list(dict.fromkeys(${ch[0]}))`,
    ARR_TAKE: `${ch[0]}[:max(0, ${ch[1]})]`, ARR_DROP: `${ch[0]}[max(0, ${ch[1]}):]`,
    ARR_CONCAT: `(${ch[0]} + ${ch[1]})`, ARR_CONTAINS: `(${ch[1]} in ${ch[0]})`,
    STR_LEN: `len(${ch[0]})`, STR_REV: `${ch[0]}[::-1]`,
    STR_LOWER: `${ch[0]}.lower()`, STR_UPPER: `${ch[0]}.upper()`, STR_TRIM: `${ch[0]}.strip()`,
    STR_IS_PALINDROME: `(${ch[0]} == ${ch[0]}[::-1])`,
    STR_CONCAT: `(${ch[0]} + ${ch[1]})`, STR_REPEAT: `(${ch[0]} * max(0, ${ch[1]}))`,
    STR_CONTAINS: `(${ch[1]} in ${ch[0]})`, STR_STARTS_WITH: `${ch[0]}.startswith(${ch[1]})`, STR_ENDS_WITH: `${ch[0]}.endswith(${ch[1]})`,
    STR_COUNT_CHAR: `(${ch[0]}.count(${ch[1]}) if ${ch[1]} else 0)`
  };
  if (SIMPLE[op]) return SIMPLE[op];
  if (op === 'LET_INT' || op === 'LET_INT_ARR') return `(lambda v0: ${ch[1]})(${ch[0]})`;
  if (op === 'ARR_MAP') {
    const fn = node.children[0].op;
    const m = { FN_SQ:'x * x', FN_ABS:'abs(x)', FN_DBL:'x * 2', FN_NEG:'-x', FN_INC:'x + 1', FN_DEC:'x - 1', FN_CUBE:'x ** 3', FN_HALF:'int(x / 2)' }[fn];
    if (!m) return null;
    return `[${m} for x in ${ch[1]}]`;
  }
  if (op === 'ARR_FILTER') {
    const pr = node.children[0].op;
    const p = { PRED_EVEN:'x % 2 == 0', PRED_ODD:'x % 2 != 0', PRED_POS:'x > 0', PRED_NEG:'x < 0', PRED_NONZERO:'x != 0', PRED_PRIME:'x >= 2 and all(x % d != 0 for d in range(2, int(x**0.5)+1))' }[pr];
    if (!p) return null;
    return `[x for x in ${ch[1]} if ${p}]`;
  }
  if (op === 'ARR_COUNT_IF') {
    const pr = node.children[0].op;
    const p = { PRED_EVEN:'x % 2 == 0', PRED_ODD:'x % 2 != 0', PRED_POS:'x > 0', PRED_NEG:'x < 0', PRED_NONZERO:'x != 0' }[pr];
    if (!p) return null;
    return `sum(1 for x in ${ch[1]} if ${p})`;
  }
  if (op === 'SCAN_ARR') {
    return `_omega_scan(${ch[0]}, ${ch[1]}, lambda v0, v1: ${ch[2]})`;
  }
  if (op === 'FOLD_ARR') {
    return `functools.reduce(lambda v0, v1: ${ch[2]}, ${ch[0]}, ${ch[1]})`;
  }
  if (op === 'LOOP_RANGE') {
    return `functools.reduce(lambda v0, v1: ${ch[2]}, range(1, max(0, ${ch[0]}) + 1), ${ch[1]})`;
  }
  return null;
}

function compileOmegaToPython(tokensOrParsed){
  if (!AST_MOD) return null;
  const parsed = tokensOrParsed && tokensOrParsed.sig ? tokensOrParsed : AST_MOD.parseAST(tokensOrParsed);
  if (!parsed || parsed.error) return null;
  const paramMap = {
    SIG_INT_TO_INT:['n'], SIG_INT2_TO_INT:['a', 'b'], SIG_INT3_TO_INT:['a', 'b', 'c'],
    SIG_INT_TO_BOOL:['n'], SIG_INT2_TO_BOOL:['a', 'b'],
    SIG_ARR_TO_INT:['arr'], SIG_ARR_INT_TO_INT:['arr', 'k'],
    SIG_ARR_TO_BOOL:['arr'], SIG_ARR_INT_TO_BOOL:['arr', 'k'],
    SIG_ARR_TO_ARR:['arr'], SIG_ARR_INT_TO_ARR:['arr', 'k'], SIG_ARR2_TO_ARR:['a', 'b'],
    SIG_INT_TO_ARR:['n'], SIG_INT2_TO_ARR:['a', 'b'],
    SIG_STR_TO_STR:['s'], SIG_STR_TO_INT:['s'], SIG_STR_TO_BOOL:['s'],
    SIG_STR2_TO_STR:['a', 'b'], SIG_STR2_TO_BOOL:['a', 'b'], SIG_STR2_TO_INT:['a', 'b'],
    SIG_STR_INT_TO_STR:['s', 'n'], SIG_ARR_TO_STR:['arr'], SIG_STR_TO_ARR:['s']
  };
  const params = paramMap[parsed.sig.name];
  if (!params) return null;
  const expr = compileOmegaNodePy(parsed.root, params);
  if (!expr) return null;
  const needsMath = /\bmath\./.test(expr);
  const needsFunctools = /\bfunctools\./.test(expr);
  const head = [];
  if (needsMath) head.push('import math');
  if (needsFunctools) head.push('import functools');
  if (head.length) head.push('');
  if (expr.includes('_omega_fib(')) head.push('def _omega_fib(n):', '    if n < 0 or n > 45:', '        return None', '    a, b = 0, 1', '    for _ in range(n):', '        a, b = b, a + b', '    return a', '');
  if (expr.includes('_omega_scan(')) head.push('def _omega_scan(values, initial, step):', '    if initial is None:', '        return []', '    out = []', '    acc = initial', '    for value in values:', '        acc = step(acc, value)', '        if acc is None:', '            return []', '        out.append(acc)', '    return out', '');
  if (expr.includes('_omega_anagram_key(')) head.push('def _omega_anagram_key(s):', '    whitespace = "\\u0009\\u000a\\u000b\\u000c\\u000d\\u0020\\u00a0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff"', '    return sorted(c for c in s.lower() if c not in whitespace)', '');
  head.push(`def solution(${params.join(', ')}):`);
  head.push(`    return ${expr}`);
  return head.join('\n');
}

// Explicit result for verification callers; legacy callers still receive null on failure.
function compileOmegaToPythonChecked(tokens){
  if (!AST_MOD) return {ok:false,error:'AST module unavailable'};
  const parsed=AST_MOD.parseAST(Array.isArray(tokens)?tokens:(tokens && tokens.tokens));
  if (!parsed || parsed.error) return {ok:false,error:(parsed && parsed.error)||'invalid AST'};
  const code=compileOmegaToPython(parsed);
  return code ? {ok:true,code} : {ok:false,error:'unsupported AST operation or nullable composition'};
}

/* ============================================================================
 * 3. Poly-Type Semantic + Example-Guided Compositional Synthesizer & Auto-Oracle
 * ============================================================================ */

function inferArgType(v){
  if (typeof v === 'string') return 'str';
  if (typeof v === 'number' && Number.isFinite(v)) return 'num';
  if (typeof v === 'boolean') return 'bool';
  if (isMat2D(v)) return 'mat2d';
  if (isStrArr(v) && v.length > 0) return 'str_arr';
  if (isNumArr(v)) return 'num_arr';
  if (Array.isArray(v)) return 'str_arr';
  return null;
}

function inferOutType(v){
  if (typeof v === 'string') return 'str';
  if (typeof v === 'number' && Number.isFinite(v)) return 'num';
  if (typeof v === 'boolean') return 'bool';
  if (isMat2D(v)) return 'mat2d';
  if (Array.isArray(v)) {
    if (v.some(x => typeof x === 'string')) return 'str_arr';
    return 'num_arr';
  }
  if (v && typeof v === 'object') return 'obj';
  return null;
}

function defaultParamNames(argTypes){
  if (argTypes.length === 1) {
    return [{ str:'text', str_arr:'words', num_arr:'values', mat2d:'matrix', num:'x' }[argTypes[0]] || 'x'];
  }
  if (argTypes.length === 2) return ['a', 'b'];
  return ['a', 'b', 'c'].slice(0, argTypes.length);
}

/* Example-Guided PolyVM Enumeration (Depth 1..3) */
function synthesizePolyFromExamples(examples, promptHint){
  if (!Array.isArray(examples) || !examples.length) return null;
  const first = examples[0];
  if (!first || !Array.isArray(first.args) || first.args.length < 1 || first.args.length > 3) return null;
  const argTypes = first.args.map((_, colIdx) => {
    for (const ex of examples) {
      if (Array.isArray(ex.args[colIdx]) && ex.args[colIdx].length === 0) continue;
      const t = inferArgType(ex.args[colIdx]);
      if (t) return t;
    }
    return inferArgType(first.args[colIdx]);
  });
  if (argTypes.some(t => !t)) return null;
  const targetType = inferOutType(first.output);
  if (!targetType) return null;

  const paramNames = defaultParamNames(argTypes);
  const byType = { str:[], str_arr:[], num_arr:[], num:[], bool:[], obj:[], mat2d:[] };
  for (let i = 0; i < argTypes.length; i++) {
    byType[argTypes[i]].push({ kind:'arg', index:i, outType:argTypes[i], cost:1 });
  }

  const opNames = Object.keys(POLY_OPS);
  // Score prompt relevance to bias poly candidate ranking
  const hint = String(promptHint || '').toLowerCase();
  function opBonus(op){
    if (/빈도|개수.*객체|집계|카운트.*객체|word.*freq|char.*freq/.test(hint) && /FREQ/.test(op)) return 3;
    if (/통계|요약|summary|stats/.test(hint) && /STATS/.test(op)) return 3;
    if (/전치|transpose/.test(hint) && op === 'MAT_TRANSPOSE') return 3;
    if (/대각합|trace/.test(hint) && /TRACE/.test(op)) return 3;
    if (/표준편차|stddev/.test(hint) && op === 'FL_STDDEV') return 3;
    if (/분산|variance/.test(hint) && op === 'FL_VARIANCE') return 3;
    if (/중앙값|median/.test(hint) && op === 'FL_MEDIAN') return 3;
    if (/평균|mean|average/.test(hint) && op === 'FL_MEAN') return 2;
    if (/길이순/.test(hint) && /SORT_LEN/.test(op)) return 3;
    if (/중복/.test(hint) && /UNIQUE/.test(op)) return 2;
    if (/도메인|이메일|email/.test(hint) && op === 'EXTRACT_EMAIL_DOMAINS') return 4;
    if (/해시태그|#/.test(hint) && op === 'EXTRACT_HASHTAGS') return 4;
    return 0;
  }

  const matches = [];
  let evaluated = 0;

  function testCandidate(node){
    if (node.outType !== targetType) return;
    evaluated++;
    for (const ex of examples) {
      const r = executePolyProgram({ root:node }, ex.args);
      if (!r.ok || !polyEqual(r.value, ex.output)) return;
    }
    let bonus = 0;
    const ops = collectPolyOps(node, new Set());
    for (const op of ops) bonus += opBonus(op);
    const usedArgs = new Set();
    (function scanArgs(n){
      if (!n) return;
      if (n.kind === 'arg') usedArgs.add(n.index);
      for (const c of (n.children || [])) scanArgs(c);
    })(node);
    const unusedPenalty = (argTypes.length - usedArgs.size) * 8;
    matches.push({ root:node, paramNames, cost:node.cost, score: bonus * 2 - node.cost - unusedPenalty });
  }

  // Depth 1..3 Bottom-Up Expansion
  for (let depth = 1; depth <= 3; depth++) {
    const snapshot = {};
    for (const k of Object.keys(byType)) snapshot[k] = byType[k].slice(0, 28);

    for (const op of opNames) {
      const spec = POLY_OPS[op];
      const arity = spec.inTypes.length;
      if (arity === 1) {
        for (const c0 of snapshot[spec.inTypes[0]]) {
          if (polyDepth(c0) !== depth - 1) continue;
          // Prevent redundant idempotent chains
          if (c0.op === op && /^(SA_LOWER|SA_UPPER|SA_TRIM|SA_UNIQUE|SA_SORT_|FL_ROUND_)/.test(op)) continue;
          const node = { kind:'op', op, children:[c0], outType:spec.outType, cost:c0.cost + 1 };
          byType[spec.outType].push(node);
          testCandidate(node);
        }
      } else if (arity === 2 && depth === 1) {
        for (const c0 of snapshot[spec.inTypes[0]]) {
          for (const c1 of snapshot[spec.inTypes[1]]) {
            if (c0.kind === 'arg' && c1.kind === 'arg' && c0.index === 0 && c1.index === 1) {
              const node = { kind:'op', op, children:[c0, c1], outType:spec.outType, cost:3 };
              byType[spec.outType].push(node);
              testCandidate(node);
            }
          }
        }
      } else if (arity === 3 && depth === 1) {
        if (argTypes.length === 3 && spec.inTypes.every((t, idx) => argTypes[idx] === t)) {
          const children = [0, 1, 2].map(idx => ({ kind:'arg', index:idx, outType:argTypes[idx], cost:1 }));
          const node = { kind:'op', op, children, outType:spec.outType, cost:4 };
          byType[spec.outType].push(node);
          testCandidate(node);
        }
      }
    }
    if (matches.length >= 4 && depth >= 2) break;
  }

  if (!matches.length) return null;
  matches.sort((a, b) => b.score - a.score || a.cost - b.cost);
  return { program: matches[0], evaluated, matchesCount: matches.length };
}

/* Bounded counterexample-guided repair of PolyVM programs only. Never runs source text.
 * Each retry re-synthesizes from accumulated examples and checks every supplied example.
 * A match to examples is not proof that a natural-language requirement was understood. */
function repairPolyWithExamples(initialProgram, examples, promptHint){
  if(!initialProgram || !Array.isArray(examples) || !examples.length || examples.length>12)
    return {ok:false,reason:'unsupported',attempts:0};
  try {
    const serialized=JSON.stringify(examples);
    if(!serialized || serialized.length>4096 || examples.some(e=>!e || !Array.isArray(e.args) || e.args.length<1 || e.args.length>3 || !Object.prototype.hasOwnProperty.call(e,'output'))) return {ok:false,reason:'unsupported',attempts:0};
  } catch (_) { return {ok:false,reason:'unsupported',attempts:0}; }
  let candidate=initialProgram; const seen=[]; const started=Date.now();
  for(let attempts=0;attempts<=3;attempts++){
    if(Date.now()-started>1500)return {ok:false,reason:'time_limit',attempts};
    let failed=-1;
    for(let i=0;i<examples.length;i++){
      const r=executePolyProgram(candidate,examples[i].args);
      if(!r.ok||!polyEqual(r.value,examples[i].output)){failed=i;break;}
    }
    if(failed<0)return {ok:true,program:candidate,attempts,checked:examples.length};
    if(attempts===3)return {ok:false,reason:'attempt_limit',attempts};
    if(!seen.includes(failed))seen.push(failed);
    const next=synthesizePolyFromExamples(seen.map(i=>examples[i]),promptHint);
    if(!next)return {ok:false,reason:'no_candidate',attempts:attempts+1};
    candidate=next.program;
  }
  return {ok:false,reason:'attempt_limit',attempts:3};
}

/* Semantic Poly-Type Planner for Example-Free Natural Prompts (str_arr, float, obj, mat2d, multi-step) */
function planSemanticPolyProgram(prompt){
  const t = String(prompt || '').trim();
  const tl = t.toLowerCase();

  // Helper to build chained unary AST
  function chain(argType, paramNames, ops, samples){
    let node = { kind:'arg', index:0, outType:argType, cost:1 };
    for (const op of ops) {
      node = { kind:'op', op, children:[node], outType:getPolyOpSpec(op).outType, cost:node.cost + 1 };
    }
    return { program:{ root:node, paramNames }, samples };
  }

  // 0. Omega-Singularity v7 Olympiad / Grandmaster Algorithms (Dijkstra, TopoSort, Kruskal MST, Rain Water, Histogram, Median-2-Sorted, KMP, Trie, Knapsack, N-Queens, Spiral...)
  const arch0 = root && root.JVSSingularityArchitect;
  if (arch0 && typeof arch0.planGrandmasterProgram === 'function') {
    const gm0 = arch0.planGrandmasterProgram(t);
    if (gm0) return gm0;
  }

  // 1. 2D Matrix / Grid Tasks
  if (/행렬|2차원\s*배열|격자|\bmatrix\b|\btranspose\b|대각합|\btrace\b/i.test(t)) {
    const matSamples = [
      [[[1, 2, 3], [4, 5, 6]]],
      [[[1, 2], [2, 5]]],
      [[[10, -2], [3, 4], [0, 7]]]
    ];
    if (/전치|transpose/i.test(t) && /행.*합|합계/.test(t)) {
      return chain('mat2d', ['matrix'], ['MAT_TRANSPOSE', 'MAT_ROW_SUMS'], matSamples);
    }
    if (/전치|transpose/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_TRANSPOSE'], matSamples);
    if (/90도.*회전|시계.*회전|rotate/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_ROTATE_90_CW'], matSamples);
    if (/반대각|부대각|anti.?trace/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_ANTI_TRACE'], [[[[1, 2, 3], [4, 5, 6], [7, 8, 9]]], [[[2, 5], [7, 9]]]]);
    if (/대각합|주대각|\btrace\b/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_TRACE'], [[[[1, 2, 3], [4, 5, 6], [7, 8, 9]]], [[[5, 0], [0, 8]]]]);
    if (/대칭\s*행렬|symmetric/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_IS_SYMMETRIC'], [[[[1, 2], [2, 5]]], [[[1, 3], [2, 5]]]]);
    if (/열.*합|세로.*합|col.*sum/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_COL_SUMS'], matSamples);
    if (/행.*최댓값|각\s*행.*큰|row.*max/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_ROW_MAXS'], matSamples);
    if (!/누적합|직사각형|쿼리|prefix/i.test(t) && (/행(?!렬).*합|가로.*합|row.*sum/i.test(t))) return chain('mat2d', ['matrix'], ['MAT_ROW_SUMS'], matSamples);
    if (/평탄화|1차원|펼쳐|flatten/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_FLATTEN'], matSamples);
    if (/전체\s*합|모든\s*원소.*합/i.test(t)) return chain('mat2d', ['matrix'], ['MAT_TOTAL_SUM'], matSamples);
  }

  // 2. Object / Dictionary / Frequency / Grouping Tasks
  if (/빈도|출현\s*횟수|등장\s*횟수|집계|통계\s*객체|요약\s*객체|그룹|분류.*객체|딕셔너리|객체로|\bfrequency\b/i.test(t)) {
    if (/단어.*빈도|단어.*횟수|단어.*집계|word.*freq/i.test(t)) {
      if (/배열|목록/.test(t) && !/문장|문자열/.test(t)) {
        const ops = [];
        if (/소문자|대소문자\s*구분\s*없이/i.test(t)) ops.push('SA_LOWER');
        ops.push('OBJ_WORD_FREQ');
        return chain('str_arr', ['words'], ops, [[['apple', 'banana', 'apple', 'cherry', 'banana', 'apple']], [['go', 'rust', 'go']]]);
      }
      const ops = ['WORDS_CLEAN'];
      if (/소문자|대소문자/i.test(t)) ops.push('SA_LOWER');
      ops.push('OBJ_WORD_FREQ');
      return chain('str', ['text'], ops, [['Apple banana apple! Cherry, banana apple.'], ['자비스 코딩 자비스 오프라인 코딩']]);
    }
    if (/문자.*빈도|글자.*빈도|알파벳.*빈도|char.*freq/i.test(t)) {
      return chain('str', ['text'], ['OBJ_CHAR_FREQ'], [['banana'], ['hello world'], ['가나다나가']]);
    }
    if (/숫자.*빈도|정수.*빈도|원소.*빈도/i.test(t)) {
      return chain('num_arr', ['values'], ['OBJ_INT_FREQ'], [[[1, 2, 2, 3, 1, 2]], [[10, 20, 10, 30]]]);
    }
    if (/문자열.*통계|문장.*통계|텍스트.*분석|글자.*단어.*줄/i.test(t)) {
      return chain('str', ['text'], ['OBJ_TEXT_STATS'], [['Hello World 2026\n자비스 코딩 엔진'], ['테스트 123']]);
    }
    if (/통계|요약|평균.*최댓값|summary|stats/i.test(t)) {
      const pre = /문장|문자열/.test(t) ? ['EXTRACT_INTS'] : [];
      if (/양수/.test(t)) pre.push('NA_FILTER_POS');
      pre.push('OBJ_ARRAY_STATS');
      const argT = pre[0] === 'EXTRACT_INTS' ? 'str' : 'num_arr';
      const samp = argT === 'str' ? [['점수: 80, 95, -10, 100, 85'], ['데이터 10 20 30']] : [[[10, 20, 30, 40, 55]], [[3.5, 7.5, 5.0]]];
      return chain(argT, [argT === 'str' ? 'text' : 'values'], pre, samp);
    }
    if (/짝수.*홀수.*그룹|홀짝.*분류|even.*odd/i.test(t)) {
      return chain('num_arr', ['values'], ['OBJ_GROUP_EVEN_ODD'], [[[1, 2, 3, 4, 5, 6]], [[-2, -1, 0, 7]]]);
    }
    if (/양수.*음수.*그룹|부호.*분류/i.test(t)) {
      return chain('num_arr', ['values'], ['OBJ_GROUP_SIGN'], [[[-3, 0, 4, -1, 9, 0]], [[1, -2, 3]]]);
    }
    if (/길이별.*그룹|길이별.*분류|단어.*길이.*묶/i.test(t)) {
      const isSentence = /문장|문자열/.test(t) && !/배열|목록/.test(t);
      const ops = isSentence ? ['SPLIT_WS', 'OBJ_GROUP_BY_LEN'] : ['OBJ_GROUP_BY_LEN'];
      return chain(isSentence ? 'str' : 'str_arr', [isSentence ? 'text' : 'words'], ops,
        isSentence ? [['go cat bird dog sky tree']] : [[['go', 'cat', 'bird', 'dog', 'sky']]]);
    }
  }

  // 3. String[] / Word / Sentence / Email / Hashtag / Quoted CSV Pipelines
  if (/\bcsv\b/i.test(t) && /파싱|객체|딕셔너리|키로|따옴표|헤더|레코드/i.test(t)) {
    return chain('str', ['csvText'], ['IMP_PARSE_CSV_QUOTED'], [['a,b\n1,"2,3"\n4,5']]);
  }
  if ((/이메일.*도메인|email.*domain/i.test(t)) && !/마스킹|\*|가리|숨기|앞\s*\d+\s*글자/.test(t)) {
    const ops = ['EXTRACT_EMAIL_DOMAINS'];
    if (/중복/.test(t)) ops.push('SA_UNIQUE');
    if (/정렬|알파벳|사전순/.test(t)) ops.push('SA_SORT_ASC');
    return chain('str_arr', ['emails'], ops, [[['alice@gmail.com', 'bob@naver.com', 'carol@GMAIL.com', 'dave@kakao.com']]]);
  }
  if (/해시태그|hashtag/i.test(t)) {
    const ops = ['EXTRACT_HASHTAGS'];
    if (/소문자/.test(t)) ops.push('SA_LOWER');
    if (/중복/.test(t)) ops.push('SA_UNIQUE');
    return chain('str', ['text'], ops, [['오늘 #자비스 #코딩 #오프라인 #자비스 테스트! #AI']]);
  }
  if (/문장|단어\s*(배열|목록|들)|공백으로\s*(나누|쪼개|분리)|쉼표로\s*(나누|분리)|split/i.test(t)) {
    const fromStr = !/단어\s*(배열|목록)/.test(t) || /문장|문자열|나누|쪼개|분리/.test(t);
    const ops = [];
    if (fromStr) {
      if (/쉼표|콤마|","|','/.test(t) && !/공백/.test(t)) ops.push('SPLIT_COMMA');
      else if (/줄바꿈|라인|줄\s*단위/.test(t)) ops.push('SPLIT_LINES');
      else if (/특수문자\s*제거|구두점|깔끔/.test(t)) ops.push('WORDS_CLEAN');
      else ops.push('SPLIT_WS');
    } else if (/공백\s*제거|다듬|trim/i.test(t)) {
      ops.push('SA_TRIM');
    }
    if (/소문자|lower/i.test(t)) ops.push('SA_LOWER');
    else if (/대문자|upper/i.test(t)) ops.push('SA_UPPER');
    if (/회문|팰린드롬|palindrome/i.test(t)) ops.push('SA_FILTER_PALINDROME');
    if (/중복(?:을|도|된\s*(?:단어|원소|항목)?(?:을|를)?)?\s*(?:모두\s*)?(?:제거|없이|빼|삭제)|유일|unique/i.test(t)) ops.push('SA_UNIQUE');
    if (/길이.*내림차순|긴\s*순서/.test(t)) ops.push('SA_SORT_LEN_DESC');
    else if (/길이순|길이.*오름차순|짧은\s*순서/.test(t)) ops.push('SA_SORT_LEN_ASC');
    else if (/내림차순|역순\s*정렬/.test(t)) ops.push('SA_SORT_DESC');
    else if (/정렬|사전순|알파벳순|가나다순/.test(t)) ops.push('SA_SORT_ASC');
    else if (/뒤집|역순/.test(t)) ops.push('SA_REVERSE');

    if (/가장\s*긴\s*단어|최장\s*단어|제일\s*긴/.test(t)) ops.push('SA_LONGEST');
    else if (/가장\s*짧은\s*단어|최단\s*단어|제일\s*짧은/.test(t)) ops.push('SA_SHORTEST');
    else if (/단어\s*개수|몇\s*단어|개수를/.test(t)) ops.push('SA_COUNT');
    else if (/각\s*단어.*길이|단어\s*길이\s*배열/.test(t)) ops.push('SA_MAP_LEN');
    else if (/하이픈|-.*합치|-.*이어/.test(t)) ops.push('SA_JOIN_HYPHEN');
    else if (/쉼표로\s*(합치|이어)|콤마로\s*(합치|이어)/.test(t)) ops.push('SA_JOIN_COMMA');
    else if (/공백으로\s*(합치|이어)|다시\s*문장으로/.test(t)) ops.push('SA_JOIN_SPACE');

    if (ops.length > 0) {
      const argType = fromStr ? 'str' : 'str_arr';
      const samples = fromStr
        ? (/쉼표|콤마/.test(t) ? [[' banana, apple, pear, apple, kiwi '], ['cat, dog, ant']] : [['The quick brown fox jumps over the lazy dog the fox'], ['자비스 오프라인 코딩 엔진 자비스 최고']])
        : [[['banana', 'fig', 'apple', 'fig', 'cherry']], [['level', 'world', 'radar', 'code']]];
      return chain(argType, [fromStr ? 'text' : 'words'], ops, samples);
    }
  }

  // Extract numbers from string and aggregate
  if (/(문장|문자열).*숫자.*(추출|뽑)/.test(t)) {
    const ops = ['EXTRACT_INTS'];
    if (/양수/.test(t)) ops.push('NA_FILTER_POS');
    if (/중복/.test(t)) ops.push('NA_UNIQUE_SORT');
    if (/합계|합친|더한|총합/.test(t)) ops.push('FL_SUM');
    else if (/평균/.test(t)) ops.push('FL_MEAN');
    return chain('str', ['text'], ops, [['주문 3건: 사과 1200원, 배 2500원, 할인 -500원'], ['점수 10점 20점 30점']]);
  }

  // 4. Floating-Point / Scientific / Financial Tasks
  const roundOp = /소수.*첫째|소수점\s*1|첫째\s*자리/.test(t) ? 'FL_ROUND_1'
    : (/소수.*둘째|소수점\s*2|둘째\s*자리|소수점/.test(t) ? 'FL_ROUND_2'
    : (/반올림.*정수/.test(t) ? 'FL_ROUND_0' : null));

  if (/\bbmi\b|체질량|비만도/i.test(tl)) {
    let root = { kind:'op', op:'FL_BMI', children:[{ kind:'arg', index:0, outType:'num', cost:1 }, { kind:'arg', index:1, outType:'num', cost:1 }], outType:'num', cost:3 };
    root = { kind:'op', op:roundOp || 'FL_ROUND_1', children:[root], outType:'num', cost:4 };
    return { program:{ root, paramNames:['weightKg', 'heightCm'] }, samples:[[70, 175], [58, 165], [82, 180]] };
  }
  if (/섭씨.*화씨|celsius.*fahrenheit|c.*to.*f/i.test(tl)) {
    const ops = ['FL_C_TO_F']; if (roundOp) ops.push(roundOp); else ops.push('FL_ROUND_2');
    return chain('num', ['celsius'], ops, [[0], [25], [36.5], [100]]);
  }
  if (/화씨.*섭씨|fahrenheit.*celsius|f.*to.*c/i.test(tl)) {
    const ops = ['FL_F_TO_C']; if (roundOp) ops.push(roundOp); else ops.push('FL_ROUND_2');
    return chain('num', ['fahrenheit'], ops, [[32], [77], [98.6], [212]]);
  }
  if (/빗변|피타고라스|유클리드\s*거리|\bhypot\b/i.test(tl)) {
    let root = { kind:'op', op:'FL_HYPOT', children:[{ kind:'arg', index:0, outType:'num', cost:1 }, { kind:'arg', index:1, outType:'num', cost:1 }], outType:'num', cost:3 };
    if (roundOp) root = { kind:'op', op:roundOp, children:[root], outType:'num', cost:4 };
    return { program:{ root, paramNames:['a', 'b'] }, samples:[[3, 4], [5, 12], [1, 1]] };
  }
  if (/복리|원리금|compound\s*interest/i.test(tl)) {
    let root = { kind:'op', op:'FL_COMPOUND', children:[0, 1, 2].map(i => ({ kind:'arg', index:i, outType:'num', cost:1 })), outType:'num', cost:4 };
    root = { kind:'op', op:roundOp || 'FL_ROUND_0', children:[root], outType:'num', cost:5 };
    return { program:{ root, paramNames:['principal', 'ratePct', 'years'] }, samples:[[1000000, 5, 3], [500000, 4.5, 5]] };
  }
  if (/할인.*가격|할인가|discount/i.test(tl)) {
    let root = { kind:'op', op:'FL_DISCOUNT', children:[0, 1].map(i => ({ kind:'arg', index:i, outType:'num', cost:1 })), outType:'num', cost:3 };
    if (roundOp) root = { kind:'op', op:roundOp, children:[root], outType:'num', cost:4 };
    return { program:{ root, paramNames:['price', 'discountPct'] }, samples:[[50000, 20], [19800, 15]] };
  }
  if (/표준편차|standard\s*deviation|\bstddev\b/i.test(tl)) {
    return chain('num_arr', ['values'], ['FL_STDDEV', roundOp || 'FL_ROUND_2'], [[[2, 4, 4, 4, 5, 5, 7, 9]], [[10, 20, 30]]]);
  }
  if (/분산|\bvariance\b/i.test(tl)) {
    return chain('num_arr', ['values'], ['FL_VARIANCE', roundOp || 'FL_ROUND_2'], [[[2, 4, 4, 4, 5, 5, 7, 9]], [[10, 20, 30]]]);
  }
  if (/정규화|min.?max\s*norm|0.*1\s*사이로\s*스케일/i.test(tl)) {
    return chain('num_arr', ['values'], ['FL_MINMAX_NORM'], [[[10, 20, 30, 50]], [[-5, 0, 5]]]);
  }
  const isFloatSosu = /실수|소수점|부동\s*소수/.test(t) || (/소수/.test(t) && !/소수(?:만|인|들|이면서|이고|이며|이거나|가\s*아닌|\(prime\)|판별|개수)|1\s*부터|약수|정수\s*배열|자연수/.test(t));
  if ((isFloatSosu && /평균|중앙값|합계/.test(t)) || (/중앙값|평균/.test(t) && roundOp)) {
    const baseOp = /중앙값|median/i.test(t) ? 'FL_MEDIAN' : (/합계|총합/.test(t) ? 'FL_SUM' : 'FL_MEAN');
    return chain('num_arr', ['values'], [baseOp, roundOp || 'FL_ROUND_2'], [[[1.25, 2.5, 3.75, 5.1]], [[10, 15, 22]]]);
  }

  // 5. Omega-Mutant v6 Imperative Algorithms (Two-Pointer, Sliding Window, Stack, DP, Grid BFS, BSearch)
  function bin(op, t0, t1, paramNames, samples){
    return {
      program:{
        root:{ kind:'op', op, children:[{ kind:'arg', index:0, outType:t0, cost:1 }, { kind:'arg', index:1, outType:t1, cost:1 }], outType:POLY_OPS[op].outType, cost:3 },
        paramNames
      },
      samples
    };
  }
  if (/두\s*수.*합.*인덱스|투\s*섬|two\s*sum.*(?:index|indices|인덱스)|합이.*타겟.*인덱스|합이.*되는.*두.*인덱스/i.test(t)) {
    return bin('IMP_TWO_SUM_INDICES', 'num_arr', 'num', ['nums', 'target'], [[[2, 7, 11, 15], 9], [[3, 2, 4], 6], [[1, 5, 3], 10]]);
  }
  if (/중복\s*없는\s*가장\s*긴\s*부분\s*문자열|최장\s*중복\s*없는|longest\s*substring\s*without\s*repeating|슬라이딩\s*윈도우.*부분\s*문자열/i.test(t)) {
    return chain('str', ['s'], ['IMP_LONGEST_UNIQUE_SUBSTR'], [['abcabcbb'], ['bbbbb'], ['pwwkew'], ['']]);
  }
  if (/부분\s*배열.*합.*k.*개수|연속\s*부분\s*합.*개수|subarray\s*sum.*equals/i.test(t)) {
    return bin('IMP_SUBARRAY_SUM_K', 'num_arr', 'num', ['nums', 'k'], [[[1, 1, 1], 2], [[1, 2, 3], 3], [[3, 4, 7, 2, -3, 1, 4, 2], 7]]);
  }
  if (/합이.*이상.*최소\s*길이|최소\s*길이\s*부분\s*배열|min(?:imum)?\s*size\s*subarray/i.test(t)) {
    return bin('IMP_MIN_SUBARRAY_LEN', 'num_arr', 'num', ['nums', 'target'], [[[2, 3, 1, 2, 4, 3], 7], [[1, 4, 4], 4], [[1, 1, 1, 1], 11]]);
  }
  if (/물\s*담기|가장\s*많은\s*물|container\s*with\s*most\s*water|최대\s*물\s*용량/i.test(t)) {
    return chain('num_arr', ['heights'], ['IMP_CONTAINER_MOST_WATER'], [[[1, 8, 6, 2, 5, 4, 8, 3, 7]], [[1, 1]]]);
  }
  if (/0을?\s*(?:모두\s*)?뒤로|0\s*뒤로\s*밀기|move\s*zero(?:es|s)/i.test(t)) {
    return chain('num_arr', ['nums'], ['IMP_MOVE_ZEROES'], [[[0, 1, 0, 3, 12]], [[0, 0, 1]]]);
  }
  if (/(?:모든|복합|세\s*종류|중괄호|대괄호).*괄호.*(?:유효|올바른|짝|검사|판별)|valid\s*parentheses|괄호\s*스택/i.test(t)) {
    return chain('str', ['s'], ['IMP_VALID_BRACKETS_ALL'], [['({[]})'], ['([)]'], ['()[]{}'], ['(((']]);
  }
  if (/오큰수|다음\s*큰\s*(?:원소|수)|오른쪽.*(?:첫\s*번째|처음).*더\s*큰\s*(?:수|원소)|next\s*greater\s*element|단조\s*스택.*큰\s*수/i.test(t)) {
    return chain('num_arr', ['nums'], ['IMP_NEXT_GREATER'], [[[2, 1, 2, 4, 3]], [[4, 3, 2, 1]]]);
  }
  if (/일일\s*온도|더\s*따뜻(?:해지|한\s*날)|며칠\s*뒤.*온도|daily\s*temperatures/i.test(t)) {
    return chain('num_arr', ['temps'], ['IMP_DAILY_TEMPS'], [[[73, 74, 75, 71, 69, 72, 76, 73]], [[30, 40, 50, 60]]]);
  }
  if (/인접.*중복\s*문자.*제거|붙어\s*있는\s*같은\s*글자.*제거|remove\s*adjacent\s*duplicates/i.test(t)) {
    return chain('str', ['s'], ['IMP_REMOVE_ADJ_DUP_STR'], [['abbaca'], ['azxxzy']]);
  }
  if (/계단\s*오르기|1칸.*2칸.*계단|climbing\s*stairs/i.test(t)) {
    return chain('num', ['n'], ['IMP_CLIMB_STAIRS'], [[2], [3], [5], [10]]);
  }
  if (/집\s*털기|인접한\s*(?:두\s*)?(?:집|창고|금고).*(?:털지\s*않|동시에).*최대|인접하지\s*않은.*최대\s*합|비인접\s*최대\s*합|house\s*robber/i.test(t)) {
    return chain('num_arr', ['nums'], ['IMP_HOUSE_ROBBER'], [[[1, 2, 3, 1]], [[2, 7, 9, 3, 1]], [[5]]]);
  }
  if (/동전\s*교환|최소\s*동전\s*개수|거스름돈.*최소\s*동전|coin\s*change/i.test(t)) {
    return bin('IMP_COIN_CHANGE_MIN', 'num_arr', 'num', ['coins', 'amount'], [[[1, 2, 5], 11], [[2], 3], [[1, 3, 4], 6]]);
  }
  if (/최장\s*공통\s*부분\s*수열|\blcs\b|longest\s*common\s*subsequence/i.test(t)) {
    return bin('IMP_LCS_LEN', 'str', 'str', ['text1', 'text2'], [['abcde', 'ace'], ['abc', 'abc'], ['abc', 'def']]);
  }
  if (/편집\s*거리|레벤슈타인|levenshtein|edit\s*distance/i.test(t)) {
    return bin('IMP_EDIT_DISTANCE', 'str', 'str', ['word1', 'word2'], [['horse', 'ros'], ['intention', 'execution'], ['자비스', '자비스']]);
  }
  if (/최소\s*경로\s*합|격자.*최소\s*합|minimum\s*path\s*sum/i.test(t)) {
    return chain('mat2d', ['grid'], ['IMP_GRID_MIN_PATH_SUM'], [[[[1, 3, 1], [1, 5, 1], [4, 2, 1]]], [[[1, 2, 3], [4, 5, 6]]]]);
  }
  if (/구간\s*병합|겹치는\s*구간.*합치|merge\s*intervals/i.test(t)) {
    return chain('mat2d', ['intervals'], ['IMP_MERGE_INTERVALS'], [[[[1, 3], [2, 6], [8, 10], [15, 18]]], [[[1, 4], [4, 5]]]]);
  }
  if (/섬의?\s*개수|연결된\s*땅|number\s*of\s*islands|섬\s*세기/i.test(t)) {
    return chain('mat2d', ['grid'], ['IMP_GRID_ISLAND_COUNT'], [[[[1,1,0,0],[1,1,0,0],[0,0,1,0],[0,0,0,1]]], [[[1,0,1],[0,1,0],[1,0,1]]]]);
  }
  if (/미로.*최단\s*(?:거리|경로)|격자.*최단\s*(?:거리|경로)|\bbfs\b.*최단|shortest\s*path.*(?:grid|maze)/i.test(t)) {
    return chain('mat2d', ['grid'], ['IMP_GRID_SHORTEST_PATH'], [[[[0,0,1],[1,0,0],[1,1,0]]], [[[0,1],[1,0]]]]);
  }
  if ((/이진\s*탐색|이분\s*탐색|하한\s*인덱스|삽입\s*위치|\blower\s*bound\b|\bbinary\s*search\b/i.test(t))
    && !/최대\s*높이|절단기|나무|랜선|공유기|최소\s*(?:용량|시간|크기)|파라메트릭|매개\s*변수|가장\s*인접/.test(t)) {
    return bin('IMP_LOWER_BOUND', 'num_arr', 'num', ['sortedNums', 'target'], [[[1, 3, 5, 6], 5], [[1, 3, 5, 6], 2], [[1, 3, 5, 6], 7]]);
  }

  // 6. Omega-Singularity v7 Olympiad / Grandmaster Algorithms (Dijkstra, TopoSort, Kruskal MST, Rain Water, Histogram, KMP, Trie, Knapsack, N-Queens...)
  const arch = root && root.JVSSingularityArchitect;
  if (arch && typeof arch.planGrandmasterProgram === 'function') {
    const gm = arch.planGrandmasterProgram(t);
    if (gm) return gm;
  }

  return null;
}

/* Parse casual inline examples from natural text when no JSON pipe is provided:
 * e.g. "예: [1,2,3] -> 6, [4,5] -> 9" or "| [{...}]" */
function extractPromptAndExamples(raw){
  const text = String(raw || '').trim();
  const hasMdTable = /(?:^|\n)\s*\|[^\n]+\|\s*\n\s*\|[\s\-:|]+\|/.test(text);
  if (text.includes('|') && !hasMdTable) {
    const idx = text.indexOf('|');
    const head = text.slice(0, idx).trim();
    const tail = text.slice(idx + 1).trim();
    try {
      const parsed = JSON.parse(tail);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const normalized = parsed.map(item => {
          if (item && Array.isArray(item.args)) return { args:item.args, output:item.output };
          if (item && Object.prototype.hasOwnProperty.call(item, 'input')) return { args:[item.input], output:item.output };
          return null;
        }).filter(Boolean);
        if (normalized.length > 0) return { prompt:head, examples:normalized, rawPipe:true };
      }
    } catch (_) {
      return { prompt:head, examplesError:'예제 JSON 형식을 확인해 주세요. 예: [{"args":[[1,2,3]],"output":6}]' };
    }
  }

  // Casual arrow notation: `[1, 2, 3] -> 6` or `"hello" => "olleh"`
  const arrowRe = /(\[[^[\]\n]{0,80}\]|"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)\s*(?:->|=>|→)\s*(\[[^[\]\n]{0,80}\]|\{[^{}\n]{0,120}\}|"(?:[^"\\]|\\.)*"|true|false|-?\d+(?:\.\d+)?)/g;
  const inline = [];
  let m;
  while ((m = arrowRe.exec(text)) !== null) {
    try {
      const inp = JSON.parse(m[1]);
      const out = JSON.parse(m[2]);
      inline.push({ args:[inp], output:out });
    } catch (_) {}
  }
  if (inline.length >= 2) {
    const cleaned = text.replace(/(?:예시?|예\s*[:：]|예를\s*들어)[\s\S]*$/i, '').trim() || text;
    return { prompt:cleaned, examples:inline, inlineParsed:true };
  }
  return { prompt:text, examples:null };
}

/* Strip conversational boilerplate ("자바스크립트로 ~하는 함수 짜줘", "파이썬 코드로 만들어줘") into canonical imperative Korean */
function normalizeCodingPrompt(prompt){
  let s = String(prompt || '').trim();
  s = s.replace(/^(?:자비스야?\s*[,，]?\s*)/i, '');
  s = s.replace(/(?:^|\s)(?:자바스크립트로|자바스크립트|파이썬으로|파이썬|타입스크립트로|타입스크립트|c\+\+로|c\+\+|cpp로|js로|ts로|javascript로|typescript로|python으로|코드로|함수로)(?=\s|$)/gi, ' ');
  s = s.replace(/\s*(?:보조\s*함수로\s*나눠서|단계별\s*함수로|모듈형으로)\s*/g, ' ');
  // Convert "...합치는 함수 짜줘" / "...판별하는 코드 만들어줘" -> "...합쳐줘" / "...판별해줘"
  s = s.replace(/합\s*치\s*는\s*(?:함수|코드|프로그램|로직|알고리즘)?\s*(?:을|를)?\s*(?:좀\s*)?(?:짜\s*줘|짜줘|만들어\s*줘|만들어줘|작성해\s*줘|작성해줘|구현해\s*줘|구현해줘|알려\s*줘|알려줘|보여\s*줘|보여줘)[.?!~]*$/i, '합쳐줘');
  s = s.replace(/하\s*는\s*(?:함수|코드|프로그램|로직|알고리즘)?\s*(?:을|를)?\s*(?:좀\s*)?(?:짜\s*줘|짜줘|만들어\s*줘|만들어줘|작성해\s*줘|작성해줘|구현해\s*줘|구현해줘|알려\s*줘|알려줘|보여\s*줘|보여줘)[.?!~]*$/i, '해줘');
  s = s.replace(/구\s*하\s*는\s*(?:함수|코드|프로그램|로직|알고리즘)?\s*(?:을|를)?\s*(?:좀\s*)?(?:짜\s*줘|짜줘|만들어\s*줘|만들어줘|작성해\s*줘|작성해줘|구현해\s*줘|구현해줘|알려\s*줘|알려줘|보여\s*줘|보여줘)[.?!~]*$/i, '구해줘');
  s = s.replace(/\s*(?:함수|코드|프로그램|로직|알고리즘)\s*(?:을|를)?\s*(?:좀\s*)?(?:짜\s*줘|짜줘|만들어\s*줘|만들어줘|작성해\s*줘|작성해줘|구현해\s*줘|구현해줘|알려\s*줘|알려줘|보여\s*줘|보여줘)[.?!~]*$/i, ' 구해줘');
  return s.replace(/\s+/g, ' ').trim() || String(prompt || '').trim();
}

/* Safe execution wrapper for JVSNeuroSymbolicAST.run */
function safeRunOmega(parsed, args){
  if (!AST_MOD || !parsed || parsed.error) return { ok:false, value:null };
  try {
    const v = AST_MOD.run(parsed, args);
    return { ok: v !== null && v !== undefined, value: v };
  } catch (_) {
    return { ok:false, value:null };
  }
}

/* Example-Free Auto-Oracle Spec Generator:
 * Generates deterministic verification examples from clear natural Korean specs when user omits examples */
function buildAutoOracleExamples(prompt){
  const t = String(prompt || '').trim();

  // Compositional integer array filter -> map -> reduce specs
  if (/(?:배열|목록|리스트|원소)/.test(t) && !/문자열\s*배열|단어|2차원|행렬/.test(t)) {
    let pred = null;
    if (/홀수/.test(t) && !/짝수/.test(t)) pred = x => Math.abs(x % 2) === 1;
    else if (/짝수/.test(t) && !/홀수/.test(t)) pred = x => x % 2 === 0;
    else if (/양수/.test(t) && !/음수/.test(t)) pred = x => x > 0;
    else if (/음수/.test(t) && !/양수/.test(t)) pred = x => x < 0;
    else if (/0이\s*아닌|영이\s*아닌/.test(t)) pred = x => x !== 0;

    let mapper = x => x, hasMap = false;
    if (/제곱/.test(t) && !/세제곱/.test(t)) { mapper = x => x * x; hasMap = true; }
    else if (/세제곱/.test(t)) { mapper = x => x * x * x; hasMap = true; }
    else if (/절댓값/.test(t)) { mapper = x => Math.abs(x); hasMap = true; }
    else if (/두\s*배|2배/.test(t)) { mapper = x => x * 2; hasMap = true; }
    else if (/부호\s*반전/.test(t)) { mapper = x => -x; hasMap = true; }

    let reducer = null;
    if (/합계|합친|합치|합쳐|총합|다\s*더|더한|더해|합을/.test(t) && !/누적합|구간합|교대합/.test(t)) reducer = a => a.reduce((s, x) => s + x, 0);
    else if (/곱한|곱을|전부\s*곱/.test(t)) reducer = a => a.reduce((s, x) => s * x, 1);
    else if (/개수|몇\s*개/.test(t) && (pred || hasMap)) reducer = a => a.length;
    else if (/오름차순|정렬/.test(t) && !/내림차순/.test(t) && (pred || hasMap)) reducer = a => a.slice().sort((x, y) => x - y);
    else if (/내림차순/.test(t) && (pred || hasMap)) reducer = a => a.slice().sort((x, y) => y - x);
    else if (/중복\s*제거/.test(t)) reducer = a => [...new Set(a)];
    else if (/누적합/.test(t) && !pred && !hasMap) reducer = a => { let s = 0; return a.map(x => (s += x)); };
    else if (/최대\s*부분\s*합|최대\s*구간\s*합|카데인|kadane/i.test(t)) {
      return [
        { args:[[-2, 1, -3, 4, -1, 2, 1, -5, 4]], output:6 },
        { args:[[1, 2, 3]], output:6 },
        { args:[[-5, -2, -9]], output:-2 }
      ];
    } else if (/두\s*번째로\s*큰/.test(t)) {
      return [
        { args:[[10, 5, 20, 8]], output:10 },
        { args:[[3, 1, 2]], output:2 },
        { args:[[-1, -5, 0, 7]], output:0 }
      ];
    }

    if (reducer && (pred || hasMap || /중복\s*제거|누적합/.test(t))) {
      const inputs = [[1, -2, 3, 4, -5], [2, 4, 6], [-3, 0, 5, 2]];
      return inputs.map(arr => {
        const step1 = pred ? arr.filter(pred) : arr.slice();
        const step2 = step1.map(mapper);
        return { args:[arr], output:reducer(step2) };
      });
    }
  }

  // String common specs
  if (/회문|팰린드롬|palindrome/i.test(t) && /문자열|단어/.test(t) && /판별|확인|맞는지|인지/.test(t)) {
    return [
      { args:['racecar'], output:true },
      { args:['level'], output:true },
      { args:['jarvis'], output:false },
      { args:['a'], output:true }
    ];
  }
  if (/애너그램|아나그램|anagram/i.test(t)) {
    return [
      { args:['listen', 'silent'], output:true },
      { args:['hello', 'world'], output:false },
      { args:['triangle', 'integral'], output:true }
    ];
  }
  if (/모음\s*개수|모음이\s*몇\s*개/.test(t)) {
    return [
      { args:['hello world'], output:3 },
      { args:['AEIOU'], output:5 },
      { args:['rhythm'], output:0 }
    ];
  }
  if (/문자열.*뒤집|거꾸로\s*뒤집/.test(t) && !/배열|단어/.test(t)) {
    return [
      { args:['hello'], output:'olleh' },
      { args:['Jarvis'], output:'sivraJ' },
      { args:[''], output:'' }
    ];
  }

  // Number theory & classic scalar specs
  if (/최대공약수|\bgcd\b/i.test(t)) return [{ args:[12, 18], output:6 }, { args:[35, 14], output:7 }, { args:[17, 13], output:1 }];
  if (/최소공배수|\blcm\b/i.test(t)) return [{ args:[4, 6], output:12 }, { args:[3, 7], output:21 }, { args:[12, 18], output:36 }];
  if (/팩토리얼|계승|\bfactorial\b|n!/i.test(t)) return [{ args:[0], output:1 }, { args:[4], output:24 }, { args:[5], output:120 }];
  if (/피보나치|\bfibonacci\b/i.test(t) && !/배열|수열\s*목록/.test(t)) return [{ args:[0], output:0 }, { args:[1], output:1 }, { args:[6], output:8 }, { args:[10], output:55 }];
  if (/소수.*판별|소수인지|\bis.?prime\b/i.test(t)) return [{ args:[2], output:true }, { args:[17], output:true }, { args:[15], output:false }, { args:[1], output:false }];
  if (/콜라츠|collatz/i.test(t)) return [{ args:[6], output:8 }, { args:[1], output:0 }, { args:[3], output:7 }];

  return null;
}

/* Sample inputs per Omega v4 signature so example-free prompts still execute & verify 3-4 real cases */
function sampleInputsForSig(sigName){
  const table = {
    SIG_INT_TO_INT: [[5], [0], [12]],
    SIG_INT2_TO_INT: [[12, 18], [7, 3], [-4, 9]],
    SIG_INT3_TO_INT: [[15, 0, 10], [-3, 0, 10], [5, 0, 10]],
    SIG_INT_TO_BOOL: [[17], [12], [2]],
    SIG_INT2_TO_BOOL: [[3, 12], [5, 12], [4, 4]],
    SIG_ARR_TO_INT: [[[1, -2, 4, 3, 6]], [[10, 20, 30]], [[]]],
    SIG_ARR_INT_TO_INT: [[[1, 5, 8, 2, 9], 4], [[3, 3, 7, 3], 3]],
    SIG_ARR_TO_BOOL: [[[1, 2, 3, 4]], [[3, 1, 2]]],
    SIG_ARR_INT_TO_BOOL: [[[2, 5, 8], 5], [[2, 5, 8], 7]],
    SIG_ARR_TO_ARR: [[[3, -1, 4, -1, 5, 2]], [[10, 20, 30]]],
    SIG_ARR_INT_TO_ARR: [[[1, 2, 3, 4, 5], 2], [[10, 20, 30], 1]],
    SIG_ARR2_TO_ARR: [[[1, 2, 3], [2, 3, 4]], [[5, 1], [1, 9]]],
    SIG_INT_TO_ARR: [[6], [1]],
    SIG_INT2_TO_ARR: [[2, 6], [1, 4]],
    SIG_STR_TO_STR: [['Hello Jarvis'], ['  AbC 123  ']],
    SIG_STR_TO_INT: [['hello world'], ['banana']],
    SIG_STR_TO_BOOL: [['racecar'], ['jarvis']],
    SIG_STR2_TO_STR: [['flower', 'flow'], ['hello', 'world']],
    SIG_STR2_TO_BOOL: [['listen', 'silent'], ['hello', 'world']],
    SIG_STR2_TO_INT: [['banana', 'a'], ['kitten', 'sitting']],
    SIG_STR_INT_TO_STR: [['ha', 3], ['abc', 2]],
    SIG_ARR_TO_STR: [[[1, 2, 3]], [[10, 20]]],
    SIG_STR_TO_ARR: [['10, -2, 35'], ['1 2 3']]
  };
  return table[sigName] || [[3]];
}

/* Format verified execution trace lines concisely */
function formatTraceLines(samples, runnerFn){
  const out = [];
  for (const args of samples.slice(0, 4)) {
    const r = runnerFn(args);
    if (r && r.ok) {
      const argStr = args.map(x => JSON.stringify(x)).join(', ');
      out.push(`  · solution(${argStr}) → ${JSON.stringify(r.value)}`);
    }
  }
  return out;
}

/* Detect whether a natural user message is a free-form coding or debugging request */
function detectNaturalCodingIntent(rawText){
  const t = String(rawText || '').trim();
  if (!t || t.length < 3) return null;
  // Never hijack explicit system / legacy test routes or phone hardware commands
  if (/^(?:자비스\s*)?(?:코딩\s*(?:도움말|엔진|생성|실행|예제|시험|수업|심화|설계|대화|연습|트랜스포머|학습|요청|모델|오메가|개념|진화|디버그|리팩토링)|코드\s*자동완성|결과\s*비교)/.test(t)) {
    return null;
  }
  if (t.length < 70 && !t.includes('\n') && /손전등|진동|알람|타이머\s*\d|배터리|gps|현재\s*위치|수도|날씨|검색\s*:|기억해|잊어버려|스타크\s*모드|홀로그램|자기해킹|자율성장|특이점|포맷|워크스페이스/.test(t) && !/function\s|=>|코드|함수/.test(t)) {
    return null;
  }
  if (/(?:파일|메모|노트)\s*(?:을|를)?\s*(?:만들어|생성해|작성해)/.test(t)) return null;
  // App creation goes to custom app builder if it asks for an app ("앱 만들어줘" / "웹앱")
  if (/(?:웹\s*앱|앱|어플|애플리케이션)\s*(?:을|를)?\s*(?:만들어|짜|개발|생성|구현)/.test(t) && !/함수/.test(t)) {
    return 'custom_app';
  }
  // Natural JS debugging / refactoring / bug-fixing when code is pasted
  const hasJSCode = /(?:function\s+[A-Za-z_$][\w$]*\s*\(|(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*\(?[^=]*=>)/.test(t);
  if (hasJSCode && /고쳐|수리|버그|오류|왜\s*(?:틀렸|안\s*돼|이래)|디버그|리팩토링|다듬|최적화|검증/.test(t)) {
    return 'debug_js';
  }
  // Explicit JSON example pipe or natural coding / OOP class / SQL / Full-stack architecture intent
  if (/\|\s*\[\s*\{\s*"(?:args|input)"/.test(t)) return 'solve_code';
  const asksToCode = /(?:코드|함수|클래스|쿼리|프로그램|알고리즘|스크립트|로직|수식|파서|스케줄러|스토어|트리)\s*(?:을|를|로|으로)?\s*(?:좀\s*)?(?:짜|만들어|작성|구현|생성|보여|알려)|(?:\bsql\b|자바스크립트|파이썬|타입스크립트|c\+\+|cpp|python|javascript|typescript|js|ts)\s*(?:로|으로)?\s*[\s\S]*(?:짜|만들어|구현|작성|구해|변환|정렬|추출|판별|계산|조회)|(?:풀스택|전체\s*구조|멀티\s*파일|프로젝트\s*(?:구조|전체|만들어|짜)|칸반\s*보드|마크다운\s*에디터|차트\s*대시보드)|(?:구해\s*줘|반환해\s*줘|돌려\s*줘|추려\s*줘|걸러\s*줘|집계해\s*줘|전치해\s*줘)\s*(?:\||예\s*:)/i.test(t);
  if (asksToCode) return 'solve_code';
  const narMod = getNarMod();
  if (narMod && narMod.isLongNarrativeProblem(t)) return 'solve_code';
  return null;
}

function inferDraftSigAndRunner(draft){
  if (!draft || !draft.ok) return null;
  if (Array.isArray(draft.skelInTypes) && typeof draft.skelExec === 'function') {
    return {
      inTypes: draft.skelInTypes,
      run: args => {
        const v = draft.skelExec(args);
        return (v === null || v === undefined) ? { ok: false } : { ok: true, value: v };
      }
    };
  }
  if (draft.polyProgram && draft.polyProgram.root) {
    const argMap = new Map();
    (function walk(n){
      if (!n) return;
      if (n.kind === 'arg') argMap.set(n.index, n.outType);
      for (const c of (n.children || [])) walk(c);
    })(draft.polyProgram.root);
    const maxIdx = argMap.size ? Math.max(...argMap.keys()) : 0;
    const inTypes = Array.from({ length: maxIdx + 1 }, (_, i) => argMap.get(i) || 'num_arr');
    return { inTypes, run: args => executePolyProgram(draft.polyProgram, args) };
  }
  if (draft.omegaTokens && AST_MOD) {
    const parsed = AST_MOD.parseAST(draft.omegaTokens);
    if (!parsed || parsed.error) return null;
    const sigMap = {
      SIG_INT_TO_INT: ['num'], SIG_INT_TO_BOOL: ['num'], SIG_INT_TO_ARR: ['num'],
      SIG_INT2_TO_INT: ['num', 'num'], SIG_INT2_TO_BOOL: ['num', 'num'], SIG_INT2_TO_ARR: ['num', 'num'],
      SIG_INT3_TO_INT: ['num', 'num', 'num'],
      SIG_ARR_TO_INT: ['num_arr'], SIG_ARR_TO_BOOL: ['num_arr'], SIG_ARR_TO_ARR: ['num_arr'], SIG_ARR_TO_STR: ['num_arr'],
      SIG_ARR_INT_TO_INT: ['num_arr', 'num'], SIG_ARR_INT_TO_BOOL: ['num_arr', 'num'], SIG_ARR_INT_TO_ARR: ['num_arr', 'num'],
      SIG_ARR2_TO_ARR: ['num_arr', 'num_arr'],
      SIG_STR_TO_STR: ['str'], SIG_STR_TO_INT: ['str'], SIG_STR_TO_BOOL: ['str'], SIG_STR_TO_ARR: ['str'],
      SIG_STR2_TO_STR: ['str', 'str'], SIG_STR2_TO_BOOL: ['str', 'str'], SIG_STR2_TO_INT: ['str', 'str'],
      SIG_STR_INT_TO_STR: ['str', 'num']
    };
    const inTypes = sigMap[parsed.sig.name] || ['num_arr'];
    return { inTypes, run: args => safeRunOmega(parsed, args) };
  }
  return null;
}

function verifyDraftAgainstExamples(draft, exList){
  if (!draft || !draft.ok || !Array.isArray(exList) || !exList.length) return false;
  const sr = inferDraftSigAndRunner(draft);
  if (!sr) return false;
  for (const ex of exList) {
    if (!ex || !Array.isArray(ex.args)) return false;
    const r = sr.run(ex.args);
    if (!r.ok || !polyEqual(r.value, ex.output)) return false;
  }
  return true;
}

/* Focused integer-array generators. The reference function also emits the JS source,
 * so example checks and the published implementation cannot drift apart. */
function planOmegaArrayAlgorithms(prompt, examples, wantsPython){
  const p = String(prompt || '');
  if (/타입스크립트|typescript|c\+\+|\bcpp\b/i.test(p)) return null;
  let run, py, contract, complexity;
  // Explicit array rotation only. Reject conflicting/in-place requirements rather than silently changing the contract.
  if (/(?:배열|array)/i.test(p) && /(?:회전|rotate|rotation)/i.test(p) && /\bk\b/i.test(p)) {
    const right=/(?:오른쪽|우측|right)/i.test(p), left=/(?:왼쪽|좌측|left)/i.test(p);
    if (right===left || /(?:제자리|원본을?\s*(?:수정|변경)|입력을?\s*(?:직접|수정|변경)|in[ -]?place|대신|말고|아닌|instead|행렬|matrix|90\s*도|정렬된\s*배열|sorted\s*array|검색|search|인덱스|index|부동소수|소수점|fractional|\bk\s*=\s*[-+]?\d|뒤집|역순|reverse|부분\s*배열|subarray)/i.test(p))
      return {ok:false,kind:'omega_example_conflict',reply:'⚠️ 배열 회전 방향이나 추가 조건을 확실히 구분할 수 없습니다. 왼쪽 또는 오른쪽과 입력 변경 여부를 명확히 알려 주세요.'};
    if(right){
      run = function solution(nums, k) {
        const n = nums.length;
        if (n === 0) return [];
        const shift = ((k % n) + n) % n;
        return nums.slice(n - shift).concat(nums.slice(0, n - shift));
      };
      py = `def solution(nums, k):\n    n = len(nums)\n    if not n:\n        return []\n    shift = k % n\n    return nums[n - shift:] + nums[:n - shift]`;
    }else{
      run = function solution(nums, k) {
        const n = nums.length;
        if (n === 0) return [];
        const shift = ((k % n) + n) % n;
        return nums.slice(shift).concat(nums.slice(0, shift));
      };
      py = `def solution(nums, k):\n    n = len(nums)\n    if not n:\n        return []\n    shift = k % n\n    return nums[shift:] + nums[:shift]`;
    }
    contract = `배열을 ${right?'오른쪽':'왼쪽'}으로 k칸 회전한 새 배열을 반환합니다. k는 정수이며 음수는 반대 방향입니다. 입력은 수정하지 않습니다.`;
    complexity = '시간 O(n), 공간 O(n)';
  } else if (/(?:부분\s*배열|subarray)/i.test(p) && /(?:연속|subarray)/i.test(p) && /(?:합|sum)/i.test(p) && /(?:목표|target|\bk\b)/i.test(p) && /(?:개수|갯수|count)/i.test(p) && !/(?:서로\s*다른|distinct|나머지|modulo|배수|multiple|보다|이상|이하|초과|미만|at\s+least|at\s+most|greater|less)/i.test(p)) {
    run = function solution(nums, target) {
      const counts = new Map([[0, 1]]);
      let sum = 0, answer = 0;
      for (const value of nums) {
        sum += value;
        answer += counts.get(sum - target) || 0;
        counts.set(sum, (counts.get(sum) || 0) + 1);
      }
      return answer;
    };
    py = `def solution(nums, target):\n    counts = {0: 1}\n    total = answer = 0\n    for value in nums:\n        total += value\n        answer += counts.get(total - target, 0)\n        counts[total] = counts.get(total, 0) + 1\n    return answer`;
    contract = '정수 배열과 목표 합을 받아 합이 목표인 비어 있지 않은 연속 부분배열의 개수를 반환합니다. 음수와 0을 포함할 수 있습니다.';
    complexity = '시간 O(n), 공간 O(n)';
  } else if (/(?:부분\s*배열|subarray)/i.test(p) && /(?:연속|subarray)/i.test(p) && /(?:합|sum)/i.test(p) && /(?:목표|target|\bk\b)/i.test(p) && /(?:가장\s*긴|최장|longest)/i.test(p) && /(?:길이|length)/i.test(p) && !/(?:서로\s*다른|distinct|나머지|modulo|배수|multiple|보다|이상|이하|초과|미만|at\s+least|at\s+most|greater|less)/i.test(p)) {
    run = function solution(nums, target) {
      const first = new Map([[0, -1]]);
      let sum = 0, answer = 0;
      for (let i = 0; i < nums.length; i++) {
        sum += nums[i];
        if (first.has(sum - target)) answer = Math.max(answer, i - first.get(sum - target));
        if (!first.has(sum)) first.set(sum, i);
      }
      return answer;
    };
    py = `def solution(nums, target):\n    first = {0: -1}\n    total = answer = 0\n    for i, value in enumerate(nums):\n        total += value\n        if total - target in first:\n            answer = max(answer, i - first[total - target])\n        if total not in first:\n            first[total] = i\n    return answer`;
    contract = '합이 목표인 연속 부분배열 중 최대 길이를 반환합니다. 없으면 0이며 음수와 0을 포함할 수 있습니다.';
    complexity = '시간 O(n), 공간 O(n)';
  } else if (/(?:자기\s*자신|자신|자기|self)/i.test(p) && /(?:제외|except)/i.test(p) && /(?:곱|product)/i.test(p) && /(?:배열|array)/i.test(p) && !/(?:나머지\s*(?:연산|값|계산)|modulo|정렬|sort)/i.test(p)) {
    run = function solution(nums) {
      const out = new Array(nums.length);
      let product = 1;
      for (let i = 0; i < nums.length; i++) { out[i] = product; product *= nums[i]; }
      product = 1;
      for (let i = nums.length - 1; i >= 0; i--) { out[i] *= product; product *= nums[i]; }
      return out.map(value => value === 0 ? 0 : value);
    };
    py = `def solution(nums):\n    out = [1] * len(nums)\n    product = 1\n    for i, value in enumerate(nums):\n        out[i] = product\n        product *= value\n    product = 1\n    for i in range(len(nums) - 1, -1, -1):\n        out[i] *= product\n        product *= nums[i]\n    return out`;
    contract = '각 위치마다 자기 자신을 제외한 원소의 곱을 반환합니다. 빈 배열은 빈 배열, 길이 1은 [1]입니다.';
    complexity = '시간 O(n), 출력 외 공간 O(1)';
  } else if (/(?:누락|빠진|missing|존재하지\s*않는)/i.test(p) && /(?:양의|양수|positive)/i.test(p) && /(?:가장\s*작은|최소|smallest|first)/i.test(p) && /(?:정수|integer)/i.test(p) && !/(?:정렬된|sorted|자연수.*\bk\b|목록|리스트|모든|합계|개수|번째|second|third|kth|몇\s*번째)/i.test(p)) {
    run = function solution(nums) {
      const present = new Set(nums);
      for (let n = 1; n <= nums.length; n++) if (!present.has(n)) return n;
      return nums.length + 1;
    };
    py = `def solution(nums):\n    present = set(nums)\n    for n in range(1, len(nums) + 1):\n        if n not in present:\n            return n\n    return len(nums) + 1`;
    contract = '배열에 없는 가장 작은 양의 정수를 반환합니다. 입력은 수정하지 않습니다.';
    complexity = '시간 O(n), 공간 O(n)';
  } else if (/(?:부분\s*배열|subarray)/i.test(p) && /(?:연속|subarray)/i.test(p) && /(?:서로\s*다른|distinct)/i.test(p) && /(?:정확히|exactly)/i.test(p) && /(?:\bk\b|target)/i.test(p) && /(?:개수|갯수|count)/i.test(p) && !/(?:합계|합이|합을|sum)/i.test(p)) {
    run = function solution(nums, k) {
      function atMost(limit) {
        if (limit < 0) return 0;
        const counts = new Map();
        let left = 0, total = 0;
        for (let right = 0; right < nums.length; right++) {
          counts.set(nums[right], (counts.get(nums[right]) || 0) + 1);
          while (counts.size > limit) {
            const value = nums[left++], count = counts.get(value) - 1;
            if (count === 0) counts.delete(value); else counts.set(value, count);
          }
          total += right - left + 1;
        }
        return total;
      }
      return atMost(k) - atMost(k - 1);
    };
    py = `def solution(nums, k):\n    def at_most(limit):\n        if limit < 0:\n            return 0\n        counts = {}\n        left = total = 0\n        for right, value in enumerate(nums):\n            counts[value] = counts.get(value, 0) + 1\n            while len(counts) > limit:\n                item = nums[left]\n                counts[item] -= 1\n                if counts[item] == 0:\n                    del counts[item]\n                left += 1\n            total += right - left + 1\n        return total\n    return at_most(k) - at_most(k - 1)`;
    contract = '서로 다른 원소가 정확히 k종인 비어 있지 않은 연속 부분배열 개수를 반환합니다. k는 0 이상의 정수입니다.';
    complexity = '시간 O(n), 공간 O(min(n, k))';
  }
  if (!run && /(?:괄호|parenthes)/i.test(p) && /(?:삭제|제거|remove|delete)/i.test(p) && /(?:최소|minimum|minimal)/i.test(p) && /(?:문자열|string)/i.test(p) && !/(?:대괄호|중괄호|bracket|brace|모든.*경우|all.*possib)/i.test(p)) {
    run = function solution(s) {
      const chars = Array.from(s), stack = [], remove = new Set();
      for (let i = 0; i < chars.length; i++) {
        if (chars[i] === '(') stack.push(i);
        else if (chars[i] === ')') { if (stack.length) stack.pop(); else remove.add(i); }
      }
      for (const i of stack) remove.add(i);
      return chars.filter((_, i) => !remove.has(i)).join('');
    };
    py = `def solution(s):\n    chars = list(s)\n    stack = []\n    remove = set()\n    for i, ch in enumerate(chars):\n        if ch == '(':\n            stack.append(i)\n        elif ch == ')':\n            if stack:\n                stack.pop()\n            else:\n                remove.add(i)\n    remove.update(stack)\n    return ''.join(ch for i, ch in enumerate(chars) if i not in remove)`;
    contract = '소괄호만 최소 개수 삭제하여 올바른 문자열 하나를 반환합니다. 다른 문자는 보존합니다.';
    complexity = '시간 O(n), 공간 O(n)';
  }
  if (!run) return null;
  if (examples && examples.length) {
    try { if (!examples.every(e => Array.isArray(e.args) && polyEqual(run(...e.args), e.output))) return {ok:false, kind:'omega_example_conflict', reply:'❌ 요청한 동작과 제공한 예제가 일치하지 않습니다. 입력·출력 조건을 다시 확인해 주세요.'}; }
    catch (_) { return {ok:false, kind:'omega_example_conflict', reply:'❌ 제공한 예제의 입력 형식을 확인해 주세요.'}; }
  }
  const js = run.toString(), code = wantsPython ? py : js;
  return {ok:true, kind:'omega_array_algorithm', language:wantsPython?'python':'javascript', code, jsCode:js, pyCode:py,
    ast:'검증 가능한 알고리즘 구현', cleanPrompt:p,
    reply:`🧠 Omega 코딩\n· ${contract}\n· ${complexity}\n· JavaScript는 입력과 중간 계산 결과가 안전한 정수 범위라고 가정합니다.\n${examples && examples.length ? `· 제공 예제 ${examples.length}개 확인 (다른 입력의 정답은 보장하지 않음)\n` : ''}\n\`\`\`${wantsPython?'python':'javascript'}\n${code}\n\`\`\``};
}

// Explicit cycle-return contract for zero-indexed directed topological sort.
// A valid topological order is not unique, so example validation checks the order semantically.
function planExplicitTopo(prompt, examples, wantsPython){
  const p=String(prompt||'');
  if(!/(?:위상\s*정렬|topological\s*sort)/i.test(p) || !/(?:사이클|순환|cycle)/i.test(p) || !/(?:\bnull\b|\bnone\b|-1|빈\s*배열|empty\s*(?:array|list)|\[\])/i.test(p)) return null;
  if(/타입스크립트|typescript|c\+\+|\bcpp\b|\bjava\b(?!script)/i.test(p))return {ok:false,kind:'omega_example_conflict',reply:'이 사이클 반환 조건은 JavaScript와 Python만 지원합니다.'};
  // Only accept an explicit cycle-to-return relationship within one clause.
  const clause='[^.\\n!?;]{0,80}';
  const cycle='(?:사이클|순환|cycle)';
  const value='(?:\\bnull\\b|\\bnone\\b|-1|빈\\s*배열|empty\\s*(?:array|list)|\\[\\])';
  const returns='(?:반환|리턴|return)';
  const linked=new RegExp(cycle+clause+value+clause+returns+'|'+cycle+clause+returns+clause+value+'|'+returns+clause+value+clause+cycle,'i');
  if(!linked.test(p)||/(?:1\s*[- ]?\s*(?:indexed|based)|1부터|1\s*번부터|일\s*부터|not\s+return|do\s+not|반환하지|반환하면\s*안|리턴하지)/i.test(p))
    return {ok:false,kind:'omega_example_conflict',reply:'⚠️ 사이클 반환 조건이나 정점 번호를 확실히 해석하지 못했습니다. 0부터 시작하는 정점과 사이클 시 반환값을 명확히 지정해 주세요.'};
  const tokens=[];
  if(/\bnull\b|\bnone\b/i.test(p))tokens.push('null');
  if(/-1\b/.test(p))tokens.push('-1');
  if(/빈\s*배열|empty\s*(?:array|list)|\[\]/i.test(p))tokens.push('empty');
  if(tokens.length!==1 || /(?:사이클|순환|cycle)\s*(?:이|가)?\s*(?:없|없는|없으면|not\s+present|does\s+not)/i.test(p) || /(?:대신|말고|아닌|except|instead)/i.test(p))
    return {ok:false,kind:'omega_example_conflict',reply:'⚠️ 사이클이 있을 때의 반환 조건을 확실히 구분하지 못했습니다. 반환값을 하나만 명시해 주세요.'};
  const mode=tokens[0],jsFailure=mode==='null'?'null':mode==='-1'?'-1':'[]',pyFailure=mode==='null'?'None':mode==='-1'?'-1':'[]';
  const analyze=(n,edges)=>{
    if(!Number.isInteger(n)||n<0||n>10000||!Array.isArray(edges)||edges.length>30000)throw Error('invalid graph');
    const adj=Array.from({length:n},()=>[]),indeg=Array(n).fill(0);
    for(const e of edges){if(!Array.isArray(e)||e.length!==2||!e.every(Number.isInteger)||e[0]<0||e[0]>=n||e[1]<0||e[1]>=n)throw Error('invalid edge');adj[e[0]].push(e[1]);indeg[e[1]]++;}
    const q=[];for(let i=0;i<n;i++)if(indeg[i]===0)q.push(i);
    for(let i=0;i<q.length;i++)for(const v of adj[q[i]])if(--indeg[v]===0)q.push(v);
    return q.length===n;
  };
  if(Array.isArray(examples)&&examples.length){
    try{for(const ex of examples){
      if(!Array.isArray(ex.args)||ex.args.length!==2)throw Error('invalid arguments');
      const [n,edges]=ex.args,acyclic=analyze(n,edges),out=ex.output;
      if(!acyclic){if(mode==='null'?out!==null:mode==='-1'?out!==-1:!Array.isArray(out)||out.length!==0)throw Error('cycle mismatch');}
      else {
        if(!Array.isArray(out)||out.length!==n||new Set(out).size!==n||!out.every(x=>Number.isInteger(x)&&x>=0&&x<n))throw Error('invalid order');
        const pos=Array(n);out.forEach((v,i)=>{pos[v]=i;});if(!edges.every(([u,v])=>pos[u]<pos[v]))throw Error('invalid order');
      }
    }}catch(_){return {ok:false,kind:'omega_example_conflict',reply:'❌ 위상 정렬의 사이클 조건 또는 예제가 맞지 않습니다. 입력과 반환값을 확인해 주세요.'};}
  }
  const js=`function solution(n, edges) {\n  const adj = Array.from({length:n}, () => []);\n  const indeg = Array(n).fill(0);\n  for (const [u,v] of edges) { adj[u].push(v); indeg[v]++; }\n  const order = [];\n  for (let i=0;i<n;i++) if (indeg[i]===0) order.push(i);\n  for (let i=0;i<order.length;i++) for (const v of adj[order[i]]) if (--indeg[v]===0) order.push(v);\n  return order.length===n ? order : ${jsFailure};\n}`;
  const py=`def solution(n, edges):\n    adj = [[] for _ in range(n)]\n    indeg = [0] * n\n    for u, v in edges:\n        adj[u].append(v)\n        indeg[v] += 1\n    order = [i for i in range(n) if indeg[i] == 0]\n    i = 0\n    while i < len(order):\n        for v in adj[order[i]]:\n            indeg[v] -= 1\n            if indeg[v] == 0:\n                order.append(v)\n        i += 1\n    return order if len(order) == n else ${pyFailure}`;
  const language=wantsPython?'python':'javascript',code=wantsPython?py:js;
  return {ok:true,kind:'topo_explicit_contract',language,code,jsCode:js,pyCode:py,cleanPrompt:p,ast:'위상 정렬 · 명시된 사이클 반환값',reply:`🧠 위상 정렬\n· 정점 0부터 n-1까지, 방향 간선 [출발, 도착]을 가정합니다.\n· 사이클이 있으면 ${wantsPython?pyFailure:jsFailure}를 반환합니다.\n· 시간 O(V+E), 공간 O(V+E). 입력이 유효한 그래프라고 가정합니다.\n${examples&&examples.length?'· 제공 예제를 조건에 맞춰 확인했습니다. 다른 입력 정답을 보장하지 않습니다.\n':''}\n\`\`\`${language}\n${code}\n\`\`\``};
}

/* Small, explicitly scoped algorithms with deterministic implementations and contracts.
 * Matched only when the request specifies the essential output semantics. */
function planOmegaAlgorithms(prompt, examples, wantsPython){
  const p = String(prompt || '');
  const topo=planExplicitTopo(p,examples,wantsPython); if(topo)return topo;
  if (/타입스크립트|typescript|c\+\+|\bcpp\b/i.test(p)) return null;
  let spec;
  if (/(?:두\s*수|두\s*개의?\s*수|two\s*sum)/i.test(p) && /(?:합|sum)/i.test(p) && /(?:인덱스|indices|index)/i.test(p)) {
    spec = {
      contract:'정수 배열과 목표 합을 받아 서로 다른 두 인덱스를 반환합니다. 없으면 빈 배열입니다.',
      run:(a,target)=>{const seen=new Map();for(let i=0;i<a.length;i++){if(seen.has(target-a[i]))return [seen.get(target-a[i]),i];if(!seen.has(a[i]))seen.set(a[i],i);}return [];},
      js:`function solution(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i];\n    if (!seen.has(nums[i])) seen.set(nums[i], i);\n  }\n  return [];\n}`,
      py:`def solution(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        if n not in seen:\n            seen[n] = i\n    return []`, complexity:'시간 O(n), 공간 O(n)'
    };
  } else if (!/(?:삽입|추가|insert|newInterval)/i.test(p) && /(?:구간|interval)/i.test(p) && /(?:겹치|overlap)/i.test(p) && /(?:합치|병합|merge)/i.test(p)) {
    spec = {
      contract:'닫힌 구간 [시작, 끝]을 정렬해 겹치거나 끝점이 맞닿는 구간을 병합합니다. 입력은 변경하지 않습니다.',
      run:(items)=>{const a=items.map(x=>x.slice()).sort((x,y)=>x[0]-y[0]||x[1]-y[1]),out=[];for(const x of a){const last=out[out.length-1];if(last&&x[0]<=last[1])last[1]=Math.max(last[1],x[1]);else out.push(x);}return out;},
      js:`function solution(intervals) {\n  const sorted = intervals.map(([a, b]) => [a, b]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);\n  const result = [];\n  for (const interval of sorted) {\n    const last = result[result.length - 1];\n    if (last && interval[0] <= last[1]) last[1] = Math.max(last[1], interval[1]);\n    else result.push(interval);\n  }\n  return result;\n}`,
      py:`def solution(intervals):\n    result = []\n    for start, end in sorted(intervals):\n        if result and start <= result[-1][1]:\n            result[-1][1] = max(result[-1][1], end)\n        else:\n            result.append([start, end])\n    return result`, complexity:'시간 O(n log n), 공간 O(n)'
    };
  } else if (!/(?:중복.{0,8}(?:허용|가능)|repeat.{0,8}(?:allowed|permitted))/i.test(p) && /(?:부분\s*문자열|substring)/i.test(p) && /(?:중복|반복|repeat)/i.test(p) && /(?:가장\s*긴|최장|longest)/i.test(p) && /(?:길이|length)/i.test(p)) {
    spec = {
      contract:'중복 문자가 없는 가장 긴 연속 부분 문자열의 길이를 유니코드 코드포인트 기준으로 반환합니다.',
      run:(s)=>{let start=0,best=0;const seen=new Map();for(const [i,ch] of Array.from(s).entries()){if(seen.has(ch))start=Math.max(start,seen.get(ch)+1);seen.set(ch,i);best=Math.max(best,i-start+1);}return best;},
      js:`function solution(s) {\n  const lastSeen = new Map();\n  let left = 0, best = 0, i = 0;\n  for (const ch of s) {\n    if (lastSeen.has(ch)) left = Math.max(left, lastSeen.get(ch) + 1);\n    lastSeen.set(ch, i);\n    best = Math.max(best, i - left + 1);\n    i++;\n  }\n  return best;\n}`,
      py:`def solution(s):\n    last = {}\n    left = best = 0\n    for i, ch in enumerate(s):\n        if ch in last:\n            left = max(left, last[ch] + 1)\n        last[ch] = i\n        best = max(best, i - left + 1)\n    return best`, complexity:'시간 O(n), 공간 O(min(n, 문자 종류))'
    };
  }
  if (!spec) return planOmegaArrayAlgorithms(p, examples, wantsPython);
  if (examples && examples.length) {
    try { if (!examples.every(e => Array.isArray(e.args) && polyEqual(spec.run(...e.args), e.output))) return {ok:false, kind:'omega_example_conflict', reply:'❌ 요청한 동작과 제공한 예제가 일치하지 않습니다. 입력·출력 조건을 다시 확인해 주세요.'}; }
    catch (_) { return {ok:false, kind:'omega_example_conflict', reply:'❌ 제공한 예제의 입력 형식을 확인해 주세요.'}; }
  }
  const code = wantsPython ? spec.py : spec.js;
  return {ok:true, kind:'omega_algorithm', language:wantsPython?'python':'javascript', code, jsCode:spec.js, pyCode:spec.py,
    ast:'검증 가능한 알고리즘 구현', cleanPrompt:p,
    reply:`🧠 Omega 코딩\n· ${spec.contract}\n· ${spec.complexity}\n${examples && examples.length ? `· 제공 예제 ${examples.length}개 확인 (다른 입력의 정답을 보장하지 않음)\n` : ''}\n\`\`\`${wantsPython?'python':'javascript'}\n${code}\n\`\`\``};
}

/* Main Free-Form Coding Solver:
 * Unifies Debug/Refactor + PolyVM (str_arr/float/obj/mat2d/modular) + Omega v4 765K Neural-Symbolic Core + Python/JS Emitter */
async function solveFreeform(rawText, options){
  const opts = options || {};
  const raw = String(rawText || '').trim();
  const wantsPython = /파이썬|\bpython\b|\.py\b/i.test(raw);
  const wantsModular = /보조\s*함수|단계별\s*함수|모듈형|나눠서\s*짜|분리해서\s*짜/i.test(raw);

  // 1. Natural JS Debugging / Refactoring if user pasted a JS function
  const fnIdx = raw.search(/function\s+[A-Za-z_$][\w$]*\s*\(/);
  if (fnIdx >= 0 && /고쳐|수리|버그|오류|왜\s*(?:틀렸|안\s*돼)|디버그|리팩토링|최적화/.test(raw) && DBG_MOD) {
    let payload = raw.slice(fnIdx).trim();
    const pipeIdx = payload.indexOf('|');
    if (pipeIdx >= 0) {
      const lastBracket = payload.lastIndexOf(']');
      if (lastBracket > pipeIdx) payload = payload.slice(0, lastBracket + 1).trim();
    } else {
      const lastBrace = payload.lastIndexOf('}');
      if (lastBrace > 0) payload = payload.slice(0, lastBrace + 1).trim();
    }
    // Normalize braceless single-line `for (...) stmt;` so the structured JS parser handles casual snippets too
    payload = payload.replace(/\bfor\s*\(([^()]*)\)\s*(?!\{)([^;\n]+;)/g, 'for ($1) { $2 }');
    const msg = DBG_MOD.debugMessage(payload);
    const codeStart = msg.indexOf('\n\nfunction ');
    const code = codeStart >= 0 ? msg.slice(codeStart + 2).trim() : null;
    if (!msg.startsWith('❌') && code) {
      return {
        ok: true,
        kind: 'debug_js',
        language: 'javascript',
        code,
        jsCode: code,
        reply: msg
      };
    }
    if (!raw.includes('|')) {
      return { ok: false, kind: 'debug_js', language: 'javascript', code: null, reply: msg };
    }
    // When arbitrary JS syntax falls outside AST-lifter coverage but test examples (`| [...]`) are supplied,
    // seamlessly fall through to Neural-Guided CEGIS to synthesize a 100%-verified replacement!
  }

  const extracted = extractPromptAndExamples(raw);
  if (extracted.examplesError) {
    return { ok:false, error:extracted.examplesError, reply:'❌ ' + extracted.examplesError };
  }

  // 1b. Omega-Reader v8 (773,706-Param Sparse Sentence-Transformer) + Omega-Genesis v9 Stdin/Stdout Compiler
  const narMod = !opts._skipNarrativeReader ? getNarMod() : null;
  const skelMod = getSkelMod();
  if (narMod && narMod.isLongNarrativeProblem(extracted.prompt)) {
    const narInfo = await narMod.analyzeNarrative(extracted.prompt, { fetcher: opts.fetcher });
    const rawBaekjoonPairs = skelMod ? skelMod.extractBaekjoonRawIO(raw) : [];
    const storyExamples = (Array.isArray(extracted.examples) && extracted.examples.length)
      ? extracted.examples
      : (narInfo.extractedExamples || []);
    const langPrefix = (wantsPython ? '파이썬으로 ' : '') + (wantsModular ? '보조 함수로 나눠서 ' : '');

    let verifiedDraft = null;
    let fallbackDraft = null;
    let chosenSpec = null;

    const strippedStory = extracted.prompt
      .replace(/\[?\s*예제\s*입력[\s\S]*$/i, '')
      .replace(/^\s*\|.*$/gm, '')
      .trim();
    const specPool = [
      ...(narInfo.candidateSpecs || []).slice(0, 4),
      { key: 'SKEL_STORY_DIRECT', canonical: strippedStory, source: 'skeleton-v9-direct', confidence: 0.90 }
    ];

    for (const spec of specPool) {
      const subRaw = langPrefix + spec.canonical + (storyExamples.length ? ' | ' + JSON.stringify(storyExamples) : '');
      const candDraft = await solveFreeform(subRaw, Object.assign({}, opts, { _skipNarrativeReader: true }));
      if (!candDraft || !candDraft.ok) continue;
      if (!fallbackDraft) { fallbackDraft = candDraft; chosenSpec = spec; }

      if (rawBaekjoonPairs.length > 0 && skelMod) {
        const sr = inferDraftSigAndRunner(candDraft);
        const stdinSub = sr
          ? skelMod.buildStdinSubmission(sr.inTypes, sr.run, candDraft.jsCode, candDraft.pyCode, rawBaekjoonPairs)
          : null;
        if (stdinSub) {
          candDraft.stdinJsCode = stdinSub.stdinJsCode;
          candDraft.stdinPyCode = stdinSub.stdinPyCode;
          candDraft.stdinSchema = stdinSub.schema;
          verifiedDraft = candDraft;
          chosenSpec = spec;
          break;
        }
        continue;
      }

      if (!storyExamples.length || verifyDraftAgainstExamples(candDraft, storyExamples)) {
        verifiedDraft = candDraft;
        chosenSpec = spec;
        break;
      }
    }

    if (!verifiedDraft && storyExamples.length > 0) {
      const coreText = (narInfo.coreClauses || []).map(c => c.text).join(' ').slice(0, 160) || '입출력 조건을 만족하는 함수 짜줘';
      const cegisRaw = langPrefix + coreText + ' | ' + JSON.stringify(storyExamples);
      const cegisDraft = await solveFreeform(cegisRaw, Object.assign({}, opts, { _skipNarrativeReader: true }));
      if (verifyDraftAgainstExamples(cegisDraft, storyExamples)) {
        verifiedDraft = cegisDraft;
        chosenSpec = { key: 'NARRATIVE_IO_CEGIS', canonical: coreText, source: 'io-cegis-verified', confidence: 1.0 };
      }
    }

    const bestNarrativeDraft = verifiedDraft || fallbackDraft;
    if (bestNarrativeDraft && bestNarrativeDraft.ok) {
      const corePreview = (narInfo.coreClauses || [])
        .map(c => c.text.length > 74 ? c.text.slice(0, 74) + '…' : c.text)
        .slice(0, 2)
        .join(' / ');
      const ioVerified = Boolean(verifiedDraft && (storyExamples.length > 0 || rawBaekjoonPairs.length > 0));
      const narBlock = [
        `· 📖 **초장문 지문 독해 (Omega-Reader v8 · 773K 신경망)**: 총 ${narInfo.charLength}자 · ${narInfo.clauseCount}개 문장 분석 (배경 서사 노이즈 자동 제거)`,
        corePreview ? `· 🎯 **핵심 문장 추출**: "${corePreview}"` : '',
        chosenSpec ? `· 🧩 **문제 본질 추상화**: \`${chosenSpec.canonical.slice(0, 90)}\` (${chosenSpec.key})` : '',
        rawBaekjoonPairs.length && bestNarrativeDraft.stdinJsCode
          ? `· 🏟️ **백준/코드포스 표준 입출력(stdin→stdout) 컴파일**: ${rawBaekjoonPairs.length}/${rawBaekjoonPairs.length} 원문 예제 실측 일치 ✅ (${bestNarrativeDraft.stdinSchema})`
          : (storyExamples.length ? `· 🧪 **지문 입출력 예제 검증**: 본문 내 ${storyExamples.length}건 자동 추출 · ${ioVerified ? `${storyExamples.length}/${storyExamples.length} 실측 일치 ✅` : '예제 불일치 또는 검증 불가 — 결과를 직접 확인하세요'}` : '')
      ].filter(Boolean);

      const repParts = String(bestNarrativeDraft.reply || '').split('\n');
      bestNarrativeDraft.reply = [repParts[0], ...narBlock, ...repParts.slice(1)].join('\n');
      if (bestNarrativeDraft.stdinJsCode) {
        const subCode = wantsPython ? (bestNarrativeDraft.stdinPyCode || bestNarrativeDraft.stdinJsCode) : bestNarrativeDraft.stdinJsCode;
        bestNarrativeDraft.reply += `\n\n// [백준 / 온라인 저지 즉시 제출용 (stdin → stdout)]\n${subCode}`;
      }
      bestNarrativeDraft.narrativeReport = {
        charLength: narInfo.charLength,
        clauseCount: narInfo.clauseCount,
        coreClauses: narInfo.coreClauses,
        chosenSpec,
        extractedExamplesCount: storyExamples.length || rawBaekjoonPairs.length,
        examplesVerified: ioVerified,
        stdinCompiled: Boolean(bestNarrativeDraft.stdinJsCode)
      };
      return bestNarrativeDraft;
    }
  }

  const algorithmDraft = planOmegaAlgorithms(extracted.prompt, extracted.examples, wantsPython);
  if (algorithmDraft) return algorithmDraft;

  const cleanPrompt = normalizeCodingPrompt(extracted.prompt);
  const examples = extracted.examples;
  const scratchMod = getScratchMod();

  function formatScratchReplyResult(scPlan, stageLabel){
    const primaryCode = wantsPython ? scPlan.pyCode : scPlan.jsCode;
    const trace = formatTraceLines(scPlan.probeArgs, a => ({ ok: true, value: scPlan.exec(a) }));
    const engineTitle = (scPlan.engine === 'omega_scratch_decoder_v14' || scPlan.engine === 'omega_scratch_decoder_v13' || scPlan.engine === 'omega_scratch_decoder_v12')
      ? `오메가-스크래치 v14 · 1.66M 다중논리·포인터 토큰 디코더 (${scPlan.tokenCount}토큰 무템플릿 생성)`
      : scPlan.engine === 'boolean_clause_ast_v14'
        ? `오메가-스크래치 v14 · N중 불리언 논리트리(AND/OR/NOT) 토큰 합성기 (${scPlan.tokenCount}토큰 무템플릿 조립)`
        : scPlan.engine === 'compound_bool_io_v14'
          ? `오메가-스크래치 v14 · 비트마스크 집합덮개 다중조건 귀납 합성기 (${examples ? `${examples.length}/${examples.length} 예제 검증` : '무템플릿 조립'})`
          : (scPlan.engine === 'dp_recurrence_v12' || scPlan.engine === 'stateful_fold_loop_v12')
            ? `오메가-스크래치 v14 · 상태루프·점화식 귀납 합성기 (${examples ? `${examples.length}/${examples.length} 예제 검증` : '무템플릿 조립'})`
            : scPlan.engine === 'string_ast_synth_v13'
              ? `오메가-스크래치 v14 · 문자열·구분자 AST 귀납 합성기 (${examples ? `${examples.length}/${examples.length} 예제 검증` : '무템플릿 조립'})`
              : `오메가-스크래치 v14 · 상향식 관측동치·STUN AST 합성기 (${examples ? `${examples.length}/${examples.length} 예제 검증` : '무템플릿 조립'})`;
    const lines = [
      `🧱 자비스 무(無)기반 코드 생성 (${engineTitle})`,
      `· 요청: ${cleanPrompt}`,
      `· 생성 엔진: ${engineTitle}`,
      `· 생성 구조: ${scPlan.astSummary}`,
      ...(trace.length ? [`· 무실행(Zero-eval) AST 인터프리터 실측 검증:`, ...trace] : []),
      ``,
      primaryCode
    ];
    if (wantsPython) lines.push(``, `// [동치 ES2020 JavaScript 컴파일본]\n${scPlan.jsCode}`);
    else lines.push(``, `# [원본 토큰-생성 Python 3 코드]\n${scPlan.pyCode}`);
    lines.push(``, `※ 사전 작성된 함수 템플릿 없이 원자 토큰·AST 노드를 하나씩 조립해 무실행 안전 VM에서 검증했습니다.`);
    return {
      ok: true,
      kind: stageLabel || 'scratch_v11',
      engine: scPlan.engine,
      tokenCount: scPlan.tokenCount,
      language: wantsPython ? 'python' : 'javascript',
      code: primaryCode,
      jsCode: scPlan.jsCode,
      pyCode: scPlan.pyCode,
      ast: scPlan.astSummary,
      skelInTypes: scPlan.inTypes,
      skelExec: scPlan.exec,
      cleanPrompt,
      probeArgs: scPlan.probeArgs,
      reply: lines.join('\n')
    };
  }

  // 0s. Explicit From-Scratch Request OR Multi-Clause Boolean Condition (A and B / A and B and C / (A or B) and C)
  const scratchInputPrompt = (extracted && extracted.prompt ? extracted.prompt : cleanPrompt);
  const hasMultiClauseSpec = Boolean(scratchMod && scratchMod.parseMultiClauseSpec && (scratchMod.parseMultiClauseSpec(scratchInputPrompt) || scratchMod.parseMultiClauseSpec(cleanPrompt)));
  if (scratchMod && (hasMultiClauseSpec || /무에서|토큰\s*단위|토큰\s*생성|템플릿\s*없이|처음부터\s*한\s*줄씩/.test(raw))) {
    const scExplicit = await scratchMod.solveScratch(scratchInputPrompt, examples, { fetcher: opts.fetcher });
    if (scExplicit && scExplicit.ok) {
      return formatScratchReplyResult(scExplicit, hasMultiClauseSpec ? 'scratch_v14_multiclause' : 'scratch_v11_explicit');
    }
  }

  // 2a. Semantic Poly-Type Planner (GM_* Olympiad, IMP_* imperative, str_arr, float, obj, mat2d) — with Counterexample Surgical Repair!
  const polyPlan = planSemanticPolyProgram(cleanPrompt);
  if (polyPlan) {
    let examplesPassed = true;
    let repairReport = null;
    if (Array.isArray(examples) && examples.length > 0) {
      for (const ex of examples) {
        const r = executePolyProgram(polyPlan.program, ex.args);
        if (!r.ok || !polyEqual(r.value, ex.output)) { examplesPassed = false; break; }
      }
      if (!examplesPassed && skelMod) {
        const baseJS = compilePolyProgramJS(polyPlan.program, { modular: wantsModular });
        const basePy = compilePolyProgramPy(polyPlan.program);
        const repaired = skelMod.repairWithCounterexamples(
          a => executePolyProgram(polyPlan.program, a),
          baseJS,
          basePy,
          formatPolyAST(polyPlan.program.root),
          examples
        );
        if (repaired) {
          const primaryCode = wantsPython ? repaired.pyCode : repaired.jsCode;
          const probeArgs = examples.map(e => e.args);
          const trace = formatTraceLines(probeArgs, a => repaired.exec(a));
          const sr = inferDraftSigAndRunner({ ok: true, polyProgram: polyPlan.program });
          return {
            ok: true,
            kind: 'counterexample_repaired',
            repairId: repaired.repairId,
            language: wantsPython ? 'python' : 'javascript',
            code: primaryCode,
            jsCode: repaired.jsCode,
            pyCode: repaired.pyCode,
            ast: repaired.ast,
            skelInTypes: sr ? sr.inTypes : ['num_arr'],
            skelExec: a => repaired.exec(a).value,
            cleanPrompt,
            probeArgs,
            reply: [
              `🔧 자비스 반례 기반 자동 외과 수리 (${repaired.desc} · ${examples.length}/${examples.length} 예제 100% 일치)`,
              `· 요청: ${cleanPrompt}`,
              `· 수리된 AST: ${repaired.ast}`,
              `· 안전 VM 실측 검증:`,
              ...trace,
              ``,
              primaryCode
            ].join('\n')
          };
        }
      }
      if (!examplesPassed) {
        const repair = repairPolyWithExamples(polyPlan.program, examples, cleanPrompt);
        // Keep the established all-example ranking when available; incremental evidence alone can overfit.
        const fallbackPoly = synthesizePolyFromExamples(examples, cleanPrompt) || (repair.ok ? repair : null);
        if (fallbackPoly) {
          polyPlan.program = fallbackPoly.program;
          examplesPassed = true;
          if (repair.ok) repairReport = repair;
        }
      }
    }
    if (examplesPassed) {
      const jsCode = compilePolyProgramJS(polyPlan.program, { modular:wantsModular });
      const pyCode = compilePolyProgramPy(polyPlan.program);
      const primaryCode = wantsPython ? pyCode : jsCode;
      const probeArgs = (Array.isArray(examples) && examples.length) ? examples.map(e => e.args) : polyPlan.samples;
      const trace = formatTraceLines(probeArgs, a => executePolyProgram(polyPlan.program, a));
      const lines = [
        `🧬 자비스 자유 코딩 v5 (확장 자료형 · ${polyDepth(polyPlan.program.root) >= 3 || wantsModular ? '다단계 모듈 합성' : '안전 AST 합성'})`,
        `· 요청: ${cleanPrompt}`,
        `· 합성 AST: ${formatPolyAST(polyPlan.program.root)}`,
        `· 안전 VM 실측 검증:`,
        ...trace,
        ``,
        primaryCode
      ];
      if (repairReport) lines.splice(3, 0, `⚠️ 원래 해석이 예제와 달라 예제에 맞는 후보로 교체했습니다. 요청의 다른 조건과 일치하는지는 확인되지 않았습니다. 후보 수정 ${repairReport.attempts}회, 제공 예제 ${repairReport.checked}개 AST 실행 확인; 생성된 코드는 별도 실행하지 않았습니다.`);
      if (wantsPython) lines.push(``, `// [동치 ES2020 JavaScript]\n${jsCode}`);
      lines.push(``, `※ 무실행(Zero-eval) 다중타입 AST VM(스텝 상한 ${MAX_VM_STEPS})에서 실측 검증되었습니다.`);
      return {
        ok:true,
        kind:'poly_semantic',
        language: wantsPython ? 'python' : 'javascript',
        code: primaryCode,
        jsCode,
        pyCode,
        ast: formatPolyAST(polyPlan.program.root),
        polyProgram: polyPlan.program,
        cleanPrompt,
        probeArgs,
        reply: lines.join('\n')
      };
    }
  }

  // 2b. Omega-Genesis v9 (1,234,670-Param Compositional Skeleton & Slot VM) — Stateful Simulation, Greedy, Ring, Cipher, Ledger
  if (skelMod) {
    const skelPlan = await skelMod.planSkeletonProgram(cleanPrompt, examples, { fetcher: opts.fetcher, skipExampleOnly: true });
    if (skelPlan) {
      const primaryCode = wantsPython ? skelPlan.pyCode : skelPlan.jsCode;
      const trace = formatTraceLines(skelPlan.samples, a => ({ ok: true, value: skelPlan.exec(a) }));
      const lines = [
        `🪐 자비스 오메가-제네시스 v9 (1.23M 슬롯-골격 합성 VM · ${skelPlan.key})`,
        `· 요청: ${cleanPrompt}`,
        `· 합성 골격: ${skelPlan.key}`,
        `· 안전 VM 실측 검증:`,
        ...trace,
        ``,
        primaryCode
      ];
      if (wantsPython) lines.push(``, `// [동치 ES2020 JavaScript 검증본]\n${skelPlan.jsCode}`);
      lines.push(``, `※ 오메가-제네시스 v9 슬롯-골격 VM에서 무실행(Zero-eval) 실측 검증을 통과한 코드입니다.`);
      return {
        ok: true,
        kind: 'skeleton_v9',
        language: wantsPython ? 'python' : 'javascript',
        code: primaryCode,
        jsCode: skelPlan.jsCode,
        pyCode: skelPlan.pyCode,
        ast: skelPlan.key,
        skelInTypes: skelPlan.inTypes,
        skelExec: skelPlan.exec,
        cleanPrompt,
        probeArgs: skelPlan.samples,
        reply: lines.join('\n')
      };
    }
  }

  // 2c. Omega-Apex v10 (1,560,572-Param Gold/Platinum Algorithmic Paradigm Brain — Parametric BSearch, Floyd/Bellman/MultiBFS, Gold DP, Stack/Window)
  const apexMod = getApexMod();
  if (apexMod) {
    const apexPlan = await apexMod.planApexProgram(cleanPrompt, examples, { fetcher: opts.fetcher, skipExampleOnly: true });
    if (apexPlan) {
      const primaryCode = wantsPython ? apexPlan.pyCode : apexPlan.jsCode;
      const trace = formatTraceLines(apexPlan.samples, a => ({ ok: true, value: apexPlan.exec(a) }));
      const lines = [
        `⚡ 자비스 오메가-에이펙스 v10 (1.56M 골드/플래티넘 패러다임 두뇌 · ${apexPlan.key})`,
        `· 요청: ${cleanPrompt}`,
        `· 합성 패러다임: ${apexPlan.key}`,
        `· 안전 VM 실측 검증:`,
        ...trace,
        ``,
        primaryCode
      ];
      if (wantsPython) lines.push(``, `// [동치 ES2020 JavaScript 검증본]\n${apexPlan.jsCode}`);
      lines.push(``, `※ 오메가-에이펙스 v10 패러다임 VM에서 무실행(Zero-eval) 실측 검증을 통과한 코드입니다.`);
      return {
        ok: true,
        kind: 'apex_v10',
        language: wantsPython ? 'python' : 'javascript',
        code: primaryCode,
        jsCode: apexPlan.jsCode,
        pyCode: apexPlan.pyCode,
        ast: apexPlan.key,
        skelInTypes: apexPlan.inTypes,
        skelExec: apexPlan.exec,
        cleanPrompt,
        probeArgs: apexPlan.samples,
        reply: lines.join('\n')
      };
    }
  }

  // 2d. Omega-Scratch v14 (1,663,846-Param Multi-Clause Pointer Cross-Attention Decoder) — Unseen Compositional Multi-Condition Generation
  if (scratchMod && (scratchMod.isScratchCompositionalPrompt(scratchInputPrompt) || scratchMod.isScratchCompositionalPrompt(cleanPrompt))) {
    const scPlan = await scratchMod.solveScratch(scratchInputPrompt, examples, { fetcher: opts.fetcher });
    if (scPlan && scPlan.ok) {
      return formatScratchReplyResult(scPlan, 'scratch_v11');
    }
  }

  // Honest Out-of-Domain Boundary: never hallucinate unrelated 1-line ASTs on unprogrammed advanced CS systems when no I/O examples are supplied
  if (!examples && /레드\s*블랙|red[\s-]*black|b\+?\s*트리|스플레이\s*트리|아호\s*코라식|aho[\s-]*corasick|서픽스\s*오토마타|래프트\s*합의|비잔틴\s*장애|http\/?[23]\s*프레임|타잔\s*알고리즘|강한\s*연결\s*요소|\bscc\b|최대\s*유량|네트워크\s*플로우|디닉|세그먼트\s*트리|펜윅\s*트리|컨벡스\s*헐|볼록\s*껍질|스도쿠/i.test(cleanPrompt)) {
    return {
      ok: false,
      kind: 'honest_ood_boundary',
      language: wantsPython ? 'python' : 'javascript',
      code: null,
      cleanPrompt,
      reply: [
        `⚠️ **정직한 로컬 능력 경계 안내 (과장·환각 차단)**`,
        `· 요청: ${cleanPrompt}`,
        `· 사유: 해당 고난도 개방형 자료구조·분산 프로토콜은 현재 브라우저 로컬 모델(총 9.26M 파라미터 · 무클라우드)에 사전 학습되거나 입출력 예제로 명세되지 않았습니다.`,
        `· 안내: 엉뚱한 코드를 그럴듯하게 지어내지 않고 정직하게 한계를 보고드립니다. 구체적인 입출력 예제(\`| [{"args":...,"output":...}]\`)나 하위 순수 연산 단위로 나누어 주시면 무(無)기반 AST·토큰 합성기로 검증 생성할 수 있습니다.`
      ].join('\n')
    };
  }

  // 3. Check if examples use Poly-Types (float decimals, string[], 2D matrices, objects) when no semantic plan matched
  const needsPolyByExamples = Array.isArray(examples) && examples.some(ex => {
    const allVals = ex.args.concat([ex.output]);
    return allVals.some(v =>
      (typeof v === 'number' && !Number.isInteger(v)) ||
      isMat2D(v) ||
      (Array.isArray(v) && v.length > 0 && typeof v[0] === 'string') ||
      (v && typeof v === 'object' && !Array.isArray(v))
    );
  });

  if (needsPolyByExamples) {
    const polySynth = synthesizePolyFromExamples(examples, cleanPrompt);
    if (polySynth) {
      const jsCode = compilePolyProgramJS(polySynth.program, { modular:wantsModular });
      const pyCode = compilePolyProgramPy(polySynth.program);
      const primaryCode = wantsPython ? pyCode : jsCode;
      const sampleArgs = examples.map(e => e.args);
      const trace = formatTraceLines(sampleArgs, a => executePolyProgram(polySynth.program, a));
      const lines = [
        `🧬 자비스 자유 코딩 v5 (다중 자료형 CEGIS 합성 · ${examples.length}/${examples.length} 예제 검증 통과)`,
        `· 요청: ${cleanPrompt}`,
        `· 합성 AST: ${formatPolyAST(polySynth.program.root)} (탐색 ${polySynth.evaluated}개 후보)`,
        `· 실행 검증 결과:`,
        ...trace,
        ``,
        primaryCode
      ];
      if (wantsPython) lines.push(``, `// [동치 ES2020 JavaScript 검증본]\n${jsCode}`);
      lines.push(``, `※ 무실행(Zero-eval) 다중타입 안전 AST VM에서 모든 입출력 검증을 마친 코드입니다.`);
      return {
        ok:true,
        kind:'poly_synthesized',
        language: wantsPython ? 'python' : 'javascript',
        code: primaryCode,
        jsCode,
        pyCode,
        ast: formatPolyAST(polySynth.program.root),
        polyProgram: polySynth.program,
        cleanPrompt,
        probeArgs: sampleArgs,
        reply: lines.join('\n')
      };
    }
  }

  // 4. Delegate to Omega Neural-Symbolic Transformer + Auto-Oracle Spec + CEGIS (or PolyVM Imperative CEGIS fallback)
  const effectiveExamples = examples || buildAutoOracleExamples(cleanPrompt);
  const usedAutoOracle = !examples && Array.isArray(effectiveExamples) && effectiveExamples.length > 0;
  const activeNeural = opts.neuralSolver || OMEGA_MOD;
  if (activeNeural && typeof activeNeural.solve === 'function') {
    const omegaInput = effectiveExamples ? `${cleanPrompt} | ${JSON.stringify(effectiveExamples)}` : cleanPrompt;
    try {
      const res = await activeNeural.solve(omegaInput, { fetcher:opts.fetcher, storage:opts.storage });
      // Occam's Razor: if user gave >=3 scalar numeric I/O examples and Omega needed a >=5-token AST, check if Omega-Scratch finds an exact DP recurrence or concise algebraic law first!
      const omegaBloatedOnScalar = Array.isArray(examples) && examples.length >= 3
        && examples.every(e => Array.isArray(e.args) && e.args.length === 1 && typeof e.args[0] === 'number' && typeof e.output === 'number')
        && res.selected && Array.isArray(res.selected.tokens) && res.selected.tokens.length >= 5;
      if (omegaBloatedOnScalar && scratchMod) {
        const scConcise = await scratchMod.solveScratch(cleanPrompt, examples, { fetcher: opts.fetcher });
        if (scConcise && scConcise.ok && (scConcise.engine === 'dp_recurrence_v12' || scConcise.tokenCount <= 5)) {
          return formatScratchReplyResult(scConcise, 'scratch_v11_io');
        }
      }
      // Occam's Razor on I/O Array Subsequence: prefer value-consistent compound boolean filter (A and B / A and B and C) over positional ARR_DROP/ARR_TAKE overfit!
      const selAstStr = String((res.ast || (res.omegaTokens && res.omegaTokens.join(' ')) || (res.selected && (res.selected.pretty || res.selected.ast || res.selected.js || (Array.isArray(res.selected.tokens) ? res.selected.tokens.join(' ') : '')))) || '');
      const omegaPositionalOverfit = Array.isArray(examples) && examples.length >= 2
        && !/앞.*제외|뒤.*제외|슬라이스|자르|건너뛰|인덱스|번째/.test(cleanPrompt)
        && (/\bARR_(?:DROP|TAKE|SLICE)\b/.test(selAstStr) || /\.slice\s*\(/.test(selAstStr));
      if (omegaPositionalOverfit && scratchMod && scratchMod.synthesizeCompoundFilterByIO) {
        const boolIO = scratchMod.synthesizeCompoundFilterByIO(examples);
        if (boolIO && boolIO.ok) {
          const scIO = await scratchMod.solveScratch(cleanPrompt, examples, { fetcher: opts.fetcher });
          if (scIO && scIO.ok) return formatScratchReplyResult(scIO, 'scratch_v14_io');
        }
      }
      // If user gave explicit examples that Omega functional AST could not satisfy (or overfit while ignoring 2nd arg `b`), run Repair -> ParamPipeline -> PolyVM -> Scratch v13!
      const omegaIgnoredArg2 = Array.isArray(examples) && examples.length > 0 && examples[0].args.length >= 2 && res.selected && !/\bb\b/.test(String(res.selected.js || '').replace(/^function\s+\w+\s*\([^)]*\)/, ''));
      if (Array.isArray(examples) && examples.length > 0 && (!res.verification || !res.verification.passed || omegaIgnoredArg2)) {
        if (skelMod && AST_MOD) {
          const omegaCands = omegaIgnoredArg2 ? [] : [res.selected, ...(res.alternatives || []).slice(0, 5)].filter(Boolean);
          for (const oc of omegaCands) {
            const op = oc.parsed || AST_MOD.parseAST(oc.tokens);
            if (!op || op.error) continue;
            const repaired = skelMod.repairWithCounterexamples(
              a => safeRunOmega(op, a),
              oc.js,
              compileOmegaToPython(op) || '',
              oc.ast,
              examples
            );
            if (repaired) {
              const primaryCode = (wantsPython && repaired.pyCode) ? repaired.pyCode : repaired.jsCode;
              const sampleArgs = examples.map(e => e.args);
              const trace = formatTraceLines(sampleArgs, a => repaired.exec(a));
              const sr = inferDraftSigAndRunner({ ok: true, omegaTokens: oc.tokens });
              return {
                ok: true,
                kind: 'counterexample_repaired',
                repairId: repaired.repairId,
                language: (wantsPython && repaired.pyCode) ? 'python' : 'javascript',
                code: primaryCode,
                jsCode: repaired.jsCode,
                pyCode: repaired.pyCode,
                ast: repaired.ast,
                skelInTypes: sr ? sr.inTypes : ['num_arr'],
                skelExec: a => repaired.exec(a).value,
                cleanPrompt,
                probeArgs: sampleArgs,
                expertReport: res.expertReport || null,
                semVec: res.semVec || null,
                reply: [
                  `🔧 자비스 반례 기반 자동 외과 수리 (${repaired.desc} · ${examples.length}/${examples.length} 예제 100% 일치)`,
                  `· 요청: ${cleanPrompt}`,
                  `· 수리된 AST: ${repaired.ast}`,
                  `· 안전 VM 실측 검증:`,
                  ...trace,
                  ``,
                  primaryCode
                ].join('\n')
              };
            }
          }
          const paramSynth = skelMod.synthesizeParamPipelineFromExamples(examples);
          if (paramSynth) {
            const primaryCode = wantsPython ? paramSynth.pyCode : paramSynth.jsCode;
            const sampleArgs = examples.map(e => e.args);
            const trace = formatTraceLines(sampleArgs, a => ({ ok: true, value: paramSynth.exec(a) }));
            return {
              ok: true,
              kind: 'skeleton_param_pipeline',
              language: wantsPython ? 'python' : 'javascript',
              code: primaryCode,
              jsCode: paramSynth.jsCode,
              pyCode: paramSynth.pyCode,
              ast: paramSynth.key,
              skelInTypes: paramSynth.inTypes,
              skelExec: paramSynth.exec,
              cleanPrompt,
              probeArgs: sampleArgs,
              reply: [
                `🪐 자비스 상수-계수 역추적 파이프라인 합성 (${examples.length}/${examples.length} 예제 100% 일치)`,
                `· 요청: ${cleanPrompt}`,
                `· 합성 골격: ${paramSynth.key}`,
                `· 안전 VM 실측 검증:`,
                ...trace,
                ``,
                primaryCode
              ].join('\n')
            };
          }
        }
        const impSynth = synthesizePolyFromExamples(examples, cleanPrompt);
        if (impSynth) {
          const jsCode = compilePolyProgramJS(impSynth.program, { modular:wantsModular });
          const pyCode = compilePolyProgramPy(impSynth.program);
          const primaryCode = wantsPython ? pyCode : jsCode;
          const sampleArgs = examples.map(e => e.args);
          const trace = formatTraceLines(sampleArgs, a => executePolyProgram(impSynth.program, a));
          return {
            ok:true,
            kind:'poly_imperative_cegis',
            language: wantsPython ? 'python' : 'javascript',
            code: primaryCode,
            jsCode,
            pyCode,
            ast: formatPolyAST(impSynth.program.root),
            polyProgram: impSynth.program,
            cleanPrompt,
            probeArgs: sampleArgs,
            expertReport: res.expertReport || null,
            semVec: res.semVec || null,
            reply: [
              `⚡ 자비스 명령형 CEGIS 합성 (${examples.length}/${examples.length} 예제 100% 검증 통과)`,
              `· 요청: ${cleanPrompt}`,
              `· 합성 AST: ${formatPolyAST(impSynth.program.root)}`,
              `· 안전 VM 실측 검증:`,
              ...trace,
              ``,
              primaryCode
            ].join('\n')
          };
        }
        if (scratchMod) {
          const scByIO = await scratchMod.solveScratch(cleanPrompt, examples, { fetcher: opts.fetcher });
          if (scByIO && scByIO.ok) {
            return formatScratchReplyResult(scByIO, 'scratch_v11_io');
          }
        }
      }
      if (!res.error && res.selected) {
        let chosen = res.selected;
        const parsed = chosen.parsed || (AST_MOD ? AST_MOD.parseAST(chosen.tokens) : null);
        let trace = [];
        let probes = [];
        if (parsed && !parsed.error && AST_MOD) {
          let activeParsed = parsed;
          probes = effectiveExamples ? effectiveExamples.map(e => e.args) : sampleInputsForSig(parsed.sig.name);
          let okCount = 0;
          for (const pArgs of probes) {
            const r = safeRunOmega(activeParsed, pArgs);
            if (r.ok) okCount++;
          }
          if (!effectiveExamples && okCount === 0 && Array.isArray(res.alternatives)) {
            for (const alt of res.alternatives) {
              const ap = alt.parsed || AST_MOD.parseAST(alt.tokens);
              if (ap && !ap.error && probes.some(pArgs => safeRunOmega(ap, pArgs).ok)) {
                chosen = alt;
                activeParsed = ap;
                break;
              }
            }
          }
          trace = formatTraceLines(probes, pArgs => safeRunOmega(activeParsed, pArgs));
        }

        const jsCode = chosen.js;
        const pyCode = compileOmegaToPython(chosen.parsed || chosen.tokens);
        const primaryCode = (wantsPython && pyCode) ? pyCode : jsCode;
        const modeTag = res.verification && res.verification.passed
          ? `${usedAutoOracle ? '무예제 Auto-Oracle 자동검증' : '예제'} ${res.verification.pass}/${res.verification.total} 통과 · ${res.mode}`
          : `오메가 신경-기호 추론 + 자동 실측 검증`;
        const lines = [
          `⚡ 자비스 자유 코딩 v5 (${modeTag})`,
          `· 요청: ${cleanPrompt}`,
          `· AST: ${chosen.ast}`,
          ...(trace.length ? [`· 안전 VM 실측 검증:`, ...trace] : []),
          ``,
          primaryCode
        ];
        if (wantsPython && pyCode) lines.push(``, `// [동치 ES2020 JavaScript]\n${jsCode}`);
        lines.push(``, `※ 외부 API 없이 로컬 신경-기호 AST 엔진에서 생성·검증되었습니다.`);
        return {
          ok:true,
          kind:'omega_neural_symbolic',
          mode:res.mode,
          usedAutoOracle,
          language: (wantsPython && pyCode) ? 'python' : 'javascript',
          code: primaryCode,
          jsCode,
          pyCode,
          ast: chosen.ast,
          omegaTokens: chosen.tokens,
          cleanPrompt,
          probeArgs: probes,
          expertReport: res.expertReport || null,
          semVec: res.semVec || null,
          reply: lines.join('\n')
        };
      }
    } catch (_) {
      // Offline cold-cache fallback if weights haven't been fetched yet: use pure symbolic synthesizer if examples exist
    }
  }

  // 5. Pure Symbolic Offline Fallback if neural weights unavailable and examples (or Auto-Oracle) exist
  if (Array.isArray(examples) && examples.length >= 3 && scratchMod) {
    const scOffline = await scratchMod.solveScratch(cleanPrompt, examples, { fetcher: opts.fetcher });
    if (scOffline && scOffline.ok && (scOffline.engine === 'dp_recurrence_v12' || scOffline.engine === 'stateful_fold_loop_v12' || scOffline.engine === 'string_ast_synth_v13')) {
      return formatScratchReplyResult(scOffline, 'scratch_v11_io');
    }
  }
  if (effectiveExamples && SYNTH_MOD && typeof SYNTH_MOD.synthesizeFromExamples === 'function') {
    const s = SYNTH_MOD.synthesizeFromExamples(effectiveExamples, { maxSize:5, maxEvals:5000 });
    if (!s.error && s.matches.length > 0) {
      const top = s.matches[0];
      const topDropsPositional = Array.isArray(examples) && examples.length >= 2
        && !/앞.*제외|뒤.*제외|슬라이스|자르|건너뛰|인덱스|번째/.test(cleanPrompt)
        && Array.isArray(top.tokens) && top.tokens.some(tk => /^ARR_(?:DROP|TAKE|SLICE)$/.test(tk))
        && Boolean(scratchMod && scratchMod.synthesizeCompoundFilterByIO && scratchMod.synthesizeCompoundFilterByIO(examples));
      if (!topDropsPositional) {
        const pyCode = compileOmegaToPython(top.parsed || top.tokens);
        const primaryCode = (wantsPython && pyCode) ? pyCode : top.js;
        return {
          ok:true,
          kind:'symbolic_fallback',
          language: (wantsPython && pyCode) ? 'python' : 'javascript',
          code: primaryCode,
          jsCode: top.js,
          pyCode,
          ast: top.ast,
          reply: `🧩 자비스 기호 합성 (${effectiveExamples.length}/${effectiveExamples.length} 예제 통과)\n· AST: ${top.ast}\n\n${primaryCode}\n\n※ 무실행 안전 AST VM에서 검증되었습니다.`
        };
      }
    }
  }
  if (Array.isArray(examples) && examples.length > 0 && scratchMod) {
    const scFallback = await scratchMod.solveScratch(cleanPrompt, examples, { fetcher: opts.fetcher });
    if (scFallback && scFallback.ok) {
      return formatScratchReplyResult(scFallback, 'scratch_v11_io');
    }
  }

  return {
    ok:false,
    error:'요청을 더 구체적인 입출력이나 동작으로 알려주시면 바로 합성해 드립니다.',
    reply:'원하시는 함수의 입력과 출력 동작을 한 줄만 더 구체적으로 말씀해 주세요. (예: `"문장에서 중복 단어를 빼고 길이순 정렬하는 코드 짜줘"` 또는 `"배열에서 홀수만 제곱해 합치는 함수 짜줘 | [{\\"args\\":[[1,2,3]],\\"output\\":10}]"`)'
  };
}

/* ============================================================================
 * 4. Zero-eval Script Balance Validator & Dynamic HTML5 Custom App Synthesizer
 * ============================================================================ */

function validateBalancedScript(jsSource){
  if (typeof jsSource !== 'string' || !jsSource.trim()) return { ok:false, error:'빈 스크립트' };
  if (/^\s*<!doctype\s+html/i.test(jsSource) || /^\s*<html[\s>]/i.test(jsSource)) {
    const scripts = [];
    const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = re.exec(jsSource)) !== null) scripts.push(m[1]);
    if (!scripts.length) return { ok:false, error:'스크립트 태그 없음' };
    for (const sc of scripts) {
      const r = validateBalancedScript(sc);
      if (!r.ok) return r;
    }
    return { ok:true };
  }
  const stack = [];
  const pairs = { '(':')', '[':']', '{':'}' };
  const closers = new Set([')', ']', '}']);
  let i = 0, n = jsSource.length;
  while (i < n) {
    const ch = jsSource[i];
    if (ch === '/' && jsSource[i + 1] === '/') {
      while (i < n && jsSource[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && jsSource[i + 1] === '*') {
      i += 2;
      while (i < n && !(jsSource[i] === '*' && jsSource[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      i++;
      while (i < n && jsSource[i] !== q) {
        if (jsSource[i] === '\\') i += 2;
        else i++;
      }
      i++;
      continue;
    }
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (closers.has(ch)) {
      const expected = stack.pop();
      if (expected !== ch) return { ok:false, error:`괄호 불일치 (${ch})` };
    }
    i++;
  }
  return stack.length === 0 ? { ok:true } : { ok:false, error:`미종료 괄호 (${stack[stack.length - 1]})` };
}

function escapeHtml(s){
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function extractAppTitle(prompt){
  const m = String(prompt || '').match(/^\s*(?:자비스야?\s*)?(.{1,24}?)\s*(?:웹\s*앱|앱|어플|애플리케이션)\s*(?:좀\s*)?(?:만들어|짜|개발|생성|구현)/);
  const raw = m ? m[1].trim() : String(prompt || '').replace(/(?:만들어|짜줘|개발해줘|앱|웹앱)/g, '').trim();
  return (raw || '자비스 커스텀 도구').slice(0, 24);
}

function buildAppShell(title, subtitle, accent, bodyHtml, scriptCode){
  const check = validateBalancedScript(scriptCode);
  if (!check.ok) throw new Error('생성 스크립트 구문 검증 실패: ' + check.error);
  const safeTitle = escapeHtml(title);
  const safeSub = escapeHtml(subtitle);
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${safeTitle} — J.A.R.V.I.S Custom App</title>
<style>
:root{--bg:#090d16;--card:#12192b;--line:#243252;--txt:#eef4ff;--sub:#94a6c8;--acc:${accent};}
*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans KR',sans-serif;}
body{margin:0;min-height:100vh;background:radial-gradient(circle at top,#172340 0%,var(--bg) 68%);color:var(--txt);padding:18px;display:flex;justify-content:center;}
.wrap{width:100%;max-width:480px;display:flex;flex-direction:column;gap:14px;}
.hdr{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;box-shadow:0 12px 30px rgba(0,0,0,.35);}
.hdr h1{margin:0;font-size:20px;color:var(--acc);}
.hdr p{margin:6px 0 0;font-size:13px;color:var(--sub);}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:12px;}
.row{display:flex;gap:8px;flex-wrap:wrap;}
input,select,textarea{flex:1;min-width:0;background:#0b1120;color:var(--txt);border:1px solid var(--line);border-radius:12px;padding:11px 12px;font-size:15px;outline:none;}
input:focus,textarea:focus,select:focus{border-color:var(--acc);}
button{background:var(--acc);color:#06101f;border:none;border-radius:12px;padding:11px 15px;font-size:14px;font-weight:700;cursor:pointer;transition:transform .08s;}
button:active{transform:scale(.97);}
button.ghost{background:#1b2640;color:var(--txt);border:1px solid var(--line);}
.statbar{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;}
.stat{background:#0b1120;border:1px solid var(--line);border-radius:12px;padding:10px 6px;}
.stat b{display:block;font-size:18px;color:var(--acc);}
.stat span{font-size:11px;color:var(--sub);}
.list{display:flex;flex-direction:column;gap:8px;max-height:340px;overflow-y:auto;}
.item{display:flex;justify-content:space-between;align-items:center;gap:10px;background:#0b1120;border:1px solid var(--line);border-radius:12px;padding:10px 12px;}
.item.done{opacity:.55;text-decoration:line-through;}
.big{font-size:40px;font-weight:800;text-align:center;letter-spacing:1px;color:var(--acc);padding:10px 0;}
.chip{font-size:12px;padding:6px 10px;border-radius:999px;background:#18243f;color:var(--txt);border:1px solid var(--line);cursor:pointer;}
pre.out{margin:0;background:#070b14;border:1px solid var(--line);border-radius:12px;padding:12px;white-space:pre-wrap;word-break:break-all;color:#a5f3fc;font-size:14px;}
</style>
</head>
<body>
<div class="wrap">
  <div class="hdr"><h1>⚡ ${safeTitle}</h1><p>${safeSub}</p></div>
${bodyHtml}
</div>
<script>
${scriptCode}
</script>
</body>
</html>`;
}

/* Axis 4: Compositional Schema-Driven Multi-Field Computed WebApp Synthesizer */
function extractSchemaAppSpec(prompt){
  const t = String(prompt || '').trim();

  // 1. Multiplicative Volume / Subtotal Schema (e.g. Workout Weight × Reps × Sets)
  if (/중량.*횟수.*세트|운동.*볼륨|웨이트.*볼륨/i.test(t)) {
    return {
      accent: '#f97316',
      subtitle: '중량×횟수×세트 볼륨 자동 계산 · 누적 총 볼륨 & 최고 기록 집계',
      globalFields: [],
      fields: [
        { id: 'name', label: '종목명 (예: 벤치프레스)', type: 'text' },
        { id: 'f1', label: '중량(kg)', type: 'number', step: '0.5' },
        { id: 'f2', label: '횟수(회)', type: 'number', step: '1' },
        { id: 'f3', label: '세트수', type: 'number', step: '1' }
      ],
      rowMetricLabel: '볼륨(kg)',
      rowMetricExpr: 'r.f1 * r.f2 * r.f3',
      rowDetailExpr: "r.f1 + 'kg × ' + r.f2 + '회 × ' + r.f3 + '세트'",
      alertExpr: null,
      kpis: [
        { label: '누적 총 볼륨(kg)', expr: "rows.reduce((s, r) => s + r.metric, 0).toLocaleString()" },
        { label: '최고 볼륨 기록', expr: "(rows.length ? Math.max(...rows.map(r => r.metric)) : 0).toLocaleString()" },
        { label: '운동 종목 수', expr: 'String(rows.length)' }
      ]
    };
  }

  // 2. Weighted Average / GPA Calculator Schema
  if (/(?:학점.*평점|이수학점|gpa|가중\s*평균\s*학점)/i.test(t)) {
    return {
      accent: '#38bdf8',
      subtitle: '과목별 이수학점 × 성적 평점 가중 평균(GPA) 실시간 산출',
      globalFields: [],
      fields: [
        { id: 'name', label: '과목명 (예: 자료구조)', type: 'text' },
        { id: 'f1', label: '이수학점', type: 'number', step: '1' },
        { id: 'f2', label: '성적 평점 (0~4.5)', type: 'number', step: '0.01' }
      ],
      rowMetricLabel: '가중점',
      rowMetricExpr: 'Math.round(r.f1 * r.f2 * 100) / 100',
      rowDetailExpr: "r.f1 + '학점 · 평점 ' + r.f2",
      alertExpr: null,
      kpis: [
        { label: '이수학점 합계', expr: 'String(rows.reduce((s, r) => s + r.f1, 0))' },
        { label: '평균 학점(GPA)', expr: "(rows.reduce((s, r) => s + r.f1, 0) > 0 ? (rows.reduce((s, r) => s + r.f1 * r.f2, 0) / rows.reduce((s, r) => s + r.f1, 0)).toFixed(2) : '0.00')" },
        { label: '수강 과목 수', expr: 'String(rows.length)' }
      ]
    };
  }

  // 3. Inventory Valuation & Safety-Stock Alert Dashboard Schema
  if (/안전재고|현재재고|재고.*부족.*(?:알림|경고|품목)|단가.*재고/i.test(t)) {
    return {
      accent: '#ef4444',
      subtitle: '단가×현재재고 자산 총액 산출 · 최소안전재고 미만 부족 품목 자동 경고',
      globalFields: [],
      fields: [
        { id: 'name', label: '품목명 (예: 원두 1kg)', type: 'text' },
        { id: 'f1', label: '단가(원)', type: 'number', step: '100' },
        { id: 'f2', label: '현재재고', type: 'number', step: '1' },
        { id: 'f3', label: '최소안전재고', type: 'number', step: '1' }
      ],
      rowMetricLabel: '재고액',
      rowMetricExpr: 'r.f1 * r.f2',
      rowDetailExpr: "'단가 ' + r.f1.toLocaleString() + '원 · 재고 ' + r.f2 + ' / 안전 ' + r.f3",
      alertExpr: 'r.f2 < r.f3',
      alertBadge: '⚠️ 부족',
      kpis: [
        { label: '재고 총액(원)', expr: "rows.reduce((s, r) => s + r.metric, 0).toLocaleString()" },
        { label: '안전재고 미만 부족', expr: "rows.filter(r => r.f2 < r.f3).length + '건'" },
        { label: '전체 등록 품목', expr: 'String(rows.length)' }
      ]
    };
  }

  // 4. Group Bill Split / Per-Capita Settlement Schema
  if (/더치페이|1인당\s*분담|참여\s*인원수.*분담|엔빵/i.test(t)) {
    return {
      accent: '#14b8a6',
      subtitle: '결제 항목별 총액 합산 · 참여 인원수 기준 1인당 분담금 실시간 정산',
      globalFields: [
        { id: 'g_people', label: '참여 인원수(명)', def: 4, min: 1 }
      ],
      fields: [
        { id: 'name', label: '결제 항목 (예: 1차 고깃집)', type: 'text' },
        { id: 'f1', label: '결제 금액(원)', type: 'number', step: '100' }
      ],
      rowMetricLabel: '금액',
      rowMetricExpr: 'r.f1',
      rowDetailExpr: "r.f1.toLocaleString() + '원'",
      alertExpr: null,
      kpis: [
        { label: '총 결제액(원)', expr: "rows.reduce((s, r) => s + r.f1, 0).toLocaleString()" },
        { label: '1인당 분담금(원)', expr: "Math.ceil(rows.reduce((s, r) => s + r.f1, 0) / Math.max(1, Number(document.getElementById('g_people').value) || 1)).toLocaleString()" },
        { label: '결제 건수', expr: 'String(rows.length)' }
      ]
    };
  }

  // 5. Multi-Metric Nutrition / Calorie & Macro Tracker Schema
  if (/칼로리.*단백질|탄단지|섭취\s*칼로리|영양\s*기록/i.test(t)) {
    return {
      accent: '#84cc16',
      subtitle: '음식별 섭취 칼로리(kcal) · 단백질(g) 실시간 누적 및 목표 대비 집계',
      globalFields: [],
      fields: [
        { id: 'name', label: '음식명 (예: 닭가슴살 샐러드)', type: 'text' },
        { id: 'f1', label: '칼로리(kcal)', type: 'number', step: '1' },
        { id: 'f2', label: '단백질(g)', type: 'number', step: '0.5' }
      ],
      rowMetricLabel: '열량',
      rowMetricExpr: 'r.f1',
      rowDetailExpr: "r.f1 + ' kcal · 단백질 ' + r.f2 + 'g'",
      alertExpr: null,
      kpis: [
        { label: '총 섭취 칼로리', expr: "rows.reduce((s, r) => s + r.f1, 0).toLocaleString() + ' kcal'" },
        { label: '총 단백질 합계', expr: "rows.reduce((s, r) => s + r.f2, 0).toLocaleString() + ' g'" },
        { label: '식단 기록 수', expr: 'String(rows.length)' }
      ]
    };
  }

  // 6. General Open-Vocabulary Comma-Field Schema Parser ("A, B, C을 입력하면 ... 계산/집계되는 ... 앱")
  const listMatch = t.match(/([가-힣A-Za-z0-9_()/\s]+(?:,\s*[가-힣A-Za-z0-9_()/\s]+){2,})\s*(?:을|를|이|가)?\s*(?:입력|등록|기록|추가)/);
  if (listMatch) {
    const rawCols = listMatch[1].split(',').map(s => s.trim()).filter(Boolean).slice(0, 5);
    if (rawCols.length >= 3) {
      let numIdx = 0;
      const fields = rawCols.map((col, idx) => {
        const isText = idx === 0 && /(?:명|이름|종목|과목|품목|항목|제목|학생|제품|매장|카테고리)$/.test(col.replace(/\(.*\)/, '').trim());
        if (isText) return { id: 'name', label: col, type: 'text' };
        numIdx++;
        return { id: 'f' + numIdx, label: col, type: 'number', step: 'any' };
      });
      if (!fields.some(f => f.id === 'name')) {
        fields.unshift({ id: 'name', label: '항목명', type: 'text' });
      }
      const numIds = fields.filter(f => f.type === 'number').map(f => 'r.' + f.id);
      if (numIds.length >= 2) {
        const isProd = /×|\*|곱|볼륨|총액|면적/.test(t);
        const metricExpr = isProd ? numIds.join(' * ') : numIds.join(' + ');
        const detailExpr = numIds.map((nid, k) => `${JSON.stringify(fields.filter(f => f.type === 'number')[k].label + ' ')} + ${nid}`).join(" + ' · ' + ");
        return {
          accent: '#a78bfa',
          subtitle: '다중 필드 자동 산식 계산 · 실시간 통계 요약 · 오프라인 영구 저장',
          globalFields: [],
          fields,
          rowMetricLabel: isProd ? '산출값' : '합계',
          rowMetricExpr: metricExpr,
          rowDetailExpr: detailExpr,
          alertExpr: null,
          kpis: [
            { label: '누적 총합', expr: "rows.reduce((s, r) => s + r.metric, 0).toLocaleString()" },
            { label: '평균 산출값', expr: "(rows.length ? (rows.reduce((s, r) => s + r.metric, 0) / rows.length).toFixed(1) : '0')" },
            { label: '등록 건수', expr: 'String(rows.length)' }
          ]
        };
      }
    }
  }
  return null;
}

function buildSchemaDrivenApp(prompt, title, slug, storageKey){
  const spec = extractSchemaAppSpec(prompt);
  if (!spec) return null;

  const kpiHtml = spec.kpis.map((k, idx) =>
    `      <div class="stat"><b id="kpi${idx}">0</b><span>${escapeHtml(k.label)}</span></div>`
  ).join('\n');

  const globalHtml = (spec.globalFields || []).map(gf =>
    `    <div class="row" style="align-items:center"><span style="font-size:13px;color:var(--sub)">${escapeHtml(gf.label)}</span><input id="${gf.id}" type="number" min="${gf.min || 1}" value="${gf.def}" oninput="render()"></div>`
  ).join('\n');

  const inputsHtml = spec.fields.map(f =>
    f.type === 'number'
      ? `      <input id="inp_${f.id}" type="number" step="${f.step || 'any'}" placeholder="${escapeHtml(f.label)}">`
      : `      <input id="inp_${f.id}" type="text" placeholder="${escapeHtml(f.label)}">`
  ).join('\n');

  const numFieldDefs = spec.fields.filter(f => f.type === 'number');
  const readFieldsJS = [
    `  const nameEl = document.getElementById('inp_name');`,
    `  const name = nameEl ? nameEl.value.trim() : ('항목 ' + (rows.length + 1));`,
    ...numFieldDefs.map(f => `  const ${f.id} = Number(document.getElementById('inp_${f.id}').value);`),
    `  if (!name || [${numFieldDefs.map(f => f.id).join(', ')}].some(v => Number.isNaN(v))) return;`
  ].join('\n');

  const clearFieldsJS = spec.fields.map(f => `  document.getElementById('inp_${f.id}').value = '';`).join('\n');
  const rowObjProps = ['id: Date.now()', 'name', ...numFieldDefs.map(f => f.id)].join(', ');
  const kpiUpdateJS = spec.kpis.map((k, idx) => `  document.getElementById('kpi${idx}').textContent = ${k.expr};`).join('\n');
  const badgeJS = spec.alertExpr
    ? `(${spec.alertExpr} ? ' <span style="color:#f87171;font-weight:700">${spec.alertBadge || '⚠️'}</span>' : '')`
    : `''`;

  const bodyHtml = `  <div class="card">
    <div class="statbar">
${kpiHtml}
    </div>
${globalHtml}
    <div class="row">
${inputsHtml}
    </div>
    <div class="row">
      <button onclick="addEntry()" style="flex:1">＋ 기록 추가 · 실시간 집계</button>
      <button class="ghost" onclick="resetAll()">초기화</button>
    </div>
    <input id="qInp" placeholder="🔎 항목 검색 필터..." oninput="render()">
  </div>
  <div class="card">
    <div class="list" id="entryList"></div>
  </div>`;

  const scriptCode = `const KEY = ${JSON.stringify(storageKey)};
let rows = JSON.parse(localStorage.getItem(KEY) || '[]');
function computeMetric(r){ return ${spec.rowMetricExpr}; }
function save(){ localStorage.setItem(KEY, JSON.stringify(rows)); render(); }
function addEntry(){
${readFieldsJS}
  const r = { ${rowObjProps}, metric: 0 };
  r.metric = computeMetric(r);
  rows.unshift(r);
${clearFieldsJS}
  save();
}
function removeEntry(id){ rows = rows.filter(r => r.id !== id); save(); }
function resetAll(){ rows = []; localStorage.removeItem(KEY); render(); }
function esc(s){ return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function render(){
  rows.forEach(r => { r.metric = computeMetric(r); });
${kpiUpdateJS}
  const q = document.getElementById('qInp').value.trim().toLowerCase();
  const list = q ? rows.filter(r => r.name.toLowerCase().includes(q)) : rows;
  document.getElementById('entryList').innerHTML = list.length ? list.map(r => {
    const detail = ${spec.rowDetailExpr};
    const badge = ${badgeJS};
    return '<div class="item"><div><b>' + esc(r.name) + '</b>' + badge + '<div style="font-size:12px;color:var(--sub)">' + esc(detail) + '</div></div><div style="display:flex;align-items:center;gap:8px"><b style="color:var(--acc)">' + r.metric.toLocaleString() + '</b><button class="ghost" style="padding:4px 8px" onclick="removeEntry(' + r.id + ')">삭제</button></div></div>';
  }).join('') : '<div style="color:var(--sub);font-size:13px">첫 데이터를 입력하고 추가 버튼을 눌러보세요.</div>';
}
render();`;

  const html = buildAppShell(title, spec.subtitle, spec.accent, bodyHtml, scriptCode);
  return { ok: true, title, filename: `${slug}-앱.html`, blueprint: 'schema_app', html };
}

/* Dynamically synthesize a standalone interactive HTML5 app for ANY user request outside static templates */
async function synthesizeCustomApp(prompt, options){
  const t = String(prompt || '').trim();
  const title = extractAppTitle(t);
  const slug = title.replace(/\s+/g, '-').replace(/[^A-Za-z0-9가-힣_-]/g, '') || 'custom';
  const storageKey = 'jvs-app-' + slug;

  // Blueprint A: Stopwatch / Pomodoro / Timer App
  if (/스톱워치|뽀모도로|포모도로|타이머|카운트다운|운동\s*타이머|인터벌/i.test(t)) {
    const isPomo = /뽀모도로|포모도로|인터벌|카운트다운/.test(t);
    const defaultSec = isPomo ? 1500 : 0;
    const html = buildAppShell(
      title,
      isPomo ? '집중 세션 · 휴식 전환 · 구간 기록 자동 저장' : '0.01초 정밀 계측 · 랩타임 기록 · 로컬 저장',
      '#f59e0b',
      `  <div class="card">
    <div class="big" id="disp">${isPomo ? '25:00' : '00:00.00'}</div>
    ${isPomo ? '<div class="row"><button class="ghost" onclick="setPreset(1500)">집중 25분</button><button class="ghost" onclick="setPreset(300)">휴식 5분</button><button class="ghost" onclick="setPreset(600)">10분</button></div>' : ''}
    <div class="row">
      <button id="toggleBtn" onclick="toggleRun()">시작</button>
      <button class="ghost" onclick="recordLap()">기록(Lap)</button>
      <button class="ghost" onclick="resetAll()">초기화</button>
    </div>
  </div>
  <div class="card">
    <div style="font-size:13px;color:var(--sub)">구간 기록</div>
    <div class="list" id="laps"></div>
  </div>`,
      `const IS_POMO = ${isPomo ? 'true' : 'false'};
const KEY = ${JSON.stringify(storageKey)};
let running = false, timer = null, baseMs = ${defaultSec * 1000}, accMs = ${defaultSec * 1000}, lastTick = 0;
let laps = JSON.parse(localStorage.getItem(KEY) || '[]');
function fmt(ms){
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  if (IS_POMO) return m + ':' + s;
  const cs = String(Math.floor((clamped % 1000) / 10)).padStart(2, '0');
  return m + ':' + s + '.' + cs;
}
function render(){
  document.getElementById('disp').textContent = fmt(accMs);
  document.getElementById('toggleBtn').textContent = running ? '일시정지' : '시작';
  const box = document.getElementById('laps');
  box.innerHTML = laps.length ? laps.map((l, i) => '<div class="item"><span>#' + (laps.length - i) + '</span><b>' + l + '</b></div>').join('') : '<div style="color:var(--sub);font-size:13px">아직 기록이 없습니다.</div>';
}
function setPreset(sec){ running = false; clearInterval(timer); baseMs = sec * 1000; accMs = baseMs; render(); }
function toggleRun(){
  running = !running;
  if (running) {
    lastTick = performance.now();
    timer = setInterval(() => {
      const now = performance.now(), dt = now - lastTick; lastTick = now;
      accMs = IS_POMO ? Math.max(0, accMs - dt) : (accMs + dt);
      if (IS_POMO && accMs <= 0) { running = false; clearInterval(timer); recordLap(); }
      render();
    }, 30);
  } else clearInterval(timer);
  render();
}
function recordLap(){ laps.unshift(fmt(accMs)); laps = laps.slice(0, 30); localStorage.setItem(KEY, JSON.stringify(laps)); render(); }
function resetAll(){ running = false; clearInterval(timer); accMs = baseMs; laps = []; localStorage.removeItem(KEY); render(); }
render();`
    );
    return { ok:true, title, filename: `${slug}-앱.html`, blueprint:'timer', html };
  }

  // Blueprint B: Ledger / Budget / Expense Tracker ("가계부", "지출", "용돈")
  if (/가계부|지출|용돈|예산|수입|장부/i.test(t)) {
    const html = buildAppShell(
      title,
      '수입·지출 실시간 잔액 집계 · 오프라인 영구 저장',
      '#10b981',
      `  <div class="card">
    <div class="statbar">
      <div class="stat"><b id="incSum">0</b><span>수입</span></div>
      <div class="stat"><b id="expSum">0</b><span>지출</span></div>
      <div class="stat"><b id="balSum">0</b><span>잔액</span></div>
    </div>
    <div class="row">
      <select id="kind" style="flex:0 0 92px"><option value="exp">지출 (-)</option><option value="inc">수입 (+)</option></select>
      <input id="labelInp" placeholder="항목 (예: 점심, 급여)">
    </div>
    <div class="row">
      <input id="amtInp" type="number" placeholder="금액 (원)">
      <button onclick="addEntry()">추가</button>
    </div>
  </div>
  <div class="card">
    <div class="row" style="justify-content:space-between;align-items:center">
      <span style="font-size:13px;color:var(--sub)">내역 목록</span>
      <button class="ghost" onclick="clearAll()" style="padding:6px 10px;font-size:12px">전체 비우기</button>
    </div>
    <div class="list" id="list"></div>
  </div>`,
      `const KEY = ${JSON.stringify(storageKey)};
let items = JSON.parse(localStorage.getItem(KEY) || '[]');
function save(){ localStorage.setItem(KEY, JSON.stringify(items)); render(); }
function addEntry(){
  const kind = document.getElementById('kind').value;
  const label = document.getElementById('labelInp').value.trim();
  const amt = Number(document.getElementById('amtInp').value);
  if (!label || !Number.isFinite(amt) || amt <= 0) return;
  items.unshift({ id: Date.now(), kind, label, amt: Math.round(amt) });
  document.getElementById('labelInp').value = '';
  document.getElementById('amtInp').value = '';
  save();
}
function removeEntry(id){ items = items.filter(x => x.id !== id); save(); }
function clearAll(){ items = []; save(); }
function render(){
  let inc = 0, exp = 0;
  for (const x of items) { if (x.kind === 'inc') inc += x.amt; else exp += x.amt; }
  document.getElementById('incSum').textContent = inc.toLocaleString();
  document.getElementById('expSum').textContent = exp.toLocaleString();
  document.getElementById('balSum').textContent = (inc - exp).toLocaleString();
  const el = document.getElementById('list');
  el.innerHTML = items.length ? items.map(x => '<div class="item"><span>' + (x.kind === 'inc' ? '🟢 ' : '🔴 ') + x.label.replace(/</g,'&lt;') + '</span><span><b>' + (x.kind === 'inc' ? '+' : '-') + x.amt.toLocaleString() + '원</b> <button class="ghost" style="padding:4px 8px;margin-left:6px" onclick="removeEntry(' + x.id + ')">삭제</button></span></div>').join('') : '<div style="color:var(--sub);font-size:13px">내역을 추가해 주세요.</div>';
}
render();`
    );
    return { ok:true, title, filename: `${slug}-앱.html`, blueprint:'ledger', html };
  }

  // Blueprint C: Vocab / Flashcard / Quiz Study App ("단어장", "암기", "플래시카드")
  if (/단어장|암기|플래시\s*카드|영단어|퀴즈\s*장/i.test(t)) {
    const html = buildAppShell(
      title,
      '앞면/뒷면 터치 뒤집기 퀴즈 · 암기 완료 체크 · 로컬 저장',
      '#38bdf8',
      `  <div class="card">
    <div class="row">
      <input id="frontInp" placeholder="단어 / 질문">
      <input id="backInp" placeholder="뜻 / 정답">
      <button onclick="addCard()">등록</button>
    </div>
    <div class="item" style="justify-content:center;min-height:92px;cursor:pointer;text-align:center" onclick="flipQuiz()">
      <div id="quizBox">카드를 등록하고 여기를 눌러 암기 테스트를 시작하세요</div>
    </div>
    <div class="row"><button class="ghost" onclick="nextQuiz()">다음 랜덤 카드</button></div>
  </div>
  <div class="card">
    <div class="list" id="cards"></div>
  </div>`,
      `const KEY = ${JSON.stringify(storageKey)};
let cards = JSON.parse(localStorage.getItem(KEY) || '[{"id":1,"f":"serendipity","b":"뜻밖의 행운","done":false},{"id":2,"f":"resilience","b":"회복탄력성","done":false}]');
let cur = 0, showBack = false;
function save(){ localStorage.setItem(KEY, JSON.stringify(cards)); render(); }
function addCard(){
  const f = document.getElementById('frontInp').value.trim(), b = document.getElementById('backInp').value.trim();
  if (!f || !b) return;
  cards.unshift({ id: Date.now(), f, b, done: false });
  document.getElementById('frontInp').value = ''; document.getElementById('backInp').value = '';
  cur = 0; showBack = false; save();
}
function flipQuiz(){ showBack = !showBack; render(); }
function nextQuiz(){ if (!cards.length) return; cur = (cur + 1) % cards.length; showBack = false; render(); }
function toggleDone(id){ cards = cards.map(c => c.id === id ? Object.assign({}, c, { done: !c.done }) : c); save(); }
function delCard(id){ cards = cards.filter(c => c.id !== id); cur = 0; save(); }
function render(){
  const q = document.getElementById('quizBox');
  if (!cards.length) q.textContent = '등록된 카드가 없습니다.';
  else { const c = cards[cur % cards.length]; q.innerHTML = '<b>' + (showBack ? c.b : c.f).replace(/</g,'&lt;') + '</b><div style="font-size:11px;color:var(--sub);margin-top:4px">' + (showBack ? '뒷면(정답) · 터치해 앞면 보기' : '앞면(질문) · 터치해 정답 확인') + '</div>'; }
  document.getElementById('cards').innerHTML = cards.map(c => '<div class="item ' + (c.done ? 'done' : '') + '" onclick="toggleDone(' + c.id + ')"><span><b>' + c.f.replace(/</g,'&lt;') + '</b> — ' + c.b.replace(/</g,'&lt;') + '</span><button class="ghost" style="padding:4px 8px" onclick="event.stopPropagation();delCard(' + c.id + ')">삭제</button></div>').join('');
}
render();`
    );
    return { ok:true, title, filename: `${slug}-앱.html`, blueprint:'flashcard', html };
  }

  // Blueprint D: Randomizer / Roulette / Picker App ("룰렛", "제비뽑기", "추첨", "랜덤")
  if (/룰렛|제비뽑기|추첨|랜덤\s*뽑기|점심\s*메뉴|결정\s*장애/i.test(t)) {
    const html = buildAppShell(
      title,
      '항목 자유 편집 · 무작위 추첨 애니메이션 · 당첨 이력 보존',
      '#a855f7',
      `  <div class="card">
    <div class="big" id="picked">🎯 준비</div>
    <div class="row">
      <input id="optInp" placeholder="후보 추가 (쉼표로 여러 개 가능)">
      <button onclick="addOpts()">추가</button>
    </div>
    <div class="row">
      <button onclick="spinPick()" style="flex:1">🎲 지금 추첨하기</button>
      <button class="ghost" onclick="resetOpts()">기본값</button>
    </div>
    <div class="row" id="pool"></div>
  </div>`,
      `const KEY = ${JSON.stringify(storageKey)};
let opts = JSON.parse(localStorage.getItem(KEY) || '["김치찌개","돈까스","초밥","파스타","국밥"]');
function save(){ localStorage.setItem(KEY, JSON.stringify(opts)); render(); }
function addOpts(){
  const raw = document.getElementById('optInp').value.split(',').map(s => s.trim()).filter(Boolean);
  if (!raw.length) return;
  opts = opts.concat(raw); document.getElementById('optInp').value = ''; save();
}
function removeOpt(i){ opts.splice(i, 1); save(); }
function resetOpts(){ opts = ['후보 A', '후보 B', '후보 C', '후보 D']; save(); }
function spinPick(){
  if (!opts.length) return;
  let ticks = 0;
  const iv = setInterval(() => {
    const pick = opts[Math.floor(Math.random() * opts.length)];
    document.getElementById('picked').textContent = (ticks >= 12 ? '🎉 ' : '⏳ ') + pick;
    if (++ticks > 12) clearInterval(iv);
  }, 55);
}
function render(){
  document.getElementById('pool').innerHTML = opts.map((o, i) => '<span class="chip" onclick="removeOpt(' + i + ')">' + o.replace(/</g,'&lt;') + ' ✕</span>').join('');
}
render();`
    );
    return { ok:true, title, filename: `${slug}-앱.html`, blueprint:'picker', html };
  }

  // Blueprint S: Compositional Schema-Driven Multi-Field Computed WebApp (Omega-Genesis v9 Axis 4)
  const schemaApp = buildSchemaDrivenApp(t, title, slug, storageKey);
  if (schemaApp) return schemaApp;

  // Blueprint E: Algorithmic / Calculator / Analyzer App — Synthesize Verified JS Logic via Omega v5 & Wrap in Live Mobile UI!
  const algoAttempt = await solveFreeform(t.replace(/(?:웹\s*앱|앱|어플|애플리케이션)/g, '함수'), options);
  if (algoAttempt && algoAttempt.ok && algoAttempt.jsCode && /计算|계산|판별|변환|분석|추출|정렬|검출|세기|카운터|생성기|행렬|통계|빈도|회문|소수|최대공약수|bmi|복리|할인/i.test(t)) {
    const html = buildAppShell(
      title,
      '오메가 v5 검증 알고리즘 내장 · 실시간 입력 실행기',
      '#22d3ee',
      `  <div class="card">
    <div style="font-size:13px;color:var(--sub)">입력값 (JSON 또는 텍스트·숫자·배열 입력, 복수 인자는 줄바꿈 구분)</div>
    <textarea id="inBox" rows="3" placeholder='예: [1, 2, 3, 4] 또는 Hello Jarvis'></textarea>
    <div class="row">
      <button onclick="runApp()" style="flex:1">▶ 즉시 계산·분석</button>
      <button class="ghost" onclick="document.getElementById('inBox').value=''">지우기</button>
    </div>
    <pre class="out" id="outBox">입력을 넣고 실행 버튼을 누르세요.</pre>
  </div>`,
      `${algoAttempt.jsCode}

function parseArg(line){
  const s = line.trim();
  if (!s) return '';
  try { return JSON.parse(s); } catch (_) {
    if (/^-?\\d+(\\.\\d+)?$/.test(s)) return Number(s);
    if (s.includes(',') && s.split(',').every(p => /^-?\\d+(\\.\\d+)?$/.test(p.trim()))) return s.split(',').map(p => Number(p.trim()));
    return s;
  }
}
function runApp(){
  const raw = document.getElementById('inBox').value.trim();
  const lines = raw ? raw.split(/\\r?\\n/).map(parseArg) : [''];
  try {
    const res = solution.length <= 1 ? solution(lines.length === 1 ? lines[0] : raw) : solution.apply(null, lines);
    document.getElementById('outBox').textContent = typeof res === 'object' ? JSON.stringify(res, null, 2) : String(res);
  } catch (e) {
    document.getElementById('outBox').textContent = '입력 형식을 확인해 주세요: ' + e.message;
  }
}`
    );
    return { ok:true, title, filename: `${slug}-앱.html`, blueprint:'omega_logic_app', embeddedAST:algoAttempt.ast, html };
  }

  // Blueprint F: General Custom Tracker / Habit / Checklist / Notes App (Universal Compositional Fallback — never refuses!)
  const html = buildAppShell(
    title,
    '항목 등록 · 완료 달성률 통계 · 실시간 검색 · 로컬 영구 저장',
    '#fbbf24',
    `  <div class="card">
    <div class="statbar">
      <div class="stat"><b id="totCnt">0</b><span>전체</span></div>
      <div class="stat"><b id="doneCnt">0</b><span>완료</span></div>
      <div class="stat"><b id="rateCnt">0%</b><span>달성률</span></div>
    </div>
    <div class="row">
      <input id="itemInp" placeholder="${escapeHtml(title)} 항목 입력..." onkeydown="if(event.key==='Enter')addItem()">
      <button onclick="addItem()">추가</button>
    </div>
    <input id="searchInp" placeholder="🔎 검색 필터..." oninput="render()">
  </div>
  <div class="card">
    <div class="list" id="items"></div>
  </div>`,
    `const KEY = ${JSON.stringify(storageKey)};
let rows = JSON.parse(localStorage.getItem(KEY) || '[]');
function save(){ localStorage.setItem(KEY, JSON.stringify(rows)); render(); }
function addItem(){
  const v = document.getElementById('itemInp').value.trim();
  if (!v) return;
  rows.unshift({ id: Date.now(), text: v, done: false, at: new Date().toLocaleDateString('ko-KR') });
  document.getElementById('itemInp').value = '';
  save();
}
function toggleRow(id){ rows = rows.map(r => r.id === id ? Object.assign({}, r, { done: !r.done }) : r); save(); }
function removeRow(id){ rows = rows.filter(r => r.id !== id); save(); }
function render(){
  const q = document.getElementById('searchInp').value.trim().toLowerCase();
  const done = rows.filter(r => r.done).length;
  document.getElementById('totCnt').textContent = rows.length;
  document.getElementById('doneCnt').textContent = done;
  document.getElementById('rateCnt').textContent = rows.length ? Math.round((done / rows.length) * 100) + '%' : '0%';
  const filtered = q ? rows.filter(r => r.text.toLowerCase().includes(q)) : rows;
  document.getElementById('items').innerHTML = filtered.length ? filtered.map(r => '<div class="item ' + (r.done ? 'done' : '') + '" onclick="toggleRow(' + r.id + ')"><span>' + (r.done ? '✅ ' : '⬜ ') + r.text.replace(/</g,'&lt;') + ' <small style="color:var(--sub)">(' + r.at + ')</small></span><button class="ghost" style="padding:4px 8px" onclick="event.stopPropagation();removeRow(' + r.id + ')">삭제</button></div>').join('') : '<div style="color:var(--sub);font-size:13px">첫 항목을 추가해 보세요.</div>';
}
render();`
  );
  return { ok:true, title, filename: `${slug}-앱.html`, blueprint:'tracker', html };
}

const api = {
  POLY_OPS,
  polyEqual,
  formatPolyAST,
  executePolyProgram,
  compilePolyProgramJS,
  compilePolyProgramPy,
  compileOmegaToPython,
  compileOmegaToPythonChecked,
  synthesizePolyFromExamples,
  repairPolyWithExamples,
  planSemanticPolyProgram,
  extractPromptAndExamples,
  normalizeCodingPrompt,
  detectNaturalCodingIntent,
  solveFreeform,
  validateBalancedScript,
  synthesizeCustomApp
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSFreeCoding = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
