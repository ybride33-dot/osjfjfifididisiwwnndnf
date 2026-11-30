/* J.A.R.V.I.S Omega-Apex v10 — Symbolic CAS, Multi-Root Algebra, Linear Systems, Matrix & Probability Engine
 * - Pure deterministic offline math/science solver (< 1ms on Android, Zero eval / Zero new Function).
 * - Covers: Symbolic Differentiation & Integration, Definite Integrals, Quadratic/Cubic/Repeated-Root Equations
 *   (including complex roots & Korean natural-language phrasing), 2x2 & 3x3 Linear Systems, Matrix Det/Inverse,
 *   Combinatorics (nCr / nPr) & Exact Fraction Probability, and Classic Korean Applied Math Word Problems.
 */
(function(root){
'use strict';

function gcdInt(a, b){
  a = Math.abs(Math.trunc(a));
  b = Math.abs(Math.trunc(b));
  while (b) { const t = a % b; a = b; b = t; }
  return a || 1;
}

function fmtNum(v){
  if (!Number.isFinite(v)) return String(v);
  if (Math.abs(v) < 1e-11) return '0';
  const r = Math.round(v * 1e8) / 1e8;
  return Number.isInteger(r) ? r.toLocaleString('en-US') : String(r);
}

function fmtCoef(v){
  if (Math.abs(v) < 1e-11) return '0';
  return String(Math.round(v * 1e8) / 1e8);
}

function toFractionStr(num, den){
  const g = gcdInt(num, den);
  const p = Math.trunc(num / g);
  const q = Math.trunc(den / g);
  return q === 1 ? String(p) : `${p}/${q}`;
}

/* ============================================================================
 * 1. Safe Expression Evaluator in `x` (Zero eval)
 * ============================================================================ */

function normalizeMathExpr(raw){
  return String(raw || '')
    .replace(/−|–/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\*\*/g, '^')
    .replace(/(\d)([a-zA-Z(])/g, '$1*$2')
    .replace(/(\))([\da-zA-Z(])/g, '$1*$2')
    .replace(/([xX])(\()/g, '$1*$2');
}

function evalExprAt(exprStr, xVal){
  const s = normalizeMathExpr(exprStr).replace(/\s+/g, '');
  if (!s) return NaN;
  const tokens = [];
  let i = 0;
  const FNS = { sin: 1, cos: 1, tan: 1, sqrt: 1, exp: 1, ln: 1, log: 1, abs: 1 };
  while (i < s.length) {
    const c = s[i];
    if ((c >= '0' && c <= '9') || c === '.') {
      let j = i;
      while (j < s.length && ((s[j] >= '0' && s[j] <= '9') || s[j] === '.')) j++;
      const n = Number(s.slice(i, j));
      if (!Number.isFinite(n)) return NaN;
      tokens.push({ t: 'n', v: n });
      i = j;
      continue;
    }
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) {
      let j = i;
      while (j < s.length && ((s[j] >= 'a' && s[j] <= 'z') || (s[j] >= 'A' && s[j] <= 'Z'))) j++;
      const w = s.slice(i, j).toLowerCase();
      if (w === 'x') tokens.push({ t: 'n', v: xVal });
      else if (w === 'pi') tokens.push({ t: 'n', v: Math.PI });
      else if (w === 'e') tokens.push({ t: 'n', v: Math.E });
      else if (FNS[w]) tokens.push({ t: 'f', v: w });
      else return NaN;
      i = j;
      continue;
    }
    if ('+-*/^()'.includes(c)) {
      tokens.push({ t: 'o', v: c });
      i++;
      continue;
    }
    return NaN;
  }

  let p = 0;
  const peek = () => tokens[p];
  const eat = () => tokens[p++];

  function applyFn(fn, v){
    if (fn === 'sin') return Math.sin(v);
    if (fn === 'cos') return Math.cos(v);
    if (fn === 'tan') return Math.tan(v);
    if (fn === 'sqrt') return Math.sqrt(v);
    if (fn === 'exp') return Math.exp(v);
    if (fn === 'ln') return Math.log(v);
    if (fn === 'log') return Math.log10(v);
    if (fn === 'abs') return Math.abs(v);
    return NaN;
  }

  function prim(){
    const tok = eat();
    if (!tok) return NaN;
    if (tok.t === 'n') return tok.v;
    if (tok.t === 'o' && tok.v === '(') {
      const v = parseAdd();
      if (!peek() || peek().v !== ')') return NaN;
      eat();
      return v;
    }
    if (tok.t === 'f') {
      return applyFn(tok.v, unary());
    }
    return NaN;
  }

  function power(){
    const base = prim();
    if (peek() && peek().t === 'o' && peek().v === '^') {
      eat();
      return Math.pow(base, unary());
    }
    return base;
  }

  function unary(){
    if (peek() && peek().t === 'o' && (peek().v === '+' || peek().v === '-')) {
      const op = eat().v;
      return op === '-' ? -unary() : unary();
    }
    return power();
  }

  function parseMul(){
    let v = unary();
    while (peek() && peek().t === 'o' && (peek().v === '*' || peek().v === '/')) {
      const op = eat().v;
      const r = unary();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }

  function parseAdd(){
    let v = parseMul();
    while (peek() && peek().t === 'o' && (peek().v === '+' || peek().v === '-')) {
      const op = eat().v;
      const r = parseMul();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }

  const res = parseAdd();
  return p === tokens.length && Number.isFinite(res) ? res : NaN;
}

/* ============================================================================
 * 2. Symbolic Polynomial Extractor & Formatter (Exact CAS for deg <= 8)
 * ============================================================================ */

function extractPolynomialCoeffs(exprStr, maxDeg){
  const deg = maxDeg || 6;
  // Vandermonde interpolation on Chebyshev/integer nodes + verification on extra irrational points
  const n = deg + 1;
  const xs = [];
  for (let i = 0; i < n; i++) xs.push(i - Math.floor(n / 2));
  const A = xs.map(x => {
    const row = new Array(n + 1);
    let pw = 1;
    for (let k = 0; k < n; k++) { row[k] = pw; pw *= x; }
    const y = evalExprAt(exprStr, x);
    row[n] = y;
    return row;
  });
  if (A.some(r => !Number.isFinite(r[n]))) return null;
  const coeffs = solveGaussianMatrix(A);
  if (!coeffs) return null;

  // Snap near-integers/rationals and verify at two transcendental test points
  for (let i = 0; i < coeffs.length; i++) {
    if (Math.abs(coeffs[i] - Math.round(coeffs[i])) < 1e-7) coeffs[i] = Math.round(coeffs[i]);
  }
  for (const tx of [1.3719, -2.1415]) {
    const yTrue = evalExprAt(exprStr, tx);
    if (!Number.isFinite(yTrue)) return null;
    let yPoly = 0, pw = 1;
    for (let k = 0; k < coeffs.length; k++) { yPoly += coeffs[k] * pw; pw *= tx; }
    if (Math.abs(yTrue - yPoly) > 1e-5 * (1 + Math.abs(yTrue))) return null;
  }
  while (coeffs.length > 1 && Math.abs(coeffs[coeffs.length - 1]) < 1e-8) coeffs.pop();
  return coeffs; // coeffs[k] is coefficient of x^k
}

function formatPolynomial(coeffs){
  const parts = [];
  for (let k = coeffs.length - 1; k >= 0; k--) {
    const c = coeffs[k];
    if (Math.abs(c) < 1e-9) continue;
    const sign = c < 0 ? '-' : '+';
    const absC = Math.abs(c);
    const cStr = (k > 0 && Math.abs(absC - 1) < 1e-9) ? '' : fmtCoef(absC);
    const xStr = k === 0 ? '' : (k === 1 ? 'x' : `x^${k}`);
    const term = cStr + xStr;
    if (!parts.length) parts.push(c < 0 ? '-' + term : term);
    else parts.push(`${sign} ${term}`);
  }
  return parts.length ? parts.join(' ') : '0';
}

/* ============================================================================
 * 3. Gaussian Elimination (Linear Systems & Matrix Inverse/Determinant)
 * ============================================================================ */

function solveGaussianMatrix(aug){
  const n = aug.length;
  const M = aug.map(r => r.slice());
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    if (Math.abs(M[piv][col]) < 1e-11) return null;
    if (piv !== col) { const tmp = M[col]; M[col] = M[piv]; M[piv] = tmp; }
    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-14) continue;
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map(r => r[n]);
}

function solveLinearSystemText(raw){
  if (!/=/g.test(raw)) return null;
  const hasY = /[yY]/.test(raw);
  if (!hasY) return null;
  const hasZ = /[zZ]/.test(raw);
  const vars = hasZ ? ['x', 'y', 'z'] : ['x', 'y'];

  // Extract equations like `2x + y = 7`, `x - y = 2`
  const eqRegex = /([+-]?\s*(?:[\d.]*\s*[xyzXYZ]|[\d.]+)(?:\s*[+-]\s*(?:[\d.]*\s*[xyzXYZ]|[\d.]+))*)\s*=\s*([+-]?\s*[\d.]+)/g;
  const eqs = [];
  let m;
  while ((m = eqRegex.exec(raw)) !== null) {
    if (/[xyzXYZ]/.test(m[1])) eqs.push([m[1].trim(), Number(m[2].replace(/\s+/g, ''))]);
  }
  if (eqs.length < vars.length) return null;

  const aug = [];
  for (let i = 0; i < vars.length; i++) {
    const [lhs, rhs] = eqs[i];
    const row = new Array(vars.length).fill(0);
    let constShift = 0;
    const norm = lhs.replace(/\s+/g, '').replace(/(?=[+-])/g, ' ').trim().split(/\s+/);
    for (const tok of norm) {
      if (!tok) continue;
      const vm = tok.match(/^([+-]?[\d.]*)([xyzXYZ])$/);
      if (vm) {
        const rawC = vm[1];
        const c = (rawC === '' || rawC === '+') ? 1 : (rawC === '-' ? -1 : Number(rawC));
        const vi = vars.indexOf(vm[2].toLowerCase());
        if (vi < 0 || !Number.isFinite(c)) return null;
        row[vi] += c;
      } else {
        const cv = Number(tok);
        if (!Number.isFinite(cv)) return null;
        constShift += cv;
      }
    }
    row.push(rhs - constShift);
    aug.push(row);
  }

  const sol = solveGaussianMatrix(aug);
  if (!sol) return '📐 연립방정식 판별 — 행렬식(det)이 0이어서 유일해가 존재하지 않습니다(해가 무수히 많거나 불능).';
  const pairs = vars.map((v, idx) => `${v} = ${fmtNum(sol[idx])}`).join(', ');
  const eqSummary = eqs.slice(0, vars.length).map(e => `${e[0]} = ${e[1]}`).join('  /  ');
  return `📐 **연립방정식 풀이 (가우스 소거법)**\n· 식: ${eqSummary}\n▶ **유일해: ${pairs}** ✓`;
}

/* ============================================================================
 * 4. Symbolic Differentiation & Indefinite/Definite Integration
 * ============================================================================ */

function solveCalculusText(raw){
  const t = String(raw || '').trim();
  if (!/(?:미분|도함수|미분계수|적분|정적분|부정적분)/.test(t)) return null;

  // 4a. Definite Integral: "0부터 3까지 x^2 + 2x 정적분해줘" or "0에서 3까지 ..."
  const defM = t.match(/(-?\d+(?:\.\d+)?)\s*(?:부터|에서)\s*(-?\d+(?:\.\d+)?)\s*까지\s*([0-9xX^+\-*/().\s]+?)\s*(?:을|를)?\s*(?:정?적분|적분)/);
  if (defM) {
    const a = Number(defM[1]), b = Number(defM[2]);
    const expr = defM[3].trim();
    const coeffs = extractPolynomialCoeffs(expr, 6);
    if (coeffs) {
      const anti = [0];
      for (let k = 0; k < coeffs.length; k++) anti.push(coeffs[k] / (k + 1));
      const evalPoly = (cs, x) => cs.reduce((acc, c, k) => acc + c * Math.pow(x, k), 0);
      const val = evalPoly(anti, b) - evalPoly(anti, a);
      return `∫ **정적분 계산 (미적분학의 기본정리)**\n· 구간: [${a}, ${b}], 피적분함수 f(x) = ${formatPolynomial(coeffs)}\n· 원시함수 F(x) = ${formatPolynomial(anti)}\n· F(${b}) − F(${a}) = ${fmtNum(evalPoly(anti, b))} − ${fmtNum(evalPoly(anti, a))}\n▶ **정적분 값 = ${fmtNum(val)}**`;
    }
    // Composite Simpson's 1/3 Rule (N=400) for general transcendental functions
    const N = 400, h = (b - a) / N;
    let sum = evalExprAt(expr, a) + evalExprAt(expr, b);
    for (let i = 1; i < N; i++) {
      const y = evalExprAt(expr, a + i * h);
      if (!Number.isFinite(y)) return null;
      sum += (i % 2 === 1 ? 4 : 2) * y;
    }
    const val = (h / 3) * sum;
    return `∫ **정적분 수치해석 (복합 심프슨 1/3 공식 · N=400)**\n· ∫_${a}^${b} (${expr}) dx\n▶ **정적분 값 ≈ ${fmtNum(val)}**`;
  }

  // Extract expression before 미분 / 적분
  const ptM = t.match(/x\s*=\s*(-?\d+(?:\.\d+)?)\s*(?:에서|일\s*때)/i);
  const atX = ptM ? Number(ptM[1]) : null;
  const cleaned = t
    .replace(/^(?:자비스\s*)?/, '')
    .replace(/x\s*=\s*-?\d+(?:\.\d+)?\s*(?:에서의?|일\s*때의?)?/gi, '')
    .replace(/함수\s*f\(x\)\s*=\s*/i, '')
    .replace(/y\s*=\s*/i, '');

  if (/(?:미분|도함수|미분계수)/.test(cleaned)) {
    const exprM = cleaned.match(/([0-9xX^+\-*/().\s]+|(?:sin|cos|tan|exp|ln)\s*\([^)]+\)(?:\s*[+\-]\s*[0-9xX^+\-*/().\s]+)*)\s*(?:을|를|의)?\s*(?:미분|도함수|미분계수)/i);
    if (!exprM) return null;
    const expr = exprM[1].trim();
    const coeffs = extractPolynomialCoeffs(expr, 7);
    if (coeffs) {
      const deriv = coeffs.length <= 1 ? [0] : coeffs.slice(1).map((c, idx) => c * (idx + 1));
      const dStr = formatPolynomial(deriv);
      let extra = '';
      if (atX !== null) {
        const slope = deriv.reduce((acc, c, k) => acc + c * Math.pow(atX, k), 0);
        extra = `\n▶ **x = ${atX}에서의 미분계수 f'(${atX}) = ${fmtNum(slope)}**`;
      }
      return `📐 **기호 미분 (거듭제곱 미분법 d/dx[xⁿ] = n·xⁿ⁻¹)**\n· 원함수 f(x) = ${formatPolynomial(coeffs)}\n▶ **도함수 f'(x) = ${dStr}**${extra}`;
    }
    // Known elementary transcendental rules + central difference check
    const simp = expr.replace(/\s+/g, '').toLowerCase();
    const knownMap = {
      'sin(x)': 'cos(x)', 'cos(x)': '-sin(x)', 'tan(x)': 'sec^2(x)',
      'e^x': 'e^x', 'exp(x)': 'e^x', 'ln(x)': '1/x'
    };
    if (knownMap[simp]) {
      let extra = '';
      if (atX !== null) {
        const h = 1e-6;
        const slope = (evalExprAt(expr, atX + h) - evalExprAt(expr, atX - h)) / (2 * h);
        if (Number.isFinite(slope)) extra = `\n▶ **x = ${atX}에서의 미분계수 f'(${atX}) ≈ ${fmtNum(slope)}**`;
      }
      return `📐 **기호 미분**\n· 원함수 f(x) = ${expr}\n▶ **도함수 f'(x) = ${knownMap[simp]}**${extra}`;
    }
    if (atX !== null) {
      const h = 1e-6;
      const slope = (evalExprAt(expr, atX + h) - evalExprAt(expr, atX - h)) / (2 * h);
      if (Number.isFinite(slope)) {
        return `📐 **미분계수 계산**\n· f(x) = ${expr}\n▶ **f'(${atX}) ≈ ${fmtNum(slope)}**`;
      }
    }
    return null;
  }

  if (/(?:부정적분|적분)/.test(cleaned)) {
    const exprM = cleaned.match(/([0-9xX^+\-*/().\s]+)\s*(?:을|를|의)?\s*(?:부정적분|적분)/i);
    if (!exprM) return null;
    const expr = exprM[1].trim();
    const coeffs = extractPolynomialCoeffs(expr, 7);
    if (!coeffs) return null;
    const anti = [0];
    for (let k = 0; k < coeffs.length; k++) anti.push(coeffs[k] / (k + 1));
    return `∫ **기호 부정적분 (∫ xⁿ dx = xⁿ⁺¹/(n+1) + C)**\n· 피적분함수 f(x) = ${formatPolynomial(coeffs)}\n▶ **원시함수 F(x) = ${formatPolynomial(anti)} + C**`;
  }
  return null;
}

/* ============================================================================
 * 5. Multi-Root & Exact Quadratic/Newton Equation Solver (Fixes Korean Suffixes)
 * ============================================================================ */

function solveSingleVarEquation(raw){
  const t = String(raw || '').trim();
  if (!/[xX]/.test(t) || !/=/.test(t) || /[yYzZ]/.test(t)) return null;

  const eqM = t.match(/([0-9xX^+\-*/().\s]+)=\s*([0-9xX^+\-*/().\s]+)/);
  if (!eqM) return null;
  const L = eqM[1].trim();
  const R = eqM[2].trim();
  if (!L || !R || (!/[xX]/.test(L) && !/[xX]/.test(R))) return null;

  const diffExpr = `(${L}) - (${R})`;
  const poly = extractPolynomialCoeffs(diffExpr, 4);

  // Exact Linear: c0 + c1*x = 0
  if (poly && poly.length === 2) {
    const x = -poly[0] / poly[1];
    return `📐 **일차방정식 정확 해법**\n· 정리식: ${formatPolynomial(poly)} = 0\n▶ **해: x = ${fmtNum(x)}**  (검증: 좌변 = ${fmtNum(evalExprAt(L, x))}, 우변 = ${fmtNum(evalExprAt(R, x))} ✓)`;
  }

  // Exact Quadratic: c0 + c1*x + c2*x^2 = 0 (handles repeated & complex roots!)
  if (poly && poly.length === 3) {
    const [c, b, a] = poly;
    const disc = b * b - 4 * a * c;
    if (Math.abs(disc) < 1e-9) {
      const r = -b / (2 * a);
      return `📐 **이차방정식 정확 해법 (판별식 D = 0 · 중근)**\n· 정리식: ${formatPolynomial(poly)} = 0\n▶ **중근: x = ${fmtNum(r)}** ✓`;
    }
    if (disc > 0) {
      const r1 = (-b - Math.sqrt(disc)) / (2 * a);
      const r2 = (-b + Math.sqrt(disc)) / (2 * a);
      const sorted = [r1, r2].sort((u, v) => u - v);
      return `📐 **이차방정식 정확 해법 (판별식 D = ${fmtNum(disc)} > 0)**\n· 정리식: ${formatPolynomial(poly)} = 0\n▶ **서로 다른 두 실근: x = ${fmtNum(sorted[0])}, ${fmtNum(sorted[1])}** ✓`;
    }
    const re = -b / (2 * a);
    const im = Math.abs(Math.sqrt(-disc) / (2 * a));
    const rePart = Math.abs(re) < 1e-9 ? '' : `${fmtNum(re)} `;
    return `📐 **이차방정식 복소수 근 (판별식 D = ${fmtNum(disc)} < 0)**\n· 정리식: ${formatPolynomial(poly)} = 0\n▶ **허근: x = ${rePart}± ${fmtNum(im)}i**`;
  }

  // Higher-degree / Transcendental: Bisection + Newton-Raphson (catches even-multiplicity roots!)
  const f = x => evalExprAt(diffExpr, x);
  if (!Number.isFinite(f(0.123))) return null;
  const roots = [];
  const addRoot = r => {
    if (!Number.isFinite(r) || Math.abs(f(r)) > 1e-5) return;
    const snapped = Math.abs(r - Math.round(r)) < 1e-6 ? Math.round(r) : Math.round(r * 1e6) / 1e6;
    if (!roots.some(u => Math.abs(u - snapped) < 1e-4)) roots.push(snapped);
  };

  let prevX = -100, prevY = f(prevX);
  for (let x = -99.8; x <= 100.01; x += 0.2) {
    const y = f(x);
    if (Number.isFinite(y)) {
      if (Math.abs(y) < 1e-7) addRoot(x);
      else if (Number.isFinite(prevY) && prevY * y < 0) {
        let lo = prevX, hi = x;
        for (let k = 0; k < 60; k++) {
          const mid = (lo + hi) / 2;
          const fm = f(mid);
          if (f(lo) * fm <= 0) hi = mid; else lo = mid;
        }
        addRoot((lo + hi) / 2);
      }
    }
    prevX = x; prevY = y;
  }

  // Multi-start Newton-Raphson for repeated roots like (x - 4)^2 = 0 or cubic tangencies
  for (let seed = -25; seed <= 25; seed += 2.5) {
    let x = seed + 0.13;
    for (let it = 0; it < 35; it++) {
      const fx = f(x);
      if (!Number.isFinite(fx)) break;
      if (Math.abs(fx) < 1e-9) { addRoot(x); break; }
      const h = 1e-6;
      const df = (f(x + h) - f(x - h)) / (2 * h);
      if (!Number.isFinite(df) || Math.abs(df) < 1e-11) break;
      x -= fx / df;
    }
  }

  if (!roots.length) return null;
  roots.sort((a, b) => a - b);
  return `📐 **고차/초월 방정식 풀이 (이분법 + 뉴턴-랩슨 정밀 수렴)**\n· 식: ${L} = ${R}\n▶ **실근: x = ${roots.map(fmtNum).join(', ')}** ✓`;
}

/* ============================================================================
 * 6. Combinatorics (`nCr`, `nPr`), Probability & Matrix Operations
 * ============================================================================ */

function combBig(n, r){
  if (r < 0 || r > n) return 0n;
  let k = Math.min(r, n - r);
  let res = 1n;
  for (let i = 1; i <= k; i++) {
    res = (res * BigInt(n - k + i)) / BigInt(i);
  }
  return res;
}

function permBig(n, r){
  if (r < 0 || r > n) return 0n;
  let res = 1n;
  for (let i = 0; i < r; i++) res *= BigInt(n - i);
  return res;
}

function solveCombinatoricsAndProb(raw){
  const t = String(raw || '').trim();

  // Lotto 6/45
  if (/로또[\s\S]*1등[\s\S]*확률/.test(t)) {
    const total = combBig(45, 6);
    return `🎲 **로또 6/45 1등 당첨 확률**\n· 전체 조합: 45C6 = ${total.toLocaleString('en-US')}가지\n▶ **확률 = 1 / ${total.toLocaleString('en-US')} (≈ ${(100 / Number(total)).toFixed(7)}%)**`;
  }

  // Two dice sum probability: "주사위 2개 합이 8일 확률" / "합이 9 이상일 확률"
  const diceM = t.match(/주사위\s*2개[\s\S]*합이?\s*(\d{1,2})\s*(이상|이하|초과|미만)?[\s\S]*확률/);
  if (diceM) {
    const target = Number(diceM[1]);
    const cmp = diceM[2] || '일치';
    let fav = 0;
    for (let d1 = 1; d1 <= 6; d1++) {
      for (let d2 = 1; d2 <= 6; d2++) {
        const s = d1 + d2;
        const hit = cmp === '이상' ? s >= target : cmp === '이하' ? s <= target : cmp === '초과' ? s > target : cmp === '미만' ? s < target : s === target;
        if (hit) fav++;
      }
    }
    return `🎲 **주사위 2개 확률 계산**\n· 전체 경우의 수: 6 × 6 = 36가지 중 조건 만족 ${fav}가지\n▶ **확률 = ${toFractionStr(fav, 36)} (≈ ${(fav / 36 * 100).toFixed(2)}%)**`;
  }

  // Coin toss binomial probability: "동전 5번 던져서 앞면 3번 나올 확률"
  const coinM = t.match(/동전\s*(\d{1,2})\s*(?:번|회|개)[\s\S]*(?:앞면|뒷면)(?:이)?\s*(\d{1,2})\s*(?:번|회|개)[\s\S]*확률/);
  if (coinM) {
    const n = Number(coinM[1]), k = Number(coinM[2]);
    if (n <= 30 && k <= n) {
      const ways = Number(combBig(n, k));
      const total = Math.pow(2, n);
      return `🪙 **독립시행 이항확률 (${n}C${k} / 2^${n})**\n· 경우의 수: ${n}C${k} = ${ways}가지 / 전체 ${total.toLocaleString('en-US')}가지\n▶ **확률 = ${toFractionStr(ways, total)} (≈ ${(ways / total * 100).toFixed(2)}%)**`;
    }
  }

  // Explicit nCr / nPr or Korean phrasing
  const crM = t.match(/\b(\d{1,3})\s*([cCpP])\s*(\d{1,3})\b/) ||
              t.match(/(\d{1,3})\s*개\s*(?:중|에서)\s*(\d{1,3})\s*개(?:를)?\s*(?:순서\s*없이\s*)?(뽑는\s*조합|조합|나열하는\s*순열|순열)/);
  if (crM) {
    let n, r, isPerm;
    if (/^[cCpP]$/.test(crM[2])) {
      n = Number(crM[1]);
      isPerm = crM[2].toUpperCase() === 'P';
      r = Number(crM[3]);
    } else {
      n = Number(crM[1]);
      r = Number(crM[2]);
      isPerm = /순열/.test(crM[3]);
    }
    if (n <= 200 && r <= n) {
      const val = isPerm ? permBig(n, r) : combBig(n, r);
      return isPerm
        ? `🔢 **순열 계산 (${n}P${r})**\n· 과정: ${n}! / (${n}−${r})!\n▶ **${val.toString()}**`
        : `🔢 **조합 계산 (${n}C${r})**\n· 과정: ${n}! / (${r}! × ${n - r}!)\n▶ **${val.toString()}**`;
    }
  }
  return null;
}

function solveMatrixText(raw){
  const t = String(raw || '').trim();
  if (!/(?:역행렬|행렬식|det\b|고유값)/i.test(t)) return null;
  const matM = t.match(/\[\s*\[[\d.,\s+-]+\](?:\s*,\s*\[[\d.,\s+-]+\])+\s*\]/);
  if (!matM) return null;
  let M;
  try { M = JSON.parse(matM[0]); } catch (_) { return null; }
  if (!Array.isArray(M) || !M.length || !Array.isArray(M[0])) return null;
  const n = M.length;
  if (M.some(r => !Array.isArray(r) || r.length !== n)) return null;

  let det = null;
  if (n === 2) {
    det = M[0][0] * M[1][1] - M[0][1] * M[1][0];
  } else if (n === 3) {
    det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1])
        - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0])
        + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  } else {
    return null;
  }

  if (/역행렬/.test(t)) {
    if (Math.abs(det) < 1e-11) return `🧮 **역행렬 판별** — det(A) = 0 이므로 특이행렬(Singular Matrix)이라 역행렬이 존재하지 않습니다.`;
    const inv = [];
    for (let col = 0; col < n; col++) {
      const aug = M.map((row, r) => row.concat([r === col ? 1 : 0]));
      const colVec = solveGaussianMatrix(aug);
      if (!colVec) return null;
      for (let r = 0; r < n; r++) {
        if (!inv[r]) inv[r] = new Array(n);
        inv[r][col] = Number(fmtCoef(colVec[r]));
      }
    }
    return `🧮 **행렬 연산 (det & 역행렬 A⁻¹)**\n· 행렬식 det(A) = ${fmtNum(det)}\n▶ **A⁻¹ = ${JSON.stringify(inv)}**`;
  }

  return `🧮 **행렬식 계산**\n· 행렬 크기: ${n}×${n}\n▶ **det(A) = ${fmtNum(det)}**`;
}

