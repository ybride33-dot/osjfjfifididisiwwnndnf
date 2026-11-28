/* J.A.R.V.I.S Omega Coding Transformer v2 — 3-Layer Pre-LN AST-Token Transformer
 * + Grammar-Constrained Beam Search + Neuro-Symbolic Verification & CEGIS Synthesis.
 * 100% locally trained from random init; zero external API; never executes raw JS.
 */
(function(root){
'use strict';

const AST_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./neuro-symbolic-ast')
  : root.JVSNeuroSymbolicAST;
const SYNTH_MOD = (typeof module !== 'undefined' && module.exports)
  ? require('./coding-synthesizer')
  : root.JVSCodingSynthesizer;

const D = 64;
const H = 4;
const HD = 16;
const F = 160;
const L = 3;
const Q = 384;
const CTX = 20;
const VOCAB_OUT = AST_MOD.VOCAB_OUT;   // 143 (0..141 tokens + 142 EOS)
const EMBED_N = AST_MOD.BOS_ID + 1;    // 144 (+ 143 BOS)
const EOS = AST_MOD.EOS_ID;
const BOS = AST_MOD.BOS_ID;

function buildShapes(){
  const s = {
    'embedding.weight': [EMBED_N, D],
    'position.weight': [CTX, D],
    'condition.weight': [D, Q],
    'condition.bias': [D]
  };
  for (let l = 0; l < L; l++) {
    const p = `blocks.${l}.`;
    s[p + 'ln1.weight'] = [D];
    s[p + 'ln1.bias'] = [D];
    s[p + 'qkv.weight'] = [3 * D, D];
    s[p + 'qkv.bias'] = [3 * D];
    s[p + 'proj.weight'] = [D, D];
    s[p + 'proj.bias'] = [D];
    s[p + 'ln2.weight'] = [D];
    s[p + 'ln2.bias'] = [D];
    s[p + 'fc1.weight'] = [F, D];
    s[p + 'fc1.bias'] = [F];
    s[p + 'fc2.weight'] = [D, F];
    s[p + 'fc2.bias'] = [D];
  }
  s['final.weight'] = [D];
  s['final.bias'] = [D];
  s['out.weight'] = [VOCAB_OUT, D];
  s['out.bias'] = [VOCAB_OUT];
  return s;
}

const SHAPES = buildShapes();
const JOSA_CHARS = new Set(Array.from('은는이가을를의에로와과도만'));

let cached = null, pending = null;

function validate(data){
  if (!data || data.schema !== 2 || !Array.isArray(data.tokens) || data.tokens.length !== AST_MOD.TOKENS.length || !data.metadata || !data.weights) {
    return false;
  }
  for (let i = 0; i < data.tokens.length; i++) {
    if (data.tokens[i] !== AST_MOD.TOKENS[i].name) return false;
  }
  const m = data.metadata;
  if (m.ctx !== CTX || m.dimension !== D || m.heads !== H || m.layers !== L || m.ff !== F || m.features !== Q) {
    return false;
  }
  return Object.entries(SHAPES).every(([k, shape]) => {
    const w = data.weights[k];
    return w && Array.isArray(w.shape) && w.shape.length === shape.length &&
      shape.every((n, i) => w.shape[i] === n) &&
      Array.isArray(w.data) && w.data.length === shape.reduce((a, b) => a * b, 1) &&
      w.data.every(Number.isFinite);
  });
}

function prepare(data){
  if (!validate(data)) throw new Error('오메가 트랜스포머 v2 가중치 형식이 올바르지 않습니다.');
  const w = Object.create(null);
  for (const k of Object.keys(SHAPES)) {
    w[k] = new Float32Array(data.weights[k].data);
  }
  return { meta:data.metadata, tokens:data.tokens, w };
}

async function load(fetcher){
  if (cached) return cached;
  if (pending) return pending;
  const f = fetcher || (typeof fetch === 'function' ? fetch.bind(root) : null);
  if (!f) throw new Error('오메가 모델 가중치 파일을 불러오지 못했습니다.');
  pending = (async () => {
    const r = await f('./coding-transformer-v2-weights.json');
    if (!r.ok) throw new Error('오메가 모델 가중치 파일을 불러오지 못했습니다.');
    return prepare(await r.json());
  })();
  try {
    cached = await pending;
    return cached;
  } finally {
    pending = null;
  }
}

function fnv1aCodePoints(cps){
  let h = 2166136261;
  for (let i = 0; i < cps.length; i++) {
    h = Math.imul((h ^ cps[i]) >>> 0, 16777619) >>> 0;
  }
  return h >>> 0;
}

function isWordChar(cp){
  return (cp >= 48 && cp <= 57) || (cp >= 97 && cp <= 122) || (cp >= 0xAC00 && cp <= 0xD7A3);
}

function features(prompt){
  const raw = Array.from(String(prompt || '').toLowerCase().trim()).slice(0, 240);
  const q = new Float32Array(Q);

  // Part A (0..255): Character 1, 2, 3-grams over non-whitespace code points
  const nonWs = [];
  for (const ch of raw) {
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') {
      nonWs.push(ch.codePointAt(0));
    }
  }
  let countA = 0;
  for (let width = 1; width <= 3; width++) {
    for (let i = 0; i <= nonWs.length - width; i++) {
      let h = 2166136261;
      for (let k = 0; k < width; k++) {
        h = Math.imul((h ^ nonWs[i + k]) >>> 0, 16777619) >>> 0;
      }
      q[h % 256] += 1;
      countA++;
    }
  }
  if (countA > 0) {
    const invA = 1 / Math.sqrt(countA);
    for (let i = 0; i < 256; i++) q[i] *= invA;
  }

  // Part B (256..383): Word 1-grams, Korean josa-stripped stems, and word 2-grams
  const words = [];
  let cur = [];
  for (const ch of raw) {
    const cp = ch.codePointAt(0);
    if (isWordChar(cp)) {
      cur.push(cp);
    } else if (cur.length > 0) {
      words.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) words.push(cur);

  let countB = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    q[256 + (fnv1aCodePoints(w) % 128)] += 1;
    countB++;
    if (w.length >= 3 && JOSA_CHARS.has(String.fromCodePoint(w[w.length - 1]))) {
      const stem = w.slice(0, -1);
      q[256 + (fnv1aCodePoints(stem) % 128)] += 1;
      countB++;
    }
    if (i + 1 < words.length) {
      const bigram = w.concat([95], words[i + 1]);
      q[256 + (fnv1aCodePoints(bigram) % 128)] += 1;
      countB++;
    }
  }
  if (countB > 0) {
    const invB = 1 / Math.sqrt(countB);
    for (let i = 256; i < 384; i++) q[i] *= invB;
  }
  return q;
}

function linear(x, w, b, rows, cols){
  const out = new Float32Array(rows);
  for (let r = 0; r < rows; r++) {
    let acc = b ? b[r] : 0;
    const base = r * cols;
    for (let c = 0; c < cols; c++) acc += x[c] * w[base + c];
    out[r] = acc;
  }
  return out;
}

function layerNorm(x, g, b){
  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += x[i];
  mean /= x.length;
  let varsum = 0;
  for (let i = 0; i < x.length; i++) {
    const d = x[i] - mean;
    varsum += d * d;
  }
  const inv = 1 / Math.sqrt(varsum / x.length + 1e-5);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = (x[i] - mean) * inv * g[i] + b[i];
  return out;
}

const SQRT_2_OVER_PI = Math.sqrt(2 / Math.PI);
function geluInPlace(arr){
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i];
    arr[i] = 0.5 * x * (1 + Math.tanh(SQRT_2_OVER_PI * (x + 0.044715 * x * x * x)));
  }
}

