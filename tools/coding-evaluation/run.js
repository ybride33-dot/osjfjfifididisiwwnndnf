'use strict';
// Small fixed evaluation, NOT a security sandbox: only inspect trusted solver-produced
// code for these local, hand-authored prompts. Node VM limits time, not privileges.
// The expected outputs are independently computed below; no expected examples are sent to the solver.
const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const solver=require('../../coding-mutant.js');
const fetcher=async name=>({ok:fs.existsSync(path.resolve(name)),json:async()=>JSON.parse(fs.readFileSync(path.resolve(name),'utf8'))});
let seed=0x84b238;function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;}
const arrays=Array.from({length:60},()=>Array.from({length:rand(9)},()=>rand(9)-4));
const words=Array.from({length:60},()=>Array.from({length:rand(9)},()=>['a','b','c','d'][rand(4)]).join(''));
const tasks=[
 {id:'missing-positive',prompt:'자바스크립트 함수 solution(nums): 정수 배열에서 존재하지 않는 가장 작은 양의 정수를 반환해줘. 입력은 바꾸지 마.',args:arrays.map(a=>[a]),oracle:([a])=>{let x=1;while(a.includes(x))x++;return x;}},
 {id:'longest-distinct',prompt:'자바스크립트 함수 solution(s): 문자열에서 중복 없는 가장 긴 연속 부분 문자열의 길이를 반환해줘.',args:words.map(s=>[s]),oracle:([s])=>{let m=0;for(let i=0;i<s.length;i++)for(let j=i+1;j<=s.length;j++){let t=s.slice(i,j);if(new Set(t).size===t.length)m=Math.max(m,t.length)}return m;}},
 {id:'subarray-exact-sum',prompt:'자바스크립트 함수 solution(nums, k): 정수 배열에서 합이 k인 연속 부분배열의 개수를 반환해줘. 음수도 가능해.',args:arrays.map(a=>[a,rand(9)-4]),oracle:([a,k])=>{let n=0;for(let i=0;i<a.length;i++){let sum=0;for(let j=i;j<a.length;j++){sum+=a[j];if(sum===k)n++;}}return n;}},
 {id:'balanced-parentheses',prompt:'자바스크립트 함수 solution(s): 문자열에 있는 괄호 (), [], {}가 올바르게 짝지어져 중첩되었으면 true, 아니면 false를 반환해줘. 괄호 외 문자는 무시해.',args:Array.from({length:60},()=>[Array.from({length:rand(10)},()=>['(',')','[',']','{','}','x'][rand(7)]).join('')]),oracle:([s])=>{let old;do{old=s;s=s.replace(/[^()[\]{}]/g,'').replace(/\(\)|\[\]|\{\}/g,'');}while(s!==old);return s==='';}},
 {id:'rotate-array',prompt:'자바스크립트 함수 solution(nums, k): 정수 배열을 오른쪽으로 k칸 회전한 새 배열을 반환해줘. k는 0 이상의 정수고 입력을 바꾸지 마.',args:arrays.map(a=>[a,rand(20)]),oracle:([a,k])=>{if(!a.length)return [];return a.map((_,i)=>a[(i-(k%a.length)+a.length)%a.length]);}},
 {id:'palindrome',prompt:'자바스크립트 함수 solution(s): 문자열이 앞뒤로 똑같은 회문이면 true, 아니면 false를 반환해줘. 빈 문자열도 회문이야.',args:words.map(s=>[s]),oracle:([s])=>s===Array.from(s).reverse().join('')},
 {id:'binary-search',prompt:'자바스크립트 함수 solution(nums, target): 오름차순 정렬된 정수 배열에서 target의 첫 번째 인덱스를 반환해줘. 없으면 -1을 반환해.',args:arrays.map(a=>[a.slice().sort((a,b)=>a-b),rand(9)-4]),oracle:([a,x])=>a.indexOf(x)},
 {id:'edit-distance',prompt:'자바스크립트 함수 solution(a, b): 두 문자열 사이의 레벤슈타인 편집 거리를 반환해줘. 삽입 삭제 교체 비용은 각각 1이야.',args:words.map((a,i)=>[a,words[(i*17+9)%words.length]]),oracle:([a,b])=>{let p=Array.from({length:b.length+1},(_,j)=>j);for(let i=1;i<=a.length;i++){let q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=q;}return p[b.length];}}
];
(async()=>{const results=[];for(const task of tasks){let draft;try{draft=await solver.solveMutant(task.prompt,{fetcher});}catch(e){results.push({id:task.id,status:'solver_error',error:String(e.message).slice(0,180)});continue;}
 const row={id:task.id,kind:draft.kind||null,ok:!!draft.ok,passed:0,total:task.args.length};
 if(!draft.ok||typeof draft.jsCode!=='string'){row.status='no_code';results.push(row);continue;}
 const context=vm.createContext({});try{vm.runInContext(draft.jsCode,context,{timeout:300});if(typeof context.solution!=='function')throw Error('solution function missing');}catch(e){row.status='compile_error';row.error=String(e.message).slice(0,180);results.push(row);continue;}
 let first=null;for(const args of task.args){const original=JSON.stringify(args);context.args=JSON.parse(original);let expected=task.oracle(args);try{let actual=vm.runInContext('solution(...args)',context,{timeout:100});let valid=JSON.stringify(actual)===JSON.stringify(expected)&&JSON.stringify(context.args)===original;if(valid)row.passed++;else if(!first)first={args,expected,actual:actual===undefined?'(undefined)':actual,mutated:JSON.stringify(context.args)!==original};}catch(e){if(!first)first={args,expected,error:String(e.message).slice(0,180)};}}
 row.status=row.passed===row.total?'pass':'fail';if(first)row.firstFailure=first;results.push(row);
 }
 console.log(JSON.stringify({description:'8 fixed natural-language tasks; no examples in prompts; seed 0x84b238; 60 inputs/task',results},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
