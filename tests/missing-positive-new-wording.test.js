'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),cp=require('node:child_process');
const free=require('../coding-freeform'),mutant=require('../coding-mutant');
let s=0xdd93cc11;const random=n=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return (s>>>8)%n;};
const examples=[[],[1,2,3],[-1,0,2,1,2],[100,-4]];for(let i=0;i<250;i++)examples.push(Array.from({length:random(17)},()=>random(25)-8));
function oracle(a){let k=1;while(a.includes(k))k++;return k;}
(async()=>{
 const prompt='정수 배열에 존재하지 않는 가장 작은 양의 정수를 자바스크립트 solution 함수로 반환해줘';
 const d=await mutant.solveMutant(prompt,{});assert.equal(d.kind,'omega_array_algorithm');assert(!d.reply.includes('O(1)'));const ctx=vm.createContext({});vm.runInContext(d.jsCode,ctx,{timeout:1000});
 for(const a of examples){ctx.args=[a.slice()];const got=vm.runInContext('solution(...args)',ctx,{timeout:100});assert.equal(got,oracle(a));assert.deepEqual(ctx.args[0],a);}
 const py=cp.spawnSync('python3',['-c',d.pyCode+'\nimport json,sys\nprint(json.dumps([solution(a) for a in json.load(sys.stdin)]))'],{encoding:'utf8',input:JSON.stringify(examples),timeout:5000});assert.equal(py.status,0,py.stderr);assert.deepEqual(JSON.parse(py.stdout),examples.map(oracle));
 for(const text of ['정수 배열에 존재하지 않는 두 번째로 작은 양의 정수', '정수 배열에서 존재하지 않는 가장 작은 양의 정수 개수'])assert.notEqual((await free.solveFreeform(text,{})).kind,'omega_array_algorithm',text);
 const bad=await free.solveFreeform(prompt+' | '+JSON.stringify([{args:[[1,2]],output:4}]),{});assert.equal(bad.kind,'omega_example_conflict');
 console.log('PASS unseen seed: 254 missing-positive inputs each JS/Python, mutation and negative controls');
})().catch(e=>{console.error(e);process.exitCode=1});