function computeCondition(model, prompt){
  const q = features(prompt);
  const raw = linear(q, model.w['condition.weight'], model.w['condition.bias'], D, Q);
  for (let i = 0; i < D; i++) raw[i] = Math.tanh(raw[i]);
  return raw;
}

/* Single-step incremental forward pass with KV-cache cloning for fast Beam Search */
function forwardStep(model, cond, kvCache, inputToken, pos){
  const w = model.w;
  const x = new Float32Array(D);
  for (let i = 0; i < D; i++) {
    x[i] = w['embedding.weight'][inputToken * D + i] + w['position.weight'][pos * D + i] + cond[i];
  }
  const nextKV = [];
  for (let l = 0; l < L; l++) {
    const p = `blocks.${l}.`;
    // Inject 0.5 * cond residual into deeper blocks so prompt signal stays sharp
    if (l > 0) {
      for (let i = 0; i < D; i++) x[i] += 0.5 * cond[i];
    }
    const ln1 = layerNorm(x, w[p + 'ln1.weight'], w[p + 'ln1.bias']);
    const qkv = linear(ln1, w[p + 'qkv.weight'], w[p + 'qkv.bias'], 3 * D, D);
    const kVec = qkv.slice(D, 2 * D);
    const vVec = qkv.slice(2 * D, 3 * D);
    const keys = kvCache[l].keys.concat([kVec]);
    const vals = kvCache[l].vals.concat([vVec]);
    nextKV.push({ keys, vals });

    const mix = new Float32Array(D);
    for (let h = 0; h < H; h++) {
      const off = h * HD;
      const scores = new Float64Array(keys.length);
      let hi = -Infinity;
      for (let t = 0; t < keys.length; t++) {
        let dot = 0;
        for (let i = 0; i < HD; i++) dot += qkv[off + i] * keys[t][off + i];
        scores[t] = dot / Math.sqrt(HD);
        if (scores[t] > hi) hi = scores[t];
      }
      let sumExp = 0;
      for (let t = 0; t < scores.length; t++) {
        scores[t] = Math.exp(scores[t] - hi);
        sumExp += scores[t];
      }
      for (let i = 0; i < HD; i++) {
        let acc = 0;
        for (let t = 0; t < scores.length; t++) acc += (scores[t] / sumExp) * vals[t][off + i];
        mix[off + i] = acc;
      }
    }
    const attnOut = linear(mix, w[p + 'proj.weight'], w[p + 'proj.bias'], D, D);
    for (let i = 0; i < D; i++) x[i] += attnOut[i];

    const ln2 = layerNorm(x, w[p + 'ln2.weight'], w[p + 'ln2.bias']);
    const hid = linear(ln2, w[p + 'fc1.weight'], w[p + 'fc1.bias'], F, D);
    geluInPlace(hid);
    const ffOut = linear(hid, w[p + 'fc2.weight'], w[p + 'fc2.bias'], D, F);
    for (let i = 0; i < D; i++) x[i] += ffOut[i];
  }

  const fin = layerNorm(x, w['final.weight'], w['final.bias']);
  const logits = linear(fin, w['out.weight'], w['out.bias'], VOCAB_OUT, D);
  return { logits, kvCache:nextKV };
}

