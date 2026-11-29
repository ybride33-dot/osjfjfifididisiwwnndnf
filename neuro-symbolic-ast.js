/* J.A.R.V.I.S Neuro-Symbolic Typed Prefix AST VM & JS Compiler v1.
 * Safe, deterministic, step-bounded AST execution. Never runs eval/Function on user or model JS.
 */
(function(root){
'use strict';

const MAX_INT_IN = 100000;
const MAX_INT_VAL = 1000000000000; // 1e12 safe intermediate bound
const MAX_ARR_LEN = 200;
const MAX_WORK_ARR = 500;
const MAX_STR_LEN = 500;
const MAX_WORK_STR = 2000;
const MAX_STEPS = 2000;

function normZero(v){ return v === 0 ? 0 : v; }
function safeInt(v){
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || Math.abs(v) > MAX_INT_VAL) {
    throw new RangeError('안전 정수 계산 범위를 초과했습니다.');
  }
  return normZero(v);
}

function isPrimeInt(n){
  if (n === null || n < 2) return false;
  if (n > 10000000) throw new RangeError('소수 판별 범위를 초과했습니다.');
  if (n % 2 === 0) return n === 2;
  for (let i = 3; i * i <= n; i += 2) {
    if (n % i === 0) return false;
  }
  return true;
}

function gcdInt(a, b){
  let x = Math.abs(a), y = Math.abs(b);
  while (y !== 0) {
    const r = x % y;
    x = y;
    y = r;
  }
  return safeInt(x);
}

const SIGNATURES = [
  { name:'SIG_INT_TO_INT', params:['int'], ret:'int', jsParams:['n'], desc:'(정수) → 정수' },
  { name:'SIG_INT2_TO_INT', params:['int','int'], ret:'int', jsParams:['a','b'], desc:'(정수, 정수) → 정수' },
  { name:'SIG_INT_TO_BOOL', params:['int'], ret:'bool', jsParams:['n'], desc:'(정수) → 불리언' },
  { name:'SIG_INT2_TO_BOOL', params:['int','int'], ret:'bool', jsParams:['a','b'], desc:'(정수, 정수) → 불리언' },
  { name:'SIG_INT_TO_ARR', params:['int'], ret:'arr', jsParams:['n'], desc:'(정수) → 정수배열' },
  { name:'SIG_ARR_TO_INT', params:['arr'], ret:'int', jsParams:['arr'], desc:'(정수배열) → 정수' },
  { name:'SIG_ARR_TO_ARR', params:['arr'], ret:'arr', jsParams:['arr'], desc:'(정수배열) → 정수배열' },
  { name:'SIG_ARR_TO_BOOL', params:['arr'], ret:'bool', jsParams:['arr'], desc:'(정수배열) → 불리언' },
  { name:'SIG_ARR_INT_TO_INT', params:['arr','int'], ret:'int', jsParams:['arr','k'], desc:'(정수배열, 정수) → 정수' },
  { name:'SIG_ARR_INT_TO_ARR', params:['arr','int'], ret:'arr', jsParams:['arr','k'], desc:'(정수배열, 정수) → 정수배열' },
  { name:'SIG_ARR_INT_TO_BOOL', params:['arr','int'], ret:'bool', jsParams:['arr','target'], desc:'(정수배열, 정수) → 불리언' },
  { name:'SIG_STR_TO_INT', params:['str'], ret:'int', jsParams:['s'], desc:'(문자열) → 정수' },
  { name:'SIG_STR_TO_STR', params:['str'], ret:'str', jsParams:['s'], desc:'(문자열) → 문자열' },
  { name:'SIG_STR_TO_BOOL', params:['str'], ret:'bool', jsParams:['s'], desc:'(문자열) → 불리언' },
  { name:'SIG_STR2_TO_BOOL', params:['str','str'], ret:'bool', jsParams:['a','b'], desc:'(문자열, 문자열) → 불리언' },
  { name:'SIG_STR2_TO_INT', params:['str','str'], ret:'int', jsParams:['a','b'], desc:'(문자열, 문자열) → 정수' },
  { name:'SIG_SARR_TO_STR', params:['sarr'], ret:'str', jsParams:['arr'], desc:'(문자열배열) → 문자열' },
  { name:'SIG_STR_TO_SARR', params:['str'], ret:'sarr', jsParams:['s'], desc:'(문자열) → 문자열배열' },
  { name:'SIG_ARR2_TO_INT', params:['arr','arr'], ret:'int', jsParams:['a','b'], desc:'(정수배열, 정수배열) → 정수' },
  { name:'SIG_ARR2_TO_ARR', params:['arr','arr'], ret:'arr', jsParams:['a','b'], desc:'(정수배열, 정수배열) → 정수배열' },
  { name:'SIG_ARR2_TO_BOOL', params:['arr','arr'], ret:'bool', jsParams:['a','b'], desc:'(정수배열, 정수배열) → 불리언' },
  { name:'SIG_STR2_TO_STR', params:['str','str'], ret:'str', jsParams:['a','b'], desc:'(문자열, 문자열) → 문자열' },
  { name:'SIG_STR_INT_TO_STR', params:['str','int'], ret:'str', jsParams:['s','k'], desc:'(문자열, 정수) → 문자열' }
];

const OPS = [
  // Polymorphic arguments
  { name:'ARG0', kind:'arg', argIndex:0, args:[], ret:null },
  { name:'ARG1', kind:'arg', argIndex:1, args:[], ret:null },
  // Constants
  { name:'C_0', kind:'const', args:[], ret:'int', val:0 },
  { name:'C_1', kind:'const', args:[], ret:'int', val:1 },
  { name:'C_2', kind:'const', args:[], ret:'int', val:2 },
  { name:'C_3', kind:'const', args:[], ret:'int', val:3 },
  { name:'C_5', kind:'const', args:[], ret:'int', val:5 },
  { name:'C_10', kind:'const', args:[], ret:'int', val:10 },
  { name:'C_NEG1', kind:'const', args:[], ret:'int', val:-1 },
  { name:'C_TRUE', kind:'const', args:[], ret:'bool', val:true },
  { name:'C_FALSE', kind:'const', args:[], ret:'bool', val:false },
  { name:'C_EMPTY_ARR', kind:'const', args:[], ret:'arr', val:[] },
  { name:'C_EMPTY_STR', kind:'const', args:[], ret:'str', val:'' },
  { name:'C_EMPTY_SARR', kind:'const', args:[], ret:'sarr', val:[] },
  // Unary int lambdas
  { name:'FN_SQ', kind:'fn1', args:[], ret:'fn1' },
  { name:'FN_CUBE', kind:'fn1', args:[], ret:'fn1' },
  { name:'FN_DBL', kind:'fn1', args:[], ret:'fn1' },
  { name:'FN_TRIPLE', kind:'fn1', args:[], ret:'fn1' },
  { name:'FN_INC', kind:'fn1', args:[], ret:'fn1' },
  { name:'FN_DEC', kind:'fn1', args:[], ret:'fn1' },
  { name:'FN_ABS', kind:'fn1', args:[], ret:'fn1' },
  { name:'FN_NEG', kind:'fn1', args:[], ret:'fn1' },
  // Unary int predicates
  { name:'PRED_EVEN', kind:'pred1', args:[], ret:'pred1' },
  { name:'PRED_ODD', kind:'pred1', args:[], ret:'pred1' },
  { name:'PRED_POS', kind:'pred1', args:[], ret:'pred1' },
  { name:'PRED_NEG', kind:'pred1', args:[], ret:'pred1' },
  { name:'PRED_NONZERO', kind:'pred1', args:[], ret:'pred1' },
  { name:'PRED_PRIME', kind:'pred1', args:[], ret:'pred1' },
  // Scalar unary int
  { name:'NEG', kind:'op', args:['int'], ret:'int' },
  { name:'ABS', kind:'op', args:['int'], ret:'int' },
  { name:'SQ', kind:'op', args:['int'], ret:'int' },
  { name:'CUBE', kind:'op', args:['int'], ret:'int' },
  { name:'DBL', kind:'op', args:['int'], ret:'int' },
  { name:'INC', kind:'op', args:['int'], ret:'int' },
  { name:'DEC', kind:'op', args:['int'], ret:'int' },
  { name:'FACTORIAL', kind:'op', args:['int'], ret:'int', nullable:true },
  { name:'FIB', kind:'op', args:['int'], ret:'int', nullable:true },
  { name:'DIGIT_SUM', kind:'op', args:['int'], ret:'int' },
  { name:'INT_SQRT', kind:'op', args:['int'], ret:'int', nullable:true },
  { name:'SUM_1_TO_N', kind:'op', args:['int'], ret:'int' },
  { name:'PRIME_COUNT', kind:'op', args:['int'], ret:'int' },
  // Scalar binary/ternary int
  { name:'ADD', kind:'op', args:['int','int'], ret:'int' },
  { name:'SUB', kind:'op', args:['int','int'], ret:'int' },
  { name:'MUL', kind:'op', args:['int','int'], ret:'int' },
  { name:'DIV_FLOOR', kind:'op', args:['int','int'], ret:'int', nullable:true },
  { name:'MOD', kind:'op', args:['int','int'], ret:'int', nullable:true },
  { name:'MAX2', kind:'op', args:['int','int'], ret:'int' },
  { name:'MIN2', kind:'op', args:['int','int'], ret:'int' },
  { name:'ABS_DIFF', kind:'op', args:['int','int'], ret:'int' },
  { name:'GCD', kind:'op', args:['int','int'], ret:'int' },
  { name:'LCM', kind:'op', args:['int','int'], ret:'int' },
  { name:'POW_INT', kind:'op', args:['int','int'], ret:'int', nullable:true },
  { name:'RANGE_SUM', kind:'op', args:['int','int'], ret:'int' },
  { name:'IF_INT', kind:'op', args:['bool','int','int'], ret:'int' },
  // Scalar bool
  { name:'IS_EVEN', kind:'op', args:['int'], ret:'bool' },
  { name:'IS_ODD', kind:'op', args:['int'], ret:'bool' },
  { name:'IS_POS', kind:'op', args:['int'], ret:'bool' },
  { name:'IS_NEG', kind:'op', args:['int'], ret:'bool' },
  { name:'IS_PRIME', kind:'op', args:['int'], ret:'bool' },
  { name:'IS_PAL_NUM', kind:'op', args:['int'], ret:'bool' },
  { name:'EQ_INT', kind:'op', args:['int','int'], ret:'bool' },
  { name:'LT_INT', kind:'op', args:['int','int'], ret:'bool' },
  { name:'LTE_INT', kind:'op', args:['int','int'], ret:'bool' },
  { name:'GT_INT', kind:'op', args:['int','int'], ret:'bool' },
  { name:'GTE_INT', kind:'op', args:['int','int'], ret:'bool' },
  { name:'DIVIDES', kind:'op', args:['int','int'], ret:'bool' },
  { name:'NOT', kind:'op', args:['bool'], ret:'bool' },
  { name:'AND', kind:'op', args:['bool','bool'], ret:'bool' },
  { name:'OR', kind:'op', args:['bool','bool'], ret:'bool' },
  // Array -> int
  { name:'ARR_LEN', kind:'op', args:['arr'], ret:'int' },
  { name:'ARR_SUM', kind:'op', args:['arr'], ret:'int' },
  { name:'ARR_PROD', kind:'op', args:['arr'], ret:'int' },
  { name:'ARR_MAX', kind:'op', args:['arr'], ret:'int', nullable:true },
  { name:'ARR_MIN', kind:'op', args:['arr'], ret:'int', nullable:true },
  { name:'ARR_SECOND_MAX', kind:'op', args:['arr'], ret:'int', nullable:true },
  { name:'ARR_SPAN', kind:'op', args:['arr'], ret:'int' },
  { name:'ARR_MAX_SUBARRAY', kind:'op', args:['arr'], ret:'int', nullable:true },
  { name:'ARR_LIS_LEN', kind:'op', args:['arr'], ret:'int' },
  { name:'ARR_MODE', kind:'op', args:['arr'], ret:'int', nullable:true },
  // Array -> arr
  { name:'ARR_REV', kind:'op', args:['arr'], ret:'arr' },
  { name:'ARR_SORT_ASC', kind:'op', args:['arr'], ret:'arr' },
  { name:'ARR_SORT_DESC', kind:'op', args:['arr'], ret:'arr' },
  { name:'ARR_UNIQ', kind:'op', args:['arr'], ret:'arr' },
  { name:'ARR_PREFIX_SUM', kind:'op', args:['arr'], ret:'arr' },
  { name:'ARR_DIFFS', kind:'op', args:['arr'], ret:'arr' },
  // Higher-order array
  { name:'ARR_MAP', kind:'op', args:['fn1','arr'], ret:'arr' },
  { name:'ARR_FILTER', kind:'op', args:['pred1','arr'], ret:'arr' },
  { name:'ARR_COUNT_IF', kind:'op', args:['pred1','arr'], ret:'int' },
  { name:'ARR_ANY', kind:'op', args:['pred1','arr'], ret:'bool' },
  { name:'ARR_ALL', kind:'op', args:['pred1','arr'], ret:'bool' },
  // Array + int
  { name:'ARR_TAKE', kind:'op', args:['arr','int'], ret:'arr' },
  { name:'ARR_DROP', kind:'op', args:['arr','int'], ret:'arr' },
  { name:'ARR_ROTATE', kind:'op', args:['arr','int'], ret:'arr' },
  { name:'ARR_COUNT_VAL', kind:'op', args:['arr','int'], ret:'int' },
  { name:'ARR_INDEX_OF', kind:'op', args:['arr','int'], ret:'int' },
  { name:'ARR_CONTAINS', kind:'op', args:['arr','int'], ret:'bool' },
  { name:'ARR_TWO_SUM', kind:'op', args:['arr','int'], ret:'bool' },
  { name:'ARR_BIN_SEARCH', kind:'op', args:['arr','int'], ret:'int' },
  { name:'PRIME_LIST', kind:'op', args:['int'], ret:'arr' },
  { name:'RANGE_ARR', kind:'op', args:['int'], ret:'arr' },
  // String ops
  { name:'STR_LEN', kind:'op', args:['str'], ret:'int' },
  { name:'STR_VOWEL_COUNT', kind:'op', args:['str'], ret:'int' },
  { name:'STR_WORD_COUNT', kind:'op', args:['str'], ret:'int' },
  { name:'STR_DIGIT_COUNT', kind:'op', args:['str'], ret:'int' },
  { name:'STR_LOWER', kind:'op', args:['str'], ret:'str' },
  { name:'STR_UPPER', kind:'op', args:['str'], ret:'str' },
  { name:'STR_TRIM', kind:'op', args:['str'], ret:'str' },
  { name:'STR_REV', kind:'op', args:['str'], ret:'str' },
  { name:'STR_COMPACT_SPACE', kind:'op', args:['str'], ret:'str' },
  { name:'STR_REMOVE_SPACE', kind:'op', args:['str'], ret:'str' },
  { name:'STR_IS_PALINDROME', kind:'op', args:['str'], ret:'bool' },
  { name:'STR_BRACKETS_VALID', kind:'op', args:['str'], ret:'bool' },
  { name:'STR_ANAGRAM', kind:'op', args:['str','str'], ret:'bool' },
  { name:'STR_CONTAINS', kind:'op', args:['str','str'], ret:'bool' },
  { name:'STR_STARTS_WITH', kind:'op', args:['str','str'], ret:'bool' },
  { name:'STR_ENDS_WITH', kind:'op', args:['str','str'], ret:'bool' },
  { name:'STR_EDIT_DIST', kind:'op', args:['str','str'], ret:'int' },
  { name:'STR_COUNT_SUB', kind:'op', args:['str','str'], ret:'int' },
  // String-array ops
  { name:'STR_WORDS', kind:'op', args:['str'], ret:'sarr' },
  { name:'SARR_REV', kind:'op', args:['sarr'], ret:'sarr' },
  { name:'SARR_UNIQ', kind:'op', args:['sarr'], ret:'sarr' },
  { name:'SARR_JOIN_SPACE', kind:'op', args:['sarr'], ret:'str' },
  { name:'SARR_JOIN_HYPHEN', kind:'op', args:['sarr'], ret:'str' },
  { name:'SARR_LEN', kind:'op', args:['sarr'], ret:'int' },
  // Stage 3 Extended Algorithmic, Loop, Two-Array & String Ops
  { name:'INT_POPCOUNT', kind:'op', args:['int'], ret:'int', nullable:true },
  { name:'INT_COLLATZ', kind:'op', args:['int'], ret:'int', nullable:true },
  { name:'INT_REVERSE', kind:'op', args:['int'], ret:'int' },
  { name:'INT_NEXT_PRIME', kind:'op', args:['int'], ret:'int', nullable:true },
  { name:'POW_MOD_10007', kind:'op', args:['int','int'], ret:'int', nullable:true },
  { name:'ARR_DOT', kind:'op', args:['arr','arr'], ret:'int' },
  { name:'ARR_HAMMING', kind:'op', args:['arr','arr'], ret:'int' },
  { name:'ARR_ZIP_ADD', kind:'op', args:['arr','arr'], ret:'arr' },
  { name:'ARR_INTERSECT', kind:'op', args:['arr','arr'], ret:'arr' },
  { name:'ARR_UNION', kind:'op', args:['arr','arr'], ret:'arr' },
  { name:'ARR_DIFF_SET', kind:'op', args:['arr','arr'], ret:'arr' },
  { name:'ARR_MERGE_SORTED', kind:'op', args:['arr','arr'], ret:'arr' },
  { name:'ARR_EQUAL', kind:'op', args:['arr','arr'], ret:'bool' },
  { name:'ARR_IS_SUBSET', kind:'op', args:['arr','arr'], ret:'bool' },
  { name:'ARR_SLIDING_MAX', kind:'op', args:['arr','int'], ret:'int', nullable:true },
  { name:'ARR_INVERSIONS', kind:'op', args:['arr'], ret:'int' },
  { name:'ARR_RUN_MAX', kind:'op', args:['arr'], ret:'arr' },
  { name:'ARR_ALT_SUM', kind:'op', args:['arr'], ret:'int' },
  { name:'ARR_EVEN_FIRST', kind:'op', args:['arr'], ret:'arr' },
  { name:'STR_RLE', kind:'op', args:['str'], ret:'str' },
  { name:'STR_MAX_PAREN_DEPTH', kind:'op', args:['str'], ret:'int' },
  { name:'STR_FIRST_UNIQ_IDX', kind:'op', args:['str'], ret:'int' },
  { name:'STR_LCP', kind:'op', args:['str','str'], ret:'str' },
  { name:'STR_IS_SUBSEQ', kind:'op', args:['str','str'], ret:'bool' },
  { name:'STR_CAESAR', kind:'op', args:['str','int'], ret:'str' },
  // Stage 4 Lexical Variable Bindings, Bounded State-Accumulating Loops & Polymorphic Conditionals
  { name:'VAR0', kind:'var', varIndex:0, args:[], ret:null },
  { name:'VAR1', kind:'var', varIndex:1, args:[], ret:null },
  { name:'LET_INT', kind:'let', bindType:'int', args:['int','int'], ret:'int' },
  { name:'LET_INT_ARR', kind:'let', bindType:'arr', args:['arr','int'], ret:'int' },
  { name:'FOLD_ARR', kind:'fold', envTypes:['int','int'], args:['arr','int','int'], ret:'int', nullable:true },
  { name:'LOOP_RANGE', kind:'loop', envTypes:['int','int'], args:['int','int','int'], ret:'int', nullable:true },
  { name:'SCAN_ARR', kind:'scan', envTypes:['int','int'], args:['arr','int','int'], ret:'arr' },
  { name:'IF_ARR', kind:'op', args:['bool','arr','arr'], ret:'arr' },
  { name:'IF_STR', kind:'op', args:['bool','str','str'], ret:'str' },
  { name:'STR_CONCAT', kind:'op', args:['str','str'], ret:'str' }
];

const TOKENS = [];
const TOKEN_BY_NAME = Object.create(null);
const SIG_BY_NAME = Object.create(null);
const OP_BY_NAME = Object.create(null);

for (const s of SIGNATURES) {
  const id = TOKENS.length;
  const entry = Object.assign({ id, isSig:true }, s);
  TOKENS.push(entry);
  TOKEN_BY_NAME[s.name] = entry;
  SIG_BY_NAME[s.name] = entry;
}
for (const o of OPS) {
  const id = TOKENS.length;
  const entry = Object.assign({ id, isSig:false }, o);
  TOKENS.push(entry);
  TOKEN_BY_NAME[o.name] = entry;
  OP_BY_NAME[o.name] = entry;
}
const EOS_ID = TOKENS.length;
const BOS_ID = TOKENS.length + 1;
const VOCAB_OUT = EOS_ID + 1; // 0 .. EOS_ID

// Every type ('int','bool','arr','str','sarr','fn1','pred1') has a 1-token terminal!
// ('int'->C_0, 'bool'->C_TRUE, 'arr'->C_EMPTY_ARR, 'str'->C_EMPTY_STR, 'sarr'->C_EMPTY_SARR, 'fn1'->FN_SQ, 'pred1'->PRED_EVEN)
// Therefore minTokensNeeded for ANY single pending type is ALWAYS 1!

function childEnvForSlot(tok, curEnv, slotIdx){
  const env = curEnv || [];
  if (tok.kind === 'let') {
    if (slotIdx === 0) return env;
    return [tok.bindType, ...(env.length ? [env[0]] : [])];
  }
  if (tok.kind === 'fold' || tok.kind === 'loop' || tok.kind === 'scan') {
    if (slotIdx === 2) return tok.envTypes.slice();
    return env;
  }
  return env;
}

function normalizeTokens(tokens){
  if (!Array.isArray(tokens) || tokens.length < 2 || tokens.length > 48) return null;
  const names = [];
  for (const t of tokens) {
    if (typeof t === 'number') {
      if (t === EOS_ID) break;
      if (t < 0 || t >= TOKENS.length) return null;
      names.push(TOKENS[t].name);
    } else if (typeof t === 'string') {
      if (t === 'EOS') break;
      if (!Object.hasOwn(TOKEN_BY_NAME, t)) return null;
      names.push(t);
    } else {
      return null;
    }
  }
  return names.length >= 2 ? names : null;
}

function parseAST(tokens){
  const names = normalizeTokens(tokens);
  if (!names) return { error:'유효하지 않은 AST 토큰 열입니다.' };
  const sig = SIG_BY_NAME[names[0]];
  if (!sig) return { error:'첫 토큰은 함수 시그니처여야 합니다.' };
  let cursor = 1;
  function readExpr(expectedType, env, depth){
    if (depth > 32) throw new Error('AST 최대 깊이를 초과했습니다.');
    if (cursor >= names.length) throw new Error('AST 토큰이 조기 종료되었습니다.');
    const tok = OP_BY_NAME[names[cursor++]];
    if (!tok) throw new Error('연산자 위치에 시그니처 토큰이 올 수 없습니다.');
    if (tok.kind === 'arg') {
      if (tok.argIndex >= sig.params.length) throw new Error('함수 인자 개수를 초과한 참조입니다.');
      const actual = sig.params[tok.argIndex];
      if (actual !== expectedType) throw new Error('인자 타입 불일치: ' + actual + ' !== ' + expectedType);
      return { op:tok.name, type:actual, children:[], nullable:false };
    }
    if (tok.kind === 'var') {
      if (tok.varIndex >= env.length) throw new Error('바인딩되지 않은 지역 변수 참조입니다: ' + tok.name);
      const actual = env[tok.varIndex];
      if (actual !== expectedType) throw new Error('지역 변수 타입 불일치: ' + actual + ' !== ' + expectedType);
      return { op:tok.name, type:actual, children:[], nullable:false };
    }
    if (tok.ret !== expectedType) throw new Error('반환 타입 불일치: ' + tok.ret + ' !== ' + expectedType);
    const children = [];
    for (let i = 0; i < tok.args.length; i++) {
      children.push(readExpr(tok.args[i], childEnvForSlot(tok, env, i), depth + 1));
    }
    const nullable = tok.ret === 'int' && (Boolean(tok.nullable) || children.some(c => c.nullable));
    return { op:tok.name, type:tok.ret, children, nullable };
  }
  try {
    const rootNode = readExpr(sig.ret, [], 0);
    if (cursor !== names.length) return { error:'남은 잉여 AST 토큰이 있습니다.' };
    return { sig, root:rootNode, tokens:names, tokenIds:names.map(n => TOKEN_BY_NAME[n].id) };
  } catch (e) {
    return { error:e.message };
  }
}

/* Grammar-constrained next-token mask for causal decoding (pos = number of already emitted tokens, 0..maxCtx-1) */
function initDecodeState(){
  return { pos:0, sig:null, stack:[], done:false };
}

function frameInfo(entry){
  return typeof entry === 'string' ? { type:entry, env:[] } : entry;
}

function advanceDecodeState(state, tokenId){
  if (state.done) return state;
  if (tokenId === EOS_ID) {
    if (state.pos === 0 || state.stack.length !== 0) throw new Error('아직 AST가 완성되지 않았습니다.');
    return { pos:state.pos + 1, sig:state.sig, stack:[], done:true };
  }
  const tok = TOKENS[tokenId];
  if (!tok) throw new Error('알 수 없는 토큰 ID');
  if (state.pos === 0) {
    if (!tok.isSig) throw new Error('0번 위치에는 시그니처만 허용됩니다.');
    return { pos:1, sig:tok, stack:[{ type:tok.ret, env:[] }], done:false };
  }
  if (tok.isSig || state.stack.length === 0) throw new Error('잘못된 토큰 전이');
  const top = frameInfo(state.stack[state.stack.length - 1]);
  const expected = top.type;
  const curEnv = top.env;
  const nextStack = state.stack.slice(0, -1);
  if (tok.kind === 'arg') {
    if (tok.argIndex >= state.sig.params.length || state.sig.params[tok.argIndex] !== expected) {
      throw new Error('인자 타입 위반');
    }
  } else if (tok.kind === 'var') {
    if (tok.varIndex >= curEnv.length || curEnv[tok.varIndex] !== expected) {
      throw new Error('지역 변수 스코프/타입 위반');
    }
  } else {
    if (tok.ret !== expected) throw new Error('연산자 반환 타입 위반');
    for (let i = tok.args.length - 1; i >= 0; i--) {
      nextStack.push({ type:tok.args[i], env:childEnvForSlot(tok, curEnv, i) });
    }
  }
  return { pos:state.pos + 1, sig:state.sig, stack:nextStack, done:false };
}

function validNextTokenIds(state, maxCtx){
  const limit = maxCtx || 26;
  if (state.done) return [];
  if (state.pos === 0) {
    return SIGNATURES.map((_, i) => i);
  }
  if (state.stack.length === 0) {
    return [EOS_ID];
  }
  const top = frameInfo(state.stack[state.stack.length - 1]);
  const expected = top.type;
  const curEnv = top.env;
  const basePending = state.stack.length - 1;
  // After emitting 1 token at state.pos, remaining slots for (nextStack + EOS) is (limit - (state.pos + 1)).
  // We need basePending + tok.args.length + 1 <= limit - state.pos - 1
  const maxNewChildren = (limit - state.pos - 2) - basePending;
  if (maxNewChildren < 0) return [];
  const valid = [];
  for (let id = SIGNATURES.length; id < TOKENS.length; id++) {
    const tok = TOKENS[id];
    if (tok.args.length > maxNewChildren) continue;
    if (tok.kind === 'arg') {
      if (tok.argIndex < state.sig.params.length && state.sig.params[tok.argIndex] === expected) {
        valid.push(id);
      }
    } else if (tok.kind === 'var') {
      if (tok.varIndex < curEnv.length && curEnv[tok.varIndex] === expected) {
        valid.push(id);
      }
    } else if (tok.ret === expected) {
      valid.push(id);
    }
  }
  return valid;
}

function validateValueByType(v, type){
  if (type === 'int') return typeof v === 'number' && Number.isSafeInteger(v) && Math.abs(v) <= MAX_INT_IN;
  if (type === 'bool') return typeof v === 'boolean';
  if (type === 'str') return typeof v === 'string' && v.length <= MAX_STR_LEN;
  if (type === 'arr') return Array.isArray(v) && v.length <= MAX_ARR_LEN && v.every(x => typeof x === 'number' && Number.isSafeInteger(x) && Math.abs(x) <= MAX_INT_IN);
  if (type === 'sarr') return Array.isArray(v) && v.length <= MAX_ARR_LEN && v.every(x => typeof x === 'string' && x.length <= 200);
  return false;
}

function validateArgsForSig(sig, args){
  if (!Array.isArray(args) || args.length !== sig.params.length) return false;
  for (let i = 0; i < sig.params.length; i++) {
    if (!validateValueByType(args[i], sig.params[i])) return false;
  }
  return true;
}

function applyFn1(fnName, x){
  switch (fnName) {
    case 'FN_SQ': return safeInt(x * x);
    case 'FN_CUBE': return safeInt(x * x * x);
    case 'FN_DBL': return safeInt(x * 2);
    case 'FN_TRIPLE': return safeInt(x * 3);
    case 'FN_INC': return safeInt(x + 1);
    case 'FN_DEC': return safeInt(x - 1);
    case 'FN_ABS': return safeInt(Math.abs(x));
    case 'FN_NEG': return safeInt(-x);
    default: throw new Error('알 수 없는 변환 함수: ' + fnName);
  }
}

function applyPred1(predName, x){
  switch (predName) {
    case 'PRED_EVEN': return x % 2 === 0;
    case 'PRED_ODD': return x % 2 !== 0;
    case 'PRED_POS': return x > 0;
    case 'PRED_NEG': return x < 0;
    case 'PRED_NONZERO': return x !== 0;
    case 'PRED_PRIME': return isPrimeInt(x);
    default: throw new Error('알 수 없는 조건 함수: ' + predName);
  }
}

function checkWorkArr(a){
  if (a.length > MAX_WORK_ARR) throw new RangeError('중간 배열 길이가 제한을 초과했습니다.');
  return a;
}
function checkWorkStr(s){
  if (s.length > MAX_WORK_STR) throw new RangeError('중간 문자열 길이가 제한을 초과했습니다.');
  return s;
}

function evalAST(parsed, args, initialEnvVals){
  const sig = parsed.sig;
  if (!validateArgsForSig(sig, args)) {
    throw new TypeError('입력 인자가 시그니처 ' + sig.desc + ' 범위(정수 ±100000, 배열 200개, 문자열 500자)에 맞지 않습니다.');
  }
  let steps = 0;
  function tick(cost){
    steps += cost || 1;
    if (steps > MAX_STEPS) throw new RangeError('실행 단계 예산을 초과했습니다.');
  }
  function walk(node, envVals){
    tick(1);
    const op = node.op;
    if (op === 'ARG0') return Array.isArray(args[0]) ? args[0].slice() : normZero(args[0]);
    if (op === 'ARG1') return Array.isArray(args[1]) ? args[1].slice() : normZero(args[1]);
    if (op === 'VAR0') return Array.isArray(envVals[0]) ? envVals[0].slice() : normZero(envVals[0]);
    if (op === 'VAR1') return Array.isArray(envVals[1]) ? envVals[1].slice() : normZero(envVals[1]);
    const meta = OP_BY_NAME[op];
    if (meta.kind === 'const') return Array.isArray(meta.val) ? meta.val.slice() : meta.val;
    if (meta.kind === 'fn1' || meta.kind === 'pred1') return op;

    if (op === 'IF_INT' || op === 'IF_ARR' || op === 'IF_STR') {
      const cond = walk(node.children[0], envVals);
      if (cond === null) return op === 'IF_INT' ? null : (op === 'IF_ARR' ? [] : '');
      return cond ? walk(node.children[1], envVals) : walk(node.children[2], envVals);
    }
    if (op === 'LET_INT') {
      const bVal = walk(node.children[0], envVals);
      if (bVal === null) return null;
      return walk(node.children[1], [safeInt(bVal), ...(envVals.length ? [envVals[0]] : [])]);
    }
    if (op === 'LET_INT_ARR') {
      const bArr = walk(node.children[0], envVals);
      return walk(node.children[1], [bArr.slice(), ...(envVals.length ? [envVals[0]] : [])]);
    }
    if (op === 'FOLD_ARR') {
      const arrVal = walk(node.children[0], envVals);
      let acc = walk(node.children[1], envVals);
      if (acc === null) return null;
      acc = safeInt(acc);
      for (let i = 0; i < arrVal.length; i++) {
        tick(1);
        acc = walk(node.children[2], [acc, normZero(arrVal[i])]);
        if (acc === null) return null;
        acc = safeInt(acc);
      }
      return safeInt(acc);
    }
    if (op === 'LOOP_RANGE') {
      const nVal = walk(node.children[0], envVals);
      let acc = walk(node.children[1], envVals);
      if (nVal === null || acc === null || nVal > MAX_WORK_ARR) return null;
      acc = safeInt(acc);
      for (let i = 1; i <= nVal; i++) {
        tick(1);
        acc = walk(node.children[2], [acc, i]);
        if (acc === null) return null;
        acc = safeInt(acc);
      }
      return safeInt(acc);
    }
    if (op === 'SCAN_ARR') {
      const arrVal = walk(node.children[0], envVals);
      let acc = walk(node.children[1], envVals);
      if (acc === null) return [];
      acc = safeInt(acc);
      const out = [];
      for (let i = 0; i < arrVal.length; i++) {
        tick(1);
        acc = walk(node.children[2], [acc, normZero(arrVal[i])]);
        if (acc === null) return [];
        acc = safeInt(acc);
        out.push(acc);
      }
      return checkWorkArr(out);
    }
    if (op === 'AND') {
      const a = walk(node.children[0], envVals);
      if (a === false) return false;
      const b = walk(node.children[1], envVals);
      if (a === null || b === null) return false;
      return Boolean(a && b);
    }
    if (op === 'OR') {
      const a = walk(node.children[0], envVals);
      if (a === true) return true;
      const b = walk(node.children[1], envVals);
      if (a === null || b === null) return false;
      return Boolean(a || b);
    }

    const vals = node.children.map(c => walk(c, envVals));
    // Null propagation: null from empty-array reductions safely yields null for int, false for bool, [] for arr
    if (vals.some(v => v === null)) {
      if (meta.ret === 'int') return null;
      if (meta.ret === 'bool') return false;
      if (meta.ret === 'arr' || meta.ret === 'sarr') return [];
      return '';
    }

    switch (op) {
      case 'NEG': return safeInt(-vals[0]);
      case 'ABS': return safeInt(Math.abs(vals[0]));
      case 'SQ': return safeInt(vals[0] * vals[0]);
      case 'CUBE': return safeInt(vals[0] * vals[0] * vals[0]);
      case 'DBL': return safeInt(vals[0] * 2);
      case 'INC': return safeInt(vals[0] + 1);
      case 'DEC': return safeInt(vals[0] - 1);
      case 'FACTORIAL': {
        const n = vals[0];
        if (n < 0 || n > 15) return null;
        let res = 1;
        for (let i = 2; i <= n; i++) res *= i;
        return safeInt(res);
      }
      case 'FIB': {
        const n = vals[0];
        if (n < 0 || n > 45) return null;
        let a = 0, b = 1;
        for (let i = 0; i < n; i++) { const t = a + b; a = b; b = t; }
        return safeInt(a);
      }
      case 'DIGIT_SUM': {
        let x = Math.abs(vals[0]), s = 0;
        while (x > 0) { s += x % 10; x = Math.trunc(x / 10); }
        return safeInt(s);
      }
      case 'INT_SQRT': return vals[0] < 0 ? null : safeInt(Math.floor(Math.sqrt(vals[0])));
      case 'SUM_1_TO_N': {
        const n = vals[0];
        return n <= 0 ? 0 : safeInt((n * (n + 1)) / 2);
      }
      case 'PRIME_COUNT': {
        const n = vals[0];
        if (n < 2) return 0;
        if (n > 2000) throw new RangeError('소수 개수 계산 상한(2000)을 초과했습니다.');
        tick(Math.min(400, n));
        let cnt = 0;
        for (let i = 2; i <= n; i++) if (isPrimeInt(i)) cnt++;
        return cnt;
      }
      case 'ADD': return safeInt(vals[0] + vals[1]);
      case 'SUB': return safeInt(vals[0] - vals[1]);
      case 'MUL': return safeInt(vals[0] * vals[1]);
      case 'DIV_FLOOR': return vals[1] === 0 ? null : safeInt(Math.trunc(vals[0] / vals[1]));
      case 'MOD': return vals[1] === 0 ? null : safeInt(vals[0] % vals[1]);
      case 'MAX2': return safeInt(vals[0] >= vals[1] ? vals[0] : vals[1]);
      case 'MIN2': return safeInt(vals[0] <= vals[1] ? vals[0] : vals[1]);
      case 'ABS_DIFF': return safeInt(Math.abs(vals[0] - vals[1]));
      case 'GCD': return gcdInt(vals[0], vals[1]);
      case 'LCM': {
        if (vals[0] === 0 || vals[1] === 0) return 0;
        const g = gcdInt(vals[0], vals[1]);
        return safeInt(Math.abs(Math.trunc(vals[0] / g) * vals[1]));
      }
      case 'POW_INT': {
        const a = vals[0], b = vals[1];
        if (b < 0 || b > 15) return null;
        let res = 1;
        for (let i = 0; i < b; i++) res = safeInt(res * a);
        return res;
      }
      case 'RANGE_SUM': {
        const lo = Math.min(vals[0], vals[1]), hi = Math.max(vals[0], vals[1]);
        const count = hi - lo + 1;
        return safeInt((count * (lo + hi)) / 2);
      }
      case 'IS_EVEN': return vals[0] % 2 === 0;
      case 'IS_ODD': return vals[0] % 2 !== 0;
      case 'IS_POS': return vals[0] > 0;
      case 'IS_NEG': return vals[0] < 0;
      case 'IS_PRIME': return isPrimeInt(vals[0]);
      case 'IS_PAL_NUM': {
        if (vals[0] < 0) return false;
        const s = String(vals[0]);
        return s === s.split('').reverse().join('');
      }
      case 'EQ_INT': return vals[0] === vals[1];
      case 'LT_INT': return vals[0] < vals[1];
      case 'LTE_INT': return vals[0] <= vals[1];
      case 'GT_INT': return vals[0] > vals[1];
      case 'GTE_INT': return vals[0] >= vals[1];
      case 'DIVIDES': return vals[1] !== 0 && vals[0] % vals[1] === 0;
      case 'NOT': return !vals[0];

      case 'ARR_LEN': return vals[0].length;
      case 'ARR_SUM': {
        let s = 0;
        for (const x of vals[0]) s = safeInt(s + x);
        return s;
      }
      case 'ARR_PROD': {
        let p = 1;
        for (const x of vals[0]) p = safeInt(p * x);
        return p;
      }
      case 'ARR_MAX': return vals[0].length ? safeInt(Math.max(...vals[0])) : null;
      case 'ARR_MIN': return vals[0].length ? safeInt(Math.min(...vals[0])) : null;
      case 'ARR_SECOND_MAX': {
        const uniq = [...new Set(vals[0])].sort((a, b) => b - a);
        return uniq.length >= 2 ? safeInt(uniq[1]) : null;
      }
      case 'ARR_SPAN': return vals[0].length ? safeInt(Math.max(...vals[0]) - Math.min(...vals[0])) : 0;
      case 'ARR_MAX_SUBARRAY': {
        const a = vals[0];
        if (!a.length) return null;
        let cur = a[0], best = a[0];
        for (let i = 1; i < a.length; i++) {
          cur = Math.max(a[i], safeInt(cur + a[i]));
          if (cur > best) best = cur;
        }
        return safeInt(best);
      }
      case 'ARR_LIS_LEN': {
        const tails = [];
        for (const x of vals[0]) {
          let lo = 0, hi = tails.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (tails[mid] < x) lo = mid + 1; else hi = mid;
          }
          tails[lo] = x;
        }
        return tails.length;
      }
      case 'ARR_MODE': {
        const a = vals[0];
        if (!a.length) return null;
        const counts = new Map();
        for (const x of a) counts.set(x, (counts.get(x) || 0) + 1);
        let best = a[0];
        for (const x of a) if (counts.get(x) > counts.get(best)) best = x;
        return safeInt(best);
      }
      case 'ARR_REV': return vals[0].slice().reverse();
      case 'ARR_SORT_ASC': return vals[0].slice().sort((a, b) => a - b);
      case 'ARR_SORT_DESC': return vals[0].slice().sort((a, b) => b - a);
      case 'ARR_UNIQ': return [...new Set(vals[0])];
      case 'ARR_PREFIX_SUM': {
        let s = 0;
        return vals[0].map(x => (s = safeInt(s + x)));
      }
      case 'ARR_DIFFS': {
        const a = vals[0];
        const out = [];
        for (let i = 1; i < a.length; i++) out.push(safeInt(a[i] - a[i - 1]));
        return out;
      }
      case 'ARR_MAP': {
        tick(vals[1].length);
        return vals[1].map(x => applyFn1(vals[0], x));
      }
      case 'ARR_FILTER': {
        tick(vals[1].length);
        return vals[1].filter(x => applyPred1(vals[0], x));
      }
      case 'ARR_COUNT_IF': {
        tick(vals[1].length);
        let c = 0;
        for (const x of vals[1]) if (applyPred1(vals[0], x)) c++;
        return c;
      }
      case 'ARR_ANY': {
        tick(vals[1].length);
        return vals[1].some(x => applyPred1(vals[0], x));
      }
      case 'ARR_ALL': {
        tick(vals[1].length);
        return vals[1].every(x => applyPred1(vals[0], x));
      }
      case 'ARR_TAKE': return vals[1] <= 0 ? [] : vals[0].slice(0, vals[1]);
      case 'ARR_DROP': return vals[1] <= 0 ? vals[0].slice() : vals[0].slice(vals[1]);
      case 'ARR_ROTATE': {
        const a = vals[0];
        if (!a.length) return [];
        const k = ((vals[1] % a.length) + a.length) % a.length;
        return k === 0 ? a.slice() : a.slice(a.length - k).concat(a.slice(0, a.length - k));
      }
      case 'ARR_COUNT_VAL': {
        let c = 0;
        for (const x of vals[0]) if (x === vals[1]) c++;
        return c;
      }
      case 'ARR_INDEX_OF': return vals[0].indexOf(vals[1]);
      case 'ARR_CONTAINS': return vals[0].includes(vals[1]);
      case 'ARR_TWO_SUM': {
        const a = vals[0], target = vals[1], seen = new Set();
        for (const x of a) {
          if (seen.has(target - x)) return true;
          seen.add(x);
        }
        return false;
      }
      case 'ARR_BIN_SEARCH': {
        const a = vals[0], target = vals[1];
        for (let i = 1; i < a.length; i++) if (a[i] < a[i - 1]) return -1;
        let lo = 0, hi = a.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (a[mid] < target) lo = mid + 1; else hi = mid;
        }
        return lo < a.length && a[lo] === target ? lo : -1;
      }
      case 'PRIME_LIST': {
        const n = vals[0];
        if (n < 2) return [];
        if (n > 1000) throw new RangeError('소수 목록 생성 상한(1000)을 초과했습니다.');
        tick(n);
        const out = [];
        for (let i = 2; i <= n; i++) if (isPrimeInt(i)) out.push(i);
        return checkWorkArr(out);
      }
      case 'RANGE_ARR': {
        const n = vals[0];
        if (n <= 0) return [];
        if (n > MAX_WORK_ARR) throw new RangeError('범위 배열 상한을 초과했습니다.');
        const out = [];
        for (let i = 1; i <= n; i++) out.push(i);
        return out;
      }

      case 'STR_LEN': return vals[0].length;
      case 'STR_VOWEL_COUNT': {
        let c = 0;
        for (const ch of vals[0].toLowerCase()) {
          if (ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o' || ch === 'u') c++;
        }
        return c;
      }
      case 'STR_WORD_COUNT': {
        const t = vals[0].trim();
        return t ? t.split(/\s+/).length : 0;
      }
      case 'STR_DIGIT_COUNT': {
        let c = 0;
        for (const ch of vals[0]) if (ch >= '0' && ch <= '9') c++;
        return c;
      }
      case 'STR_LOWER': return checkWorkStr(vals[0].toLowerCase());
      case 'STR_UPPER': return checkWorkStr(vals[0].toUpperCase());
      case 'STR_TRIM': return vals[0].trim();
      case 'STR_REV': return Array.from(vals[0]).reverse().join('');
      case 'STR_COMPACT_SPACE': return vals[0].trim().replace(/\s+/g, ' ');
      case 'STR_REMOVE_SPACE': return vals[0].replace(/\s+/g, '');
      case 'STR_IS_PALINDROME': {
        const chars = Array.from(vals[0]);
        return chars.join('') === chars.slice().reverse().join('');
      }
      case 'STR_BRACKETS_VALID': {
        const st = [], pair = { ')':'(', ']':'[', '}':'{' };
        for (const ch of vals[0]) {
          if (ch === '(' || ch === '[' || ch === '{') st.push(ch);
          else if (ch === ')' || ch === ']' || ch === '}') {
            if (st.pop() !== pair[ch]) return false;
          }
        }
        return st.length === 0;
      }
      case 'STR_ANAGRAM': {
        const norm = s => Array.from(s.toLowerCase().replace(/\s+/g, '')).sort().join('');
        return norm(vals[0]) === norm(vals[1]);
      }
      case 'STR_CONTAINS': return vals[0].includes(vals[1]);
      case 'STR_STARTS_WITH': return vals[0].startsWith(vals[1]);
      case 'STR_ENDS_WITH': return vals[0].endsWith(vals[1]);
      case 'STR_EDIT_DIST': {
        const a = Array.from(vals[0]), b = Array.from(vals[1]);
        if (a.length > 150 || b.length > 150) throw new RangeError('편집거리 문자열 길이 제한(150) 초과');
        tick(Math.min(1500, (a.length + 1) * (b.length + 1)));
        let prev = Array.from({ length:b.length + 1 }, (_, i) => i);
        for (let i = 1; i <= a.length; i++) {
          const cur = [i];
          for (let j = 1; j <= b.length; j++) {
            cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          }
          prev = cur;
        }
        return prev[b.length];
      }
      case 'STR_COUNT_SUB': {
        const s = vals[0], sub = vals[1];
        if (!sub.length) return 0;
        let cnt = 0, pos = 0;
        while (true) {
          const idx = s.indexOf(sub, pos);
          if (idx === -1) break;
          cnt++;
          pos = idx + sub.length;
        }
        return cnt;
      }
      case 'STR_WORDS': {
        const t = vals[0].trim();
        return checkWorkArr(t ? t.split(/\s+/) : []);
      }
      case 'SARR_REV': return vals[0].slice().reverse();
      case 'SARR_UNIQ': return [...new Set(vals[0])];
      case 'SARR_JOIN_SPACE': return checkWorkStr(vals[0].join(' '));
      case 'SARR_JOIN_HYPHEN': return checkWorkStr(vals[0].join('-'));
      case 'SARR_LEN': return vals[0].length;
      case 'INT_POPCOUNT': {
        let n = vals[0];
        if (n < 0) return null;
        let c = 0;
        while (n > 0) { c += n % 2; n = Math.trunc(n / 2); }
        return c;
      }
      case 'INT_COLLATZ': {
        let n = vals[0];
        if (n <= 0 || n > 10000) return null;
        let st = 0;
        while (n !== 1) {
          tick(1);
          n = n % 2 === 0 ? n / 2 : 3 * n + 1;
          if (!Number.isSafeInteger(n)) return null;
          st++;
          if (st > 1000) return null;
        }
        return st;
      }
      case 'INT_REVERSE': {
        const sign = vals[0] < 0 ? -1 : 1;
        let x = Math.abs(vals[0]), rev = 0;
        while (x > 0) { rev = safeInt(rev * 10 + (x % 10)); x = Math.trunc(x / 10); }
        return safeInt(sign * rev);
      }
      case 'INT_NEXT_PRIME': {
        const start = Math.max(2, vals[0]);
        if (start > 10000) return null;
        for (let x = start; x <= 10200; x++) {
          tick(1);
          if (isPrimeInt(x)) return x;
        }
        return null;
      }
      case 'POW_MOD_10007': {
        const mod = 10007;
        let base = ((vals[0] % mod) + mod) % mod;
        let exp = vals[1];
        if (exp < 0) return null;
        let res = 1;
        while (exp > 0) {
          if (exp % 2 === 1) res = (res * base) % mod;
          base = (base * base) % mod;
          exp = Math.trunc(exp / 2);
        }
        return res;
      }
      case 'ARR_DOT': {
        const a = vals[0], b = vals[1], m = Math.min(a.length, b.length);
        let s = 0;
        for (let i = 0; i < m; i++) s = safeInt(s + safeInt(a[i] * b[i]));
        return s;
      }
      case 'ARR_HAMMING': {
        const a = vals[0], b = vals[1], m = Math.min(a.length, b.length);
        let d = Math.abs(a.length - b.length);
        for (let i = 0; i < m; i++) if (a[i] !== b[i]) d++;
        return d;
      }
      case 'ARR_ZIP_ADD': {
        const a = vals[0], b = vals[1], m = Math.min(a.length, b.length), out = [];
        for (let i = 0; i < m; i++) out.push(safeInt(a[i] + b[i]));
        return out;
      }
      case 'ARR_INTERSECT': {
        const setB = new Set(vals[1]), seen = new Set(), out = [];
        for (const x of vals[0]) if (setB.has(x) && !seen.has(x)) { seen.add(x); out.push(x); }
        return out;
      }
      case 'ARR_UNION': return checkWorkArr([...new Set(vals[0].concat(vals[1]))]);
      case 'ARR_DIFF_SET': {
        const setB = new Set(vals[1]), seen = new Set(), out = [];
        for (const x of vals[0]) if (!setB.has(x) && !seen.has(x)) { seen.add(x); out.push(x); }
        return out;
      }
      case 'ARR_MERGE_SORTED': return checkWorkArr(vals[0].concat(vals[1]).sort((a, b) => a - b));
      case 'ARR_EQUAL': return vals[0].length === vals[1].length && vals[0].every((x, i) => x === vals[1][i]);
      case 'ARR_IS_SUBSET': {
        const setB = new Set(vals[1]);
        return vals[0].every(x => setB.has(x));
      }
      case 'ARR_SLIDING_MAX': {
        const a = vals[0], k = vals[1];
        if (k <= 0 || k > a.length) return null;
        let win = 0;
        for (let i = 0; i < k; i++) win = safeInt(win + a[i]);
        let best = win;
        for (let i = k; i < a.length; i++) {
          win = safeInt(win + a[i] - a[i - k]);
          if (win > best) best = win;
        }
        return best;
      }
      case 'ARR_INVERSIONS': {
        const a = vals[0];
        tick(Math.min(1000, a.length * a.length));
        let inv = 0;
        for (let i = 0; i < a.length; i++) {
          for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) inv++;
        }
        return inv;
      }
      case 'ARR_RUN_MAX': {
        const a = vals[0];
        if (!a.length) return [];
        let cur = a[0];
        return a.map(x => { if (x > cur) cur = x; return normZero(cur); });
      }
      case 'ARR_ALT_SUM': {
        let s = 0;
        for (let i = 0; i < vals[0].length; i++) s = safeInt(s + (i % 2 === 0 ? vals[0][i] : -vals[0][i]));
        return s;
      }
      case 'ARR_EVEN_FIRST': return vals[0].filter(x => x % 2 === 0).concat(vals[0].filter(x => x % 2 !== 0));
      case 'STR_RLE': {
        const chs = Array.from(vals[0]);
        if (!chs.length) return '';
        let out = '', cur = chs[0], cnt = 1;
        for (let i = 1; i < chs.length; i++) {
          if (chs[i] === cur) cnt++;
          else { out += cur + cnt; cur = chs[i]; cnt = 1; }
        }
        return checkWorkStr(out + cur + cnt);
      }
      case 'STR_MAX_PAREN_DEPTH': {
        const st = [], pair = { ')':'(', ']':'[', '}':'{' };
        let best = 0;
        for (const ch of vals[0]) {
          if (ch === '(' || ch === '[' || ch === '{') {
            st.push(ch);
            if (st.length > best) best = st.length;
          } else if (ch === ')' || ch === ']' || ch === '}') {
            if (st.pop() !== pair[ch]) return -1;
          }
        }
        return st.length === 0 ? best : -1;
      }
      case 'STR_FIRST_UNIQ_IDX': {
        const chs = Array.from(vals[0]), freq = new Map();
        for (const c of chs) freq.set(c, (freq.get(c) || 0) + 1);
        for (let i = 0; i < chs.length; i++) if (freq.get(chs[i]) === 1) return i;
        return -1;
      }
      case 'STR_LCP': {
        const a = Array.from(vals[0]), b = Array.from(vals[1]), m = Math.min(a.length, b.length);
        let i = 0;
        while (i < m && a[i] === b[i]) i++;
        return a.slice(0, i).join('');
      }
      case 'STR_IS_SUBSEQ': {
        const a = Array.from(vals[0]), b = Array.from(vals[1]);
        let i = 0;
        for (let j = 0; j < b.length && i < a.length; j++) if (a[i] === b[j]) i++;
        return i === a.length;
      }
      case 'STR_CAESAR': {
        const shift = ((vals[1] % 26) + 26) % 26;
        let out = '';
        for (const ch of vals[0]) {
          const cp = ch.codePointAt(0);
          if (cp >= 97 && cp <= 122) out += String.fromCodePoint(97 + ((cp - 97 + shift) % 26));
          else if (cp >= 65 && cp <= 90) out += String.fromCodePoint(65 + ((cp - 65 + shift) % 26));
          else out += ch;
        }
        return checkWorkStr(out);
      }
      case 'STR_CONCAT': return checkWorkStr(vals[0] + vals[1]);
      default:
        throw new Error('지원하지 않는 AST 연산: ' + op);
    }
  }
  return walk(parsed.root, initialEnvVals || []);
}

