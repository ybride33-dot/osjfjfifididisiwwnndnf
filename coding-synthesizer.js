/* J.A.R.V.I.S Neuro-Symbolic Verifier, Bottom-Up CEGIS Synthesizer & Differential Fuzzer v1.
 * Observational-equivalence synthesis + active counterexample generation. Never executes raw JS.
 */
(function(root){
'use strict';

const AST_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./neuro-symbolic-ast')
  : root.JVSNeuroSymbolicAST;

const MEMORY_KEY = 'jvs-omega-memory';
const MAX_MEMORY = 50;

function validExamplesFormat(examples){
  if (!Array.isArray(examples) || examples.length < 1 || examples.length > 12) {
    return '예제는 args 배열과 output을 가진 객체로 1~12개 입력해 주세요.';
  }
  for (let i = 0; i < examples.length; i++) {
    const e = examples[i];
    if (!e || typeof e !== 'object' || !Array.isArray(e.args) || e.args.length < 1 || e.args.length > 2 || !Object.hasOwn(e, 'output')) {
      return (i + 1) + '번 예제의 형식이 올바르지 않습니다. {"args":[...],"output":...} 형태로 주세요.';
    }
  }
  return null;
}

function outputMatchesRet(out, retType){
  if (retType === 'int') return out === null || (typeof out === 'number' && Number.isSafeInteger(out) && Math.abs(out) <= 1000000000000);
  if (retType === 'bool') return typeof out === 'boolean';
  if (retType === 'str') return typeof out === 'string' && out.length <= 2000;
  if (retType === 'arr') return Array.isArray(out) && out.length <= 500 && out.every(x => typeof x === 'number' && Number.isSafeInteger(x));
  if (retType === 'sarr') return Array.isArray(out) && out.length <= 500 && out.every(x => typeof x === 'string');
  return false;
}

function inferSignatures(examples){
  const err = validExamplesFormat(examples);
  if (err) return { error:err, signatures:[] };
  const compatible = [];
  for (const sig of AST_MOD.SIGNATURES) {
    const ok = examples.every(e => AST_MOD.validateArgsForSig(sig, e.args) && outputMatchesRet(e.output, sig.ret));
    if (ok) compatible.push(sig);
  }
  // Prefer int[] ('arr') over string[] ('sarr') when all array examples are empty []
  compatible.sort((a, b) => {
    const aSarr = (a.params.includes('sarr') || a.ret === 'sarr') ? 1 : 0;
    const bSarr = (b.params.includes('sarr') || b.ret === 'sarr') ? 1 : 0;
    return aSarr - bSarr;
  });
  return { error:null, signatures:compatible };
}

function verifyAST(tokensOrParsed, examples){
  const fmtErr = validExamplesFormat(examples);
  if (fmtErr) return { error:fmtErr };
  const parsed = tokensOrParsed && tokensOrParsed.sig && tokensOrParsed.root
    ? tokensOrParsed
    : AST_MOD.parseAST(tokensOrParsed);
  if (parsed.error) return { error:parsed.error };
  let pass = 0;
  const results = [];
  for (let i = 0; i < examples.length; i++) {
    const e = examples[i];
    if (!AST_MOD.validateArgsForSig(parsed.sig, e.args)) {
      return { error:(i + 1) + '번 예제 입력이 함수 시그니처 ' + parsed.sig.desc + '와 맞지 않습니다.' };
    }
    try {
      const got = AST_MOD.run(parsed, e.args);
      const ok = AST_MOD.deepEqual(got, e.output);
      if (ok) pass++;
      results.push({ ok, got, expected:e.output });
    } catch (err) {
      results.push({ ok:false, got:'(오류: ' + err.message + ')', expected:e.output, runtimeError:true });
    }
  }
  return {
    passed: pass === examples.length,
    pass,
    total: examples.length,
    sig: parsed.sig,
    tokens: parsed.tokens,
    results
  };
}

function makeRng(seed){
  let s = (seed >>> 0) || 20261128;
  return function(){
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

  const PROBE_POOL = {
  int: [0, 1, 2, 3, 4, 5, 6, 7, 10, 12, -1, -2, -3, -6, 15, 121],
  bool: [false, true],
  str: ['', 'a', 'aba', 'abc', 'aaabbc', 'Hello World', '  hi  ', 'a+(b[2])', '([)]', 'listen', 'silent', 'a1b23', 'swiss', 'flower'],
  arr: [
    [], [0], [1], [-2], [1, 2, 3], [3, 1, 2], [-3, 2, 4, -1],
    [2, 2, 1, 3], [1, 3, 5, 7], [-4, -1, -7], [4, 2, 4, 2, 5], [1, 4, 2, 6, 3, 8]
  ],
  sarr: [[], ['a'], ['hello', 'world'], ['a', 'b', 'a'], ['foo', 'bar', 'baz']]
};

function generateProbeInputs(sig, count){
  const limit = count || 64;
  const out = [];
  const seen = new Set();
  const rng = makeRng(987654321 + sig.id * 97);

  function addCandidate(args){
    const key = JSON.stringify(args);
    if (!seen.has(key) && AST_MOD.validateArgsForSig(sig, args)) {
      seen.add(key);
      out.push(args);
    }
  }

  if (sig.params.length === 1) {
    const pool = PROBE_POOL[sig.params[0]] || [];
    for (const v of pool) {
      if (out.length >= limit) break;
      addCandidate([Array.isArray(v) ? v.slice() : v]);
    }
  } else if (sig.params.length === 2) {
    const p0 = PROBE_POOL[sig.params[0]] || [];
    const p1 = PROBE_POOL[sig.params[1]] || [];
    for (let i = 0; i < p0.length && out.length < Math.min(limit, 36); i++) {
      const a = p0[i];
      const b = p1[i % p1.length];
      addCandidate([Array.isArray(a) ? a.slice() : a, Array.isArray(b) ? b.slice() : b]);
      const b2 = p1[(i * 3 + 1) % p1.length];
      addCandidate([Array.isArray(a) ? a.slice() : a, Array.isArray(b2) ? b2.slice() : b2]);
    }
  }

  function randVal(type){
    if (type === 'int') return Math.floor(rng() * 25) - 8;
    if (type === 'bool') return rng() < 0.5;
    if (type === 'str') return PROBE_POOL.str[Math.floor(rng() * PROBE_POOL.str.length)];
    if (type === 'arr') {
      const len = Math.floor(rng() * 7);
      const a = [];
      for (let i = 0; i < len; i++) a.push(Math.floor(rng() * 17) - 6);
      if (rng() < 0.25) a.sort((x, y) => x - y);
      return a;
    }
    if (type === 'sarr') return PROBE_POOL.sarr[Math.floor(rng() * PROBE_POOL.sarr.length)].slice();
    return 0;
  }

  let guard = 0;
  while (out.length < limit && guard++ < limit * 6) {
    addCandidate(sig.params.map(randVal));
  }
  return out;
}

/* Active Differential Fuzzer: finds concrete input where two valid ASTs disagree */
function findDistinguishingInput(tokensA, tokensB){
  const pA = tokensA && tokensA.sig ? tokensA : AST_MOD.parseAST(tokensA);
  const pB = tokensB && tokensB.sig ? tokensB : AST_MOD.parseAST(tokensB);
  if (pA.error || pB.error || pA.sig.name !== pB.sig.name) return null;
  const probes = generateProbeInputs(pA.sig, 80);
  for (const args of probes) {
    let outA, outB, okA = true, okB = true;
    try { outA = AST_MOD.run(pA, args); } catch (_) { okA = false; }
    try { outB = AST_MOD.run(pB, args); } catch (_) { okB = false; }
    if (okA && okB && !AST_MOD.deepEqual(outA, outB)) {
      return { args, outA, outB };
    }
  }
  return null;
}

function autoAudit(tokensOrParsed){
  const parsed = tokensOrParsed && tokensOrParsed.sig ? tokensOrParsed : AST_MOD.parseAST(tokensOrParsed);
  if (parsed.error) return [];
  const probes = generateProbeInputs(parsed.sig, 4);
  const trace = [];
  for (const args of probes) {
    try {
      const output = AST_MOD.run(parsed, args);
      trace.push({ args, output });
    } catch (_) {}
  }
  return trace;
}

/* Bottom-up Observational-Equivalence CEGIS Synthesizer with optional Neural Token Priors */
function synthesizeForSig(sig, examples, options){
  const opts = options || {};
  const maxSize = Math.min(6, opts.maxSize || 5);
  const maxEvals = Math.min(12000, opts.maxEvals || 6000);
  const maxMatches = opts.maxMatches || 8;
  const tokenPrior = opts.tokenPrior || null; // Map/Object: opName -> bonus in [0, 0.85]

  const usesStr = sig.params.includes('str') || sig.params.includes('sarr') || sig.ret === 'str' || sig.ret === 'sarr';
  const nativeArr = sig.params.includes('arr') || sig.ret === 'arr';
  const usesArr = nativeArr || sig.params.includes('int');

  const byTypeAndSize = Object.create(null);
  const types = ['int', 'bool', 'arr', 'str', 'sarr', 'fn1', 'pred1'];
  for (const t of types) {
    byTypeAndSize[t] = Array.from({ length: maxSize + 1 }, () => []);
  }
  const seenObs = new Map(); // obsKey -> best cost
  const matches = [];
  const matchDiffSigs = [];
  let evaluated = 0;

  function opBonus(name){
    if (!tokenPrior) return 0;
    const v = typeof tokenPrior[name] === 'number' ? tokenPrior[name] : 0;
    return Math.max(0, Math.min(0.85, v));
  }

  function usesAllParams(exprTokens){
    for (let i = 0; i < sig.params.length; i++) {
      if (!exprTokens.includes('ARG' + i)) return false;
    }
    return true;
  }

  function registerExpr(retType, size, exprTokens, cost, hasArg){
    if (evaluated >= maxEvals || size > maxSize) return;
    if (retType === 'fn1' || retType === 'pred1') {
      byTypeAndSize[retType][size].push({ tokens:exprTokens, cost, outputs:null, hasArg:false });
      return;
    }
    evaluated++;
    const subParsed = AST_MOD.parseSubExpr(sig.params, retType, exprTokens);
    if (!subParsed) return;

    const outputs = [];
    for (let i = 0; i < examples.length; i++) {
      try {
        outputs.push(AST_MOD.run(subParsed, examples[i].args));
      } catch (_) {
        return;
      }
    }

    if (retType === sig.ret && outputs.every((v, i) => AST_MOD.deepEqual(v, examples[i].output))) {
      const fullTokens = [sig.name, ...exprTokens];
      const parsed = AST_MOD.parseAST(fullTokens);
      if (parsed.error) return;
      const fullParamBonus = usesAllParams(exprTokens) ? -0.35 : 0;
      const candCost = cost + fullParamBonus;
      let isDistinct = true;
      for (const prev of matchDiffSigs) {
        if (!findDistinguishingInput(prev, parsed)) {
          isDistinct = false;
          break;
        }
      }
      if (isDistinct && matches.length < maxMatches) {
        matchDiffSigs.push(parsed);
        matches.push({
          sig: sig.name,
          tokens: fullTokens,
          size,
          cost: Number(candCost.toFixed(4)),
          js: AST_MOD.compileToJS(parsed),
          ast: AST_MOD.formatAST(parsed)
        });
      }
    }

    const obsKey = retType + ':' + JSON.stringify(outputs);
    const prevCost = seenObs.get(obsKey);
    if (prevCost !== undefined && prevCost <= cost) return;
    seenObs.set(obsKey, cost);
    byTypeAndSize[retType][size].push({ tokens:exprTokens, cost, outputs, hasArg:Boolean(hasArg) });
  }

  // Size 0 modifier tokens (fn1 / pred1 lambdas) & Size 1 value terminals
  for (const tok of AST_MOD.OPS) {
    if (tok.kind === 'fn1' || tok.kind === 'pred1') {
      if (usesArr) registerExpr(tok.ret, 0, [tok.name], 0.45 - 0.5 * opBonus(tok.name), false);
    }
  }
  for (let i = 0; i < sig.params.length; i++) {
    const argName = 'ARG' + i;
    registerExpr(sig.params[i], 1, [argName], 0.75 - opBonus(argName), true);
  }
  const SYNTH_CONSTS = ['C_0', 'C_1', 'C_2', 'C_3', 'C_5', 'C_10', 'C_NEG1', 'C_TRUE', 'C_FALSE'];
  if (usesArr) SYNTH_CONSTS.push('C_EMPTY_ARR');
  if (usesStr) SYNTH_CONSTS.push('C_EMPTY_STR');
  for (const cname of SYNTH_CONSTS) {
    const tok = AST_MOD.OP_BY_NAME[cname];
    if (tok) registerExpr(tok.ret, 1, [cname], 1.25 - opBonus(cname), false);
  }

  const activeOps = AST_MOD.OPS.filter(o => {
    if (o.kind !== 'op' || o.args.length < 1 || o.args.length > 2) return false;
    if (!usesStr && (o.ret === 'str' || o.ret === 'sarr' || o.args.includes('str') || o.args.includes('sarr'))) return false;
    if (!usesArr && (o.ret === 'arr' || o.args.includes('arr'))) return false;
    return true;
  });
  function effectiveArity(op){
    return (op.args.length === 2 && (op.args[0] === 'fn1' || op.args[0] === 'pred1')) ? 1 : op.args.length;
  }
  activeOps.sort((a, b) => {
    const scoreA = opBonus(a.name) - 0.35 * (effectiveArity(a) - 1) + (a.ret === sig.ret ? 0.12 : 0);
    const scoreB = opBonus(b.name) - 0.35 * (effectiveArity(b) - 1) + (b.ret === sig.ret ? 0.12 : 0);
    return scoreB - scoreA;
  });

  for (let targetSize = 2; targetSize <= maxSize && evaluated < maxEvals; targetSize++) {
    const binaryEvalsByRet = Object.create(null);
    const maxBinaryPerRet = targetSize === maxSize ? maxEvals : Math.max(180, Math.floor(maxEvals * 0.14));
    for (const op of activeOps) {
      if (evaluated >= maxEvals) break;
      if (targetSize === maxSize && op.ret !== sig.ret) continue;
      const isTrueBinary = effectiveArity(op) === 2;
      if (isTrueBinary && (binaryEvalsByRet[op.ret] || 0) >= maxBinaryPerRet) continue;
      if (op.args.length === 1) {
        const domainPenalty = (!nativeArr && (op.ret === 'arr' || op.args[0] === 'arr')) ? 0.65 : 0;
        const children = byTypeAndSize[op.args[0]][targetSize - 1];
        for (const c of children) {
          if (evaluated >= maxEvals) break;
          if (!c.hasArg) continue; // Do not waste evaluations folding pure constants
          registerExpr(op.ret, targetSize, [op.name, ...c.tokens], c.cost + 1.0 + domainPenalty - opBonus(op.name), true);
        }
      } else if (op.args.length === 2) {
        const domainPenalty = (!nativeArr && (op.ret === 'arr' || op.args.includes('arr'))) ? 0.65 : 0;
        const t0 = op.args[0], t1 = op.args[1];
        const minS0 = (t0 === 'fn1' || t0 === 'pred1') ? 0 : 1;
        const maxS0 = (t0 === 'fn1' || t0 === 'pred1') ? 0 : targetSize - 2;
        for (let s0 = minS0; s0 <= maxS0 && evaluated < maxEvals; s0++) {
          if (isTrueBinary && (binaryEvalsByRet[op.ret] || 0) >= maxBinaryPerRet) break;
          const s1 = targetSize - 1 - s0;
          if (s1 < 1 || s1 > maxSize) continue;
          const list0 = byTypeAndSize[t0][s0];
          const list1 = byTypeAndSize[t1][s1];
          if (!list0.length || !list1.length) continue;
          for (const c0 of list0) {
            if (evaluated >= maxEvals || (isTrueBinary && (binaryEvalsByRet[op.ret] || 0) >= maxBinaryPerRet)) break;
            for (const c1 of list1) {
              if (evaluated >= maxEvals || (isTrueBinary && (binaryEvalsByRet[op.ret] || 0) >= maxBinaryPerRet)) break;
              if (!c0.hasArg && !c1.hasArg) continue;
              if (s0 === s1 && (op.name === 'ADD' || op.name === 'MUL' || op.name === 'MAX2' || op.name === 'MIN2' || op.name === 'GCD' || op.name === 'LCM' || op.name === 'EQ_INT') &&
                  c0.tokens.join(',') > c1.tokens.join(',')) {
                continue;
              }
              const before = evaluated;
              registerExpr(op.ret, targetSize, [op.name, ...c0.tokens, ...c1.tokens], c0.cost + c1.cost + 1.05 + domainPenalty - opBonus(op.name), true);
              if (isTrueBinary) binaryEvalsByRet[op.ret] = (binaryEvalsByRet[op.ret] || 0) + (evaluated - before);
            }
          }
        }
      }
    }
    if (matches.length >= maxMatches && targetSize >= 3) break;
  }

  function recordFullCandidate(exprTokens, size, rawCost){
    const fullTokens = [sig.name, ...exprTokens];
    if (fullTokens.length > 26) return;
    const parsed = AST_MOD.parseAST(fullTokens);
    if (parsed.error) return;
    for (let i = 0; i < examples.length; i++) {
      try {
        if (!AST_MOD.deepEqual(AST_MOD.run(parsed, examples[i].args), examples[i].output)) return;
      } catch (_) {
        return;
      }
    }
    const candCost = Number((rawCost + (usesAllParams(exprTokens) ? -0.35 : 0)).toFixed(4));
    const entry = {
      sig: sig.name,
      tokens: fullTokens,
      size,
      cost: candCost,
      js: AST_MOD.compileToJS(parsed),
      ast: AST_MOD.formatAST(parsed)
    };
    for (let idx = 0; idx < matchDiffSigs.length; idx++) {
      if (!findDistinguishingInput(matchDiffSigs[idx], parsed)) {
        if (candCost < matches[idx].cost) {
          matchDiffSigs[idx] = parsed;
          matches[idx] = entry;
        }
        return;
      }
    }
    if (matches.length >= maxMatches * 4) return;
    matchDiffSigs.push(parsed);
    matches.push(entry);
  }

  function collectPool(type){
    const all = [];
    for (let s = 1; s <= maxSize; s++) {
      for (const item of byTypeAndSize[type][s]) {
        if (item.outputs) all.push(Object.assign({ size:s }, item));
      }
    }
    all.sort((a, b) => a.cost - b.cost);
    return all;
  }

  const directMatchCount = matches.length;

  // Phase 2: O(1) Algebraic Inverse Meet-in-the-Middle (synthesizes size 6..11 root joins without O(N^2) VM blowup)
  const phase2Cap = directMatchCount + 3;
  if (directMatchCount < maxMatches && examples.length >= 1) {
    if (sig.ret === 'int' && examples.every(e => typeof e.output === 'number' && Number.isSafeInteger(e.output))) {
      const intPool = collectPool('int').filter(x => x.outputs.every(v => typeof v === 'number' && Number.isSafeInteger(v)));
      const vecMap = new Map();
      for (const item of intPool) {
        const k = JSON.stringify(item.outputs);
        if (!vecMap.has(k)) vecMap.set(k, item);
      }
      const normZ = n => (n === 0 ? 0 : n);
      for (const left of intPool) {
        if (!left.hasArg) continue;
        // ADD(left, right) == target => right = target - left
        const needAdd = examples.map((e, i) => normZ(e.output - left.outputs[i]));
        const rAdd = vecMap.get(JSON.stringify(needAdd));
        if (rAdd && (left.hasArg || rAdd.hasArg)) {
          recordFullCandidate(['ADD', ...left.tokens, ...rAdd.tokens], 1 + left.size + rAdd.size, left.cost + rAdd.cost + 1.25 - opBonus('ADD'));
        }
        // SUB(left, right) == target => right = left - target
        const needSub = examples.map((e, i) => normZ(left.outputs[i] - e.output));
        const rSub = vecMap.get(JSON.stringify(needSub));
        if (rSub && rSub.tokens.join(',') !== left.tokens.join(',')) {
          recordFullCandidate(['SUB', ...left.tokens, ...rSub.tokens], 1 + left.size + rSub.size, left.cost + rSub.cost + 1.25 - opBonus('SUB'));
        }
        // MUL(left, right) == target when all left[i] !== 0 and left[i] | target[i]
        if (left.outputs.every((v, i) => v !== 0 && examples[i].output % v === 0)) {
          const needMul = examples.map((e, i) => normZ(Math.trunc(e.output / left.outputs[i])));
          const rMul = vecMap.get(JSON.stringify(needMul));
          if (rMul) {
            recordFullCandidate(['MUL', ...left.tokens, ...rMul.tokens], 1 + left.size + rMul.size, left.cost + rMul.cost + 1.25 - opBonus('MUL'));
          }
        }
        if (matches.length >= phase2Cap) break;
      }
      // Top-K vector scan for non-invertible int joins (MAX2, MIN2, ABS_DIFF)
      const topInt = intPool.filter(x => x.hasArg).slice(0, 48);
      for (let i = 0; i < topInt.length && matches.length < phase2Cap + 1; i++) {
        const a = topInt[i];
        for (let j = i; j < topInt.length; j++) {
          const b = topInt[j];
          if (examples.every((e, k) => Math.abs(a.outputs[k] - b.outputs[k]) === e.output)) {
            recordFullCandidate(['ABS_DIFF', ...a.tokens, ...b.tokens], 1 + a.size + b.size, a.cost + b.cost + 1.15 - opBonus('ABS_DIFF'));
          }
          if (examples.every((e, k) => Math.max(a.outputs[k], b.outputs[k]) === e.output)) {
            recordFullCandidate(['MAX2', ...a.tokens, ...b.tokens], 1 + a.size + b.size, a.cost + b.cost + 1.15 - opBonus('MAX2'));
          }
          if (examples.every((e, k) => Math.min(a.outputs[k], b.outputs[k]) === e.output)) {
            recordFullCandidate(['MIN2', ...a.tokens, ...b.tokens], 1 + a.size + b.size, a.cost + b.cost + 1.15 - opBonus('MIN2'));
          }
        }
      }
    } else if (sig.ret === 'str' && examples.every(e => typeof e.output === 'string')) {
      const strPool = collectPool('str');
      const strMap = new Map();
      for (const item of strPool) {
        const k = JSON.stringify(item.outputs);
        if (!strMap.has(k)) strMap.set(k, item);
      }
      for (const left of strPool) {
        if (!left.hasArg) continue;
        if (examples.every((e, i) => e.output.startsWith(left.outputs[i]))) {
          const needRight = examples.map((e, i) => e.output.slice(left.outputs[i].length));
          const rStr = strMap.get(JSON.stringify(needRight));
          if (rStr) {
            recordFullCandidate(['STR_CONCAT', ...left.tokens, ...rStr.tokens], 1 + left.size + rStr.size, left.cost + rStr.cost + 1.05 - opBonus('STR_CONCAT'));
          }
        }
      }
    } else if (sig.ret === 'bool') {
      const intPool = collectPool('int').slice(0, 56);
      for (let i = 0; i < intPool.length && matches.length < phase2Cap + 1; i++) {
        const a = intPool[i];
        for (let j = 0; j < intPool.length; j++) {
          if (i === j) continue;
          const b = intPool[j];
          if (!a.hasArg && !b.hasArg) continue;
          if (i < j && examples.every((e, k) => (a.outputs[k] === b.outputs[k]) === e.output)) {
            recordFullCandidate(['EQ_INT', ...a.tokens, ...b.tokens], 1 + a.size + b.size, a.cost + b.cost + 1.05 - opBonus('EQ_INT'));
          }
          if (examples.every((e, k) => (a.outputs[k] < b.outputs[k]) === e.output)) {
            recordFullCandidate(['LT_INT', ...a.tokens, ...b.tokens], 1 + a.size + b.size, a.cost + b.cost + 1.05 - opBonus('LT_INT'));
          }
          if (examples.every((e, k) => (a.outputs[k] <= b.outputs[k]) === e.output)) {
            recordFullCandidate(['LTE_INT', ...a.tokens, ...b.tokens], 1 + a.size + b.size, a.cost + b.cost + 1.05 - opBonus('LTE_INT'));
          }
        }
      }
    }
  }

  // Phase 3: STUN Piecewise-Conditional Unification for IF_INT / IF_ARR / IF_STR
  const ifOpName = sig.ret === 'int' ? 'IF_INT' : (sig.ret === 'arr' ? 'IF_ARR' : (sig.ret === 'str' ? 'IF_STR' : null));
  const phase3Start = matches.length;
  if (ifOpName && directMatchCount < maxMatches && examples.length >= 2 && examples.length <= 20) {
    const boolPool = collectPool('bool').filter(b => b.hasArg);
    // Inject canonical boundary guards so small-example observational pruning never drops empty/zero checks
    const guardTokList = [];
    if (sig.params[0] === 'arr') guardTokList.push(['EQ_INT', 'ARR_LEN', 'ARG0', 'C_0']);
    if (sig.params[0] === 'str') guardTokList.push(['EQ_INT', 'STR_LEN', 'ARG0', 'C_0']);
    if (sig.params[0] === 'int') guardTokList.push(['EQ_INT', 'ARG0', 'C_0'], ['LTE_INT', 'ARG0', 'C_0']);
    for (const gToks of guardTokList) {
      const sub = AST_MOD.parseSubExpr(sig.params, 'bool', gToks);
      if (!sub) continue;
      const outs = [];
      let ok = true;
      for (const e of examples) {
        try { outs.push(AST_MOD.run(sub, e.args)); } catch (_) { ok = false; break; }
      }
      if (ok) boolPool.unshift({ tokens:gToks, size:gToks.length, cost:1.6, outputs:outs, hasArg:true });
    }
    const branchPool = collectPool(sig.ret);
    const fullMask = (1 << examples.length) - 1;
    const withMask = [];
    for (const item of branchPool) {
      let m = 0;
      for (let i = 0; i < examples.length; i++) {
        if (AST_MOD.deepEqual(item.outputs[i], examples[i].output)) m |= (1 << i);
      }
      if (m > 0 && m < fullMask) withMask.push({ item, mask:m });
    }
    for (const cond of boolPool) {
      let tMask = 0, fMask = 0;
      for (let i = 0; i < examples.length; i++) {
        if (cond.outputs[i] === true) tMask |= (1 << i);
        else if (cond.outputs[i] === false) fMask |= (1 << i);
      }
      if (tMask === 0 || fMask === 0 || (tMask | fMask) !== fullMask) continue;
      let bestThen = null, bestElse = null;
      for (const cand of withMask) {
        if (!bestThen && (cand.mask & tMask) === tMask) bestThen = cand.item;
        if (!bestElse && (cand.mask & fMask) === fMask) bestElse = cand.item;
        if (bestThen && bestElse) break;
      }
      if (bestThen && bestElse) {
        const totalSize = 1 + cond.size + bestThen.size + bestElse.size;
        if (totalSize <= 18) {
          const isEmptyGuard = cond.tokens[0] === 'EQ_INT' && cond.tokens.includes('ARR_LEN') && cond.tokens.includes('C_0');
          recordFullCandidate(
            [ifOpName, ...cond.tokens, ...bestThen.tokens, ...bestElse.tokens],
            totalSize,
            cond.cost + bestThen.cost + bestElse.cost + (isEmptyGuard ? -0.9 : 0.45) - opBonus(ifOpName)
          );
          if (matches.length - phase3Start >= 6) break;
        }
      }
    }
  }

  // Phase 4: Bounded State-Accumulating Loop & Recurrence CEGIS (FOLD_ARR, LOOP_RANGE, SCAN_ARR, LET_INT)
  const phase4Start = matches.length;
  if (directMatchCount < maxMatches && examples.length >= 2) {
    // 4A. Array Fold / Scan Synthesis: FOLD_ARR(arr, init, step(VAR0=acc, VAR1=x))
    const arrArgIdx = sig.params.indexOf('arr');
    const intArgIdx = sig.params.indexOf('int');
    if (arrArgIdx !== -1 && (sig.ret === 'int' || sig.ret === 'arr')) {
      const arrTok = 'ARG' + arrArgIdx;
      const inits = [['C_0', 0.6], ['C_1', 0.8], ['C_NEG1', 0.9]];
      if (intArgIdx !== -1) inits.push(['ARG' + intArgIdx, 0.7]);

      const stepBodies = [
        [['ADD', 'VAR0', 'SQ', 'VAR1'], 2.2],
        [['ADD', 'VAR0', 'CUBE', 'VAR1'], 2.3],
        [['ADD', 'VAR0', 'ABS', 'VAR1'], 2.2],
        [['ADD', 'VAR0', 'DBL', 'VAR1'], 2.2],
        [['ADD', 'VAR0', 'DIGIT_SUM', 'VAR1'], 2.4],
        [['ADD', 'VAR0', 'INT_POPCOUNT', 'VAR1'], 2.5],
        [['MAX2', 'C_0', 'ADD', 'VAR0', 'VAR1'], 2.5],
        [['ADD', 'DBL', 'VAR0', 'VAR1'], 2.4],
        [['ADD', 'MUL', 'VAR0', 'C_10', 'VAR1'], 2.5],
        [['GCD', 'VAR0', 'VAR1'], 2.1],
        [['LCM', 'VAR0', 'VAR1'], 2.2],
        [['IF_INT', 'IS_EVEN', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'SUB', 'VAR0', 'VAR1'], 3.2]
      ];
      if (intArgIdx !== -1) {
        const kTok = 'ARG' + intArgIdx;
        stepBodies.push(
          [['ADD', 'MUL', 'VAR0', kTok, 'VAR1'], 2.2],
          [['IF_INT', 'GT_INT', 'VAR1', kTok, 'INC', 'VAR0', 'VAR0'], 2.6],
          [['IF_INT', 'LT_INT', 'VAR1', kTok, 'INC', 'VAR0', 'VAR0'], 2.6],
          [['IF_INT', 'GTE_INT', 'VAR1', kTok, 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.7],
          [['IF_INT', 'GT_INT', 'VAR1', kTok, 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.7],
          [['IF_INT', 'DIVIDES', 'VAR1', kTok, 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.7],
          [['IF_INT', 'DIVIDES', 'VAR1', kTok, 'INC', 'VAR0', 'VAR0'], 2.6]
        );
      }

      const loopOp = sig.ret === 'int' ? 'FOLD_ARR' : 'SCAN_ARR';
      for (const [initTok, iCost] of inits) {
        if (loopOp === 'SCAN_ARR' && initTok !== 'C_0' && initTok !== 'C_1') continue;
        for (const [bodyToks, bCost] of stepBodies) {
          evaluated++;
          recordFullCandidate(
            [loopOp, arrTok, initTok, ...bodyToks],
            3 + bodyToks.length,
            iCost + bCost - opBonus(loopOp)
          );
          if (matches.length - phase4Start >= 5) break;
        }
        if (matches.length - phase4Start >= 5) break;
      }
    }

    // 4B. Integer Recurrence & Series Loop Synthesis: LOOP_RANGE(n, init, step(VAR0=acc, VAR1=i))
    if (sig.ret === 'int' && sig.params[0] === 'int' && matches.length - phase4Start < 5) {
      const loopInits = [['C_0', 0.6], ['C_1', 0.7]];
      const loopBodies = [
        [['ADD', 'VAR0', 'SQ', 'VAR1'], 2.1],
        [['ADD', 'VAR0', 'CUBE', 'VAR1'], 2.2],
        [['ADD', 'VAR0', 'DBL', 'VAR1'], 2.1],
        [['ADD', 'VAR0', 'DIGIT_SUM', 'VAR1'], 2.4],
        [['ADD', 'VAR0', 'INT_POPCOUNT', 'VAR1'], 2.4],
        [['INC', 'DBL', 'VAR0'], 2.0],
        [['ADD', 'DBL', 'VAR0', 'VAR1'], 2.3],
        [['IF_INT', 'IS_ODD', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.6],
        [['IF_INT', 'IS_EVEN', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.6],
        [['IF_INT', 'IS_ODD', 'VAR1', 'ADD', 'VAR0', 'SQ', 'VAR1', 'VAR0'], 2.8],
        [['IF_INT', 'IS_PRIME', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.7],
        [['IF_INT', 'DIVIDES', 'ARG0', 'VAR1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.5],
        [['IF_INT', 'DIVIDES', 'ARG0', 'VAR1', 'INC', 'VAR0', 'VAR0'], 2.4],
        [['IF_INT', 'EQ_INT', 'GCD', 'ARG0', 'VAR1', 'C_1', 'INC', 'VAR0', 'VAR0'], 2.9]
      ];
      if (sig.params.length === 2 && sig.params[1] === 'int') {
        loopBodies.push(
          [['IF_INT', 'DIVIDES', 'VAR1', 'ARG1', 'ADD', 'VAR0', 'VAR1', 'VAR0'], 2.6],
          [['IF_INT', 'DIVIDES', 'VAR1', 'ARG1', 'INC', 'VAR0', 'VAR0'], 2.5],
          [['ADD', 'MUL', 'VAR0', 'ARG1', 'C_1'], 2.4]
        );
      }
      for (const [initTok, iCost] of loopInits) {
        for (const [bodyToks, bCost] of loopBodies) {
          evaluated++;
          recordFullCandidate(
            ['LOOP_RANGE', 'ARG0', initTok, ...bodyToks],
            3 + bodyToks.length,
            iCost + bCost - opBonus('LOOP_RANGE')
          );
          if (matches.length - phase4Start >= 5) break;
        }
        if (matches.length - phase4Start >= 5) break;
      }

      // 4C. Local Variable Reuse: LET_INT(f(ARG0), g(VAR0, VAR0))
      const letSubs = byTypeAndSize.int[2] || [];
      const letBodies = [
        [['ADD', 'SQ', 'VAR0', 'VAR0'], 1.8],
        [['SUB', 'SQ', 'VAR0', 'VAR0'], 1.9],
        [['MUL', 'VAR0', 'INC', 'VAR0'], 1.8]
      ];
      for (const sub of letSubs.slice(0, 12)) {
        if (!sub.hasArg) continue;
        for (const [bToks, bCost] of letBodies) {
          evaluated++;
          recordFullCandidate(
            ['LET_INT', ...sub.tokens, ...bToks],
            1 + sub.tokens.length + bToks.length,
            sub.cost + bCost - opBonus('LET_INT')
          );
        }
      }
    }
  }

  // Phase 5: DreamCoder Emergent Concept Macro Instantiation
  if (directMatchCount < maxMatches && Array.isArray(opts.concepts) && opts.concepts.length > 0) {
    for (const concept of opts.concepts) {
      if (concept.retType !== sig.ret) continue;
      if (concept.holeTypes.length === 1) {
        const hType = concept.holeTypes[0];
        const cands0 = (byTypeAndSize[hType][1] || []).concat(byTypeAndSize[hType][2] || []).slice(0, 10);
        for (const c0 of cands0) {
          if (!c0.hasArg) continue;
          const expr = [];
          for (const t of concept.template) {
            if (t === '__HOLE0__') expr.push(...c0.tokens);
            else expr.push(t);
          }
          evaluated++;
          recordFullCandidate(expr, expr.length, c0.cost + Math.max(1.2, concept.bodySize * 0.45));
        }
      } else if (concept.holeTypes.length === 2) {
        const list0 = (byTypeAndSize[concept.holeTypes[0]][1] || []).slice(0, 4);
        const list1 = (byTypeAndSize[concept.holeTypes[1]][1] || []).slice(0, 4);
        for (const c0 of list0) {
          for (const c1 of list1) {
            if (!c0.hasArg && !c1.hasArg) continue;
            const expr = [];
            for (const t of concept.template) {
              if (t === '__HOLE0__') expr.push(...c0.tokens);
              else if (t === '__HOLE1__') expr.push(...c1.tokens);
              else expr.push(t);
            }
            evaluated++;
            recordFullCandidate(expr, expr.length, c0.cost + c1.cost + Math.max(1.4, concept.bodySize * 0.45));
          }
        }
      }
    }
  }

  matches.sort((a, b) => a.cost - b.cost);
  return { matches: matches.slice(0, maxMatches), evaluated };
}

function synthesizeFromExamples(examples, options){
  const inferred = inferSignatures(examples);
  if (inferred.error) return { error:inferred.error, matches:[], evaluated:0 };
  if (!inferred.signatures.length) {
    return { error:'예제 입출력 타입 조합을 지원하는 함수 시그니처가 없습니다.', matches:[], evaluated:0 };
  }
  let totalEvaluated = 0;
  const allMatches = [];
  const opts = options || {};
  const perSigBudget = Math.max(1200, Math.floor((opts.maxEvals || 6000) / inferred.signatures.length));

  for (const sig of inferred.signatures) {
    const res = synthesizeForSig(sig, examples, Object.assign({}, opts, { maxEvals:perSigBudget }));
    totalEvaluated += res.evaluated;
    for (const m of res.matches) allMatches.push(m);
  }
  allMatches.sort((a, b) => a.cost - b.cost);

  let disambiguation = null;
  if (allMatches.length >= 2 && allMatches[0].sig === allMatches[1].sig) {
    disambiguation = findDistinguishingInput(allMatches[0].tokens, allMatches[1].tokens);
  }
  return {
    error: null,
    matches: allMatches.slice(0, opts.maxMatches || 8),
    evaluated: totalEvaluated,
    disambiguation
  };
}

/* Local verified skill memory (persisted in jvs-omega-memory; zero eval) */
function normalizePromptKey(prompt){
  return String(prompt || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function readMemory(storage){
  if (!storage || typeof storage.get !== 'function') return [];
  try {
    const raw = storage.get(MEMORY_KEY);
    if (!raw || raw.schema !== 1 || !Array.isArray(raw.skills)) return [];
    const valid = [];
    for (const item of raw.skills.slice(0, MAX_MEMORY)) {
      if (!item || typeof item.prompt !== 'string' || !Array.isArray(item.tokens)) continue;
      const parsed = AST_MOD.parseAST(item.tokens);
      if (!parsed.error) {
        valid.push({
          prompt: item.prompt.slice(0, 160),
          key: normalizePromptKey(item.prompt),
          tokens: parsed.tokens,
          examplesCount: Number.isInteger(item.examplesCount) ? item.examplesCount : 0,
          savedAt: typeof item.savedAt === 'string' ? item.savedAt : ''
        });
      }
    }
    return valid;
  } catch (_) {
    return [];
  }
}

function saveSkill(storage, prompt, tokens, examplesCount){
  if (!storage || typeof storage.set !== 'function') return false;
  const cleanPrompt = String(prompt || '').trim().slice(0, 160);
  if (!cleanPrompt) return false;
  const parsed = AST_MOD.parseAST(tokens);
  if (parsed.error) return false;
  const key = normalizePromptKey(cleanPrompt);
  const existing = readMemory(storage).filter(x => x.key !== key);
  existing.unshift({
    prompt: cleanPrompt,
    key,
    tokens: parsed.tokens,
    examplesCount: Number.isInteger(examplesCount) ? examplesCount : 0,
    savedAt: new Date().toISOString()
  });
  storage.set(MEMORY_KEY, { schema:1, skills:existing.slice(0, MAX_MEMORY) });
  return true;
}

function findSkill(storage, prompt){
  const key = normalizePromptKey(prompt);
  if (!key) return null;
  const hit = readMemory(storage).find(x => x.key === key);
  if (!hit) return null;
  const parsed = AST_MOD.parseAST(hit.tokens);
  if (parsed.error) return null;
  return {
    prompt: hit.prompt,
    tokens: parsed.tokens,
    js: AST_MOD.compileToJS(parsed),
    ast: AST_MOD.formatAST(parsed),
    examplesCount: hit.examplesCount
  };
}

function synthesizeMessage(raw){
  let examples;
  try {
    if (String(raw || '').length > 8000) throw new Error('예제 길이가 너무 깁니다.');
    examples = JSON.parse(raw);
  } catch (_) {
    return '❌ 예제 JSON 형식을 확인해 주세요. 예: 자비스 코딩 오메가 합성 [{"args":[[1,2,3,4]],"output":20},{"args":[[-2,3]],"output":4}]';
  }
  const res = synthesizeFromExamples(examples, { maxSize:5, maxEvals:5500 });
  if (res.error) return '❌ ' + res.error;
  if (!res.matches.length) {
    return `🔎 관측 동치 하향-상향 탐색(${res.evaluated.toLocaleString()}개 AST 검증)에서 모든 예제와 일치하는 프로그램을 찾지 못했습니다. 예제를 확인하거나 단계 수를 줄여 보세요.`;
  }
  const best = res.matches[0];
  let ambig = '';
  if (res.matches.length > 1 && res.disambiguation) {
    const d = res.disambiguation;
    ambig = `\n· ⚠️ 모호성 감지 (반례 퍼징): ${res.matches.length}개의 서로 다른 후보가 현재 예제를 모두 통과합니다.\n  구별 입력 args=${JSON.stringify(d.args)} → 후보1 결과 ${JSON.stringify(d.outA)} vs 후보2 결과 ${JSON.stringify(d.outB)}\n  원하는 결과를 예제에 추가하면 하나로 확정됩니다.`;
  }
  return `🧬 자비스 오메가 CEGIS 프로그램 합성\n· 탐색 검증한 안전 AST 후보: ${res.evaluated.toLocaleString()}개 · 일치 후보: ${res.matches.length}개\n· 최적 합성 AST: ${best.ast}${ambig}\n\n${best.js}\n\n※ 안전한 제한 AST 인터프리터로만 합성·검증했으며 임의의 JS를 실행하지 않았습니다.`;
}

const api = {
  MEMORY_KEY,
  validExamplesFormat,
  inferSignatures,
  verifyAST,
  generateProbeInputs,
  findDistinguishingInput,
  autoAudit,
  synthesizeFromExamples,
  readMemory,
  saveSkill,
  findSkill,
  synthesizeMessage
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSCodingSynthesizer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