function logSoftmaxValid(logits, validIds){
  let maxLogit = -Infinity;
  for (const id of validIds) if (logits[id] > maxLogit) maxLogit = logits[id];
  let sumExp = 0;
  for (const id of validIds) sumExp += Math.exp(logits[id] - maxLogit);
  const logZ = maxLogit + Math.log(sumExp);
  const out = new Map();
  for (const id of validIds) out.set(id, logits[id] - logZ);
  return out;
}

/* Grammar-Constrained Beam Search: guarantees 100% syntactically & type-valid AST candidates */
function beamSearch(model, prompt, beamWidth){
  const text = String(prompt || '').trim();
  if (!text || Array.from(text).length > 200) {
    throw new Error('코딩 요청은 1~200자로 입력해 주세요.');
  }
  const K = Math.max(1, Math.min(16, beamWidth || 8));
  const cond = computeCondition(model, text);
  const emptyKV = Array.from({ length: L }, () => ({ keys:[], vals:[] }));

  let beams = [{
    tokenIds: [],
    lastToken: BOS,
    kvCache: emptyKV,
    state: AST_MOD.initDecodeState(),
    logProb: 0,
    done: false
  }];

  const tokenPrior = Object.create(null);

  for (let pos = 0; pos < CTX; pos++) {
    if (beams.every(b => b.done)) break;
    const nextBeams = [];
    for (let bIdx = 0; bIdx < beams.length; bIdx++) {
      const b = beams[bIdx];
      if (b.done) {
        nextBeams.push(b);
        continue;
      }
      const validIds = AST_MOD.validNextTokenIds(b.state, CTX);
      if (!validIds.length) continue;
      const step = forwardStep(model, cond, b.kvCache, b.lastToken, pos);
      const logProbs = logSoftmaxValid(step.logits, validIds);

      // Accumulate marginal operator probabilities from top beam paths to guide CEGIS fallback
      const beamWeight = Math.exp(Math.max(-8, b.logProb));
      for (const [id, lp] of logProbs.entries()) {
        if (id >= AST_MOD.SIGNATURES.length && id < AST_MOD.TOKENS.length) {
          const name = AST_MOD.TOKENS[id].name;
          const p = Math.exp(lp) * beamWeight;
          if (!tokenPrior[name] || p > tokenPrior[name]) tokenPrior[name] = Math.min(0.85, p);
        }
      }

      const sorted = [...logProbs.entries()].sort((a, b2) => b2[1] - a[1]).slice(0, K);
      for (const [id, lp] of sorted) {
        const nextState = AST_MOD.advanceDecodeState(b.state, id);
        nextBeams.push({
          tokenIds: id === EOS ? b.tokenIds : b.tokenIds.concat([id]),
          lastToken: id,
          kvCache: step.kvCache,
          state: nextState,
          logProb: b.logProb + lp,
          done: nextState.done
        });
      }
    }
    nextBeams.sort((a, b) => {
      const normA = a.logProb / Math.max(1, a.tokenIds.length);
      const normB = b.logProb / Math.max(1, b.tokenIds.length);
      return normB - normA;
    });
    // Deduplicate identical prefix sequences
    const uniq = [];
    const seen = new Set();
    for (const cand of nextBeams) {
      const key = cand.tokenIds.join(',') + (cand.done ? ':E' : '');
      if (!seen.has(key)) {
        seen.add(key);
        uniq.push(cand);
        if (uniq.length >= K) break;
      }
    }
    beams = uniq;
  }

  const candidates = [];
  for (const b of beams) {
    if (!b.done) continue;
    const parsed = AST_MOD.parseAST(b.tokenIds);
    if (parsed.error) continue;
    candidates.push({
      tokens: parsed.tokens,
      tokenIds: parsed.tokenIds,
      logProb: Number(b.logProb.toFixed(4)),
      score: Number(Math.exp(b.logProb / Math.max(1, parsed.tokens.length)).toFixed(4)),
      ast: AST_MOD.formatAST(parsed),
      js: AST_MOD.compileToJS(parsed),
      parsed
    });
  }
  return { candidates, tokenPrior };
}

