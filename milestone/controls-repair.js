'use strict';
const {check}=require('./run'),{repair}=require('./repair-loop');
// Three distinct fixed faulty snippets; feedback inputs and hidden checks are disjoint.
const fixtures=[
 {id:'syntax-extra-brace',code:'function solution(a,b) { return a + b; } }',feedback:[{args:[4,5],output:9},{args:[-7,3],output:-4}],hidden:[{args:[100,-29],output:71},{args:[0,0],output:0}]},
 {id:'logical-operator',code:'function solution(a,b) { return a - b; }',feedback:[{args:[7,2],output:9},{args:[-3,5],output:2}],hidden:[{args:[11,17],output:28},{args:[-20,-5],output:-25}]},
 {id:'logical-square',code:'function solution(a) { return a + a; }',feedback:[{args:[3],output:9},{args:[4],output:16}],hidden:[{args:[-9],output:81},{args:[7],output:49}]}
];
const out=[];for(const f of fixtures){const before=check('js',f.code,f.feedback);const fixed=repair('js',f.code,f.feedback);const hidden=fixed.ok?check('js',fixed.code,f.hidden):{pass:false,reason:'not repaired'};out.push({id:f.id,detected:!before.pass,repaired:!!fixed.ok,hidden:!!hidden.pass,patch:fixed.patch||null,before,reason:fixed.reason||null});}
const unrepairable=repair('py','def solution(a): return a', [{args:[2],output:3},{args:[5],output:6}]);
const incompatible=repair('js','function solution(a){return 42;}',[{args:[3],output:5},{args:[3],output:6}]);
const success=out.every(x=>x.detected&&x.repaired&&x.hidden)&&!unrepairable.ok&&!incompatible.ok;console.log(JSON.stringify({success,controls:out,python_negative:unrepairable.reason,contradictory_negative:incompatible.reason},null,2));if(!success)process.exitCode=1;
