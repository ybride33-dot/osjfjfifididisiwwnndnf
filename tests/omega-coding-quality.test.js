'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const cp = require('node:child_process');
const free = require('../coding-freeform.js');
const cases = [
  { prompt:'두 수의 합이 목표값이 되는 인덱스 반환하는 자바스크립트 함수 만들어줘', tests:[[[[2,7,11,15],9],[0,1]], [[[3,3],6],[0,1]], [[[],9],[]], [[[1,2,3],7],[]]] },
  { prompt:'겹치는 구간 합치는 함수 자바스크립트로 작성해줘', tests:[[[[[1,3],[2,6],[8,10],[10,11]]],[[1,6],[8,11]]], [[[[]][0]],[]], [[[[5,8],[1,2],[2,5]]],[[1,8]]]] },
  { prompt:'중복 없는 가장 긴 부분 문자열 길이 구하는 자바스크립트 함수 짜줘', tests:[[ ['abcabcbb'],3], [['😀a😀b'],3], [[''],0], [['abba'],2]] }
];
(async()=>{
 for (const c of cases) {
   const draft = await free.solveFreeform(c.prompt, {});
   assert.equal(draft.kind,'omega_algorithm', c.prompt);
   const sandbox = vm.createContext({});
   vm.runInContext(draft.jsCode,sandbox,{timeout:1000});
   for (const [args,expected] of c.tests) {
     const before=JSON.stringify(args);
     assert.equal(JSON.stringify(sandbox.solution(...args)),JSON.stringify(expected));
     assert.equal(JSON.stringify(args),before,'must not mutate input');
   }
   const py = cp.execFileSync('python3',['-c',draft.pyCode+'\nimport json, sys\nfor args in json.load(sys.stdin): print(json.dumps(solution(*args),ensure_ascii=False))'],{input:JSON.stringify(c.tests.map(x=>x[0])),encoding:'utf8'}).trim().split('\n');
   c.tests.forEach((t,i)=>assert.deepEqual(JSON.parse(py[i]),t[1]));
 }
 console.log('Omega coding: 3 scoped algorithms, JS and Python edge cases passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