function generate(model, prompt){
  const res = beamSearch(model, prompt, 1);
  return res.candidates.length ? res.candidates[0] : null;
}

/* Full Neuro-Symbolic Solve Pipeline: Memory -> Beam@8 -> Execution Verification -> CEGIS + Fuzzer */
async function solve(raw, options){
  const opts = options || {};
  const parts = String(raw || '').split('|');
  if (parts.length > 2) {
    return { error:'요청과 예제는 | 기호 하나로만 구분해 주세요.' };
  }
  const prompt = parts[0].trim();
  if (!prompt || Array.from(prompt).length > 200) {
    return { error:'코딩 요청은 1~200자로 입력해 주세요.' };
  }
  let examples = null;
  if (parts.length === 2 && parts[1].trim()) {
    if (parts[1].length > 8000) return { error:'예제 JSON이 너무 깁니다 (최대 8000자).' };
    try {
      examples = JSON.parse(parts[1]);
    } catch (_) {
      return { error:'예제 JSON 형식을 확인해 주세요. 예: [{"args":[2,3],"output":5}]' };
    }
    const fmtErr = SYNTH_MOD.validExamplesFormat(examples);
    if (fmtErr) return { error:fmtErr };
  }

  // 1. Check local verified skill memory first (works even before weights download if previously verified)
  if (opts.storage) {
    const memHit = SYNTH_MOD.findSkill(opts.storage, prompt);
    if (memHit) {
      if (!examples) {
        return {
          mode: 'memory',
          prompt,
          selected: memHit,
          trace: SYNTH_MOD.autoAudit(memHit.tokens),
          candidatesCount: 1
        };
      }
      const v = SYNTH_MOD.verifyAST(memHit.tokens, examples);
      if (!v.error && v.passed) {
        return {
          mode: 'memory_verified',
          prompt,
          selected: memHit,
          verification: v,
          candidatesCount: 1
        };
      }
    }
  }

  // 2. Neural Grammar-Constrained Beam Search (K=8)
  const model = await load(opts.fetcher);
  const beam = beamSearch(model, prompt, opts.beamWidth || 8);
  if (!beam.candidates.length) {
    return { error:'문법 제약을 만족하는 AST 후보를 생성하지 못했습니다.' };
  }

  if (!examples) {
    const top = beam.candidates[0];
    return {
      mode: 'neural_beam',
      prompt,
      selected: top,
      alternatives: beam.candidates.slice(1, 3),
      trace: SYNTH_MOD.autoAudit(top.parsed),
      candidatesCount: beam.candidates.length
    };
  }

  // 3. Neuro-Symbolic Beam Reranking against user examples (Pass@K)
  const verifiedBeams = [];
  let top1Verification = null;
  for (let i = 0; i < beam.candidates.length; i++) {
    const cand = beam.candidates[i];
    const v = SYNTH_MOD.verifyAST(cand.parsed, examples);
    if (i === 0) top1Verification = v;
    if (!v.error && v.passed) {
      verifiedBeams.push({ rank:i + 1, cand, verification:v });
    }
  }

  if (verifiedBeams.length > 0) {
    const winner = verifiedBeams[0];
    let disambiguation = null;
    if (verifiedBeams.length >= 2 && verifiedBeams[0].cand.parsed.sig.name === verifiedBeams[1].cand.parsed.sig.name) {
      disambiguation = SYNTH_MOD.findDistinguishingInput(verifiedBeams[0].cand.parsed, verifiedBeams[1].cand.parsed);
    }
    if (opts.storage && examples.length >= 2) {
      SYNTH_MOD.saveSkill(opts.storage, prompt, winner.cand.tokens, examples.length);
    }
    return {
      mode: winner.rank === 1 ? 'beam_top1_verified' : 'beam_rerank_verified',
      beamRank: winner.rank,
      prompt,
      selected: winner.cand,
      verification: winner.verification,
      top1Verification,
      disambiguation,
      candidatesCount: beam.candidates.length
    };
  }

  // 4. Neural-Prior-Guided CEGIS Observational-Equivalence Synthesis Repair
  const synth = SYNTH_MOD.synthesizeFromExamples(examples, {
    maxSize: 5,
    maxEvals: 5500,
    tokenPrior: beam.tokenPrior
  });

  if (!synth.error && synth.matches.length > 0) {
    const repaired = synth.matches[0];
    const v = SYNTH_MOD.verifyAST(repaired.tokens, examples);
    if (opts.storage && examples.length >= 2) {
      SYNTH_MOD.saveSkill(opts.storage, prompt, repaired.tokens, examples.length);
    }
    return {
      mode: 'cegis_synthesized',
      prompt,
      selected: repaired,
      beamTop1: beam.candidates[0],
      top1Verification,
      verification: v,
      synthEvaluated: synth.evaluated,
      synthMatches: synth.matches.length,
      disambiguation: synth.disambiguation,
      candidatesCount: beam.candidates.length
    };
  }

  return {
    mode: 'unverified_fallback',
    prompt,
    selected: beam.candidates[0],
    verification: top1Verification,
    synthEvaluated: synth.evaluated || 0,
    candidatesCount: beam.candidates.length
  };
}

