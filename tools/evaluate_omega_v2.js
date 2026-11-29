#!/usr/bin/env node
/* Evaluates J.A.R.V.I.S Omega Coding Transformer v2 on:
 *   1) Frozen 72-case Omega Benchmark v1 (Tier 1 seen-family, Tier 2 self-play-discovered, Tier 3 strictly novel compositions)
 *      across Pass@1 (zero-example), Beam@8 (example rerank), and Omega Full (Beam@8 + Neural-Guided CEGIS),
 *      scored strictly by 100% agreement on all 6 hidden/visible oracle_tests!
 *   2) Frozen 50-case v1 Benchmark (coding-benchmark-v1.json) for historical comparison.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const AST = require('../neuro-symbolic-ast');
const SYNTH = require('../coding-synthesizer');
const V2 = require('../coding-transformer-v2');

const root = path.resolve(__dirname, '..');
const r = f => path.join(root, f);

const weightsData = JSON.parse(fs.readFileSync(r('coding-transformer-v2-weights.json'), 'utf8'));
const model = V2.prepare(weightsData);

let preSpModel = null;
if (fs.existsSync('/tmp/omega-pre-sp-weights.json')) {
  preSpModel = V2.prepare(JSON.parse(fs.readFileSync('/tmp/omega-pre-sp-weights.json', 'utf8')));
}

const omegaBench = JSON.parse(fs.readFileSync(r('training/omega-benchmark-v1.json'), 'utf8'));
const hardBench = JSON.parse(fs.readFileSync(r('training/omega-benchmark-v2-hard.json'), 'utf8'));
const loopsBench = JSON.parse(fs.readFileSync(r('training/omega-benchmark-v4-loops.json'), 'utf8'));
const v1Bench = JSON.parse(fs.readFileSync(r('training/coding-benchmark-v1.json'), 'utf8'));
const spLogV4 = fs.existsSync(r('training/omega-v4-selfplay-log.json'))
  ? JSON.parse(fs.readFileSync(r('training/omega-v4-selfplay-log.json'), 'utf8'))
  : null;
const defaultConcepts = (spLogV4 && Array.isArray(spLogV4.discovered_concepts)) ? spLogV4.discovered_concepts : [];

function passesOracle(tokens, oracleTests){
  if (!tokens) return false;
  const v = SYNTH.verifyAST(tokens, oracleTests);
  return !v.error && v.passed;
}

(async () => {
  const fetcher = async () => ({ ok:true, json:async () => weightsData });
  const tiers = {
    tier1_seen: { total:0, pre_sp_pass1:0, pass1:0, pass8:0, cegis:0 },
    tier2_selfplay: { total:0, pre_sp_pass1:0, pass1:0, pass8:0, cegis:0 },
    tier3_novel: { total:0, pre_sp_pass1:0, pass1:0, pass8:0, cegis:0 }
  };
  const details = [];

  for (const c of omegaBench.cases) {
    const bucket = tiers[c.tier];
    bucket.total++;

    let preOk = false;
    if (preSpModel) {
      const preTop = V2.generate(preSpModel, c.prompt);
      preOk = Boolean(preTop && passesOracle(preTop.tokens, c.oracle_tests));
    }
    if (preOk) bucket.pre_sp_pass1++;

    // Pass@1 (zero examples)
    const beam = V2.beamSearch(model, c.prompt, 8);
    const top1 = beam.candidates[0] || null;
    const ok1 = Boolean(top1 && passesOracle(top1.tokens, c.oracle_tests));
    if (ok1) bucket.pass1++;

    // Beam@8 (rerank top-8 beams using the 3 user examples, then check against all 6 oracle_tests)
    let picked8 = null;
    for (const cand of beam.candidates) {
      const v3 = SYNTH.verifyAST(cand.parsed, c.examples);
      if (!v3.error && v3.passed) {
        picked8 = cand;
        break;
      }
    }
    const ok8 = Boolean(picked8 && passesOracle(picked8.tokens, c.oracle_tests));
    if (ok8) bucket.pass8++;

    // Omega Full (Beam@8 + Neural-Prior-Guided CEGIS + Joint Reranker using the user examples, then check all oracle_tests)
    const fullRaw = `${c.prompt} | ${JSON.stringify(c.examples)}`;
    const solved = await V2.solve(fullRaw, { fetcher, beamWidth:8, concepts:defaultConcepts });
    const okCegis = Boolean(!solved.error && solved.selected && passesOracle(solved.selected.tokens, c.oracle_tests));
    if (okCegis) bucket.cegis++;

    details.push({
      id: c.id,
      tier: c.tier,
      prompt: c.prompt,
      pre_sp_pass1: preOk,
      pass1: ok1,
      pass8: ok8,
      cegis: okCegis,
      solve_mode: solved.mode,
      selected_tokens: solved.selected ? solved.selected.tokens : null,
      reference_tokens: c.reference_tokens
    });
  }

  // Evaluate on frozen 40-case Stage-3/4 Hard Benchmark (omega-benchmark-v2-hard.json)
  const hardTiers = {
    tier4a_algos: { total:0, pass1:0, pass8:0, cegis:0 },
    tier4b_novel: { total:0, pass1:0, pass8:0, cegis:0 }
  };
  const hardDetails = [];
  for (const c of hardBench.cases) {
    const hb = hardTiers[c.tier];
    hb.total++;
    const beam = V2.beamSearch(model, c.prompt, 8);
    const top1 = beam.candidates[0] || null;
    const ok1 = Boolean(top1 && passesOracle(top1.tokens, c.oracle_tests));
    if (ok1) hb.pass1++;

    let picked8 = null;
    for (const cand of beam.candidates) {
      const v3 = SYNTH.verifyAST(cand.parsed, c.examples);
      if (!v3.error && v3.passed) { picked8 = cand; break; }
    }
    const ok8 = Boolean(picked8 && passesOracle(picked8.tokens, c.oracle_tests));
    if (ok8) hb.pass8++;

    const solved = await V2.solve(`${c.prompt} | ${JSON.stringify(c.examples)}`, { fetcher, beamWidth:8, concepts:defaultConcepts });
    const okC = Boolean(!solved.error && solved.selected && passesOracle(solved.selected.tokens, c.oracle_tests));
    if (okC) hb.cegis++;
    hardDetails.push({
      id: c.id,
      tier: c.tier,
      prompt: c.prompt,
      pass1: ok1,
      pass8: ok8,
      cegis: okC,
      solve_mode: solved.mode,
      selected_tokens: solved.selected ? solved.selected.tokens : null
    });
  }

  // Evaluate on frozen 30-case Stage-4 Scoped Loop / LET / Boundary Benchmark (omega-benchmark-v4-loops.json)
  const loopTiers = {
    tier5a_seen_loops: { total:0, pass1:0, pass8:0, cegis:0 },
    tier5b_novel_loops: { total:0, pass1:0, pass8:0, cegis:0 }
  };
  const loopDetails = [];
  for (const c of loopsBench.cases) {
    const lb = loopTiers[c.tier];
    lb.total++;
    const beam = V2.beamSearch(model, c.prompt, 8);
    const top1 = beam.candidates[0] || null;
    const ok1 = Boolean(top1 && passesOracle(top1.tokens, c.oracle_tests));
    if (ok1) lb.pass1++;

    let picked8 = null;
    for (const cand of beam.candidates) {
      const v3 = SYNTH.verifyAST(cand.parsed, c.examples);
      if (!v3.error && v3.passed) { picked8 = cand; break; }
    }
    const ok8 = Boolean(picked8 && passesOracle(picked8.tokens, c.oracle_tests));
    if (ok8) lb.pass8++;

    const solved = await V2.solve(`${c.prompt} | ${JSON.stringify(c.examples)}`, { fetcher, beamWidth:8, concepts:defaultConcepts });
    const okC = Boolean(!solved.error && solved.selected && passesOracle(solved.selected.tokens, c.oracle_tests));
    if (okC) lb.cegis++;
    loopDetails.push({
      id: c.id,
      tier: c.tier,
      prompt: c.prompt,
      pass1: ok1,
      pass8: ok8,
      cegis: okC,
      solve_mode: solved.mode,
      selected_tokens: solved.selected ? solved.selected.tokens : null,
      reference_tokens: c.reference_tokens
    });
  }

  // Evaluate on frozen 50-case v1 benchmark
  let v1Pass1 = 0, v1Cegis = 0;
  const v1Details = [];
  for (const c of v1Bench.cases) {
    const top1 = V2.beamSearch(model, c.prompt, 8).candidates[0] || null;
    const ok1 = Boolean(top1 && passesOracle(top1.tokens, c.examples));
    if (ok1) v1Pass1++;

    const solved = await V2.solve(`${c.prompt} | ${JSON.stringify(c.examples)}`, { fetcher, beamWidth:8, concepts:defaultConcepts });
    const okC = Boolean(!solved.error && solved.selected && passesOracle(solved.selected.tokens, c.examples));
    if (okC) v1Cegis++;

    v1Details.push({
      id: c.id,
      group: c.group,
      prompt: c.prompt,
      pass1: ok1,
      cegis: okC,
      mode: solved.mode,
      tokens: solved.selected ? solved.selected.tokens : null
    });
  }

  const omegaSummary = {
    total: omegaBench.cases.length,
    tier1_total: tiers.tier1_seen.total,
    tier1_pass1: tiers.tier1_seen.pass1,
    tier1_pass8: tiers.tier1_seen.pass8,
    tier1_cegis: tiers.tier1_seen.cegis,
    tier2_total: tiers.tier2_selfplay.total,
    tier2_pre_sp_pass1: preSpModel
      ? tiers.tier2_selfplay.pre_sp_pass1
      : (weightsData.metadata.selfplay?.pre_sp_tier2_pass1 ?? weightsData.metadata.omega_benchmark?.tier2_pre_sp_pass1 ?? 0),
    tier2_pass1: tiers.tier2_selfplay.pass1,
    tier2_pass8: tiers.tier2_selfplay.pass8,
    tier2_cegis: tiers.tier2_selfplay.cegis,
    tier3_total: tiers.tier3_novel.total,
    tier3_pass1: tiers.tier3_novel.pass1,
    tier3_pass8: tiers.tier3_novel.pass8,
    tier3_cegis: tiers.tier3_novel.cegis
  };

  const hardSummary = {
    total: hardBench.cases.length,
    tier4a_total: hardTiers.tier4a_algos.total,
    tier4a_pass1: hardTiers.tier4a_algos.pass1,
    tier4a_pass8: hardTiers.tier4a_algos.pass8,
    tier4a_cegis: hardTiers.tier4a_algos.cegis,
    tier4b_total: hardTiers.tier4b_novel.total,
    tier4b_pass1: hardTiers.tier4b_novel.pass1,
    tier4b_pass8: hardTiers.tier4b_novel.pass8,
    tier4b_cegis: hardTiers.tier4b_novel.cegis
  };

  const loopsSummary = {
    total: loopsBench.cases.length,
    tier5a_total: loopTiers.tier5a_seen_loops.total,
    tier5a_pass1: loopTiers.tier5a_seen_loops.pass1,
    tier5a_pass8: loopTiers.tier5a_seen_loops.pass8,
    tier5a_cegis: loopTiers.tier5a_seen_loops.cegis,
    tier5b_total: loopTiers.tier5b_novel_loops.total,
    tier5b_pass1: loopTiers.tier5b_novel_loops.pass1,
    tier5b_pass8: loopTiers.tier5b_novel_loops.pass8,
    tier5b_cegis: loopTiers.tier5b_novel_loops.cegis
  };

  const v1Summary = {
    total: v1Bench.cases.length,
    pass1: v1Pass1,
    cegis: v1Cegis
  };

  weightsData.metadata.omega_benchmark = omegaSummary;
  weightsData.metadata.hard_benchmark = hardSummary;
  weightsData.metadata.loops_benchmark = loopsSummary;
  weightsData.metadata.v1_benchmark = v1Summary;
  fs.writeFileSync(r('coding-transformer-v2-weights.json'), JSON.stringify(weightsData));

  const evalReport = {
    schema: 4,
    note: 'Omega v4 evaluation across 192 frozen test cases: 72-case Omega v1 + 40-case Stage-3/4 Hard + 30-case Stage-4 Scoped Loop/LET + 50-case v1 benchmark.',
    omega_summary: omegaSummary,
    hard_summary: hardSummary,
    loops_summary: loopsSummary,
    v1_summary: v1Summary,
    tiers,
    hard_tiers: hardTiers,
    loop_tiers: loopTiers,
    omega_details: details,
    hard_details: hardDetails,
    loop_details: loopDetails,
    v1_details: v1Details
  };
  fs.writeFileSync(r('training/omega-evaluation.json'), JSON.stringify(evalReport, null, 2) + '\n');
  console.log('OMEGA V1 (72-CASE) SUMMARY:', JSON.stringify(omegaSummary, null, 2));
  console.log('OMEGA HARD (40-CASE) SUMMARY:', JSON.stringify(hardSummary, null, 2));
  console.log('OMEGA LOOPS/LET (30-CASE) SUMMARY:', JSON.stringify(loopsSummary, null, 2));
  console.log('V1 (50-CASE) SUMMARY:', JSON.stringify(v1Summary, null, 2));
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
