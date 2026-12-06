'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm');
const free=require('../coding-freeform'),mutant=require('../coding-mutant'),ast=require('../neuro-symbolic-ast');
const tokens=['SIG_INT2_TO_INT','SUB','ARG0','ARG1'],examples=[{args:[7,2],output:9},{args:[-3,5],output:2}];
const bad={ok:true,kind:'omega_neural_symbolic',omegaTokens:tokens,jsCode:ast.compileToJS(tokens),code:ast.compileToJS(tokens),language:'javascript',reply:'원래 코드\n잘못된 초안',cleanPrompt:'합계'};
(async()=>{
 const before=JSON.stringify(bad),r=mutant.repairCandidateWithExamples(bad,examples);assert.equal(r.status,'repaired');assert.equal(JSON.stringify(bad),before);assert.equal(ast.run(r.draft.omegaTokens,[20,-9]),11);
 assert.equal(mutant.repairCandidateWithExamples(bad,[{args:[3,1],output:2},{args:[4,1],output:3}]).status,'already_valid');
 assert.equal(mutant.repairCandidateWithExamples(bad,[{args:[3,1],output:5},{args:[3,1],output:6}]).status,'failed');assert.equal(mutant.repairCandidateWithExamples({ok:true,kind:'unknown'},examples).status,'unsupported');
 const orig=free.solveFreeform;free.solveFreeform=async()=>({...bad});try{
  const prompt='자바스크립트 두 수 합계를 구해줘 | '+JSON.stringify(examples);const out=await mutant.solveMutant(prompt,{});assert.equal(out.ok,true);assert.equal(ast.run(out.omegaTokens,[12,8]),20);assert.match(out.reply,/생성된 코드는 별도 실행하지 않았으며/);assert.doesNotThrow(()=>structuredClone(out));
  const off=await mutant.solveMutant(prompt,{exampleRepair:false});assert.equal(ast.run(off.omegaTokens,[12,8]),4);
  const conflict=await mutant.solveMutant('자바스크립트 함수 | '+JSON.stringify([{args:[3,1],output:5},{args:[3,1],output:6}]),{});assert.equal(conflict.ok,false);assert.equal(conflict.kind,'omega_example_conflict');
  const py=await mutant.solveMutant('파이썬 함수 | '+JSON.stringify(examples),{});assert.equal(ast.run(py.omegaTokens,[12,8]),4);
 }finally{free.solveFreeform=orig;}
 // Execute actual worker importScripts and message routing in a VM with browser-style globals.
 const fs=require('node:fs');let response=null;const worker=vm.createContext({console,setTimeout,clearTimeout,fetch:async()=>({ok:false}),postMessage:r=>{response=r}});worker.self=worker;worker.importScripts=(...files)=>{for(const name of files)vm.runInContext(fs.readFileSync(name,'utf8'),worker,{filename:name,timeout:3000});};vm.runInContext(fs.readFileSync('coding-worker.js','utf8'),worker,{filename:'coding-worker.js',timeout:5000});
 const workerDraft=JSON.parse(JSON.stringify(bad));worker.JVSFreeCoding.solveFreeform=async()=>workerDraft;
 await worker.onmessage({data:{id:42,action:'solve_mutant',text:'자바스크립트 합계 | '+JSON.stringify(examples),snapshot:{}}});assert(response.ok,JSON.stringify(response));assert.equal(response.result.kind,'omega_neural_symbolic');assert.equal(ast.run(response.result.omegaTokens,[11,4]),15);assert.match(response.result.reply,/생성된 코드는 별도 실행하지 않았으며/);
 console.log('PASS bounded AST repair helper, solver opt-out, contradictory examples, Python exclusion and actual worker routing with VM globals');
})().catch(e=>{console.error(e);process.exitCode=1});
