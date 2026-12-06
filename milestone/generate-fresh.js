'use strict';
// One-shot synthetic challenge creation; no external services or model input.
// 50 parameterized tasks derived from 10 families; not 50 independent algorithm families.
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');const out=path.join(__dirname,'fresh-suite-v2.json');if(fs.existsSync(out))throw Error('suite already frozen');
const seed=crypto.randomBytes(4).readUInt32LE(),initial=seed;let s=seed;function rand(n){s=(Math.imul(s,1664525)+1013904223)>>>0;return (s>>>8)%n;}
const families=[
 {p:c=>`정수 x를 ${c}배 한 값에 3을 더해 반환하는 solution(x) 함수를 작성해줘.`,o:(a,c)=>a[0]*c+3},
 {p:c=>`정수 배열 nums의 원소 중 ${c}보다 큰 원소의 개수를 반환하는 solution(nums) 함수를 작성해줘.`,o:(a,c)=>a[0].filter(x=>x>c).length},
 {p:c=>`정수 배열 nums에서 ${c}보다 작은 원소들의 합을 반환하는 solution(nums) 함수를 작성해줘. 없으면 0이야.`,o:(a,c)=>a[0].filter(x=>x<c).reduce((x,y)=>x+y,0)},
 {p:c=>`정수 배열 nums에서 ${c}로 나누어떨어지는 원소의 개수를 반환하는 solution(nums) 함수를 작성해줘.`,o:(a,c)=>a[0].filter(x=>x%c===0).length},
 {p:c=>`정수 배열 nums의 각 원소에 ${c}를 더한 새 배열을 순서대로 반환하는 solution(nums) 함수를 작성해줘.`,o:(a,c)=>a[0].map(x=>x+c)},
 {p:c=>`정수 배열 nums의 각 원소를 ${c}배 한 새 배열을 역순으로 반환하는 solution(nums) 함수를 작성해줘.`,o:(a,c)=>a[0].map(x=>x*c).reverse()},
 {p:c=>`정수 배열 nums에서 ${c} 이상인 원소들의 제곱의 합을 반환하는 solution(nums) 함수를 작성해줘. 없으면 0이야.`,o:(a,c)=>a[0].filter(x=>x>=c).reduce((s,x)=>s+x*x,0)},
 {p:c=>`정수 배열 nums의 원소 중 절댓값이 ${c}보다 작은 원소의 개수를 반환하는 solution(nums) 함수를 작성해줘.`,o:(a,c)=>a[0].filter(x=>Math.abs(x)<c).length},
 {p:c=>`ASCII 문자열 s에서 문자 ${JSON.stringify(String.fromCharCode(97+c))}가 나타난 횟수를 반환하는 solution(s) 함수를 작성해줘. 대소문자를 구분해.`,o:(a,c)=>Array.from(a[0]).filter(x=>x===String.fromCharCode(97+c)).length},
 {p:c=>`ASCII 문자열 s를 뒤집은 뒤 끝에 문자열 ${JSON.stringify(String.fromCharCode(97+c))}를 붙여 반환하는 solution(s) 함수를 작성해줘.`,o:(a,c)=>Array.from(a[0]).reverse().join('')+String.fromCharCode(97+c)}
];
const cases=[];for(let family=0;family<families.length;family++)for(let t=0;t<5;t++){
 const c=family===8||family===9?t+1:t+2;const f=families[family],tests=[],seen=new Set();
 for(let i=0,tries=0;i<20;){if(++tries>3000)throw Error('cannot generate distinct inputs');let args;if(family===0)args=[rand(41)-20];else if(family>=8)args=[Array.from({length:rand(9)},()=>String.fromCharCode(97+rand(8))).join('')];else args=[Array.from({length:rand(10)},()=>rand(21)-10)];const key=JSON.stringify(args);if(seen.has(key))continue;seen.add(key);tests.push({args,output:f.o(args,c)});i++;}
 cases.push({id:`f${family+1}-${t+1}`,family:family+1,prompt:f.p(c),feedback:tests.slice(0,4),heldout:tests.slice(4)});
}
if(new Set(cases.map(x=>x.prompt)).size!==50)throw Error('duplicate prompt');
const suite={schema:1,seed:initial,note:'Fresh synthetic parameterizations, ten problem families. Expected outputs/hidden inputs never supplied to generator; four feedback examples supplied only to repair. Prior exposure to templates/semantics cannot be ruled out.',cases};fs.writeFileSync(out,JSON.stringify(suite,null,2)+'\n',{flag:'wx'});console.log(crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex'));