async function requestMessage(raw, options){
  try {
    const r = await solve(raw, options);
    if (r.error) return '❌ ' + r.error;
    const lines = [`🧬 자비스 오메가 신경망-기호 코딩 엔진 v2`];
    lines.push(`· 요청: ${r.prompt}`);

    if (r.mode === 'memory' || r.mode === 'memory_verified') {
      lines.push(`· 경로: 로컬 검증 기억 저장소 적중 (${r.selected.examplesCount}개 예제로 검증된 스킬)`);
    } else if (r.mode === 'neural_beam') {
      lines.push(`· 경로: 문법 제약 Beam Search (상위 ${r.candidatesCount}후보 중 1순위, 신뢰 점수 ${r.selected.score})`);
    } else if (r.mode === 'beam_top1_verified') {
      lines.push(`· 경로: 트랜스포머 1순위 후보가 모든 예제(${r.verification.pass}/${r.verification.total}) 즉시 통과`);
    } else if (r.mode === 'beam_rerank_verified') {
      lines.push(`· 경로: 신경망 1순위 실패 → Beam ${r.beamRank}순위 후보가 예제(${r.verification.pass}/${r.verification.total}) 통과하여 자동 승격`);
    } else if (r.mode === 'cegis_synthesized') {
      lines.push(`· 경로: 신경망 Beam ${r.candidatesCount}개 불일치 → 신경망 확률 유도 CEGIS 합성기(${r.synthEvaluated.toLocaleString()}개 AST 탐색)가 예제(${r.verification.pass}/${r.verification.total}) 통과 프로그램 자동 합성`);
    } else {
      const vText = r.verification && !r.verification.error ? `${r.verification.pass}/${r.verification.total}` : '보류';
      lines.push(`· 경로: 예제 일치 후보 미발견 (1순위 일치율 ${vText}, CEGIS ${r.synthEvaluated.toLocaleString()}개 탐색 실패)`);
    }

    lines.push(`· 구조 AST: ${r.selected.ast}`);

    if (r.verification && !r.verification.error) {
      lines.push('· 예제 검증: ' + r.verification.results.map((x, i) => `${x.ok ? '✅' : '❌'}#${i + 1}(${JSON.stringify(x.got)})`).join(' '));
    } else if (r.trace && r.trace.length) {
      lines.push('· 자동 경계값 추적: ' + r.trace.slice(0, 3).map(t => `${JSON.stringify(t.args)}→${JSON.stringify(t.output)}`).join(', '));
    }

    if (r.disambiguation) {
      lines.push(`· ⚠️ 반례 퍼징 알림: 입력 ${JSON.stringify(r.disambiguation.args)}에서 다른 통과 후보와 결과가 갈립니다 (${JSON.stringify(r.disambiguation.outA)} vs ${JSON.stringify(r.disambiguation.outB)}). 구별 예제를 추가하면 더 정확해집니다.`);
    }

    lines.push('');
    lines.push(r.selected.js);
    lines.push('');
    lines.push('※ 100% 자체 학습 다층 트랜스포머 v2 + 안전한 제한 AST 검증기 결과입니다. 임의 JS를 자동 실행하지 않으며, 유한한 예제 통과가 모든 미지의 입력에 대한 수학적 증명을 뜻하지는 않습니다.');
    return lines.join('\n');
  } catch (e) {
    return '❌ ' + (e && e.message || '오메가 코딩 모델 처리 중 오류가 발생했습니다.');
  }
}

