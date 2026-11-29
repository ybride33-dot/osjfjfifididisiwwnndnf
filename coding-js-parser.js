/* J.A.R.V.I.S Safe Real-JavaScript Parser, Symbolic AST Lowerer & Algebraic Optimizer v1.
 * Parses human-written JavaScript functions (loops, array/string chains, Math.*, conditionals, local bindings)
 * into type-safe JVSNeuroSymbolicAST tokens and applies equivalence-verified algebraic simplifications.
 * Strictly zero eval / new Function execution.
 */
(function(root){
'use strict';

const AST_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./neuro-symbolic-ast')
  : root.JVSNeuroSymbolicAST;
const SYN_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-synthesizer')
  : root.JVSCodingSynthesizer;

/* 1. Safe Lexer for JavaScript Subset */
function tokenizeJS(source){
  const src = String(source || '');
  if (src.length > 6000) throw new Error('JavaScript 코드는 6,000자 이하로 입력해 주세요.');
  const tokens = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { i++; continue; }
    if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i + 1 < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    // Regex literal like /\s+/g after ( or , or =
    const prev = tokens.length ? tokens[tokens.length - 1] : null;
    if (ch === '/' && src[i + 1] !== '=' && (!prev || (prev.type === 'punct' && ' (,=:[!&|?'.includes(prev.val)))) {
      let j = i + 1;
      while (j < src.length && src[j] !== '/') {
        if (src[j] === '\\') j += 2; else j++;
      }
      if (j < src.length && src[j] === '/') {
        j++;
        while (j < src.length && /[gimsuy]/.test(src[j])) j++;
        tokens.push({ type:'regex', val:src.slice(i, j) });
        i = j;
        continue;
      }
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== q) {
        if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; }
        else { s += src[j++]; }
      }
      if (j >= src.length) throw new Error('문자열 따옴표가 닫히지 않았습니다.');
      tokens.push({ type:'str', val:s });
      i = j + 1;
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      let j = i;
      while (j < src.length && src[j] >= '0' && src[j] <= '9') j++;
      tokens.push({ type:'num', val:Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$') {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      const word = src.slice(i, j);
      tokens.push({ type:'id', val:word });
      i = j;
      continue;
    }
    const three = src.slice(i, i + 3);
    if (three === '===' || three === '!==' || three === '...') {
      tokens.push({ type:'punct', val:three });
      i += 3;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['=>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '++', '--', '**'].includes(two)) {
      tokens.push({ type:'punct', val:two });
      i += 2;
      continue;
    }
    if ('(){}[],.;:?+-*/%<>!=&|'.includes(ch)) {
      tokens.push({ type:'punct', val:ch });
      i++;
      continue;
    }
    throw new Error('지원하지 않는 JS 구문 기호입니다: ' + ch);
  }
  return tokens;
}

/* 2. Recursive-Descent JS Function & Expression Parser */
function parseJSFunction(source){
  const toks = tokenizeJS(source);
  let pos = 0;

  function peek(k){ return toks[pos + (k || 0)] || null; }
  function matchPunct(v){
    if (peek() && peek().type === 'punct' && peek().val === v) { pos++; return true; }
    return false;
  }
  function matchId(v){
    if (peek() && peek().type === 'id' && peek().val === v) { pos++; return true; }
    return false;
  }
  function expectPunct(v){
    if (!matchPunct(v)) throw new Error(`'${v}' 기호가 필요합니다.`);
  }
  function expectId(){
    const t = peek();
    if (!t || t.type !== 'id') throw new Error('식별자 이름이 필요합니다.');
    pos++;
    return t.val;
  }

  function parseParamList(){
    expectPunct('(');
    const params = [];
    if (!matchPunct(')')) {
      do { params.push(expectId()); } while (matchPunct(','));
      expectPunct(')');
    }
    return params;
  }

  function parseExpr(){ return parseTernary(); }

  function parseTernary(){
    let node = parseOr();
    if (matchPunct('?')) {
      const thenExpr = parseExpr();
      expectPunct(':');
      const elseExpr = parseExpr();
      return { kind:'Ternary', cond:node, thenExpr, elseExpr };
    }
    return node;
  }

  function parseOr(){
    let left = parseAnd();
    while (matchPunct('||')) left = { kind:'Binary', op:'||', left, right:parseAnd() };
    return left;
  }

  function parseAnd(){
    let left = parseEq();
    while (matchPunct('&&')) left = { kind:'Binary', op:'&&', left, right:parseEq() };
    return left;
  }

  function parseEq(){
    let left = parseRel();
    while (peek() && peek().type === 'punct' && ['===', '!==', '==', '!='].includes(peek().val)) {
      const op = toks[pos++].val;
      left = { kind:'Binary', op, left, right:parseRel() };
    }
    return left;
  }

  function parseRel(){
    let left = parseAdd();
    while (peek() && peek().type === 'punct' && ['<', '<=', '>', '>='].includes(peek().val)) {
      const op = toks[pos++].val;
      left = { kind:'Binary', op, left, right:parseAdd() };
    }
    return left;
  }

  function parseAdd(){
    let left = parseMul();
    while (peek() && peek().type === 'punct' && (peek().val === '+' || peek().val === '-')) {
      const op = toks[pos++].val;
      left = { kind:'Binary', op, left, right:parseMul() };
    }
    return left;
  }

  function parseMul(){
    let left = parsePow();
    while (peek() && peek().type === 'punct' && ['*', '/', '%'].includes(peek().val)) {
      const op = toks[pos++].val;
      left = { kind:'Binary', op, left, right:parsePow() };
    }
    return left;
  }

  function parsePow(){
    const left = parseUnary();
    if (matchPunct('**')) return { kind:'Binary', op:'**', left, right:parsePow() };
    return left;
  }

  function parseUnary(){
    if (peek() && peek().type === 'punct' && ['-', '+', '!'].includes(peek().val)) {
      const op = toks[pos++].val;
      return { kind:'Unary', op, arg:parseUnary() };
    }
    return parsePostfix();
  }

  function parseArrowFromParams(params){
    expectPunct('=>');
    if (peek() && peek().type === 'punct' && peek().val === '{') {
      return { kind:'Arrow', params, body:parseBlock(), isBlock:true };
    }
    return { kind:'Arrow', params, body:parseExpr(), isBlock:false };
  }

  function parsePrimary(){
    const t = peek();
    if (!t) throw new Error('식이 조기 종료되었습니다.');
    if (t.type === 'num') { pos++; return { kind:'Num', val:t.val }; }
    if (t.type === 'str') { pos++; return { kind:'Str', val:t.val }; }
    if (t.type === 'regex') { pos++; return { kind:'Regex', val:t.val }; }
    if (t.type === 'id') {
      if (t.val === 'true' || t.val === 'false') { pos++; return { kind:'Bool', val:t.val === 'true' }; }
      if (t.val === 'null') { pos++; return { kind:'Null' }; }
      if (t.val === 'new') {
        pos++;
        const cls = expectId();
        expectPunct('(');
        const args = [];
        if (!matchPunct(')')) {
          do { args.push(parseExpr()); } while (matchPunct(','));
          expectPunct(')');
        }
        return { kind:'New', cls, args };
      }
      // Single-param arrow: x => ...
      if (peek(1) && peek(1).type === 'punct' && peek(1).val === '=>') {
        const p = toks[pos++].val;
        return parseArrowFromParams([p]);
      }
      pos++;
      return { kind:'Id', name:t.val };
    }
    if (matchPunct('[')) {
      const items = [];
      if (!matchPunct(']')) {
        do {
          const spread = matchPunct('...');
          items.push({ spread, expr:parseExpr() });
        } while (matchPunct(','));
        expectPunct(']');
      }
      return { kind:'ArrayLit', items };
    }
    if (matchPunct('(')) {
      // Check if `(a, b) => ...` or `() => ...`
      const saved = pos;
      let arrowParams = [];
      let isArrow = false;
      try {
        if (matchPunct(')')) {
          if (peek() && peek().type === 'punct' && peek().val === '=>') isArrow = true;
        } else {
          while (true) {
            arrowParams.push(expectId());
            if (matchPunct(',')) continue;
            expectPunct(')');
            if (peek() && peek().type === 'punct' && peek().val === '=>') isArrow = true;
            break;
          }
        }
      } catch (_) {
        isArrow = false;
      }
      if (isArrow) return parseArrowFromParams(arrowParams);
      pos = saved;
      const inner = parseExpr();
      expectPunct(')');
      return inner;
    }
    throw new Error('해석할 수 없는 토큰입니다: ' + JSON.stringify(t.val));
  }

  function parsePostfix(){
    let node = parsePrimary();
    while (true) {
      if (matchPunct('.')) {
        const prop = expectId();
        if (matchPunct('(')) {
          const args = [];
          if (!matchPunct(')')) {
            do {
              const spread = matchPunct('...');
              const ex = parseExpr();
              args.push(spread ? { kind:'Spread', expr:ex } : ex);
            } while (matchPunct(','));
            expectPunct(')');
          }
          node = { kind:'MethodCall', obj:node, method:prop, args };
        } else {
          node = { kind:'Member', obj:node, prop };
        }
      } else if (matchPunct('[')) {
        const idx = parseExpr();
        expectPunct(']');
        node = { kind:'Index', obj:node, idx };
      } else if (matchPunct('(')) {
        const args = [];
        if (!matchPunct(')')) {
          do {
            const spread = matchPunct('...');
            const ex = parseExpr();
            args.push(spread ? { kind:'Spread', expr:ex } : ex);
          } while (matchPunct(','));
          expectPunct(')');
        }
        node = { kind:'Call', callee:node, args };
      } else {
        break;
      }
    }
    return node;
  }

  function parseStmt(){
    while (matchPunct(';')) {}
    if (!peek() || (peek().type === 'punct' && peek().val === '}')) return null;

    if (matchId('return')) {
      const expr = parseExpr();
      matchPunct(';');
      return { kind:'Return', expr };
    }
    if (matchId('const') || matchId('let') || matchId('var')) {
      const name = expectId();
      let init = { kind:'Num', val:0 };
      if (matchPunct('=')) init = parseExpr();
      matchPunct(';');
      return { kind:'VarDecl', name, init };
    }
    if (matchId('if')) {
      expectPunct('(');
      const cond = parseExpr();
      expectPunct(')');
      const thenBranch = (peek() && peek().val === '{') ? parseBlock() : [parseStmt()];
      let elseBranch = null;
      if (matchId('else')) {
        elseBranch = (peek() && peek().val === '{') ? parseBlock() : [parseStmt()];
      }
      return { kind:'If', cond, thenBranch:thenBranch.filter(Boolean), elseBranch:elseBranch ? elseBranch.filter(Boolean) : null };
    }
    if (matchId('for')) {
      expectPunct('(');
      const saved = pos;
      // Check `for (const x of arr)`
      if (matchId('const') || matchId('let') || matchId('var')) {
        const vName = expectId();
        if (matchId('of')) {
          const iter = parseExpr();
          expectPunct(')');
          const body = (peek() && peek().val === '{') ? parseBlock() : [parseStmt()];
          return { kind:'ForOf', itemVar:vName, iter, body:body.filter(Boolean) };
        }
      }
      pos = saved;
      // Classic C-style `for (let i = 0; i < ...; i++)`
      const initStmt = parseStmt();
      const condExpr = parseExpr();
      expectPunct(';');
      const stepTarget = expectId();
      let stepKind = 'inc';
      if (matchPunct('++')) stepKind = 'inc';
      else if (matchPunct('+=') && peek()?.val === 1) { pos++; stepKind = 'inc'; }
      expectPunct(')');
      const body = (peek() && peek().val === '{') ? parseBlock() : [parseStmt()];
      return { kind:'ForRange', initStmt, condExpr, stepTarget, stepKind, body:body.filter(Boolean) };
    }
    // Assignment / update statement (`acc += expr`, `acc = expr`, `acc++`, `++acc`)
    if (matchPunct('++')) {
      const name = expectId();
      matchPunct(';');
      return { kind:'Assign', name, op:'+=', expr:{ kind:'Num', val:1 } };
    }
    if (peek() && peek().type === 'id') {
      const name = expectId();
      if (matchPunct('++')) { matchPunct(';'); return { kind:'Assign', name, op:'+=', expr:{ kind:'Num', val:1 } }; }
      if (matchPunct('--')) { matchPunct(';'); return { kind:'Assign', name, op:'-=', expr:{ kind:'Num', val:1 } }; }
      if (peek() && peek().type === 'punct' && ['=', '+=', '-=', '*='].includes(peek().val)) {
        const op = toks[pos++].val;
        const expr = parseExpr();
        matchPunct(';');
        return { kind:'Assign', name, op, expr };
      }
      throw new Error('지원하지 않는 문장입니다: ' + name);
    }
    throw new Error('해석할 수 없는 JS 문장입니다.');
  }

  function parseBlock(){
    expectPunct('{');
    const stmts = [];
    while (peek() && !(peek().type === 'punct' && peek().val === '}')) {
      const s = parseStmt();
      if (s) stmts.push(s);
    }
    expectPunct('}');
    return stmts;
  }

  // Top-level function header
  while (matchPunct(';')) {}
  if (matchId('function')) {
    const fnName = (peek() && peek().type === 'id') ? expectId() : 'solution';
    const params = parseParamList();
    const body = parseBlock();
    return { fnName, params, stmts:body };
  }
  if (matchId('const') || matchId('let') || matchId('var')) {
    const fnName = expectId();
    expectPunct('=');
    if (matchId('function')) {
      if (peek() && peek().type === 'id') pos++;
      const params = parseParamList();
      const body = parseBlock();
      return { fnName, params, stmts:body };
    }
    const arrow = parseExpr();
    if (arrow.kind !== 'Arrow') throw new Error('함수 선언식이 아닙니다.');
    return { fnName, params:arrow.params, stmts:arrow.isBlock ? arrow.body : [{ kind:'Return', expr:arrow.body }] };
  }
  const expr = parseExpr();
  if (expr.kind === 'Arrow') {
    return { fnName:'solution', params:expr.params, stmts:expr.isBlock ? expr.body : [{ kind:'Return', expr:expr.body }] };
  }
  throw new Error('JavaScript 함수(`function solution(...) { ... }` 또는 화살표 함수) 형태로 입력해 주세요.');
}

/* 3. Encode Small Integer Literals into Canonical AST Tokens */
function encodeIntLiteral(val){
  if (!Number.isSafeInteger(val) || Math.abs(val) > 10000) return null;
  if (val < 0) {
    if (val === -1) return ['C_NEG1'];
    const pos = encodeIntLiteral(-val);
    return pos ? ['NEG', ...pos] : null;
  }
  const direct = { 0:['C_0'], 1:['C_1'], 2:['C_2'], 3:['C_3'], 4:['SQ','C_2'], 5:['C_5'],
    6:['MUL','C_2','C_3'], 7:['ADD','C_2','C_5'], 8:['CUBE','C_2'], 9:['SQ','C_3'], 10:['C_10'] };
  if (direct[val]) return direct[val].slice();
  if (val <= 100) {
    const q = Math.trunc(val / 10), r = val % 10;
    const qt = q === 1 ? ['C_10'] : ['MUL', ...encodeIntLiteral(q), 'C_10'];
    return r === 0 ? qt : ['ADD', ...qt, ...encodeIntLiteral(r)];
  }
  return null;
}

/* 4. Type-Directed Lowering of Parsed JS AST to JVSNeuroSymbolicAST */
function inferTypesFromJS(fnAst, examples){
  if (Array.isArray(examples) && examples.length > 0 && SYN_MOD) {
    const inf = SYN_MOD.inferSignatures(examples);
    if (!inf.error && inf.signatures.length > 0) {
      const matchArity = inf.signatures.filter(s => s.params.length === fnAst.params.length);
      if (matchArity.length > 0) return matchArity;
    }
  }
  const src = JSON.stringify(fnAst);
  const candidates = AST_MOD.SIGNATURES.filter(s => s.params.length === fnAst.params.length);
  // Heuristic ranking based on method/property usage on params
  const hasArrOps = /"filter"|"map"|"reduce"|"some"|"every"|"ForOf"|"Set"|"sort"/.test(src);
  const hasStrOps = /"toLowerCase"|"toUpperCase"|"trim"|"startsWith"|"endsWith"|"split"|"Str"/.test(src);
  return candidates.sort((a, b) => {
    let sa = 0, sb = 0;
    if (hasStrOps) {
      if (a.params.includes('str') || a.ret === 'str') sa += 4;
      if (b.params.includes('str') || b.ret === 'str') sb += 4;
    } else if (hasArrOps) {
      if (a.params.includes('arr')) sa += 4;
      if (b.params.includes('arr')) sb += 4;
    } else {
      if (a.params.every(p => p === 'int')) sa += 2;
      if (b.params.every(p => p === 'int')) sb += 2;
    }
    return sb - sa;
  });
}

function matchUnaryLambda(arrowNode){
  if (!arrowNode || arrowNode.kind !== 'Arrow' || arrowNode.params.length !== 1 || arrowNode.isBlock) return null;
  const p = arrowNode.params[0];
  const b = arrowNode.body;
  const isP = n => n && n.kind === 'Id' && n.name === p;
  if (b.kind === 'Binary') {
    if (b.op === '*' && isP(b.left) && isP(b.right)) return { kind:'fn1', tok:'FN_SQ' };
    if (b.op === '**' && isP(b.left) && b.right.kind === 'Num' && b.right.val === 2) return { kind:'fn1', tok:'FN_SQ' };
    if (b.op === '**' && isP(b.left) && b.right.kind === 'Num' && b.right.val === 3) return { kind:'fn1', tok:'FN_CUBE' };
    if (b.op === '*' && ((isP(b.left) && b.right.val === 2) || (isP(b.right) && b.left.val === 2))) return { kind:'fn1', tok:'FN_DBL' };
    if (b.op === '*' && ((isP(b.left) && b.right.val === 3) || (isP(b.right) && b.left.val === 3))) return { kind:'fn1', tok:'FN_TRIPLE' };
    if (b.op === '+' && ((isP(b.left) && b.right.val === 1) || (isP(b.right) && b.left.val === 1))) return { kind:'fn1', tok:'FN_INC' };
    if (b.op === '-' && isP(b.left) && b.right.val === 1) return { kind:'fn1', tok:'FN_DEC' };
    // Predicates
    if ((b.op === '===' || b.op === '==') && b.right.kind === 'Num' && b.right.val === 0 &&
        b.left.kind === 'Binary' && b.left.op === '%' && isP(b.left.left) && b.left.right.val === 2) {
      return { kind:'pred1', tok:'PRED_EVEN' };
    }
    if ((b.op === '!==' || b.op === '!=') && b.right.kind === 'Num' && b.right.val === 0 &&
        b.left.kind === 'Binary' && b.left.op === '%' && isP(b.left.left) && b.left.right.val === 2) {
      return { kind:'pred1', tok:'PRED_ODD' };
    }
    if ((b.op === '===' || b.op === '==') && b.right.kind === 'Num' && Math.abs(b.right.val) === 1 &&
        b.left.kind === 'Binary' && b.left.op === '%' && isP(b.left.left) && b.left.right.val === 2) {
      return { kind:'pred1', tok:'PRED_ODD' };
    }
    if (b.op === '>' && isP(b.left) && b.right.val === 0) return { kind:'pred1', tok:'PRED_POS' };
    if (b.op === '<' && isP(b.left) && b.right.val === 0) return { kind:'pred1', tok:'PRED_NEG' };
    if ((b.op === '!==' || b.op === '!=') && isP(b.left) && b.right.val === 0) return { kind:'pred1', tok:'PRED_NONZERO' };
  }
  if (b.kind === 'Unary' && b.op === '-' && isP(b.arg)) return { kind:'fn1', tok:'FN_NEG' };
  if (b.kind === 'MethodCall' && b.obj.kind === 'Id' && b.obj.name === 'Math' && b.method === 'abs' && b.args.length === 1 && isP(b.args[0])) {
    return { kind:'fn1', tok:'FN_ABS' };
  }
  return null;
}

function tryLowerWithSig(fnAst, sig){
  const paramMap = new Map();
  fnAst.params.forEach((p, idx) => paramMap.set(p, { tokens:['ARG' + idx], type:sig.params[idx] }));

  function lowerExpr(node, envMap){
    if (!node) return null;
    if (node.kind === 'Num') {
      const toks = encodeIntLiteral(node.val);
      return toks ? { tokens:toks, type:'int' } : null;
    }
    if (node.kind === 'Bool') return { tokens:[node.val ? 'C_TRUE' : 'C_FALSE'], type:'bool' };
    if (node.kind === 'Str') return node.val === '' ? { tokens:['C_EMPTY_STR'], type:'str' } : null;
    if (node.kind === 'ArrayLit') {
      if (node.items.length === 0) {
        return { tokens:[sig.ret === 'sarr' ? 'C_EMPTY_SARR' : 'C_EMPTY_ARR'], type:sig.ret === 'sarr' ? 'sarr' : 'arr' };
      }
      if (node.items.length === 1 && node.items[0].spread) {
        const inner = node.items[0].expr;
        if (inner.kind === 'New' && inner.cls === 'Set' && inner.args.length === 1) {
          // [...new Set(a.concat(b))] => ARR_UNION(a, b)
          const arg0 = inner.args[0];
          if (arg0.kind === 'MethodCall' && arg0.method === 'concat' && arg0.args.length === 1) {
            const la = lowerExpr(arg0.obj, envMap), lb = lowerExpr(arg0.args[0], envMap);
            if (la && lb && la.type === 'arr' && lb.type === 'arr') return { tokens:['ARR_UNION', ...la.tokens, ...lb.tokens], type:'arr' };
          }
          const la = lowerExpr(arg0, envMap);
          if (la && la.type === 'arr') return { tokens:['ARR_UNIQ', ...la.tokens], type:'arr' };
          if (la && la.type === 'sarr') return { tokens:['SARR_UNIQ', ...la.tokens], type:'sarr' };
        }
        return lowerExpr(inner, envMap);
      }
      return null;
    }
    if (node.kind === 'Id') {
      if (envMap.has(node.name)) return envMap.get(node.name);
      if (paramMap.has(node.name)) return paramMap.get(node.name);
      return null;
    }
    if (node.kind === 'Unary') {
      const sub = lowerExpr(node.arg, envMap);
      if (!sub) return null;
      if (node.op === '+' && sub.type === 'int') return sub;
      if (node.op === '-' && sub.type === 'int') return { tokens:['NEG', ...sub.tokens], type:'int' };
      if (node.op === '!') {
        if (sub.type === 'bool') return { tokens:['NOT', ...sub.tokens], type:'bool' };
        if (sub.type === 'int') return { tokens:['EQ_INT', ...sub.tokens, 'C_0'], type:'bool' };
      }
      return null;
    }
    if (node.kind === 'Member' && node.prop === 'length') {
      // Special: a.filter(x => x === k).length => ARR_COUNT_VAL(a, k)
      if (node.obj.kind === 'MethodCall' && node.obj.method === 'filter' && node.obj.args.length === 1) {
        const arrSub = lowerExpr(node.obj.obj, envMap);
        const fnArg = node.obj.args[0];
        const ul = matchUnaryLambda(fnArg);
        if (arrSub && arrSub.type === 'arr' && ul && ul.kind === 'pred1') {
          return { tokens:['ARR_COUNT_IF', ul.tok, ...arrSub.tokens], type:'int' };
        }
        if (arrSub && arrSub.type === 'arr' && fnArg.kind === 'Arrow' && fnArg.params.length === 1 && !fnArg.isBlock &&
            fnArg.body.kind === 'Binary' && (fnArg.body.op === '===' || fnArg.body.op === '==')) {
          const pName = fnArg.params[0];
          const other = (fnArg.body.left.kind === 'Id' && fnArg.body.left.name === pName) ? fnArg.body.right
            : ((fnArg.body.right.kind === 'Id' && fnArg.body.right.name === pName) ? fnArg.body.left : null);
          const kSub = lowerExpr(other, envMap);
          if (kSub && kSub.type === 'int') return { tokens:['ARR_COUNT_VAL', ...arrSub.tokens, ...kSub.tokens], type:'int' };
        }
      }
      const sub = lowerExpr(node.obj, envMap);
      if (!sub) return null;
      if (sub.type === 'arr') return { tokens:['ARR_LEN', ...sub.tokens], type:'int' };
      if (sub.type === 'str') return { tokens:['STR_LEN', ...sub.tokens], type:'int' };
      if (sub.type === 'sarr') return { tokens:['SARR_LEN', ...sub.tokens], type:'int' };
      return null;
    }
    if (node.kind === 'MethodCall') {
      // Math.* static methods
      if (node.obj.kind === 'Id' && node.obj.name === 'Math') {
        if (node.method === 'abs' && node.args.length === 1) {
          if (node.args[0].kind === 'Binary' && node.args[0].op === '-') {
            const a = lowerExpr(node.args[0].left, envMap), b = lowerExpr(node.args[0].right, envMap);
            if (a && b && a.type === 'int' && b.type === 'int') return { tokens:['ABS_DIFF', ...a.tokens, ...b.tokens], type:'int' };
          }
          const a = lowerExpr(node.args[0], envMap);
          return a && a.type === 'int' ? { tokens:['ABS', ...a.tokens], type:'int' } : null;
        }
        if ((node.method === 'max' || node.method === 'min') && node.args.length === 1 && node.args[0].kind === 'Spread') {
          const a = lowerExpr(node.args[0].expr, envMap);
          if (a && a.type === 'arr') return { tokens:[node.method === 'max' ? 'ARR_MAX' : 'ARR_MIN', ...a.tokens], type:'int' };
        }
        if ((node.method === 'max' || node.method === 'min') && node.args.length === 2) {
          const a = lowerExpr(node.args[0], envMap), b = lowerExpr(node.args[1], envMap);
          if (a && b && a.type === 'int' && b.type === 'int') {
            return { tokens:[node.method === 'max' ? 'MAX2' : 'MIN2', ...a.tokens, ...b.tokens], type:'int' };
          }
        }
        if ((node.method === 'trunc' || node.method === 'floor') && node.args.length === 1) {
          const inner = node.args[0];
          if (inner.kind === 'Binary' && inner.op === '/') {
            const a = lowerExpr(inner.left, envMap), b = lowerExpr(inner.right, envMap);
            if (a && b && a.type === 'int' && b.type === 'int') return { tokens:['DIV_FLOOR', ...a.tokens, ...b.tokens], type:'int' };
          }
          if (inner.kind === 'MethodCall' && inner.obj.kind === 'Id' && inner.obj.name === 'Math' && inner.method === 'sqrt' && inner.args.length === 1) {
            const a = lowerExpr(inner.args[0], envMap);
            if (a && a.type === 'int') return { tokens:['INT_SQRT', ...a.tokens], type:'int' };
          }
        }
        if (node.method === 'pow' && node.args.length === 2) {
          const a = lowerExpr(node.args[0], envMap), b = lowerExpr(node.args[1], envMap);
          if (a && b && a.type === 'int' && b.type === 'int') return { tokens:['POW_INT', ...a.tokens, ...b.tokens], type:'int' };
        }
        return null;
      }
      // Array.from(...)
      if (node.obj.kind === 'Id' && node.obj.name === 'Array' && node.method === 'from' && node.args.length === 1) {
        if (node.args[0].kind === 'New' && node.args[0].cls === 'Set' && node.args[0].args.length === 1) {
          const a = lowerExpr(node.args[0].args[0], envMap);
          if (a && a.type === 'arr') return { tokens:['ARR_UNIQ', ...a.tokens], type:'arr' };
        }
        return lowerExpr(node.args[0], envMap);
      }

      // Special string reverse idiom: s.split('').reverse().join('') or Array.from(s).reverse().join('')
      if (node.method === 'join' && node.args.length === 1 && node.args[0].kind === 'Str' && node.args[0].val === '' &&
          node.obj.kind === 'MethodCall' && node.obj.method === 'reverse') {
        const revObj = node.obj.obj;
        if (revObj.kind === 'MethodCall' && revObj.method === 'split' && revObj.args[0]?.val === '') {
          const sSub = lowerExpr(revObj.obj, envMap);
          if (sSub && sSub.type === 'str') return { tokens:['STR_REV', ...sSub.tokens], type:'str' };
        }
        const sSub = lowerExpr(revObj, envMap);
        if (sSub && sSub.type === 'str') return { tokens:['STR_REV', ...sSub.tokens], type:'str' };
      }

      const recv = lowerExpr(node.obj, envMap);
      if (!recv) return null;

      if (recv.type === 'arr') {
        if (node.method === 'slice' && node.args.length === 0) return recv;
        if (node.method === 'slice' && node.args.length === 1) {
          const k = lowerExpr(node.args[0], envMap);
          return k && k.type === 'int' ? { tokens:['ARR_DROP', ...recv.tokens, ...k.tokens], type:'arr' } : null;
        }
        if (node.method === 'slice' && node.args.length === 2 && node.args[0].kind === 'Num' && node.args[0].val === 0) {
          const k = lowerExpr(node.args[1], envMap);
          return k && k.type === 'int' ? { tokens:['ARR_TAKE', ...recv.tokens, ...k.tokens], type:'arr' } : null;
        }
        if (node.method === 'reverse' && node.args.length === 0) return { tokens:['ARR_REV', ...recv.tokens], type:'arr' };
        if (node.method === 'sort') {
          if (node.args.length === 0) return { tokens:['ARR_SORT_ASC', ...recv.tokens], type:'arr' };
          const cmp = node.args[0];
          if (cmp.kind === 'Arrow' && cmp.params.length === 2 && !cmp.isBlock && cmp.body.kind === 'Binary' && cmp.body.op === '-') {
            if (cmp.body.left.name === cmp.params[0] && cmp.body.right.name === cmp.params[1]) {
              return { tokens:['ARR_SORT_ASC', ...recv.tokens], type:'arr' };
            }
            if (cmp.body.left.name === cmp.params[1] && cmp.body.right.name === cmp.params[0]) {
              return { tokens:['ARR_SORT_DESC', ...recv.tokens], type:'arr' };
            }
          }
          return null;
        }
        if (node.method === 'filter' && node.args.length === 1) {
          const ul = matchUnaryLambda(node.args[0]);
          if (ul && ul.kind === 'pred1') return { tokens:['ARR_FILTER', ul.tok, ...recv.tokens], type:'arr' };
          return null;
        }
        if (node.method === 'map' && node.args.length === 1) {
          const ul = matchUnaryLambda(node.args[0]);
          if (ul && ul.kind === 'fn1') return { tokens:['ARR_MAP', ul.tok, ...recv.tokens], type:'arr' };
          return null;
        }
        if (node.method === 'some' && node.args.length === 1) {
          const ul = matchUnaryLambda(node.args[0]);
          if (ul && ul.kind === 'pred1') return { tokens:['ARR_ANY', ul.tok, ...recv.tokens], type:'bool' };
        }
        if (node.method === 'every' && node.args.length === 1) {
          const ul = matchUnaryLambda(node.args[0]);
          if (ul && ul.kind === 'pred1') return { tokens:['ARR_ALL', ul.tok, ...recv.tokens], type:'bool' };
        }
        if (node.method === 'includes' && node.args.length === 1) {
          const k = lowerExpr(node.args[0], envMap);
          return k && k.type === 'int' ? { tokens:['ARR_CONTAINS', ...recv.tokens, ...k.tokens], type:'bool' } : null;
        }
        if (node.method === 'indexOf' && node.args.length === 1) {
          const k = lowerExpr(node.args[0], envMap);
          return k && k.type === 'int' ? { tokens:['ARR_INDEX_OF', ...recv.tokens, ...k.tokens], type:'int' } : null;
        }
        if (node.method === 'reduce' && (node.args.length === 2 || node.args.length === 1)) {
          const fn = node.args[0];
          const initNode = node.args[1] || { kind:'Num', val:0 };
          const initSub = lowerExpr(initNode, envMap);
          if (fn.kind === 'Arrow' && fn.params.length === 2 && !fn.isBlock && initSub && initSub.type === 'int') {
            const innerEnv = new Map(envMap);
            innerEnv.set(fn.params[0], { tokens:['VAR0'], type:'int' });
            innerEnv.set(fn.params[1], { tokens:['VAR1'], type:'int' });
            const stepSub = lowerExpr(fn.body, innerEnv);
            if (stepSub && stepSub.type === 'int') {
              if (initSub.tokens.length === 1 && initSub.tokens[0] === 'C_0' &&
                  stepSub.tokens.join(' ') === 'ADD VAR0 VAR1') {
                return { tokens:['ARR_SUM', ...recv.tokens], type:'int' };
              }
              if (initSub.tokens.length === 1 && initSub.tokens[0] === 'C_1' &&
                  stepSub.tokens.join(' ') === 'MUL VAR0 VAR1') {
                return { tokens:['ARR_PROD', ...recv.tokens], type:'int' };
              }
              return { tokens:['FOLD_ARR', ...recv.tokens, ...initSub.tokens, ...stepSub.tokens], type:'int' };
            }
          }
        }
      }

      if (recv.type === 'str') {
        if (node.method === 'toLowerCase') return { tokens:['STR_LOWER', ...recv.tokens], type:'str' };
        if (node.method === 'toUpperCase') return { tokens:['STR_UPPER', ...recv.tokens], type:'str' };
        if (node.method === 'trim') return { tokens:['STR_TRIM', ...recv.tokens], type:'str' };
        if (node.method === 'includes' && node.args.length === 1) {
          const b = lowerExpr(node.args[0], envMap);
          return b && b.type === 'str' ? { tokens:['STR_CONTAINS', ...recv.tokens, ...b.tokens], type:'bool' } : null;
        }
        if (node.method === 'startsWith' && node.args.length === 1) {
          const b = lowerExpr(node.args[0], envMap);
          return b && b.type === 'str' ? { tokens:['STR_STARTS_WITH', ...recv.tokens, ...b.tokens], type:'bool' } : null;
        }
        if (node.method === 'endsWith' && node.args.length === 1) {
          const b = lowerExpr(node.args[0], envMap);
          return b && b.type === 'str' ? { tokens:['STR_ENDS_WITH', ...recv.tokens, ...b.tokens], type:'bool' } : null;
        }
        if (node.method === 'concat' && node.args.length === 1) {
          const b = lowerExpr(node.args[0], envMap);
          return b && b.type === 'str' ? { tokens:['STR_CONCAT', ...recv.tokens, ...b.tokens], type:'str' } : null;
        }
        if (node.method === 'split' && node.args.length === 1) {
          const a0 = node.args[0];
          if ((a0.kind === 'Str' && a0.val === ' ') || (a0.kind === 'Regex' && a0.val.includes('\\s'))) {
            const base = (recv.tokens[0] === 'STR_TRIM') ? recv.tokens.slice(1) : recv.tokens;
            return { tokens:['STR_WORDS', ...base], type:'sarr' };
          }
        }
        if (node.method === 'replace' && node.args.length === 2 && node.args[0].kind === 'Regex' && node.args[0].val.includes('\\s')) {
          if (node.args[1].kind === 'Str' && node.args[1].val === '') return { tokens:['STR_REMOVE_SPACE', ...recv.tokens], type:'str' };
          if (node.args[1].kind === 'Str' && node.args[1].val === ' ') return { tokens:['STR_COMPACT_SPACE', ...recv.tokens], type:'str' };
        }
      }

      if (recv.type === 'sarr') {
        if (node.method === 'reverse') return { tokens:['SARR_REV', ...recv.tokens], type:'sarr' };
        if (node.method === 'join' && node.args.length === 1 && node.args[0].kind === 'Str') {
          if (node.args[0].val === ' ') return { tokens:['SARR_JOIN_SPACE', ...recv.tokens], type:'str' };
          if (node.args[0].val === '-') return { tokens:['SARR_JOIN_HYPHEN', ...recv.tokens], type:'str' };
        }
      }
      return null;
    }

    if (node.kind === 'Binary') {
      // Detect `x % 2 === 0`, `x % 2 !== 0`, `a % b === 0`
      if ((node.op === '===' || node.op === '==' || node.op === '!==' || node.op === '!=') &&
          node.right.kind === 'Num' && node.left.kind === 'Binary' && node.left.op === '%') {
        const lSub = lowerExpr(node.left.left, envMap);
        const rSub = lowerExpr(node.left.right, envMap);
        if (lSub && rSub && lSub.type === 'int' && rSub.type === 'int') {
          if (node.left.right.kind === 'Num' && node.left.right.val === 2) {
            if ((node.op === '===' || node.op === '==') && node.right.val === 0) return { tokens:['IS_EVEN', ...lSub.tokens], type:'bool' };
            if ((node.op === '!==' || node.op === '!=') && node.right.val === 0) return { tokens:['IS_ODD', ...lSub.tokens], type:'bool' };
            if ((node.op === '===' || node.op === '==') && Math.abs(node.right.val) === 1) return { tokens:['IS_ODD', ...lSub.tokens], type:'bool' };
          }
          if ((node.op === '===' || node.op === '==') && node.right.val === 0) {
            return { tokens:['DIVIDES', ...lSub.tokens, ...rSub.tokens], type:'bool' };
          }
        }
      }

      const l = lowerExpr(node.left, envMap);
      const r = lowerExpr(node.right, envMap);
      if (!l || !r) return null;

      if (l.type === 'int' && r.type === 'int') {
        if (node.op === '+') {
          if (l.tokens.join(',') === r.tokens.join(',')) return { tokens:['DBL', ...l.tokens], type:'int' };
          if (r.tokens.length === 1 && r.tokens[0] === 'C_1') return { tokens:['INC', ...l.tokens], type:'int' };
          return { tokens:['ADD', ...l.tokens, ...r.tokens], type:'int' };
        }
        if (node.op === '-') {
          if (r.tokens.length === 1 && r.tokens[0] === 'C_1') return { tokens:['DEC', ...l.tokens], type:'int' };
          return { tokens:['SUB', ...l.tokens, ...r.tokens], type:'int' };
        }
        if (node.op === '*') {
          if (l.tokens.join(',') === r.tokens.join(',')) return { tokens:['SQ', ...l.tokens], type:'int' };
          if (r.tokens.length === 1 && r.tokens[0] === 'C_2') return { tokens:['DBL', ...l.tokens], type:'int' };
          if (l.tokens.length === 1 && l.tokens[0] === 'C_2') return { tokens:['DBL', ...r.tokens], type:'int' };
          return { tokens:['MUL', ...l.tokens, ...r.tokens], type:'int' };
        }
        if (node.op === '/') return { tokens:['DIV_FLOOR', ...l.tokens, ...r.tokens], type:'int' };
        if (node.op === '%') return { tokens:['MOD', ...l.tokens, ...r.tokens], type:'int' };
        if (node.op === '**') {
          if (node.right.kind === 'Num' && node.right.val === 2) return { tokens:['SQ', ...l.tokens], type:'int' };
          if (node.right.kind === 'Num' && node.right.val === 3) return { tokens:['CUBE', ...l.tokens], type:'int' };
          return { tokens:['POW_INT', ...l.tokens, ...r.tokens], type:'int' };
        }
        if (node.op === '===' || node.op === '==') return { tokens:['EQ_INT', ...l.tokens, ...r.tokens], type:'bool' };
        if (node.op === '!==' || node.op === '!=') return { tokens:['NOT', 'EQ_INT', ...l.tokens, ...r.tokens], type:'bool' };
        if (node.op === '<') {
          if (r.tokens.length === 1 && r.tokens[0] === 'C_0') return { tokens:['IS_NEG', ...l.tokens], type:'bool' };
          return { tokens:['LT_INT', ...l.tokens, ...r.tokens], type:'bool' };
        }
        if (node.op === '<=') return { tokens:['LTE_INT', ...l.tokens, ...r.tokens], type:'bool' };
        if (node.op === '>') {
          if (r.tokens.length === 1 && r.tokens[0] === 'C_0') return { tokens:['IS_POS', ...l.tokens], type:'bool' };
          return { tokens:['GT_INT', ...l.tokens, ...r.tokens], type:'bool' };
        }
        if (node.op === '>=') return { tokens:['GTE_INT', ...l.tokens, ...r.tokens], type:'bool' };
      }
      if (l.type === 'str' && r.type === 'str' && node.op === '+') {
        return { tokens:['STR_CONCAT', ...l.tokens, ...r.tokens], type:'str' };
      }
      if (l.type === 'bool' && r.type === 'bool') {
        if (node.op === '&&') return { tokens:['AND', ...l.tokens, ...r.tokens], type:'bool' };
        if (node.op === '||') return { tokens:['OR', ...l.tokens, ...r.tokens], type:'bool' };
      }
      return null;
    }

    if (node.kind === 'Ternary') {
      const c = lowerExpr(node.cond, envMap);
      const t = lowerExpr(node.thenExpr, envMap);
      const f = lowerExpr(node.elseExpr, envMap);
      if (!c || !t || !f || c.type !== 'bool' || t.type !== f.type) return null;
      if (t.type === 'int') return { tokens:['IF_INT', ...c.tokens, ...t.tokens, ...f.tokens], type:'int' };
      if (t.type === 'arr') return { tokens:['IF_ARR', ...c.tokens, ...t.tokens, ...f.tokens], type:'arr' };
      if (t.type === 'str') return { tokens:['IF_STR', ...c.tokens, ...t.tokens, ...f.tokens], type:'str' };
      if (t.type === 'bool') return { tokens:['OR', 'AND', ...c.tokens, ...t.tokens, 'AND', 'NOT', ...c.tokens, ...f.tokens], type:'bool' };
    }
    return null;
  }

  function lowerAssignStep(accName, stmts, loopEnv){
    if (stmts.length !== 1) return null;
    const s = stmts[0];
    if (s.kind === 'Assign' && s.name === accName) {
      const rhs = lowerExpr(s.expr, loopEnv);
      if (!rhs || rhs.type !== 'int') return null;
      if (s.op === '=') return rhs;
      if (s.op === '+=') {
        if (rhs.tokens.length === 1 && rhs.tokens[0] === 'C_1') return { tokens:['INC', 'VAR0'], type:'int' };
        return { tokens:['ADD', 'VAR0', ...rhs.tokens], type:'int' };
      }
      if (s.op === '-=') {
        if (rhs.tokens.length === 1 && rhs.tokens[0] === 'C_1') return { tokens:['DEC', 'VAR0'], type:'int' };
        return { tokens:['SUB', 'VAR0', ...rhs.tokens], type:'int' };
      }
      if (s.op === '*=') return { tokens:['MUL', 'VAR0', ...rhs.tokens], type:'int' };
    }
    if (s.kind === 'If') {
      const cond = lowerExpr(s.cond, loopEnv);
      const thenStep = lowerAssignStep(accName, s.thenBranch, loopEnv);
      const elseStep = s.elseBranch ? lowerAssignStep(accName, s.elseBranch, loopEnv) : { tokens:['VAR0'], type:'int' };
      if (cond && cond.type === 'bool' && thenStep && elseStep) {
        return { tokens:['IF_INT', ...cond.tokens, ...thenStep.tokens, ...elseStep.tokens], type:'int' };
      }
    }
    return null;
  }

  function lowerStmts(stmts, idx, envMap){
    if (idx >= stmts.length) return null;
    const st = stmts[idx];

    if (st.kind === 'Return') {
      return lowerExpr(st.expr, envMap);
    }

    // Early guard: `if (cond) return a; ...`
    if (st.kind === 'If' && st.thenBranch.length === 1 && st.thenBranch[0].kind === 'Return') {
      const cond = lowerExpr(st.cond, envMap);
      const thenRes = lowerExpr(st.thenBranch[0].expr, envMap);
      const elseRes = st.elseBranch ? lowerStmts(st.elseBranch, 0, envMap) : lowerStmts(stmts, idx + 1, envMap);
      if (cond && cond.type === 'bool' && thenRes && elseRes && thenRes.type === elseRes.type) {
        const ifOp = thenRes.type === 'int' ? 'IF_INT' : (thenRes.type === 'arr' ? 'IF_ARR' : (thenRes.type === 'str' ? 'IF_STR' : null));
        if (ifOp) return { tokens:[ifOp, ...cond.tokens, ...thenRes.tokens, ...elseRes.tokens], type:thenRes.type };
      }
    }

    // Accumulator pattern: `let acc = init; for (...) { ... } return acc;`
    if (st.kind === 'VarDecl' && idx + 2 < stmts.length &&
        (stmts[idx + 1].kind === 'ForOf' || stmts[idx + 1].kind === 'ForRange') &&
        stmts[idx + 2].kind === 'Return') {
      const accName = st.name;
      const initSub = lowerExpr(st.init, envMap);
      const loopStmt = stmts[idx + 1];
      if (initSub && initSub.type === 'int') {
        let foldExpr = null;
        if (loopStmt.kind === 'ForOf') {
          const iterSub = lowerExpr(loopStmt.iter, envMap);
          if (iterSub && iterSub.type === 'arr') {
            const loopEnv = new Map(envMap);
            loopEnv.set(accName, { tokens:['VAR0'], type:'int' });
            loopEnv.set(loopStmt.itemVar, { tokens:['VAR1'], type:'int' });
            const stepSub = lowerAssignStep(accName, loopStmt.body, loopEnv);
            if (stepSub) foldExpr = { tokens:['FOLD_ARR', ...iterSub.tokens, ...initSub.tokens, ...stepSub.tokens], type:'int' };
          }
        } else if (loopStmt.kind === 'ForRange' && loopStmt.initStmt && loopStmt.initStmt.kind === 'VarDecl') {
          const iVar = loopStmt.initStmt.name;
          const startVal = loopStmt.initStmt.init.kind === 'Num' ? loopStmt.initStmt.init.val : -1;
          const cond = loopStmt.condExpr;
          // 1) `for (let i = 0; i < arr.length; i++)` with `arr[i]` => FOLD_ARR
          if (startVal === 0 && cond.kind === 'Binary' && cond.op === '<' &&
              cond.left.kind === 'Id' && cond.left.name === iVar &&
              cond.right.kind === 'Member' && cond.right.prop === 'length' && cond.right.obj.kind === 'Id') {
            const arrName = cond.right.obj.name;
            const arrSub = lowerExpr({ kind:'Id', name:arrName }, envMap);
            if (arrSub && arrSub.type === 'arr') {
              // Rewrite `arr[i]` AST nodes in loop body into synthetic Id `__elem__`
              const rewriteIdx = JSON.parse(JSON.stringify(loopStmt.body), (_, val) => {
                if (val && val.kind === 'Index' && val.obj.kind === 'Id' && val.obj.name === arrName &&
                    val.idx.kind === 'Id' && val.idx.name === iVar) {
                  return { kind:'Id', name:'__elem__' };
                }
                return val;
              });
              const loopEnv = new Map(envMap);
              loopEnv.set(accName, { tokens:['VAR0'], type:'int' });
              loopEnv.set('__elem__', { tokens:['VAR1'], type:'int' });
              const stepSub = lowerAssignStep(accName, rewriteIdx, loopEnv);
              if (stepSub) foldExpr = { tokens:['FOLD_ARR', ...arrSub.tokens, ...initSub.tokens, ...stepSub.tokens], type:'int' };
            }
          }
          // 2) `for (let i = 1; i <= n; i++)` => LOOP_RANGE
          if (!foldExpr && startVal === 1 && cond.kind === 'Binary' && (cond.op === '<=' || cond.op === '<') &&
              cond.left.kind === 'Id' && cond.left.name === iVar) {
            const boundSub = lowerExpr(cond.right, envMap);
            if (boundSub && boundSub.type === 'int') {
              const nToks = cond.op === '<=' ? boundSub.tokens : ['DEC', ...boundSub.tokens];
              const loopEnv = new Map(envMap);
              loopEnv.set(accName, { tokens:['VAR0'], type:'int' });
              loopEnv.set(iVar, { tokens:['VAR1'], type:'int' });
              const stepSub = lowerAssignStep(accName, loopStmt.body, loopEnv);
              if (stepSub) foldExpr = { tokens:['LOOP_RANGE', ...nToks, ...initSub.tokens, ...stepSub.tokens], type:'int' };
            }
          }
        }
        if (foldExpr) {
          const nextEnv = new Map(envMap);
          nextEnv.set(accName, foldExpr);
          return lowerExpr(stmts[idx + 2].expr, nextEnv);
        }
      }
    }

    // Pure `const x = expr; ...` binding: use LET_INT / LET_INT_ARR when possible, else pure inline substitution
    if (st.kind === 'VarDecl') {
      const bound = lowerExpr(st.init, envMap);
      if (!bound) return null;
      if (envMap.size === 0 && (bound.type === 'int' || bound.type === 'arr') && sig.ret === 'int') {
        const letEnv = new Map(envMap);
        letEnv.set(st.name, { tokens:['VAR0'], type:bound.type });
        const bodyRes = lowerStmts(stmts, idx + 1, letEnv);
        if (bodyRes && bodyRes.type === 'int' && bodyRes.tokens.filter(t => t === 'VAR0').length >= 2) {
          const letOp = bound.type === 'int' ? 'LET_INT' : 'LET_INT_ARR';
          return { tokens:[letOp, ...bound.tokens, ...bodyRes.tokens], type:'int' };
        }
      }
      const inlineEnv = new Map(envMap);
      inlineEnv.set(st.name, bound);
      return lowerStmts(stmts, idx + 1, inlineEnv);
    }

    return null;
  }

  const res = lowerStmts(fnAst.stmts, 0, new Map());
  if (!res || res.type !== sig.ret) return null;
  const fullTokens = [sig.name, ...res.tokens];
  const parsed = AST_MOD.parseAST(fullTokens);
  if (parsed.error) return null;
  return parsed;
}

function lowerJSToAST(jsCode, examples){
  let fnAst;
  try {
    fnAst = parseJSFunction(jsCode);
  } catch (e) {
    return { error:'JavaScript 구문 파싱 실패: ' + e.message };
  }
  const candSigs = inferTypesFromJS(fnAst, examples);
  for (const sig of candSigs) {
    const parsed = tryLowerWithSig(fnAst, sig);
    if (parsed) {
      return {
        sig: parsed.sig,
        tokens: parsed.tokens,
        parsed,
        ast: AST_MOD.formatAST(parsed),
        fnName: fnAst.fnName
      };
    }
  }
  return { error:'해당 JavaScript 함수를 지원되는 타입 안전 AST 연산 조합으로 변환하지 못했습니다.' };
}

/* 5. Equivalence-Verified Algebraic AST Optimizer / Refactorer */
function serializeTree(node){
  const out = [node.op];
  for (const c of node.children) out.push(...serializeTree(c));
  return out;
}

function sameNode(a, b){
  return serializeTree(a).join(',') === serializeTree(b).join(',');
}

function simplifyNode(node){
  const ch = node.children.map(simplifyNode);
  const n = { op:node.op, type:node.type, children:ch, nullable:node.nullable };

  // Double involutions: f(f(x)) = x
  if ((n.op === 'NEG' && ch[0].op === 'NEG') ||
      (n.op === 'NOT' && ch[0].op === 'NOT') ||
      (n.op === 'ARR_REV' && ch[0].op === 'ARR_REV') ||
      (n.op === 'STR_REV' && ch[0].op === 'STR_REV')) {
    return ch[0].children[0];
  }
  // Idempotent ops
  if ((n.op === 'ABS' && ch[0].op === 'ABS') ||
      (n.op === 'ARR_UNIQ' && ch[0].op === 'ARR_UNIQ') ||
      (n.op === 'SARR_UNIQ' && ch[0].op === 'SARR_UNIQ') ||
      (n.op === 'STR_LOWER' && ch[0].op === 'STR_LOWER') ||
      (n.op === 'STR_UPPER' && ch[0].op === 'STR_UPPER') ||
      (n.op === 'STR_TRIM' && ch[0].op === 'STR_TRIM')) {
    return ch[0];
  }
  if ((n.op === 'ARR_SORT_ASC' || n.op === 'ARR_SORT_DESC') &&
      (ch[0].op === 'ARR_SORT_ASC' || ch[0].op === 'ARR_SORT_DESC' || ch[0].op === 'ARR_REV')) {
    return { op:n.op, type:'arr', children:[ch[0].children[0]], nullable:false };
  }
  // Order-invariant array reductions over redundant sort/reverse
  if (['ARR_LEN', 'ARR_SUM', 'ARR_PROD', 'ARR_MAX', 'ARR_MIN', 'ARR_SPAN'].includes(n.op) &&
      ['ARR_REV', 'ARR_SORT_ASC', 'ARR_SORT_DESC'].includes(ch[0].op)) {
    return { op:n.op, type:n.type, children:[ch[0].children[0]], nullable:n.nullable };
  }
  if (['ARR_COUNT_IF', 'ARR_ANY', 'ARR_ALL'].includes(n.op) &&
      ['ARR_REV', 'ARR_SORT_ASC', 'ARR_SORT_DESC'].includes(ch[1].op)) {
    return { op:n.op, type:n.type, children:[ch[0], ch[1].children[0]], nullable:n.nullable };
  }
  // Filter + length fusion: ARR_LEN(ARR_FILTER(p, a)) => ARR_COUNT_IF(p, a)
  if (n.op === 'ARR_LEN' && ch[0].op === 'ARR_FILTER') {
    return { op:'ARR_COUNT_IF', type:'int', children:ch[0].children, nullable:false };
  }
  // Arithmetic identities (guarded against nullable operands so null semantics stay 100% identical)
  if (n.op === 'ADD' && ch[1].op === 'C_0') return ch[0];
  if (n.op === 'ADD' && ch[0].op === 'C_0') return ch[1];
  if (n.op === 'SUB' && ch[1].op === 'C_0') return ch[0];
  if (n.op === 'MUL' && ch[1].op === 'C_1') return ch[0];
  if (n.op === 'MUL' && ch[0].op === 'C_1') return ch[1];
  if (n.op === 'MUL' && !ch[0].nullable && !ch[1].nullable && (ch[0].op === 'C_0' || ch[1].op === 'C_0')) {
    return { op:'C_0', type:'int', children:[], nullable:false };
  }
  // Conditional branch fusion
  if ((n.op === 'IF_INT' || n.op === 'IF_ARR' || n.op === 'IF_STR') && sameNode(ch[1], ch[2])) {
    return ch[1];
  }
  if (n.op === 'IF_INT' && ch[0].op === 'C_TRUE') return ch[1];
  if (n.op === 'IF_INT' && ch[0].op === 'C_FALSE') return ch[2];
  // Loop vectorization: FOLD_ARR(a, 0, acc+x) => ARR_SUM(a); LOOP_RANGE(n, 0, acc+i) => SUM_1_TO_N(n)
  if (n.op === 'FOLD_ARR' && ch[1].op === 'C_0' && serializeTree(ch[2]).join(' ') === 'ADD VAR0 VAR1') {
    return { op:'ARR_SUM', type:'int', children:[ch[0]], nullable:false };
  }
  if (n.op === 'FOLD_ARR' && ch[1].op === 'C_1' && serializeTree(ch[2]).join(' ') === 'MUL VAR0 VAR1') {
    return { op:'ARR_PROD', type:'int', children:[ch[0]], nullable:false };
  }
  if (n.op === 'LOOP_RANGE' && !ch[0].nullable && ch[1].op === 'C_0' && serializeTree(ch[2]).join(' ') === 'ADD VAR0 VAR1') {
    return { op:'SUM_1_TO_N', type:'int', children:[ch[0]], nullable:false };
  }
  return n;
}

function optimizeAST(tokensOrParsed){
  const orig = tokensOrParsed && tokensOrParsed.sig ? tokensOrParsed : AST_MOD.parseAST(tokensOrParsed);
  if (orig.error) return { error:orig.error };
  let cur = orig;
  for (let pass = 0; pass < 4; pass++) {
    const nextRoot = simplifyNode(cur.root);
    const nextTokens = [cur.sig.name, ...serializeTree(nextRoot)];
    if (nextTokens.join(' ') === cur.tokens.join(' ')) break;
    const nextParsed = AST_MOD.parseAST(nextTokens);
    if (nextParsed.error) break;
    // Differential equivalence gate: accept rewrite ONLY if 0 disagreements across probe inputs!
    if (SYN_MOD && SYN_MOD.findDistinguishingInput(cur, nextParsed)) break;
    cur = nextParsed;
  }
  const saved = orig.tokens.length - cur.tokens.length;
  return {
    optimized: cur.tokens.join(' ') !== orig.tokens.join(' '),
    savedTokens: saved,
    beforeTokens: orig.tokens,
    afterTokens: cur.tokens,
    beforeAST: AST_MOD.formatAST(orig),
    afterAST: AST_MOD.formatAST(cur),
    js: AST_MOD.compileToJS(cur),
    parsed: cur
  };
}

function looksLikeJSCode(text){
  const s = String(text || '').trim();
  return /^(?:function\b|(?:const|let|var)\s+[A-Za-z_$]|\([^)]*\)\s*=>|[A-Za-z_$][A-Za-z0-9_$]*\s*=>)/.test(s);
}

const api = {
  tokenizeJS,
  parseJSFunction,
  encodeIntLiteral,
  lowerJSToAST,
  optimizeAST,
  looksLikeJSCode
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSCodeParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