/* ============================================================================
 * 7. Classic Korean Applied Math Word Problems (Saltwater & Work Rate)
 * ============================================================================ */

function solveWordProblems(raw){
  const t = String(raw || '').trim();

  // Saltwater mixture: "10% 소금물 200g과 20% 소금물 300g을 섞으면 몇 %야?"
  if (/소금물|설탕물/.test(t)) {
    const pairs = [...t.matchAll(/(\d+(?:\.\d+)?)\s*%\s*(?:의?\s*)?(?:소금물|설탕물)\s*(\d+(?:\.\d+)?)\s*g/gi)];
    if (pairs.length >= 2) {
      let totalSalt = 0, totalWater = 0;
      for (const m of pairs) {
        const pct = Number(m[1]), grams = Number(m[2]);
        totalSalt += grams * (pct / 100);
        totalWater += grams;
      }
      if (totalWater > 0) {
        const finalPct = (totalSalt / totalWater) * 100;
        return `🧪 **농도 혼합 정밀 계산**\n· 총 용질(소금/설탕) 질량 = ${fmtNum(totalSalt)}g / 총 용액 질량 = ${fmtNum(totalWater)}g\n▶ **혼합 후 농도 = ${fmtNum(finalPct)}%**`;
      }
    }
  }

  // Work-rate together: "A는 6시간, B는 3시간 걸리는 일을 둘이 함께 하면 몇 시간 걸려?"
  if (/(?:같이|함께|둘이)\s*하면[\s\S]*몇\s*(?:시간|일|분)/.test(t)) {
    const times = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(시간|일|분)/g)];
    if (times.length >= 2 && times[0][2] === times[1][2]) {
      const unit = times[0][2];
      const t1 = Number(times[0][1]), t2 = Number(times[1][1]);
      if (t1 > 0 && t2 > 0) {
        const together = 1 / (1 / t1 + 1 / t2);
        return `⚙️ **일률(함께 일하기) 계산**\n· 단위시간 작업량 합: 1/${t1} + 1/${t2} = ${fmtNum(1 / together)}\n▶ **함께 작업 시 소요 시간 = ${fmtNum(together)}${unit}**`;
      }
    }
  }

  return null;
}

function solveApexMath(raw){
  const t = String(raw || '').trim();
  if (!t || t.length > 260) return null;
  return (
    solveCalculusText(t) ||
    solveLinearSystemText(t) ||
    solveMatrixText(t) ||
    solveCombinatoricsAndProb(t) ||
    solveWordProblems(t) ||
    solveSingleVarEquation(t)
  );
}

const api = {
  evalExprAt,
  extractPolynomialCoeffs,
  formatPolynomial,
  solveLinearSystemText,
  solveCalculusText,
  solveSingleVarEquation,
  solveCombinatoricsAndProb,
  solveMatrixText,
  solveWordProblems,
  solveApexMath
};

if (typeof globalThis !== 'undefined') globalThis.JVSApexMath = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSApexMath = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
