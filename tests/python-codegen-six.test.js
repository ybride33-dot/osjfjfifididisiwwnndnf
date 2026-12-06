'use strict';
// Six ASTs independently selected from historical JS-pass/Python-missing failures.
// These are regression controls, not a blind capability benchmark.
const assert=require('node:assert/strict'),cp=require('node:child_process'),vm=require('node:vm');
const ast=require('../neuro-symbolic-ast'),free=require('../coding-freeform');
const specs=[
 {id:'fib',tokens:['SIG_INT_TO_INT','FIB','ARG0'],inputs:[[-1],[0],[1],[2],[10],[45],[46]],oracle:([n])=>{if(n<0||n>45)return null;let a=0,b=1;for(let i=0;i<n;i++)[a,b]=[b,a+b];return a;}},
 {id:'digit_sum',tokens:['SIG_INT_TO_INT','DIGIT_SUM','ARG0'],inputs:[[-100000],[0],[7],[12345],[-9009]],oracle:([n])=>String(Math.abs(n)).split('').reduce((a,b)=>a+Number(b),0)},
 {id:'array_product',tokens:['SIG_ARR_TO_INT','ARR_PROD','ARG0'],inputs:[[[]],[[1,2,3]],[[0,-4,8]],[[-2,-3,2]]],oracle:([a])=>{const v=a.reduce((x,y)=>x*y,1);return v===0?0:v;}},
 {id:'second_max',tokens:['SIG_ARR_TO_INT','ARR_SECOND_MAX','ARG0'],inputs:[[[]],[[4]],[[1,1]],[[1,9,9,-1]],[[0,-3,-2]]],oracle:([a])=>{const x=Array.from(new Set(a)).sort((x,y)=>y-x);return x.length<2?null:x[1];}},
 {id:'prefix_sum',tokens:['SIG_ARR_TO_ARR','SCAN_ARR','ARG0','C_0','ADD','VAR0','VAR1'],inputs:[[[]],[[1,2,3]],[[-4,2,-2]],[[0,0,7]]],oracle:([a])=>a.map((_,i)=>a.slice(0,i+1).reduce((x,y)=>x+y,0))},
 {id:'anagram',tokens:['SIG_STR2_TO_BOOL','STR_ANAGRAM','ARG0','ARG1'],inputs:[['Listen','Silent'],['a b',' BA '],['',''],['abc','abd'],['가\uFEFF나','나가'],['a\u0085b','ab']],oracle:([a,b])=>{const norm=s=>[...s.toLowerCase().replace(/\s+/g,'')].sort().join('');return norm(a)===norm(b);}}
];
let seed=0x374f29a;function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;}
for(let i=0;i<150;i++){specs[0].inputs.push([rand(56)-5]);specs[1].inputs.push([rand(200001)-100000]);const a=Array.from({length:rand(8)},()=>rand(7)-3);for(const j of [2,3,4])specs[j].inputs.push([a]);const chars='abC \t가';const word=()=>Array.from({length:rand(9)},()=>chars[rand(chars.length)]).join('');specs[5].inputs.push([word(),word()]);}
let missing=0;for(const x of specs){assert(!ast.parseAST(x.tokens).error,x.id);const r=free.compileOmegaToPython(x.tokens);if(r===null){console.log('MISSING',x.id,x.tokens.join(' '));missing++;}}
if(missing){console.error(`BASELINE: ${missing}/6 Python emitters missing; expected red before implementation`);process.exitCode=1;}
else {
 assert.equal(typeof free.compileOmegaToPythonChecked,'function');
 for(const x of specs){const checked=free.compileOmegaToPythonChecked(x.tokens);assert.equal(checked.ok,true,x.id);const py=cp.spawnSync('python3',['-I','-c',checked.code+'\nimport json,sys\nprint(json.dumps([solution(*x) for x in json.load(sys.stdin)],ensure_ascii=False))'],{input:JSON.stringify(x.inputs),encoding:'utf8',timeout:5000});assert.equal(py.status,0,x.id+': '+py.stderr);const got=JSON.parse(py.stdout),expected=x.inputs.map(x.oracle);assert.deepEqual(got,expected,x.id+' Python');
 const js=ast.compileToJS(x.tokens),ctx=vm.createContext({});vm.runInContext(js,ctx,{timeout:500});x.inputs.forEach((args,i)=>{ctx.args=args;assert.equal(JSON.stringify(vm.runInContext('solution(...args)',ctx,{timeout:100})),JSON.stringify(expected[i]),x.id+' JS');});}
 for(const tokens of [['SIG_INT_TO_INT','BOGUS','ARG0'],['SIG_INT_TO_INT','INT_NEXT_PRIME','ARG0'],['SIG_INT_TO_INT','ADD','INT_NEXT_PRIME','ARG0','C_1'],['SIG_ARR_TO_INT','ARR_COUNT_IF','PRED_PRIME','ARG0'],['SIG_SARR_TO_STR','SARR_JOIN_SPACE','ARG0']]){const r=free.compileOmegaToPythonChecked(tokens);assert.equal(r.ok,false);assert.equal(typeof r.error,'string');assert(!r.code);}
 console.log('PASS 6 AST codegen controls, JS/Python execution, boundary cases, invalid and nested-unsupported AST controls');
}