async function report(fetcher){
  try {
    const m = (await load(fetcher)).meta;
    const sp = m.selfplay || {};
    const ob = m.omega_benchmark || {};
    const v1b = m.v1_benchmark || {};
    return [
      '🧬 자비스 오메가 코딩 초지능 연구 보고 (v2 · Neuro-Symbolic + Self-Play)',
      `· 아키텍처: ${m.layers}층 Pre-LN 인과 트랜스포머 (차원 ${m.dimension}, 헤드 ${m.heads}, GELU FF ${m.ff}), 가중치 ${m.parameters.toLocaleString()}개`,
      `· 표현 방식: 문자 단위가 아닌 ${m.vocab_tokens}종 타입 안전 전위 AST 토큰 + 문법 제약 Beam Search (문법·타입 오류 0%)`,
      `· 1단계 기초 지도학습: ${m.supervised_tasks}종 코딩 과업 (${m.supervised_prompts.toLocaleString()}개 한국어 요청)`,
      `· 2단계 자기개선(Self-Play Expert Iteration): 정답 코드 없이 입출력 검증기만으로 미학습 조합 과업 ${sp.challenges || 0}종 탐색 → ${sp.rounds || 0}라운드에 걸쳐 ${sp.discovered_tasks || 0}/${sp.challenges || 0}종 자율 발견 및 재학습`,
      `· 동결 오메가 벤치마크 (${ob.total || 0}문제, 의미론적 입출력 검증 기준):`,
      `  - 학습 유형 새 표현: Pass@1 ${ob.tier1_pass1}/${ob.tier1_total} · Beam@8 ${ob.tier1_pass8}/${ob.tier1_total} · +CEGIS ${ob.tier1_cegis}/${ob.tier1_total}`,
      `  - Self-Play 자율 발견 유형(새 표현): 학습 전 ${ob.tier2_pre_sp_pass1}/${ob.tier2_total} → 자기개선 후 Pass@1 ${ob.tier2_pass1}/${ob.tier2_total} · Beam@8 ${ob.tier2_pass8}/${ob.tier2_total} · +CEGIS ${ob.tier2_cegis}/${ob.tier2_total}`,
      `  - 완전 미학습 신유형 조합(엄격 분리): Pass@1 ${ob.tier3_pass1}/${ob.tier3_total} → Beam@8 ${ob.tier3_pass8}/${ob.tier3_total} → +CEGIS 통합 ${ob.tier3_cegis}/${ob.tier3_total}`,
      `· 기존 50문제 벤치마크(v1 비교, 입출력 기능 일치): 구 MLP 15/50 → v1 트랜스포머 30/50 → 오메가 v2 Pass@1 ${v1b.pass1 || 0}/50, +CEGIS ${v1b.cegis || 0}/50 (단, v2는 확장된 52종 기초 커리큘럼을 포함하므로 아키텍처 단독 비교가 아님)`,
      '· 명령: “자비스 코딩 오메가 도움말”, “자비스 코딩 오메가 짝수만 제곱해서 합계를 구해줘 | [{"args":[[1,2,3,4]],"output":20}]”',
      '※ 외부 AI·클라우드 API 무의존 100% 자체 가중치·엔진입니다. 표현 가능한 연산은 정의된 142종 타입 안전 AST 어휘 안으로 제한되며, 임의 시스템 프로그래밍 전체를 해결하는 범용 AGI는 아닙니다.'
    ].join('\n');
  } catch (_) {
    return '❌ 오메가 트랜스포머 가중치 파일을 불러오지 못했습니다. 첫 실행 시 파일 로드가 필요하며 이후 오프라인 캐시에서 동작합니다.';
  }
}

