/* J.A.R.V.I.S Neuro-Symbolic Autonomous Debugger, Fault Localizer & 200-Input Property Fuzzer v1.
 * Repairs buggy typed ASTs via minimal tree edits (mutation, child-swap, wrapper insert/unwrap, subtree synthesis)
 * and audits algebraic invariants across 200 adversarial inputs without ever executing raw JS.
 */
(function(root){
'use strict';

const AST_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./neuro-symbolic-ast')
  : root.JVSNeuroSymbolicAST;
const SYN_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-synthesizer')
  : root.JVSCodingSynthesizer;
const PARSER_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-js-parser')
  : root.JVSCodeParser;

/* Compute subtree spans [startIdx, endIdxExclusive], lexical env, and expected return type for every token in a valid AST */
function annotateSpans(tokens){
  const parsed = AST_MOD.parseAST(tokens);
  if (parsed.error) return null;
  const names = parsed.tokens;
  const spans = new Array(names.length);
  let cursor = 1;
  function visit(expectedType, env, depth){
    const idx = cursor++;
    const name = names[idx];
    const meta = AST_MOD.OP_BY_NAME[name];
    const childSpans = [];
    for (let i = 0; i < meta.args.length; i++) {
      childSpans.push(visit(meta.args[i], AST_MOD.childEnvForSlot(meta, env, i), depth + 1));
    }
    const end = cursor;
    spans[idx] = { idx, end, op:name, expectedType, env:env.slice(), depth, meta, childSpans };
    return spans[idx];
  }
  visit(parsed.sig.ret, [], 0);
  return { sig:parsed.sig, names, spans, parsed };
}

function astEditSummary(oldNames, newNames, kind, detail){
  return { kind, detail, before: oldNames.join(' '), after: newNames.join(' ') };
}

function generateEditNeighbors(tokens, maxCandidates){
  const limit = maxCandidates || 900;
  const info = annotateSpans(tokens);
  if (!info) return [];
  const { sig, names, spans } = info;
  const out = [];
  const seen = new Set([names.join(' ')]);

  function pushCand(newTokens, dist, kind, detail){
    if (out.length >= limit || newTokens.length > 32) return;
    const key = newTokens.join(' ');
    if (seen.has(key)) return;
    const p = AST_MOD.parseAST(newTokens);
    if (p.error) return;
    seen.add(key);
    out.push({ tokens:p.tokens, parsed:p, editDistance:dist, kind, detail });
  }

  // 1. Single-token type-preserving operator / constant / arg / var / lambda replacement (Edit Distance 1)
  for (let i = 1; i < names.length && out.length < limit; i++) {
    const sp = spans[i];
    const curMeta = sp.meta;
    for (const alt of AST_MOD.OPS) {
      if (alt.name === sp.op) continue;
      if (alt.kind === 'arg') {
        if (curMeta.args.length === 0 && alt.argIndex < sig.params.length && sig.params[alt.argIndex] === sp.expectedType) {
          const next = names.slice();
          next[i] = alt.name;
          pushCand(next, 1, 'arg-replace', `${i}번 위치 ${sp.op} → ${alt.name}`);
        }
      } else if (alt.kind === 'var') {
        if (curMeta.args.length === 0 && alt.varIndex < sp.env.length && sp.env[alt.varIndex] === sp.expectedType) {
          const next = names.slice();
          next[i] = alt.name;
          pushCand(next, 1, 'var-replace', `${i}번 지역변수 ${sp.op} → ${alt.name}`);
        }
      } else if (alt.ret === sp.expectedType && alt.args.length === curMeta.args.length &&
                 alt.args.every((t, k) => t === curMeta.args[k]) &&
                 alt.kind === curMeta.kind) {
        const next = names.slice();
        next[i] = alt.name;
        pushCand(next, 1, 'op-mutate', `${i}번 연산자 ${sp.op} → ${alt.name}`);
      }
    }
  }

  // 2. Binary same-type child swap: OP(left, right) -> OP(right, left) (Edit Distance 1)
  for (let i = 1; i < names.length && out.length < limit; i++) {
    const sp = spans[i];
    if (sp.childSpans.length === 2 && sp.childSpans[0].expectedType === sp.childSpans[1].expectedType) {
      const c0 = sp.childSpans[0], c1 = sp.childSpans[1];
      const leftToks = names.slice(c0.idx, c0.end);
      const rightToks = names.slice(c1.idx, c1.end);
      if (leftToks.join(',') !== rightToks.join(',')) {
        const next = names.slice(0, c0.idx).concat(rightToks, leftToks, names.slice(c1.end));
        pushCand(next, 1, 'child-swap', `${sp.op}의 좌·우 인자 순서 교환`);
      }
    }
  }

  // 3. Unwrap redundant unary operator: UNARY(child) -> child (Edit Distance 1)
  for (let i = 1; i < names.length && out.length < limit; i++) {
    const sp = spans[i];
    if (sp.childSpans.length === 1 && sp.childSpans[0].expectedType === sp.expectedType) {
      const c0 = sp.childSpans[0];
      const childToks = names.slice(c0.idx, c0.end);
      const next = names.slice(0, sp.idx).concat(childToks, names.slice(sp.end));
      pushCand(next, 1, 'unwrap-unary', `불필요한 래퍼 ${sp.op}(...) 제거`);
    }
  }

  // 4. Insert type-preserving unary wrapper around any subtree: sub -> UNARY(sub) (Edit Distance 1)
  const unaryEndoOps = AST_MOD.OPS.filter(o => o.kind === 'op' && o.args.length === 1 && o.args[0] === o.ret);
  for (let i = 1; i < names.length && out.length < limit; i++) {
    const sp = spans[i];
    for (const u of unaryEndoOps) {
      if (u.ret !== sp.expectedType || u.name === sp.op) continue;
      const next = names.slice(0, sp.idx).concat([u.name], names.slice(sp.idx));
      pushCand(next, 1, 'wrap-unary', `${sp.op} 하위식에 ${u.name}(...) 래퍼 추가`);
    }
  }

  // 5. Two-step edits around root & depth-1 nodes (Edit Distance 2)
  const dist1Snapshot = out.slice(0, Math.min(28, out.length));
  for (const cand of dist1Snapshot) {
    if (out.length >= limit) break;
    const subInfo = annotateSpans(cand.tokens);
    if (!subInfo) continue;
    for (let i = 1; i < subInfo.names.length && out.length < limit; i++) {
      const sp = subInfo.spans[i];
      if (sp.depth > 2) continue;
      for (const alt of AST_MOD.OPS) {
        if (alt.name === sp.op || alt.kind === 'arg' || alt.kind === 'var' || alt.kind !== sp.meta.kind) continue;
        if (alt.ret === sp.expectedType && alt.args.length === sp.meta.args.length &&
            alt.args.every((t, k) => t === sp.meta.args[k])) {
          const next = subInfo.names.slice();
          next[i] = alt.name;
          pushCand(next, 2, 'two-op-mutate', `${cand.detail} + ${sp.op} → ${alt.name}`);
        }
      }
    }
  }

  return out;
}

/* Diagnose failures and synthesize minimal-edit AST repair */
function repairAST(buggyTokens, examples, options){
  const opts = options || {};
  const fmtErr = SYN_MOD.validExamplesFormat(examples);
  if (fmtErr) return { error:fmtErr };
  const parsed = AST_MOD.parseAST(buggyTokens);
  if (parsed.error) return { error:'디버깅 대상 AST 구문 오류: ' + parsed.error };

  const initialVerify = SYN_MOD.verifyAST(parsed, examples);
  if (initialVerify.error) return { error:initialVerify.error };
  if (initialVerify.passed) {
    return {
      repaired: true,
      alreadyCorrect: true,
      editDistance: 0,
      patchKind: 'none',
      patchDetail: '버그 없음 (모든 명세 예제를 이미 통과함)',
      beforeAST: AST_MOD.formatAST(parsed),
      afterAST: AST_MOD.formatAST(parsed),
      tokens: parsed.tokens,
      js: AST_MOD.compileToJS(parsed),
      evaluatedEdits: 0,
      failuresBefore: []
    };
  }

  const failuresBefore = initialVerify.results
    .map((r, idx) => r.ok ? null : { index:idx, args:examples[idx].args, got:r.got, expected:r.expected })
    .filter(Boolean);

  const neighbors = generateEditNeighbors(parsed.tokens, opts.maxCandidates || 1000);
  let evaluatedEdits = 0;
  const validRepairs = [];

  for (const cand of neighbors) {
    evaluatedEdits++;
    const v = SYN_MOD.verifyAST(cand.parsed, examples);
    if (v && v.passed) {
      validRepairs.push({
        tokens: cand.tokens,
        parsed: cand.parsed,
        editDistance: cand.editDistance,
        patchKind: cand.kind,
        patchDetail: cand.detail,
        size: cand.tokens.length - 1
      });
      if (cand.editDistance === 1 && validRepairs.length >= 4) break;
    }
  }

  if (validRepairs.length > 0) {
    validRepairs.sort((a, b) => (a.editDistance - b.editDistance) || (a.size - b.size));
    const best = validRepairs[0];
    return {
      repaired: true,
      alreadyCorrect: false,
      editDistance: best.editDistance,
      patchKind: best.patchKind,
      patchDetail: best.patchDetail,
      beforeAST: AST_MOD.formatAST(parsed),
      afterAST: AST_MOD.formatAST(best.parsed),
      tokens: best.tokens,
      js: AST_MOD.compileToJS(best.parsed),
      evaluatedEdits,
      failuresBefore
    };
  }

  // Fallback: full CEGIS re-synthesis constrained to the same signature when local edit distance > 2
  if (opts.allowResynthesis !== false) {
    const syn = SYN_MOD.synthesizeFromExamples(examples, { maxSize:4, maxEvals:opts.maxSynthEvals || 3200 });
    if (!syn.error && syn.matches.length > 0) {
      const m = syn.matches[0];
      return {
        repaired: true,
        alreadyCorrect: false,
        editDistance: 3,
        patchKind: 'cegis-resynthesis',
        patchDetail: '국소 변이 범위(편집거리≤2) 초과 → CEGIS 전체 재합성으로 복구',
        beforeAST: AST_MOD.formatAST(parsed),
        afterAST: m.ast,
        tokens: m.tokens,
        js: m.js,
        evaluatedEdits: evaluatedEdits + syn.evaluated,
        failuresBefore
      };
    }
  }

  return {
    repaired: false,
    alreadyCorrect: false,
    beforeAST: AST_MOD.formatAST(parsed),
    evaluatedEdits,
    failuresBefore
  };
}

/* 200-Input Randomized Stress & Algebraic Property Fuzzer */
function stressVerify(tokensOrParsed, count){
  const totalProbes = Math.min(300, Math.max(20, count || 200));
  const parsed = tokensOrParsed && tokensOrParsed.sig ? tokensOrParsed : AST_MOD.parseAST(tokensOrParsed);
  if (parsed.error) return { error:parsed.error };
  const sig = parsed.sig;
  const inputs = SYN_MOD.generateProbeInputs(sig, totalProbes);

  let okRuns = 0;
  let nullReturns = 0;
  let domainErrors = 0;
  const samplePairs = [];

  for (const args of inputs) {
    try {
      const out = AST_MOD.run(parsed, args);
      okRuns++;
      if (out === null) nullReturns++;
      if (samplePairs.length < 24 && out !== null) samplePairs.push({ args, out });
    } catch (_) {
      domainErrors++;
    }
  }

  const properties = [];

  // Check Idempotence: f(f(x)) === f(x) when sig is (T) -> T
  if (sig.params.length === 1 && sig.params[0] === sig.ret && samplePairs.length >= 5) {
    let idemOk = true, checked = 0;
    for (const p of samplePairs) {
      if (!AST_MOD.validateArgsForSig(sig, [p.out])) continue;
      try {
        const twice = AST_MOD.run(parsed, [p.out]);
        checked++;
        if (!AST_MOD.deepEqual(twice, p.out)) { idemOk = false; break; }
      } catch (_) { idemOk = false; break; }
    }
    if (idemOk && checked >= 5) properties.push('멱등성(Idempotent: f(f(x)) = f(x))');
  }

  // Check Commutativity: f(a, b) === f(b, a) when sig is (T, T) -> R
  if (sig.params.length === 2 && sig.params[0] === sig.params[1] && samplePairs.length >= 5) {
    let commOk = true, checked = 0;
    for (const p of samplePairs) {
      const swapped = [p.args[1], p.args[0]];
      try {
        const revOut = AST_MOD.run(parsed, swapped);
        checked++;
        if (!AST_MOD.deepEqual(revOut, p.out)) { commOk = false; break; }
      } catch (_) { commOk = false; break; }
    }
    if (commOk && checked >= 5) properties.push('교환법칙(Commutative: f(a, b) = f(b, a))');
  }

  // Check Non-negativity on integer outputs
  if (sig.ret === 'int' && samplePairs.length >= 8 && samplePairs.every(p => typeof p.out === 'number' && p.out >= 0)) {
    properties.push('비음수 불변성(Non-negative: f(x) ≥ 0)');
  }

  // Check Length Preservation on array/string endomorphisms
  if (sig.params.length === 1 && (sig.params[0] === 'arr' || sig.params[0] === 'str') && sig.ret === sig.params[0] && samplePairs.length >= 6) {
    if (samplePairs.every(p => p.out.length === p.args[0].length)) {
      properties.push('길이 보존성(|f(x)| = |x|)');
    } else if (samplePairs.every(p => p.out.length <= p.args[0].length)) {
      properties.push('길이 단조축소(|f(x)| ≤ |x|)');
    }
  }

  return {
    sig: sig.name,
    ast: AST_MOD.formatAST(parsed),
    tested: inputs.length,
    okRuns,
    nullReturns,
    domainErrors,
    crashFree: domainErrors === 0,
    properties
  };
}

/* Differential Equivalence Audit across 200 randomized inputs */
function differentialAudit(tokensA, tokensB, count){
  const total = Math.min(300, Math.max(20, count || 200));
  const pA = tokensA && tokensA.sig ? tokensA : AST_MOD.parseAST(tokensA);
  const pB = tokensB && tokensB.sig ? tokensB : AST_MOD.parseAST(tokensB);
  if (pA.error || pB.error || pA.sig.name !== pB.sig.name) {
    return { equivalent:false, error:'시그니처 불일치 또는 구문 오류' };
  }
  const probes = SYN_MOD.generateProbeInputs(pA.sig, total);
  let compared = 0;
  for (const args of probes) {
    let outA, outB, errA = false, errB = false;
    try { outA = AST_MOD.run(pA, args); } catch (_) { errA = true; }
    try { outB = AST_MOD.run(pB, args); } catch (_) { errB = true; }
    if (errA !== errB || (!errA && !AST_MOD.deepEqual(outA, outB))) {
      return {
        equivalent: false,
        compared: compared + 1,
        counterexample: { args, outA: errA ? '(domain-error)' : outA, outB: errB ? '(domain-error)' : outB }
      };
    }
    compared++;
  }
  return { equivalent:true, compared, counterexample:null };
}

/* Split `codeOrAst | [examplesJSON]` safely without breaking JS logical `||` operators */
function splitDebugInput(text){
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '|') {
      if (text[i + 1] === '|') { i++; continue; }
      return { left:text.slice(0, i).trim(), right:text.slice(i + 1).trim() };
    }
  }
  return { left:text, right:null };
}

