'use strict';
// Different seed/phrasing from development benchmark; expected values use repeated single-step moves.
const assert=require('node:assert/strict'),vm=require('node:vm'),cp=require('node:child_process');
const free=require('../coding-freeform'),mutant=require('../coding-mutant');
let state=0x563cbe7d;function rand(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return (state>>>8)%n;}
const inputs=[[[],0],[[3],-999],[[1,2,3],0],[[1,2,3],3],[[1,2,3],-1],[[1,2,3],22],[[2,2,-1],-5]];
for(let i=0;i<350;i++)inputs.push([Array.from({length:rand(16)},()=>rand(13)-6),rand(201)-100]);
function reference(a,k,right){const out=a.slice();if(!out.length)return out;let steps=((right?k:-k)%out.length+out.length)%out.length;while(steps-->0)out.unshift(out.pop());return out;}
(async()=>{for(const [right,prompt] of [[true,'자바스크립트로 배열을 오른쪽으로 k칸 회전해서 새 배열로 반환해줘'],[false,'파이썬으로 배열을 왼쪽으로 k칸 회전해서 새 배열로 반환해줘']]){
 const d=await free.solveFreeform(prompt,{});assert.equal(d.kind,'omega_array_algorithm');const routed=await mutant.solveMutant(prompt,{});assert.equal(routed.kind,'omega_array_algorithm');assert(!routed.reply.includes('O(1)'));assert.doesNotThrow(()=>structuredClone(routed));
 const ctx=vm.createContext({});vm.runInContext(d.jsCode,ctx,{timeout:500});for(const args of inputs){const before=JSON.stringify(args);ctx.args=structuredClone(args);const actual=vm.runInContext('solution(...args)',ctx,{timeout:100});assert.equal(JSON.stringify(actual),JSON.stringify(reference(...args,right)),before);assert.equal(JSON.stringify(ctx.args),before);}
 const py=cp.spawnSync('python3',['-c',d.pyCode+'\nimport json,sys\nprint(json.dumps([solution(*a) for a in json.load(sys.stdin)]))'],{input:JSON.stringify(inputs),encoding:'utf8',timeout:5000});assert.equal(py.status,0,py.stderr);assert.deepEqual(JSON.parse(py.stdout),inputs.map(args=>reference(...args,right)));
 }
 const prompt='배열을 오른쪽으로 k칸 회전해서 새 배열을 반환해줘';const good=await free.solveFreeform(prompt+' | '+JSON.stringify([{args:[[1,2,3],1],output:[3,1,2]},{args:[[],4],output:[]}]),{});assert.equal(good.kind,'omega_array_algorithm');const bad=await mutant.solveMutant(prompt+' | '+JSON.stringify([{args:[[1,2,3],1],output:[2,3,1]}]),{});assert.equal(bad.kind,'omega_example_conflict');
 for(const t of ['배열을 k칸 회전해줘','배열을 오른쪽과 왼쪽으로 k칸 회전해줘','배열을 오른쪽으로 k칸 제자리 회전해줘','오른쪽으로 k 회전한 정렬된 배열 검색','행렬 배열을 오른쪽으로 k번 회전해줘'])assert.equal((await free.solveFreeform(t,{})).kind,'omega_example_conflict',t);
 console.log(`PASS rotations: ${inputs.length} held-out inputs each in JS and Python, per direction; ambiguity and examples`);
})().catch(e=>{console.error(e);process.exitCode=1});
