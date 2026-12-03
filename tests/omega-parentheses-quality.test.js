'use strict';
const assert=require('node:assert/strict'), vm=require('node:vm'), cp=require('node:child_process');
const free=require('../coding-freeform.js');
const prompt='문자열에서 최소 괄호 삭제하여 올바른 괄호 문자열로 만드는 함수 짜줘';
function valid(s){let n=0;for(const ch of s){if(ch==='(')n++;if(ch===')'&&--n<0)return false;}return n===0;}
function isSubsequence(a,b){let i=0;for(const c of a)if(c===b[i])i++;return i===b.length;}
function minRemoved(s){let l=0,r=0;for(const c of s){if(c==='(')l++;else if(c===')'){if(l)l--;else r++;}}return l+r;}
(async()=>{
 const draft=await free.solveFreeform(prompt,{});assert.equal(draft.kind,'omega_array_algorithm');
 const ctx=vm.createContext({});vm.runInContext(draft.jsCode,ctx,{timeout:1000});
 const inputs=['a)b(c)d','😀)a(😀','', '(((', ')))','(a(b)c)d', ')a(b))c('];
 let seed=1234567;const pool=['(',')','a','😀'];for(let i=0;i<200;i++){let s='';for(let j=0;j<i%20;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;s+=pool[seed%4];}inputs.push(s);}
 const py=cp.spawnSync('python3',['-c',draft.pyCode+'\nimport json,sys\nprint(json.dumps([solution(x) for x in json.load(sys.stdin)]))'],{input:JSON.stringify(inputs),encoding:'utf8',timeout:10000});assert.equal(py.status,0,py.stderr);const outputs=JSON.parse(py.stdout);
 for(let i=0;i<inputs.length;i++) {ctx.arg=inputs[i];const actual=vm.runInContext('solution(arg)',ctx,{timeout:1000});assert.equal(actual,outputs[i]);assert(valid(actual),inputs[i]);assert(isSubsequence(Array.from(inputs[i]),Array.from(actual)));assert.equal(Array.from(inputs[i]).length-Array.from(actual).length,minRemoved(inputs[i]));assert.equal(actual.replace(/[()]/g,''),inputs[i].replace(/[()]/g,''));}
 console.log('PASS minimum parentheses removal: 207 inputs JS/Python validity and minimality');
})().catch(e=>{console.error(e);process.exitCode=1;});
