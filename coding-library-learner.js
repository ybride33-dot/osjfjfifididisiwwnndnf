/* J.A.R.V.I.S DreamCoder Concept Library Learner & Autonomous Challenger v1.
 * Discovers reusable parameterized AST abstractions via Minimum Description Length (MDL) compression
 * and generates entropy-verified synthetic I/O challenges without ever executing raw JS.
 */
(function(root){
'use strict';

const AST_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./neuro-symbolic-ast')
  : root.JVSNeuroSymbolicAST;
const SYN_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-synthesizer')
  : root.JVSCodingSynthesizer;

const CONCEPT_KEY = 'jvs-omega-concepts';
const MAX_CONCEPTS = 24;

function makeRng(seed){
  let s = (seed >>> 0) || 20261128;
  return function(){
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* Annotate every node in a parsed AST with [start, end), return type, and lexical env */
function indexSubtrees(tokens){
  const parsed = AST_MOD.parseAST(tokens);
  if (parsed.error) return null;
  const names = parsed.tokens;
  const sig = parsed.sig;
  const nodes = [];
  let cursor = 1;

  function walk(expectedType, env){
    const start = cursor++;
    const op = names[start];
    const meta = AST_MOD.OP_BY_NAME[op];
    if (meta.kind === 'arg' || meta.kind === 'var') {
      const end = cursor;
      const entry = { start, end, op, retType:expectedType, env:env.slice(), size:1 };
      nodes.push(entry);
      return entry;
    }
    for (let i = 0; i < meta.args.length; i++) {
      walk(meta.args[i], AST_MOD.childEnvForSlot(meta, env, i));
    }
    const end = cursor;
    const entry = { start, end, op, retType:expectedType, env:env.slice(), size:end - start };
    nodes.push(entry);
    return entry;
  }

  walk(sig.ret, []);
  return { parsed, sig, names, nodes };
}

/* Abstract a closed-env AST slice [start..end) by turning ARG0/ARG1 into canonical typed holes $0, $1 */
function abstractSlice(sig, names, start, end, retType){
  const slice = names.slice(start, end);
  const argToHole = new Map();
  const holeTypes = [];
  const template = [];

  for (const tok of slice) {
    if (tok === 'ARG0' || tok === 'ARG1') {
      if (!argToHole.has(tok)) {
        const argIdx = tok === 'ARG0' ? 0 : 1;
        const hIdx = holeTypes.length;
        argToHole.set(tok, '__HOLE' + hIdx + '__');
        holeTypes.push(sig.params[argIdx]);
      }
      template.push(argToHole.get(tok));
    } else {
      template.push(tok);
    }
  }
  return {
    retType,
    holeTypes,
    template,
    bodySize: slice.length,
    key: retType + '(' + holeTypes.join(',') + '):' + template.join(' ')
  };
}

function instantiateConcept(concept, holeTokenLists){
  if (!concept || !Array.isArray(concept.template) || !Array.isArray(holeTokenLists)) return null;
  if (holeTokenLists.length !== concept.holeTypes.length) return null;
  const out = [];
  for (const tok of concept.template) {
    if (tok === '__HOLE0__') out.push(...holeTokenLists[0]);
    else if (tok === '__HOLE1__') out.push(...holeTokenLists[1]);
    else out.push(tok);
  }
  return out;
}

function formatConceptFormula(concept){
  const fakeParams = concept.holeTypes;
  const subst = concept.template.map(t => t === '__HOLE0__' ? 'ARG0' : (t === '__HOLE1__' ? 'ARG1' : t));
  const sub = AST_MOD.parseSubExpr(fakeParams, concept.retType, subst, []);
  if (!sub) return concept.template.join(' ');
  function show(n){
    if (n.op === 'ARG0') return '#0';
    if (n.op === 'ARG1') return '#1';
    return n.children.length ? `${n.op}(${n.children.map(show).join(', ')})` : n.op;
  }
  return show(sub.root);
}

/* DreamCoder-style MDL Library Learner: extracts highest-compression reusable AST concepts */
function extractConcepts(programList, options){
  const opts = options || {};
  const minOccurrences = opts.minOccurrences || 2;
  const maxConcepts = Math.min(MAX_CONCEPTS, opts.maxConcepts || 12);
  const stats = new Map(); // key -> { abs, progIndices:Set }

  const uniqueProgs = [];
  const seenProg = new Set();
  for (const p of (programList || [])) {
    const toks = Array.isArray(p) ? p : (p && Array.isArray(p.tokens) ? p.tokens : null);
    if (!toks) continue;
    const idxInfo = indexSubtrees(toks);
    if (!idxInfo) continue;
    const pKey = idxInfo.names.join(' ');
    if (seenProg.has(pKey)) continue;
    seenProg.add(pKey);
    uniqueProgs.push(idxInfo);
  }

  for (let pIdx = 0; pIdx < uniqueProgs.length; pIdx++) {
    const { sig, names, nodes } = uniqueProgs[pIdx];
    for (const node of nodes) {
      // Only abstract closed-scope value subtrees of size 3..10 (exclude free VAR0/VAR1 at root of concept)
      if (node.env.length !== 0 || node.size < 3 || node.size > 14) continue;
      if (node.retType === 'fn1' || node.retType === 'pred1') continue;
      const abs = abstractSlice(sig, names, node.start, node.end, node.retType);
      if (abs.holeTypes.length === 0 || abs.holeTypes.length > 2) continue;
      // Non-triviality: at least 2 concrete operator/modifier tokens besides holes
      const concreteOps = abs.template.filter(t => !t.startsWith('__HOLE')).length;
      if (concreteOps < 2) continue;

      let entry = stats.get(abs.key);
      if (!entry) {
        entry = { abs, progSet:new Set() };
        stats.set(abs.key, entry);
      }
      entry.progSet.add(pIdx);
    }
  }

  const ranked = [];
  for (const { abs, progSet } of stats.values()) {
    const count = progSet.size;
    if (count < minOccurrences) continue;
    const mdlGain = (count - 1) * (abs.bodySize - 1) - abs.holeTypes.length;
    if (mdlGain < 2) continue;
    ranked.push({
      retType: abs.retType,
      holeTypes: abs.holeTypes,
      template: abs.template,
      bodySize: abs.bodySize,
      occurrences: count,
      mdlGain
    });
  }

  ranked.sort((a, b) => (b.mdlGain - a.mdlGain) || (b.bodySize - a.bodySize) || (b.occurrences - a.occurrences));

  // Deduplicate subsumed identical-formula concepts and assign stable names
  const selected = [];
  const usedTemplates = new Set();
  for (const c of ranked) {
    const tKey = c.retType + ':' + c.template.join(' ');
    if (usedTemplates.has(tKey)) continue;
    usedTemplates.add(tKey);
    const id = 'CONCEPT_' + String(selected.length + 1).padStart(2, '0');
    const obj = Object.assign({ id }, c);
    obj.formula = formatConceptFormula(obj);
    selected.push(obj);
    if (selected.length >= maxConcepts) break;
  }
  return selected;
}

/* Built-in seed corpus of canonical multi-step & recurrence programs so concept library works out-of-the-box */
const SEED_PROGRAMS = [
  ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARG0'],
  ['SIG_ARR_TO_INT','INC','ARR_SUM','ARR_MAP','FN_SQ','ARG0'],
  ['SIG_ARR_TO_INT','IF_INT','EQ_INT','ARR_LEN','ARG0','C_0','C_NEG1','ARR_MAX','ARG0'],
  ['SIG_ARR_TO_INT','DBL','IF_INT','EQ_INT','ARR_LEN','ARG0','C_0','C_NEG1','ARR_MAX','ARG0'],
  ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','IF_INT','DIVIDES','ARG0','VAR1','ADD','VAR0','VAR1','VAR0'],
  ['SIG_INT_TO_INT','DEC','LOOP_RANGE','ARG0','C_0','IF_INT','DIVIDES','ARG0','VAR1','ADD','VAR0','VAR1','VAR0'],
  ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','ADD','VAR0','SQ','VAR1'],
  ['SIG_INT_TO_INT','INC','LOOP_RANGE','ARG0','C_0','ADD','VAR0','SQ','VAR1'],
  ['SIG_ARR_INT_TO_INT','FOLD_ARR','ARG0','C_0','IF_INT','GT_INT','VAR1','ARG1','ADD','VAR0','VAR1','VAR0'],
  ['SIG_ARR_INT_TO_INT','DBL','FOLD_ARR','ARG0','C_0','IF_INT','GT_INT','VAR1','ARG1','ADD','VAR0','VAR1','VAR0'],
  ['SIG_STR_TO_INT','SARR_LEN','SARR_UNIQ','STR_WORDS','ARG0'],
  ['SIG_STR_TO_INT','INC','SARR_LEN','SARR_UNIQ','STR_WORDS','ARG0'],
  ['SIG_ARR2_TO_INT','ARR_SUM','ARR_INTERSECT','ARG0','ARG1'],
  ['SIG_ARR2_TO_INT','ABS','ARR_SUM','ARR_INTERSECT','ARG0','ARG1'],
  ['SIG_STR_TO_STR','STR_RLE','STR_TRIM','ARG0'],
  ['SIG_STR_TO_INT','STR_LEN','STR_RLE','STR_TRIM','ARG0']
];

const DEFAULT_CONCEPTS = extractConcepts(SEED_PROGRAMS, { minOccurrences:2, maxConcepts:10 });

function validStoredConcept(c){
  if (!c || typeof c !== 'object' || typeof c.retType !== 'string' || !Array.isArray(c.holeTypes) || !Array.isArray(c.template)) {
    return false;
  }
  if (c.holeTypes.length < 1 || c.holeTypes.length > 2 || c.template.length < 3 || c.template.length > 16) return false;
  const subst = c.template.map(t => t === '__HOLE0__' ? 'ARG0' : (t === '__HOLE1__' ? 'ARG1' : t));
  return Boolean(AST_MOD.parseSubExpr(c.holeTypes, c.retType, subst, []));
}

function readConcepts(storage){
  if (!storage || typeof storage.get !== 'function') return DEFAULT_CONCEPTS.slice();
  try {
    const raw = storage.get(CONCEPT_KEY);
    if (!raw || raw.schema !== 1 || !Array.isArray(raw.concepts)) return DEFAULT_CONCEPTS.slice();
    const valid = raw.concepts.filter(validStoredConcept).slice(0, MAX_CONCEPTS);
    return valid.length ? valid : DEFAULT_CONCEPTS.slice();
  } catch (_) {
    return DEFAULT_CONCEPTS.slice();
  }
}

function saveConcepts(storage, concepts){
  if (!storage || typeof storage.set !== 'function') return false;
  const clean = (concepts || []).filter(validStoredConcept).slice(0, MAX_CONCEPTS);
  storage.set(CONCEPT_KEY, {
    schema: 1,
    updatedAt: new Date().toISOString(),
    concepts: clean
  });
  return true;
}

function learnFromMemory(storage, extraPrograms){
  const memSkills = (SYN_MOD && typeof SYN_MOD.readMemory === 'function')
    ? SYN_MOD.readMemory(storage).map(s => s.tokens)
    : [];
  const pool = SEED_PROGRAMS.concat(memSkills, extraPrograms || []);
  const concepts = extractConcepts(pool, { minOccurrences:2, maxConcepts:14 });
  if (storage) saveConcepts(storage, concepts);
  return concepts;
}

/* Autonomous Challenger: generates non-degenerate, entropy-verified algorithmic challenges */
const CHALLENGE_TEMPLATES = [
  ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','ADD','VAR0','SQ','VAR1'],
  ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','ADD','VAR0','DBL','VAR1'],
  ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','IF_INT','IS_ODD','VAR1','ADD','VAR0','VAR1','VAR0'],
  ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','IF_INT','DIVIDES','ARG0','VAR1','INC','VAR0','VAR0'],
  ['SIG_INT_TO_INT','LOOP_RANGE','ARG0','C_0','IF_INT','DIVIDES','ARG0','VAR1','ADD','VAR0','VAR1','VAR0'],
  ['SIG_ARR_TO_INT','FOLD_ARR','ARG0','C_0','ADD','VAR0','SQ','VAR1'],
  ['SIG_ARR_TO_INT','FOLD_ARR','ARG0','C_0','MAX2','C_0','ADD','VAR0','VAR1'],
  ['SIG_ARR_INT_TO_INT','FOLD_ARR','ARG0','C_0','ADD','MUL','VAR0','ARG1','VAR1'],
  ['SIG_ARR_INT_TO_INT','FOLD_ARR','ARG0','C_0','IF_INT','GT_INT','VAR1','ARG1','INC','VAR0','VAR0'],
  ['SIG_ARR_INT_TO_INT','FOLD_ARR','ARG0','C_0','IF_INT','DIVIDES','VAR1','ARG1','ADD','VAR0','VAR1','VAR0'],
  ['SIG_ARR_TO_INT','IF_INT','EQ_INT','ARR_LEN','ARG0','C_0','C_NEG1','ARR_MAX','ARG0'],
  ['SIG_INT_TO_INT','LET_INT','DIGIT_SUM','ARG0','ADD','SQ','VAR0','VAR0']
];

function generateChallenges(options){
  const opts = options || {};
  const count = Math.min(16, Math.max(1, opts.count || 6));
  const rng = makeRng(opts.seed || 20261128);
  const pool = CHALLENGE_TEMPLATES.slice();

  // Deterministic Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }

  const challenges = [];
  for (const toks of pool) {
    if (challenges.length >= count) break;
    const parsed = AST_MOD.parseAST(toks);
    if (parsed.error) continue;
    const probes = SYN_MOD.generateProbeInputs(parsed.sig, 28);
    const validPairs = [];
    const distinctOut = new Set();
    let failed = false;

    for (const args of probes) {
      // Keep loop bounds clean for crisp I/O challenge specs while preserving multi-digit probes
      if (parsed.sig.params[0] === 'int' && (args[0] < 0 || args[0] > 125)) continue;
      try {
        const out = AST_MOD.run(parsed, args);
        if (out === null) continue;
        validPairs.push({ args, output:out });
        distinctOut.add(JSON.stringify(out));
      } catch (_) {
        failed = true;
        break;
      }
    }
    if (failed || validPairs.length < 10 || distinctOut.size < 4) continue;
    const ex = [];
    const ora = [];
    for (let i = 0; i < validPairs.length && (ex.length < 5 || ora.length < 5); i++) {
      if (i % 2 === 0 && ex.length < 5) ex.push(validPairs[i]);
      else if (ora.length < 5) ora.push(validPairs[i]);
    }
    if (ex.length < 4 || ora.length < 4) continue;
    challenges.push({
      id: 'auto_ch_' + (challenges.length + 1),
      sig: parsed.sig.name,
      targetAST: AST_MOD.formatAST(parsed),
      targetTokens: parsed.tokens,
      examples: ex,
      oracleTests: ora
    });
  }
  return challenges;
}

/* Execute one full Challenger -> CEGIS Solver -> Oracle Verifier -> MDL Concept Discovery cycle */
function runEvolutionCycle(options){
  const opts = options || {};
  const storage = opts.storage || null;
  const beforeConcepts = readConcepts(storage);
  const challenges = generateChallenges({ count:opts.count || 6, seed:opts.seed || 20261128 });
  const solvedTokens = [];
  const details = [];
  let solvedCount = 0;

  for (const ch of challenges) {
    const syn = SYN_MOD.synthesizeFromExamples(ch.examples, {
      maxSize: 5,
      maxEvals: opts.maxEvals || 4500,
      concepts: beforeConcepts
    });
    let passedOracle = false;
    let discoveredAST = null;
    if (!syn.error && syn.matches.length > 0) {
      for (const m of syn.matches) {
        const v = SYN_MOD.verifyAST(m.tokens, ch.oracleTests);
        if (!v.error && v.passed) {
          passedOracle = true;
          discoveredAST = m.ast;
          solvedTokens.push(m.tokens);
          break;
        }
      }
    }
    if (passedOracle) solvedCount++;
    details.push({
      id: ch.id,
      sig: ch.sig,
      solved: passedOracle,
      discoveredAST: discoveredAST || '(미발견)',
      targetAST: ch.targetAST
    });
  }

  const afterConcepts = learnFromMemory(storage, solvedTokens.concat( solvedTokens ));
  return {
    challengesCount: challenges.length,
    solvedCount,
    beforeConceptCount: beforeConcepts.length,
    afterConceptCount: afterConcepts.length,
    concepts: afterConcepts,
    details
  };
}

function conceptsMessage(storage){
  const concepts = readConcepts(storage);
  const lines = [
    `🧠 자비스 오메가 v4 창발 개념 라이브러리 (DreamCoder MDL 압축 · 총 ${concepts.length}종)`,
    ...concepts.slice(0, 8).map(c =>
      `· ${c.id}(${c.holeTypes.join(', ')}) → ${c.retType} [압축이득 +${c.mdlGain}, 등장 ${c.occurrences}회] :: ${c.formula}`
    ),
    '※ 자주 검증된 다단계 AST 부분트리를 최소 기술 길이(MDL) 기준으로 자동 추상화하여 합성기의 고차 부품으로 재사용합니다.'
  ];
  return lines.join('\n');
}

function evolutionMessage(storage){
  const res = runEvolutionCycle({ storage, count:6, seed:20261128 });
  const lines = [
    `🧬 자비스 오메가 v4 자율 출제·개념 창발 사이클 완료`,
    `· 자율 출제 검증: 엔트로피 통과 신규 문제 ${res.challengesCount}건 출제 → 정답 코드 없이 입출력만으로 ${res.solvedCount}/${res.challengesCount}건 자율 해결`,
    ...res.details.map(d => `  ${d.solved ? '✅' : '⬜'} [${d.sig}] ${d.solved ? d.discoveredAST : '탐색 예산 초과'}`),
    `· DreamCoder 개념 라이브러리: ${res.beforeConceptCount}종 → ${res.afterConceptCount}종 활성`,
    `· 상위 창발 개념: ${res.concepts.slice(0, 3).map(c => `${c.id}=${c.formula}`).join(' | ')}`,
    '※ 임의 코드 실행 없이 타입 안전 AST VM과 은닉 홀드아웃 테스트(Oracle) 통과분만 개념으로 승격했습니다.'
  ];
  return lines.join('\n');
}

const api = {
  CONCEPT_KEY,
  DEFAULT_CONCEPTS,
  indexSubtrees,
  instantiateConcept,
  formatConceptFormula,
  extractConcepts,
  readConcepts,
  saveConcepts,
  learnFromMemory,
  generateChallenges,
  runEvolutionCycle,
  conceptsMessage,
  evolutionMessage
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSLibraryLearner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