function repairJS(jsCode, examples, options){
  if (!PARSER_MOD || typeof PARSER_MOD.lowerJSToAST !== 'function') {
    return { error:'JavaScript 역파서 모듈을 불러오지 못했습니다.' };
  }
  const lowered = PARSER_MOD.lowerJSToAST(jsCode, examples);
  if (lowered.error) return { error:lowered.error };
  if (!examples) {
    const opt = PARSER_MOD.optimizeAST(lowered.parsed);
    return {
      repaired: true,
      alreadyCorrect: true,
      optimized: Boolean(opt && opt.optimized),
      savedTokens: opt ? opt.savedTokens : 0,
      beforeAST: lowered.ast,
      afterAST: opt ? opt.afterAST : lowered.ast,
      tokens: opt ? opt.afterTokens : lowered.tokens,
      js: opt ? opt.js : AST_MOD.compileToJS(lowered.parsed)
    };
  }
  const rep = repairAST(lowered.tokens, examples, options);
  if (rep.error || !rep.repaired) return rep;
  if (PARSER_MOD.optimizeAST) {
    const opt = PARSER_MOD.optimizeAST(rep.tokens);
    if (opt && !opt.error && opt.optimized) {
      rep.tokens = opt.afterTokens;
      rep.afterAST = opt.afterAST;
      rep.js = opt.js;
      rep.optimized = true;
      rep.savedTokens = opt.savedTokens;
    }
  }
  return rep;
}

