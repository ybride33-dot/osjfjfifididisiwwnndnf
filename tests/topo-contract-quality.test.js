'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),cp=require('node:child_process');
const free=require('../coding-freeform'),mutant=require('../coding-mutant');
let state=719373;function rand(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return (state>>>8)%n;}
// Independently detect cycles by DFS rather than using the generated algorithm's Kahn queue.
function hasCycle(n,edges){const adj=Array.from({length:n},()=>[]),c=Array(n).fill(0);for(const [u,v] of edges)adj[u].push(v);function dfs(u){c[u]=1;for(const v of adj[u]){if(c[v]===1)return true;if(c[v]===0&&dfs(v))return true;}c[u]=2;return false}for(let i=0;i<n;i++)if(c[i]===0&&dfs(i))return true;return false}
function valid(n,edges,output,fail){if(hasCycle(n,edges))return JSON.stringify(output)===JSON.stringify(fail);if(!Array.isArray(output)||output.length!==n||new Set(output).size!==n||!output.every(x=>Number.isInteger(x)&&x>=0&&x<n))return false;const pos=Array(n);output.forEach((v,i)=>pos[v]=i);return edges.every(([u,v])=>pos[u]<pos[v]);}
const inputs=[[0,[]],[1,[]],[1,[[0,0]]],[4,[[0,1],[0,1],[1,2]]],[5,[[0,1],[1,2],[2,0]]]];
for(let i=0;i<300;i++){const n=rand(10),edges=[];for(let j=0,k=rand(25);j<k;j++)if(n)edges.push([rand(n),rand(n)]);inputs.push([n,edges]);}
(async()=>{for(const [term,sentinel] of [['null',null],['-1',-1],['빈 배열',[]]]){
 const prompt='자바스크립트 방향 그래프 위상 정렬, 사이클이 있으면 '+term+' 반환하는 함수 작성해줘';const out=await free.solveFreeform(prompt,{});assert.equal(out.kind,'topo_explicit_contract');
 const ctx=vm.createContext({});vm.runInContext(out.jsCode,ctx,{timeout:500});
 for(const args of inputs){const before=JSON.stringify(args);ctx.args=structuredClone(args);const got=vm.runInContext('solution(...args)',ctx,{timeout:500});assert(valid(...args,got,sentinel),`${term} JS ${before} -> ${JSON.stringify(got)}`);assert.equal(JSON.stringify(ctx.args),before);}
 const py=cp.spawnSync('python3',['-c',out.pyCode+'\nimport json,sys\nprint(json.dumps([solution(*p) for p in json.load(sys.stdin)]))'],{encoding:'utf8',input:JSON.stringify(inputs),timeout:10000});assert.equal(py.status,0,py.stderr);const actual=JSON.parse(py.stdout);inputs.forEach((args,i)=>assert(valid(...args,actual[i],sentinel),`${term} Python case ${i}`));
 const routed=await mutant.solveMutant(prompt,{});assert.equal(routed.kind,'topo_explicit_contract');assert.equal(routed.complexity.time,'O(V + E)');assert(!routed.reply.includes('O(1)'));
 }
 const prefix='위상 정렬을 하고 사이클이 있으면 null 반환해줘';
 const good=await free.solveFreeform(prefix+' | '+JSON.stringify([{args:[3,[[0,2],[1,2]]],output:[1,0,2]},{args:[1,[[0,0]]],output:null}]),{});assert(good.ok,'alternative valid orders accepted');
 const bad=await free.solveFreeform(prefix+' | '+JSON.stringify([{args:[2,[[0,1],[1,0]]],output:[]}]),{});assert.equal(bad.kind,'omega_example_conflict');
 const badOrder=await free.solveFreeform(prefix+' | '+JSON.stringify([{args:[2,[[0,1]]],output:[1,0]}]),{});assert.equal(badOrder.kind,'omega_example_conflict');
 assert.equal((await free.solveFreeform('위상 정렬 사이클이 없으면 null 반환해줘',{})).kind,'omega_example_conflict');
 assert.equal((await free.solveFreeform('타입스크립트 위상 정렬 사이클이면 null 반환해줘',{})).kind,'omega_example_conflict');
 for(const p of ['위상 정렬 사이클을 검사해줘. 입력이 없으면 null 반환해줘','위상 정렬 사이클이면 null 반환하지 마','위상 정렬 1부터 시작 사이클이면 null 반환해줘']) assert.equal((await free.solveFreeform(p,{})).kind,'omega_example_conflict',p);
 const standard=await free.solveFreeform('위상 정렬 자바스크립트 함수 작성해줘',{});assert.notEqual(standard.kind,'topo_explicit_contract');
 console.log(`PASS explicit topo cycle contracts: ${inputs.length*3} graph cases each in JS and Python; independent DFS and example controls`);
})().catch(e=>{console.error(e);process.exitCode=1});
