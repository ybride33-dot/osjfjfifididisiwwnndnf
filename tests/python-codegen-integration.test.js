'use strict';
// Historical six cases are targeted regression controls, not a blind benchmark.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const solver=require('../coding-mutant'),{check}=require('../milestone/run'),suite=require('../milestone/benchmark-50.json');
const root=path.resolve(__dirname,'..'),fetcher=async n=>{const p=path.resolve(root,n);if(!p.startsWith(root+path.sep))throw Error('outside workspace');return {ok:fs.existsSync(p),json:async()=>JSON.parse(fs.readFileSync(p,'utf8'))};};
const ids=['fib','digit_sum','array_product','second_max','prefix_sum','anagram'];
(async()=>{const p=cp.spawnSync('unshare',['--user','--map-root-user','--net','--fork','true'],{encoding:'utf8',timeout:3000});const canIsolate=p.status===0;
 for(const id of ids){const c=suite.cases.find(x=>x.id===id),draft=await solver.solveMutant(c.prompt+' 파이썬으로 solution 함수를 작성해줘',{fetcher});assert.equal(draft.kind,'omega_neural_symbolic',id);assert.equal(draft.language,'python',id);assert.equal(typeof draft.pyCode,'string',id);assert.equal(draft.code,draft.pyCode,id);assert.doesNotThrow(()=>structuredClone(draft));if(canIsolate){const r=check('py',draft.pyCode,c.tests);assert(r.pass,id+': '+JSON.stringify(r));}}
 console.log('PASS six solver Python emission controls'+(canIsolate?' and isolated execution':' (execution SKIPPED; namespaces unavailable)'));
})().catch(e=>{console.error(e);process.exitCode=1});
