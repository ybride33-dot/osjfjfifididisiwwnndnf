'use strict';
// These reference oracles are deliberately independent quadratic implementations.
// Only fixed, hand-written emitted code is run in Node's VM; the app never evals user input.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const cp = require('node:child_process');
const free = require('../coding-freeform.js');
const mutant = require('../coding-mutant.js');
const fs = require('node:fs');
const path = require('node:path');
const fetcher = async name => ({ok:fs.existsSync(path.resolve(name)), json:async()=>JSON.parse(fs.readFileSync(path.resolve(name),'utf8'))});

const cases = [
  {
    name:'subarray sum count',
    prompt:'정수 배열에서 합이 k인 연속 부분배열의 개수를 구하는 자바스크립트 함수 짜줘',
    args:(a,k)=>[a,k],
    oracle:(a,k)=>{let count=0;for(let i=0;i<a.length;i++){let sum=0;for(let j=i;j<a.length;j++){sum+=a[j];if(sum===k)count++;}}return count;}
  },
  {
    name:'longest subarray sum',
    prompt:'정수 배열에서 합이 k인 연속 부분배열 중 가장 긴 길이 구하는 함수 짜줘',
    args:(a,k)=>[a,k],
    oracle:(a,k)=>{let best=0;for(let i=0;i<a.length;i++){let sum=0;for(let j=i;j<a.length;j++){sum+=a[j];if(sum===k)best=Math.max(best,j-i+1);}}return best;}
  },
  {
    name:'product except self',
    prompt:'정수 배열에서 자기 자신을 제외한 나머지 원소들의 곱 배열을 구하는 함수 짜줘',
    args:a=>[a],
    oracle:a=>a.map((_,i)=>a.reduce((acc,v,j)=>j===i?acc:acc*v,1)).map(x=>x===0?0:x)
  },
  {
    name:'first missing positive',
    prompt:'정수 배열에서 가장 작은 양의 누락된 정수를 구하는 함수 짜줘',
    args:a=>[a],
    oracle:a=>{let x=1;while(a.includes(x))x++;return x;}
  },
  {
    name:'exactly k distinct',
    prompt:'정수 배열에서 정확히 k개의 서로 다른 수를 포함하는 연속 부분배열 개수를 구하는 함수 짜줘',
    args:(a,k)=>[a,k],
    oracle:(a,k)=>{let count=0;for(let i=0;i<a.length;i++){const set=new Set();for(let j=i;j<a.length;j++){set.add(a[j]);if(set.size===k)count++;}}return count;}
  }
];
let state=0x912bb791;
function random(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n;}
(async()=>{
  for(const c of cases){
    assert.equal(free.detectNaturalCodingIntent(c.prompt),'solve_code',c.name + ': chat routing');
    const draft=await free.solveFreeform(c.prompt,{});
    assert.equal(draft.kind,'omega_array_algorithm',c.name);
    const routed = await mutant.solveMutant(c.prompt, {fetcher});
    assert.equal(routed.kind,'omega_array_algorithm',c.name + ': main solver integration');
    assert.doesNotThrow(()=>structuredClone(routed),c.name + ': worker transfer');
    assert.equal(routed.jsCode,draft.jsCode);
    const ctx=vm.createContext({});
    vm.runInContext(draft.jsCode,ctx,{timeout:1000});
    const inputs=[];
    for(let t=0;t<200;t++){
      const a=Array.from({length:random(11)},()=>random(7)-3), k=random(9)-2;
      const args=c.args(a,k), expected=c.oracle(a,k), before=JSON.stringify(args);
      ctx.args=args;
      const actual=vm.runInContext('solution(...args)',ctx,{timeout:500});
      assert.equal(JSON.stringify(actual),JSON.stringify(expected),`${c.name}: ${before}`);
      assert.equal(JSON.stringify(args),before,`${c.name}: mutated inputs`);
      inputs.push({args,expected});
    }
    const py=cp.spawnSync('python3',['-c',draft.pyCode+'\nimport json,sys\nprint(json.dumps([solution(*x) for x in json.load(sys.stdin)]))'],{input:JSON.stringify(inputs.map(x=>x.args)),encoding:'utf8',timeout:10000});
    assert.equal(py.status,0,`${c.name}: ${py.stderr}`);
    assert.deepEqual(JSON.parse(py.stdout),inputs.map(x=>x.expected),`${c.name}: Python parity`);
  }
  const bad = await free.solveFreeform(cases[0].prompt + ' | ' + JSON.stringify([{args:[[1,1,1],2],output:999}]),{});
  assert.equal(bad.ok, false);
  assert.equal(bad.kind, 'omega_example_conflict');
  const routedBad = await mutant.solveMutant(cases[0].prompt + ' | ' + JSON.stringify([{args:[[1,1,1],2],output:999}]),{fetcher});
  assert.equal(routedBad.kind, 'omega_example_conflict');
  const good = await free.solveFreeform(cases[0].prompt + ' | ' + JSON.stringify([{args:[[1,1,1],2],output:2}]),{});
  assert.equal(good.kind, 'omega_array_algorithm');
  console.log('PASS five array tasks: 1000 deterministic oracle cases each in JavaScript and Python');
})().catch(e=>{console.error(e);process.exitCode=1;});