function run(tokensOrParsed, args, initialEnvVals){
  const parsed = tokensOrParsed && tokensOrParsed.sig && tokensOrParsed.root ? tokensOrParsed : parseAST(tokensOrParsed);
  if (parsed.error) throw new Error(parsed.error);
  return evalAST(parsed, args, initialEnvVals);
}

/* Compile verified AST into clean, standalone ES2020 JavaScript function solution(...) */
function compileToJS(tokensOrParsed){
  const parsed = tokensOrParsed && tokensOrParsed.sig && tokensOrParsed.root ? tokensOrParsed : parseAST(tokensOrParsed);
  if (parsed.error) throw new Error(parsed.error);
  const sig = parsed.sig;
  const helpers = new Map();

  function needHelper(key, code){
    if (!helpers.has(key)) helpers.set(key, code);
  }
  function needZ(){
    needHelper('z', 'const _z = v => (v === 0 ? 0 : v);');
  }
  function needPrime(){
    needHelper('prime', 'const _isPrime = n => { if (n === null || n < 2) return false; if (n % 2 === 0) return n === 2; for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false; return true; };');
  }
  function needGcd(){
    needZ();
    needHelper('gcd', 'const _gcd = (a, b) => { let x = Math.abs(a), y = Math.abs(b); while (y !== 0) { const r = x % y; x = y; y = r; } return _z(x); };');
  }

  function fn1Arrow(name){
    needZ();
    switch (name) {
      case 'FN_SQ': return 'x => _z(x * x)';
      case 'FN_CUBE': return 'x => _z(x * x * x)';
      case 'FN_DBL': return 'x => _z(x * 2)';
      case 'FN_TRIPLE': return 'x => _z(x * 3)';
      case 'FN_INC': return 'x => _z(x + 1)';
      case 'FN_DEC': return 'x => _z(x - 1)';
      case 'FN_ABS': return 'x => _z(Math.abs(x))';
      case 'FN_NEG': return 'x => _z(-x)';
      default: throw new Error(name);
    }
  }

  function pred1Arrow(name){
    switch (name) {
      case 'PRED_EVEN': return 'x => x % 2 === 0';
      case 'PRED_ODD': return 'x => x % 2 !== 0';
      case 'PRED_POS': return 'x => x > 0';
      case 'PRED_NEG': return 'x => x < 0';
      case 'PRED_NONZERO': return 'x => x !== 0';
      case 'PRED_PRIME': needPrime(); return 'x => _isPrime(x)';
      default: throw new Error(name);
    }
  }

  let uid = 0;

  function emit(node, envNames){
    const env = envNames || [];
    const op = node.op;
    if (op === 'ARG0') {
      const p = sig.jsParams[0];
      return sig.params[0] === 'int' ? (needZ(), `_z(${p})`) : p;
    }
    if (op === 'ARG1') {
      const p = sig.jsParams[1];
      return sig.params[1] === 'int' ? (needZ(), `_z(${p})`) : p;
    }
    if (op === 'VAR0') return env[0];
    if (op === 'VAR1') return env[1];
    const meta = OP_BY_NAME[op];
    if (meta.kind === 'const') return JSON.stringify(meta.val);
    if (op === 'IF_INT' || op === 'IF_ARR' || op === 'IF_STR') {
      const fb = op === 'IF_INT' ? 'null' : (op === 'IF_ARR' ? '[]' : '""');
      const c = emit(node.children[0], env), t = emit(node.children[1], env), f = emit(node.children[2], env);
      return `((${c}) === null ? ${fb} : ((${c}) ? (${t}) : (${f})))`;
    }
    if (op === 'LET_INT') {
      needZ();
      const id = ++uid;
      const rawName = `_lr${id}`, vName = `_l${id}`;
      const valCode = emit(node.children[0], env);
      const bodyCode = emit(node.children[1], [vName, ...(env.length ? [env[0]] : [])]);
      return `((${rawName} => { if (${rawName} === null) return null; const ${vName} = _z(${rawName}); return ${bodyCode}; })(${valCode}))`;
    }
    if (op === 'LET_INT_ARR') {
      const id = ++uid;
      const vName = `_la${id}`;
      const valCode = emit(node.children[0], env);
      const bodyCode = emit(node.children[1], [vName, ...(env.length ? [env[0]] : [])]);
      return `((${vName} => (${bodyCode}))(${valCode}))`;
    }
    if (op === 'FOLD_ARR') {
      needZ();
      const id = ++uid;
      const aName = `_fa${id}`, initName = `_fi${id}`, accName = `_acc${id}`, itName = `_it${id}`, xName = `_x${id}`;
      const arrCode = emit(node.children[0], env);
      const initCode = emit(node.children[1], env);
      const stepCode = emit(node.children[2], [accName, xName]);
      return `(((${aName}, ${initName}) => { if (${initName} === null) return null; let ${accName} = _z(${initName}); for (const ${itName} of ${aName}) { const ${xName} = _z(${itName}); ${accName} = ${stepCode}; if (${accName} === null) return null; ${accName} = _z(${accName}); } return ${accName}; })(${arrCode}, ${initCode}))`;
    }
    if (op === 'LOOP_RANGE') {
      needZ();
      const id = ++uid;
      const nName = `_ln${id}`, initName = `_li${id}`, accName = `_acc${id}`, iName = `_i${id}`;
      const nCode = emit(node.children[0], env);
      const initCode = emit(node.children[1], env);
      const stepCode = emit(node.children[2], [accName, iName]);
      return `(((${nName}, ${initName}) => { if (${nName} === null || ${initName} === null || ${nName} > 500) return null; let ${accName} = _z(${initName}); for (let ${iName} = 1; ${iName} <= ${nName}; ${iName}++) { ${accName} = ${stepCode}; if (${accName} === null) return null; ${accName} = _z(${accName}); } return ${accName}; })(${nCode}, ${initCode}))`;
    }
    if (op === 'SCAN_ARR') {
      needZ();
      const id = ++uid;
      const aName = `_sa${id}`, initName = `_si${id}`, accName = `_acc${id}`, itName = `_it${id}`, xName = `_x${id}`, outName = `_so${id}`;
      const arrCode = emit(node.children[0], env);
      const initCode = emit(node.children[1], env);
      const stepCode = emit(node.children[2], [accName, xName]);
      return `(((${aName}, ${initName}) => { if (${initName} === null) return []; let ${accName} = _z(${initName}); const ${outName} = []; for (const ${itName} of ${aName}) { const ${xName} = _z(${itName}); ${accName} = ${stepCode}; if (${accName} === null) return []; ${accName} = _z(${accName}); ${outName}.push(${accName}); } return ${outName}; })(${arrCode}, ${initCode}))`;
    }
    if (op === 'AND') {
      const a = emit(node.children[0], env), b = emit(node.children[1], env);
      return `Boolean((${a}) && (${b}))`;
    }
    if (op === 'OR') {
      const a = emit(node.children[0], env), b = emit(node.children[1], env);
      return `Boolean((${a}) || (${b}))`;
    }

    const childHasNull = node.children.some(c => c.nullable);
    const cExprs = node.children.map(c => (c.type === 'fn1' || c.type === 'pred1') ? c.op : emit(c, env));

    function buildCore(vars){
      switch (op) {
        case 'NEG': needZ(); return `_z(-(${vars[0]}))`;
        case 'ABS': needZ(); return `_z(Math.abs(${vars[0]}))`;
        case 'SQ': needZ(); return `_z((${vars[0]}) * (${vars[0]}))`;
        case 'CUBE': needZ(); return `_z((${vars[0]}) * (${vars[0]}) * (${vars[0]}))`;
        case 'DBL': needZ(); return `_z((${vars[0]}) * 2)`;
        case 'INC': needZ(); return `_z((${vars[0]}) + 1)`;
        case 'DEC': needZ(); return `_z((${vars[0]}) - 1)`;
        case 'FACTORIAL': return `((n => { if (n < 0 || n > 15) return null; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; })(${vars[0]}))`;
        case 'FIB': return `((n => { if (n < 0 || n > 45) return null; let a = 0, b = 1; for (let i = 0; i < n; i++) [a, b] = [b, a + b]; return a; })(${vars[0]}))`;
        case 'DIGIT_SUM': return `((n => { let x = Math.abs(n), s = 0; while (x > 0) { s += x % 10; x = Math.trunc(x / 10); } return s; })(${vars[0]}))`;
        case 'INT_SQRT': return `((${vars[0]}) < 0 ? null : Math.floor(Math.sqrt(${vars[0]})))`;
        case 'SUM_1_TO_N': return `((n => n <= 0 ? 0 : (n * (n + 1)) / 2)(${vars[0]}))`;
        case 'PRIME_COUNT': needPrime(); return `((n => { let c = 0; for (let i = 2; i <= n; i++) if (_isPrime(i)) c++; return c; })(${vars[0]}))`;
        case 'ADD': needZ(); return `_z((${vars[0]}) + (${vars[1]}))`;
        case 'SUB': needZ(); return `_z((${vars[0]}) - (${vars[1]}))`;
        case 'MUL': needZ(); return `_z((${vars[0]}) * (${vars[1]}))`;
        case 'DIV_FLOOR': needZ(); return `((${vars[1]}) === 0 ? null : _z(Math.trunc((${vars[0]}) / (${vars[1]}))))`;
        case 'MOD': needZ(); return `((${vars[1]}) === 0 ? null : _z((${vars[0]}) % (${vars[1]})))`;
        case 'MAX2': needZ(); return `_z(Math.max(${vars[0]}, ${vars[1]}))`;
        case 'MIN2': needZ(); return `_z(Math.min(${vars[0]}, ${vars[1]}))`;
        case 'ABS_DIFF': needZ(); return `_z(Math.abs((${vars[0]}) - (${vars[1]})))`;
        case 'GCD': needGcd(); return `_gcd(${vars[0]}, ${vars[1]})`;
        case 'LCM': needGcd(); needZ(); return `((x, y) => x === 0 || y === 0 ? 0 : _z(Math.abs(Math.trunc(x / _gcd(x, y)) * y)))(${vars[0]}, ${vars[1]})`;
        case 'POW_INT': needZ(); return `(((a, b) => { if (b < 0 || b > 15) return null; let r = 1; for (let i = 0; i < b; i++) r = _z(r * a); return r; })(${vars[0]}, ${vars[1]}))`;
        case 'RANGE_SUM': needZ(); return `(((a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); return _z(((hi - lo + 1) * (lo + hi)) / 2); })(${vars[0]}, ${vars[1]}))`;
        case 'IS_EVEN': return `((${vars[0]}) % 2 === 0)`;
        case 'IS_ODD': return `((${vars[0]}) % 2 !== 0)`;
        case 'IS_POS': return `((${vars[0]}) > 0)`;
        case 'IS_NEG': return `((${vars[0]}) < 0)`;
        case 'IS_PRIME': needPrime(); return `_isPrime(${vars[0]})`;
        case 'IS_PAL_NUM': return `((n => n >= 0 && String(n) === String(n).split('').reverse().join(''))(${vars[0]}))`;
        case 'EQ_INT': return `((${vars[0]}) === (${vars[1]}))`;
        case 'LT_INT': return `((${vars[0]}) < (${vars[1]}))`;
        case 'LTE_INT': return `((${vars[0]}) <= (${vars[1]}))`;
        case 'GT_INT': return `((${vars[0]}) > (${vars[1]}))`;
        case 'GTE_INT': return `((${vars[0]}) >= (${vars[1]}))`;
        case 'DIVIDES': return `((${vars[1]}) !== 0 && (${vars[0]}) % (${vars[1]}) === 0)`;
        case 'NOT': return `!(${vars[0]})`;

        case 'ARR_LEN': return `(${vars[0]}).length`;
        case 'ARR_SUM': needZ(); return `(${vars[0]}).reduce((acc, x) => _z(acc + x), 0)`;
        case 'ARR_PROD': needZ(); return `(${vars[0]}).reduce((acc, x) => _z(acc * x), 1)`;
        case 'ARR_MAX': needZ(); return `((a => a.length ? _z(Math.max(...a)) : null)(${vars[0]}))`;
        case 'ARR_MIN': needZ(); return `((a => a.length ? _z(Math.min(...a)) : null)(${vars[0]}))`;
        case 'ARR_SECOND_MAX': needZ(); return `((a => { const u = [...new Set(a)].sort((x, y) => y - x); return u.length >= 2 ? _z(u[1]) : null; })(${vars[0]}))`;
        case 'ARR_SPAN': needZ(); return `((a => a.length ? _z(Math.max(...a) - Math.min(...a)) : 0)(${vars[0]}))`;
        case 'ARR_MAX_SUBARRAY': needZ(); return `((a => { if (!a.length) return null; let cur = a[0], best = a[0]; for (let i = 1; i < a.length; i++) { cur = Math.max(a[i], cur + a[i]); if (cur > best) best = cur; } return _z(best); })(${vars[0]}))`;
        case 'ARR_LIS_LEN': return `((a => { const t = []; for (const x of a) { let l = 0, h = t.length; while (l < h) { const m = (l + h) >> 1; if (t[m] < x) l = m + 1; else h = m; } t[l] = x; } return t.length; })(${vars[0]}))`;
        case 'ARR_MODE': needZ(); return `((a => { if (!a.length) return null; const m = new Map(); for (const x of a) m.set(x, (m.get(x) || 0) + 1); let b = a[0]; for (const x of a) if (m.get(x) > m.get(b)) b = x; return _z(b); })(${vars[0]}))`;
        case 'ARR_REV': return `[...(${vars[0]})].reverse()`;
        case 'ARR_SORT_ASC': return `[...(${vars[0]})].sort((x, y) => x - y)`;
        case 'ARR_SORT_DESC': return `[...(${vars[0]})].sort((x, y) => y - x)`;
        case 'ARR_UNIQ': return `[...new Set(${vars[0]})]`;
        case 'ARR_PREFIX_SUM': needZ(); return `((a => { let s = 0; return a.map(x => (s = _z(s + x))); })(${vars[0]}))`;
        case 'ARR_DIFFS': needZ(); return `((a => a.slice(1).map((x, i) => _z(x - a[i])))(${vars[0]}))`;
        case 'ARR_MAP': return `(${vars[1]}).map(${fn1Arrow(vars[0])})`;
        case 'ARR_FILTER': return `(${vars[1]}).filter(${pred1Arrow(vars[0])})`;
        case 'ARR_COUNT_IF': return `(${vars[1]}).filter(${pred1Arrow(vars[0])}).length`;
        case 'ARR_ANY': return `(${vars[1]}).some(${pred1Arrow(vars[0])})`;
        case 'ARR_ALL': return `(${vars[1]}).every(${pred1Arrow(vars[0])})`;
        case 'ARR_TAKE': return `((a, k) => k <= 0 ? [] : a.slice(0, k))(${vars[0]}, ${vars[1]})`;
        case 'ARR_DROP': return `((a, k) => k <= 0 ? a.slice() : a.slice(k))(${vars[0]}, ${vars[1]})`;
        case 'ARR_ROTATE': return `((a, k) => { if (!a.length) return []; const r = ((k % a.length) + a.length) % a.length; return r === 0 ? a.slice() : a.slice(a.length - r).concat(a.slice(0, a.length - r)); })(${vars[0]}, ${vars[1]})`;
        case 'ARR_COUNT_VAL': return `((a, v) => a.filter(x => x === v).length)(${vars[0]}, ${vars[1]})`;
        case 'ARR_INDEX_OF': return `(${vars[0]}).indexOf(${vars[1]})`;
        case 'ARR_CONTAINS': return `(${vars[0]}).includes(${vars[1]})`;
        case 'ARR_TWO_SUM': return `(((a, t) => { const s = new Set(); for (const x of a) { if (s.has(t - x)) return true; s.add(x); } return false; })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_BIN_SEARCH': return `(((a, t) => { for (let i = 1; i < a.length; i++) if (a[i] < a[i - 1]) return -1; let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] < t) l = m + 1; else h = m; } return l < a.length && a[l] === t ? l : -1; })(${vars[0]}, ${vars[1]}))`;
        case 'PRIME_LIST': needPrime(); return `((n => { const o = []; for (let i = 2; i <= n; i++) if (_isPrime(i)) o.push(i); return o; })(${vars[0]}))`;
        case 'RANGE_ARR': return `((n => n <= 0 ? [] : Array.from({ length: n }, (_, i) => i + 1))(${vars[0]}))`;

        case 'STR_LEN': return `(${vars[0]}).length`;
        case 'STR_VOWEL_COUNT': return `(Array.from((${vars[0]}).toLowerCase()).filter(c => 'aeiou'.includes(c)).length)`;
        case 'STR_WORD_COUNT': return `((s => { const t = s.trim(); return t ? t.split(/\\s+/).length : 0; })(${vars[0]}))`;
        case 'STR_DIGIT_COUNT': return `(Array.from(${vars[0]}).filter(c => c >= '0' && c <= '9').length)`;
        case 'STR_LOWER': return `(${vars[0]}).toLowerCase()`;
        case 'STR_UPPER': return `(${vars[0]}).toUpperCase()`;
        case 'STR_TRIM': return `(${vars[0]}).trim()`;
        case 'STR_REV': return `Array.from(${vars[0]}).reverse().join('')`;
        case 'STR_COMPACT_SPACE': return `(${vars[0]}).trim().replace(/\\s+/g, ' ')`;
        case 'STR_REMOVE_SPACE': return `(${vars[0]}).replace(/\\s+/g, '')`;
        case 'STR_IS_PALINDROME': return `((s => { const c = Array.from(s); return c.join('') === c.slice().reverse().join(''); })(${vars[0]}))`;
        case 'STR_BRACKETS_VALID': return `((s => { const st = [], p = { ')':'(', ']':'[', '}':'{' }; for (const c of s) { if ('([{'.includes(c)) st.push(c); else if (')]}'.includes(c) && st.pop() !== p[c]) return false; } return st.length === 0; })(${vars[0]}))`;
        case 'STR_ANAGRAM': return `(((x, y) => { const f = s => Array.from(s.toLowerCase().replace(/\\s+/g, '')).sort().join(''); return f(x) === f(y); })(${vars[0]}, ${vars[1]}))`;
        case 'STR_CONTAINS': return `(${vars[0]}).includes(${vars[1]})`;
        case 'STR_STARTS_WITH': return `(${vars[0]}).startsWith(${vars[1]})`;
        case 'STR_ENDS_WITH': return `(${vars[0]}).endsWith(${vars[1]})`;
        case 'STR_EDIT_DIST': return `(((x, y) => { const a = Array.from(x), b = Array.from(y); let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(c[j - 1] + 1, p[j] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; })(${vars[0]}, ${vars[1]}))`;
        case 'STR_COUNT_SUB': return `(((s, sub) => { if (!sub.length) return 0; let c = 0, i = 0; while ((i = s.indexOf(sub, i)) !== -1) { c++; i += sub.length; } return c; })(${vars[0]}, ${vars[1]}))`;
        case 'STR_WORDS': return `((s => { const t = s.trim(); return t ? t.split(/\\s+/) : []; })(${vars[0]}))`;
        case 'SARR_REV': return `[...(${vars[0]})].reverse()`;
        case 'SARR_UNIQ': return `[...new Set(${vars[0]})]`;
        case 'SARR_JOIN_SPACE': return `(${vars[0]}).join(' ')`;
        case 'SARR_JOIN_HYPHEN': return `(${vars[0]}).join('-')`;
        case 'SARR_LEN': return `(${vars[0]}).length`;
        case 'INT_POPCOUNT': return `((n => { if (n < 0) return null; let c = 0; while (n > 0) { c += n % 2; n = Math.trunc(n / 2); } return c; })(${vars[0]}))`;
        case 'INT_COLLATZ': return `((n => { if (n <= 0 || n > 10000) return null; let s = 0; while (n !== 1) { n = n % 2 === 0 ? n / 2 : 3 * n + 1; if (!Number.isSafeInteger(n) || ++s > 1000) return null; } return s; })(${vars[0]}))`;
        case 'INT_REVERSE': needZ(); return `((n => { const sg = n < 0 ? -1 : 1; let x = Math.abs(n), r = 0; while (x > 0) { r = r * 10 + (x % 10); x = Math.trunc(x / 10); } return _z(sg * r); })(${vars[0]}))`;
        case 'INT_NEXT_PRIME': needPrime(); return `((n => { const st = Math.max(2, n); if (st > 10000) return null; for (let x = st; x <= 10200; x++) if (_isPrime(x)) return x; return null; })(${vars[0]}))`;
        case 'POW_MOD_10007': return `(((a, b) => { if (b < 0) return null; const m = 10007; let x = ((a % m) + m) % m, e = b, r = 1; while (e > 0) { if (e % 2 === 1) r = (r * x) % m; x = (x * x) % m; e = Math.trunc(e / 2); } return r; })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_DOT': needZ(); return `(((a, b) => { const m = Math.min(a.length, b.length); let s = 0; for (let i = 0; i < m; i++) s = _z(s + a[i] * b[i]); return s; })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_HAMMING': return `(((a, b) => { const m = Math.min(a.length, b.length); let d = Math.abs(a.length - b.length); for (let i = 0; i < m; i++) if (a[i] !== b[i]) d++; return d; })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_ZIP_ADD': needZ(); return `(((a, b) => { const m = Math.min(a.length, b.length), o = []; for (let i = 0; i < m; i++) o.push(_z(a[i] + b[i])); return o; })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_INTERSECT': return `(((a, b) => { const sb = new Set(b), sn = new Set(), o = []; for (const x of a) if (sb.has(x) && !sn.has(x)) { sn.add(x); o.push(x); } return o; })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_UNION': return `[...new Set((${vars[0]}).concat(${vars[1]}))]`;
        case 'ARR_DIFF_SET': return `(((a, b) => { const sb = new Set(b), sn = new Set(), o = []; for (const x of a) if (!sb.has(x) && !sn.has(x)) { sn.add(x); o.push(x); } return o; })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_MERGE_SORTED': return `(${vars[0]}).concat(${vars[1]}).sort((x, y) => x - y)`;
        case 'ARR_EQUAL': return `(((a, b) => a.length === b.length && a.every((x, i) => x === b[i]))(${vars[0]}, ${vars[1]}))`;
        case 'ARR_IS_SUBSET': return `(((a, b) => { const sb = new Set(b); return a.every(x => sb.has(x)); })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_SLIDING_MAX': needZ(); return `(((a, k) => { if (k <= 0 || k > a.length) return null; let w = 0; for (let i = 0; i < k; i++) w += a[i]; let b = w; for (let i = k; i < a.length; i++) { w += a[i] - a[i - k]; if (w > b) b = w; } return _z(b); })(${vars[0]}, ${vars[1]}))`;
        case 'ARR_INVERSIONS': return `((a => { let c = 0; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) c++; return c; })(${vars[0]}))`;
        case 'ARR_RUN_MAX': needZ(); return `((a => { if (!a.length) return []; let m = a[0]; return a.map(x => { if (x > m) m = x; return _z(m); }); })(${vars[0]}))`;
        case 'ARR_ALT_SUM': needZ(); return `((a => { let s = 0; for (let i = 0; i < a.length; i++) s = _z(s + (i % 2 === 0 ? a[i] : -a[i])); return s; })(${vars[0]}))`;
        case 'ARR_EVEN_FIRST': return `((a => a.filter(x => x % 2 === 0).concat(a.filter(x => x % 2 !== 0)))(${vars[0]}))`;
        case 'STR_RLE': return `((s => { const c = Array.from(s); if (!c.length) return ''; let o = '', cur = c[0], n = 1; for (let i = 1; i < c.length; i++) { if (c[i] === cur) n++; else { o += cur + n; cur = c[i]; n = 1; } } return o + cur + n; })(${vars[0]}))`;
        case 'STR_MAX_PAREN_DEPTH': return `((s => { const st = [], p = { ')':'(', ']':'[', '}':'{' }; let b = 0; for (const c of s) { if ('([{'.includes(c)) { st.push(c); if (st.length > b) b = st.length; } else if (')]}'.includes(c) && st.pop() !== p[c]) return -1; } return st.length === 0 ? b : -1; })(${vars[0]}))`;
        case 'STR_FIRST_UNIQ_IDX': return `((s => { const c = Array.from(s), m = new Map(); for (const x of c) m.set(x, (m.get(x) || 0) + 1); for (let i = 0; i < c.length; i++) if (m.get(c[i]) === 1) return i; return -1; })(${vars[0]}))`;
        case 'STR_LCP': return `(((x, y) => { const a = Array.from(x), b = Array.from(y), m = Math.min(a.length, b.length); let i = 0; while (i < m && a[i] === b[i]) i++; return a.slice(0, i).join(''); })(${vars[0]}, ${vars[1]}))`;
        case 'STR_IS_SUBSEQ': return `(((x, y) => { const a = Array.from(x), b = Array.from(y); let i = 0; for (let j = 0; j < b.length && i < a.length; j++) if (a[i] === b[j]) i++; return i === a.length; })(${vars[0]}, ${vars[1]}))`;
        case 'STR_CAESAR': return `(((s, k) => { const sh = ((k % 26) + 26) % 26; let o = ''; for (const c of s) { const p = c.codePointAt(0); if (p >= 97 && p <= 122) o += String.fromCodePoint(97 + ((p - 97 + sh) % 26)); else if (p >= 65 && p <= 90) o += String.fromCodePoint(65 + ((p - 65 + sh) % 26)); else o += c; } return o; })(${vars[0]}, ${vars[1]}))`;
        case 'STR_CONCAT': return `((${vars[0]}) + (${vars[1]}))`;
        default: throw new Error('컴파일 미지원 연산: ' + op);
      }
    }

    if (!childHasNull) return buildCore(cExprs);

    // Safe null guard when any child expression can evaluate to null
    const nullFallback = meta.ret === 'int' ? 'null' : (meta.ret === 'bool' ? 'false' : (meta.ret === 'str' ? '""' : '[]'));
    const paramNames = [];
    const argExprs = [];
    const mapped = cExprs.map((e, idx) => {
      if (node.children[idx].type === 'fn1' || node.children[idx].type === 'pred1') return e;
      const vName = `_v${++uid}`;
      paramNames.push(vName);
      argExprs.push(e);
      return vName;
    });
    const check = paramNames.map(v => `${v} === null`).join(' || ');
    return `(((${paramNames.join(', ')}) => (${check}) ? ${nullFallback} : ${buildCore(mapped)})(${argExprs.join(', ')}))`;
  }

  const bodyExpr = emit(parsed.root, []);
  const lines = [`function solution(${sig.jsParams.join(', ')}) {`];
  for (const h of helpers.values()) lines.push('  ' + h);
  lines.push('  return ' + bodyExpr + ';');
  lines.push('}');
  return lines.join('\n');
}

function formatAST(tokensOrParsed){
  const parsed = tokensOrParsed && tokensOrParsed.sig && tokensOrParsed.root ? tokensOrParsed : parseAST(tokensOrParsed);
  if (parsed.error) return '(invalid AST)';
  function show(n){
    return n.children.length ? `${n.op}(${n.children.map(show).join(', ')})` : n.op;
  }
  return `${parsed.sig.name} :: ${show(parsed.root)}`;
}

function deepEqual(a, b){
  if (Object.is(a, b)) return true;
  if (a === 0 && b === 0) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  return false;
}

function parseSubExpr(paramTypes, retType, exprTokens, initialEnv){
  const fakeSig = { name:'SUB', params:paramTypes, ret:retType, jsParams:paramTypes.map((_, i) => 'p' + i), desc:'sub' };
  let cursor = 0;
  function readExpr(expectedType, env, depth){
    if (depth > 32 || cursor >= exprTokens.length) return null;
    const tok = OP_BY_NAME[exprTokens[cursor++]];
    if (!tok) return null;
    if (tok.kind === 'arg') {
      if (tok.argIndex >= paramTypes.length || paramTypes[tok.argIndex] !== expectedType) return null;
      return { op:tok.name, type:expectedType, children:[], nullable:false };
    }
    if (tok.kind === 'var') {
      if (tok.varIndex >= env.length || env[tok.varIndex] !== expectedType) return null;
      return { op:tok.name, type:expectedType, children:[], nullable:false };
    }
    if (tok.ret !== expectedType) return null;
    const children = [];
    for (let i = 0; i < tok.args.length; i++) {
      const c = readExpr(tok.args[i], childEnvForSlot(tok, env, i), depth + 1);
      if (!c) return null;
      children.push(c);
    }
    const nullable = tok.ret === 'int' && (Boolean(tok.nullable) || children.some(c => c.nullable));
    return { op:tok.name, type:tok.ret, children, nullable };
  }
  const rootNode = readExpr(retType, initialEnv || [], 0);
  if (!rootNode || cursor !== exprTokens.length) return null;
  return { sig:fakeSig, root:rootNode };
}

const api = {
  SIGNATURES,
  OPS,
  TOKENS,
  TOKEN_BY_NAME,
  SIG_BY_NAME,
  OP_BY_NAME,
  EOS_ID,
  BOS_ID,
  VOCAB_OUT,
  childEnvForSlot,
  parseAST,
  parseSubExpr,
  initDecodeState,
  advanceDecodeState,
  validNextTokenIds,
  validateArgsForSig,
  run,
  compileToJS,
  formatAST,
  deepEqual
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSNeuroSymbolicAST = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