function selfTestMessage(){
  const checks = [
    ['짝수 제곱 합 파이프라인', ['SIG_ARR_TO_INT','ARR_SUM','ARR_MAP','FN_SQ','ARR_FILTER','PRED_EVEN','ARG0'], [[-3, 2, 4, 1]], 20],
    ['최대 연속 부분배열 합(Kadane)', ['SIG_ARR_TO_INT','ARR_MAX_SUBARRAY','ARG0'], [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], 6],
    ['공백·대소문자 무시 회문 판별', ['SIG_STR_TO_BOOL','STR_IS_PALINDROME','STR_LOWER','STR_REMOVE_SPACE','ARG0'], ['Race Car'], true],
    ['최소공배수 계산', ['SIG_INT2_TO_INT','LCM','ARG0','ARG1'], [12, 18], 36],
    ['CEGIS 3단계 예제 합성', null, null, null]
  ];
  let ok = 0;
  const lines = [];
  for (const [label, toks, args, expected] of checks) {
    if (toks) {
      const got = AST_MOD.run(toks, args);
      const pass = AST_MOD.deepEqual(got, expected);
      if (pass) ok++;
      lines.push(`${pass ? '✅' : '❌'} ${label}: ${JSON.stringify(got)}`);
    } else {
      const s = SYNTH_MOD.synthesizeFromExamples([
        { args:[[1, 2, 3, 4]], output:20 },
        { args:[[-2, 3]], output:4 },
        { args:[[1, 3]], output:0 }
      ], { maxSize:5, maxEvals:5500 });
      const pass = s.matches.length > 0 && AST_MOD.run(s.matches[0].tokens, [[2, 5, 6]]) === 40;
      if (pass) ok++;
      lines.push(`${pass ? '✅' : '❌'} ${label}: ${s.matches[0] ? s.matches[0].ast : '실패'}`);
    }
  }
  return `🧪 자비스 오메가 신경망-기호 코딩 자체 점검 ${ok}/${checks.length}\n` + lines.join('\n') +
    '\n※ 제한된 안전 AST 인터프리터와 CEGIS 합성기의 오프라인 즉시 검증입니다.';
}

