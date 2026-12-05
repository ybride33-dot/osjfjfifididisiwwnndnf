'use strict';
// Controlled benchmark: fixed, deliberately damaged drafts and independent held-out inputs.
// It measures this small family, not general programming ability. User code is never run in app.
const assert=require('node:assert/strict'), vm=require('node:vm');
const f=require('../coding-freeform'), mutant=require('../coding-mutant');
function program(op){const spec=f.POLY_OPS[op];return {root:{kind:'op',op,outType:spec.outType,children:[{kind:'arg',index:0,outType:spec.inTypes[0],cost:1}],cost:2},paramNames:['words']};}
const cases=[
 {name:'deduplicate',prompt:'중복 제거',bad:'SA_REVERSE',train:[['b','a','b'],['c','c','a','b']],oracle:a=>a.filter((x,i)=>a.indexOf(x)===i)},
 {name:'reverse',prompt:'역순',bad:'SA_SORT_ASC',train:[['b','a','c'],['c','a','b','a']],oracle:a=>Array.from(a).reverse()},
 {name:'uppercase',prompt:'대문자',bad:'SA_LOWER',train:[['a','B','cat'],['dog','X']],oracle:a=>a.map(x=>x.toUpperCase())},
 {name:'sort',prompt:'사전순 정렬',bad:'SA_REVERSE',train:[['b','a','c'],['d','c','a','b']],oracle:a=>Array.from(a).sort()}
];
let state=0x7146a2;function rand(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return (state>>>8)%n;}
const hidden=Array.from({length:100},()=>Array.from({length:rand(9)},()=>['a','b','c','D','z'][rand(5)]));
function score(program,c){let n=0;for(const a of hidden){const r=f.executePolyProgram(program,[a]);if(r.ok&&f.polyEqual(r.value,c.oracle(a)))n++;}return n;}
let baseline=0,after=0,prior=0,completed=0;
for(const c of cases){
 const examples=c.train.map(a=>({args:[a],output:c.oracle(a)}));const base=program(c.bad);const result=f.repairPolyWithExamples(base,examples,c.prompt);
 const old=f.synthesizePolyFromExamples(examples,c.prompt);baseline+=score(base,c);if(old)prior+=score(old.program,c);
 if(!result.ok){console.log(c.name, 'repair failed:',result.reason);continue;}
 completed++;after+=score(result.program,c);assert(result.attempts<=3);assert.equal(result.checked,examples.length);
 // Check the emitted JavaScript independently against held-out oracle; interpreter-only matches are insufficient.
 const ctx=vm.createContext({});vm.runInContext(f.compilePolyProgramJS(result.program),ctx,{timeout:500});
 for(const a of hidden){ctx.input=a;const got=vm.runInContext('solution(input)',ctx,{timeout:500});assert.equal(JSON.stringify(got),JSON.stringify(c.oracle(a)),c.name);}
}
const failed=f.repairPolyWithExamples(program('SA_REVERSE'),[{args:[['x']],output:8},{args:[['x']],output:9}],'');assert.equal(failed.ok,false);assert(failed.attempts<=3);
assert.equal(f.repairPolyWithExamples(program('SA_REVERSE'),Array(13).fill({args:[['x']],output:['x']}),'').reason,'unsupported');
assert.equal(f.repairPolyWithExamples(program('SA_REVERSE'),[{args:[['x'.repeat(5000)]],output:[]}],'').reason,'unsupported');
assert.equal(completed,4);console.log(JSON.stringify({cases:cases.length,heldOutPerCase:hidden.length,baselineDamaged:baseline,existingFullExampleSynthesis:prior,repair:after,completed}));

(async()=>{
 const prompt='단어 배열을 대문자로 바꿔줘 | '+JSON.stringify([{args:[['a','b','a']],output:['a','b']},{args:[['c','d','c']],output:['c','d']}]);
 const out=await f.solveFreeform(prompt,{});assert.equal(out.kind,'poly_semantic');assert.match(out.reply,/원래 해석이 예제와 달라/);assert.match(out.reply,/생성된 코드는 별도 실행하지 않았습니다/);
 const routed=await mutant.solveMutant(prompt,{});assert.equal(routed.kind,'poly_semantic');assert.match(routed.reply,/원래 해석이 예제와 달라/);assert.doesNotThrow(()=>structuredClone(routed));
})().catch(e=>{console.error(e);process.exitCode=1});