function debugMessage(raw){
  const text = String(raw || '').trim();
  if (!text) {
    return [
      '🛠️ 자비스 자율 코드·AST 디버거 & 대수 최적화기 (v4 · Safe JS 역파서 내장)',
      '· 실제 JS 함수 버그 수리: 자비스 코딩 디버그 function solution(arr) { return arr.filter(x => x % 2 !== 0).reduce((a, b) => a + b, 0); } | [{"args":[[1,2,3,4]],"output":6},{"args":[[2,5,6]],"output":8}]',
      '· 실제 JS 정적 감사·최적화(무예제): 자비스 코딩 디버그 function solution(arr) { return [...arr].reverse().reverse().filter(x => x % 2 === 0).length; }',
      '· 내부 AST 직접 수리: 자비스 코딩 디버그 SIG_ARR_TO_INT ARR_SUM ARR_FILTER PRED_ODD ARG0 | [{"args":[[1,2,3,4]],"output":6},{"args":[[2,5,6]],"output":8}]',
      '※ eval/Function 없이 안전한 자체 파서로 JS를 타입 안전 AST로 역변환하여 200-입력 반례 퍼징·최소 패치·리팩토링을 수행합니다.'
    ].join('\n');
  }

  const { left, right } = splitDebugInput(text);
  const isJS = Boolean(PARSER_MOD && PARSER_MOD.looksLikeJSCode(left));

  // Mode A: Static JS Audit + Equivalence-Verified Algebraic Refactoring (no examples needed!)
  if (right === null) {
    if (!isJS) {
      return '❌ 사용법: 자비스 코딩 디버그 [실제 JS 함수 또는 AST 토큰열] | [예제 JSON]\n예: 자비스 코딩 디버그 function solution(n) { let s = 0; for (let i = 1; i <= n; i++) s += i; return s; }';
    }
    const stat = repairJS(left, null);
    if (stat.error) return '❌ ' + stat.error;
    const stress = stressVerify(stat.tokens, 200);
    const optLine = stat.optimized
      ? `\n· ⚡ 대수적 리팩토링 적용 (토큰 ${stat.savedTokens}개 감축 · 120-입력 동치 검증 통과): ${stat.beforeAST} → ${stat.afterAST}`
      : `\n· 구조 AST: ${stat.afterAST} (불필요한 중복 연산 없음)`;
    const propLine = stress && stress.properties.length
      ? `\n· 200-케이스 경계값 퍼징 (${stress.okRuns}/${stress.tested} 정상) · 불변성: ${stress.properties.join(', ')}`
      : `\n· 200-케이스 경계값 퍼징 완료 (${stress ? stress.okRuns : 0}/${stress ? stress.tested : 200} 정상 반환)`;
    return `🔍 자비스 실전 JS 정적 독해 · 200-케이스 감사 및 리팩토링 완료${optLine}${propLine}\n\n${stat.js}`;
  }

  let examples;
  try {
    examples = JSON.parse(right);
  } catch (_) {
    return '❌ 파이프(|) 뒤의 예제 JSON 형식을 확인해 주세요.';
  }

  const res = isJS ? repairJS(left, examples) : repairAST(left.split(/[\s,]+/).filter(Boolean), examples);
  if (res.error) return '❌ ' + res.error;
  const stress = res.repaired ? stressVerify(res.tokens, 200) : null;
  const propLine = stress && stress.properties.length
    ? `\n· 200-케이스 스트레스 퍼징 통과 (${stress.tested}개 입력) · 검증된 불변성: ${stress.properties.join(', ')}`
    : (stress ? `\n· 200-케이스 스트레스 퍼징 완료 (${stress.okRuns}/${stress.tested} 정상 반환)` : '');
  const optBadge = res.optimized ? ` (+대수적 단순화 -${res.savedTokens}토큰)` : '';

  if (res.alreadyCorrect) {
    return `✅ 자비스 자율 디버거 진단: 입력된 ${isJS ? 'JavaScript 함수' : 'AST'}가 이미 모든 명세(${examples.length}개)를 통과합니다.${optBadge}\n· AST: ${res.afterAST}${propLine}\n\n${res.js}`;
  }
  if (!res.repaired) {
    const f0 = res.failuresBefore[0];
    return `🔎 버그 감지 (예제 #${f0.index + 1} 입력 ${JSON.stringify(f0.args)}: 실제 ${JSON.stringify(f0.got)} ≠ 기대 ${JSON.stringify(f0.expected)})\n· ${res.evaluatedEdits.toLocaleString()}개 AST 패치 탐색에서도 모든 명세를 만족하는 수정본을 찾지 못했습니다.`;
  }
  const f0 = res.failuresBefore[0];
  return `🛠️ 자비스 자율 ${isJS ? 'JavaScript ' : 'AST '}버그 위치추적 및 최소 패치 완료${optBadge}\n· 결함 증상: 예제 #${f0.index + 1} args=${JSON.stringify(f0.args)} → 버그 출력 ${JSON.stringify(f0.got)} ≠ 기대값 ${JSON.stringify(f0.expected)}\n· 역변환 AST(버그): ${res.beforeAST}\n· 수리된 AST(정상): ${res.afterAST}\n· 적용 패치 (편집거리 ${res.editDistance}, 검증 후보 ${res.evaluatedEdits}개): ${res.patchDetail}${propLine}\n\n${res.js}`;
}

const api = {
  annotateSpans,
  generateEditNeighbors,
  repairAST,
  repairJS,
  stressVerify,
  differentialAudit,
  debugMessage
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSCodingDebugger = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