function help(){
  return [
    '🧬 자비스 오메가 코딩 엔진 v2 (Neuro-Symbolic + Self-Play)',
    '· 자연어+검증 생성: 자비스 코딩 오메가 배열에서 짝수만 골라 제곱한 합을 구해줘 | [{"args":[[1,2,3,4]],"output":20},{"args":[[1,3]],"output":0}]',
    '· 자연어 단독 생성: 자비스 코딩 오메가 문자열이 공백 무시 회문인지 확인해줘',
    '· 순수 입출력 합성: 자비스 코딩 오메가 합성 [{"args":["  Hello World  "],"output":"world-hello"},{"args":["A B"],"output":"b-a"}]',
    '· 연구·성능 보고서: 자비스 코딩 오메가 보고',
    '· 엔진 자체 점검: 자비스 코딩 오메가 시험',
    '· 특징: 3층 AST 토큰 트랜스포머(Beam Search 8후보) + 안전한 제한 AST 실행 검증 + CEGIS 하향-상향 자동 수리 + 모호성 반례 퍼징 + 로컬 검증 스킬 기억',
    '※ 외부 API 없이 100% 자체 가중치와 안전 AST 인터프리터로만 동작합니다.'
  ].join('\n');
}

const api = {
  SHAPES,
  D, H, HD, F, L, Q, CTX, VOCAB_OUT, EMBED_N, EOS, BOS,
  validate,
  prepare,
  load,
  features,
  beamSearch,
  generate,
  solve,
  requestMessage,
  report,
  selfTestMessage,
  help
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.JVSCodingTransformerV2 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
