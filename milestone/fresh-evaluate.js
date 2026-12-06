'use strict';
// Gated, single evaluator path; challenge outputs are never passed to the solver.
// Repair sees only public feedback, never heldout tests. Python repair is unsupported.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const solver=require('../coding-mutant'),ast=require('../neuro-symbolic-ast'),free=require('../coding-freeform'),{check,controls}=require('./run'),{repair}=require('./repair-loop');
const root=path.resolve(__dirname,'..'),file=fs.readFileSync(path.join(__dirname,'fresh-suite-v2.json')),suite=JSON.parse(file);const fetcher=async n=>{const p=path.resolve(root,n);if(!p.startsWith(root+path.sep))throw Error('outside workspace');return {ok:fs.existsSync(p),json:async()=>JSON.parse(fs.readFileSync(p,'utf8'))};};
function classify(x){if(x.pass)return 'pass';if(x.reason==='no_code')return 'no_code';if(/time limit|timeout/i.test(x.reason||''))return 'timeout';let type=x.type||(x.actual&&x.actual.type)||'';if(type==='IndentationError'||type==='TabError')return 'indentation';if(type==='SyntaxError')return 'syntax';if(x.actual&&x.actual.error)return 'runtime_exception';if(x.actual&&Object.hasOwn(x.actual,'value'))return 'wrong_output';return 'other_or_infrastructure';}
(async()=>{
 if(suite.cases.length!==50||new Set(suite.cases.map(x=>x.prompt)).size!==50)throw Error('bad suite');
 for(const c of suite.cases){const all=c.feedback.concat(c.heldout).map(t=>JSON.stringify(t.args));if(c.feedback.length!==4||c.heldout.length!==16||new Set(all).size!==all.length)throw Error('feedback/heldout overlap');}
 const gate=cp.spawnSync(process.execPath,[path.join(__dirname,'controls-repair.js')],{encoding:'utf8',timeout:15000,maxBuffer:200000});if(gate.error||gate.status!==0)throw Error('three repair controls failed; benchmark aborted: '+(gate.stderr||gate.stdout));const ctl=JSON.parse(gate.stdout);if(!ctl.success)throw Error('repair gate failed');controls();
 const results=[];for(const task of suite.cases){const row={id:task.id,family:task.family};for(const lang of ['js','py']){
 const storeMap=new Map(),store={getItem:k=>storeMap.get(k)||null,setItem:(k,v)=>storeMap.set(k,String(v)),removeItem:k=>storeMap.delete(k)};let draft;
 try{draft=await solver.solveMutant(task.prompt+(lang==='js'?' 자바스크립트로 작성해줘.':' 파이썬으로 작성해줘.'),{fetcher,store});}catch(e){row[lang]={off:{pass:false,reason:'solver_error',detail:String(e.message)},on:{pass:false,reason:'solver_error'}};continue;}
 const code=lang==='js'?draft.jsCode:draft.pyCode;if(!draft.ok||typeof code!=='string'){let diagnostics=null;if(lang==='py'&&Array.isArray(draft.omegaTokens)){const parsed=ast.parseAST(draft.omegaTokens);diagnostics={astParse:parsed.error?'failed':'passed',astError:parsed.error||null,pyEmitter:free.compileOmegaToPython(draft.omegaTokens)===null?'null':'non_null'};}row[lang]={kind:draft.kind,off:{pass:false,reason:'no_code'},on:{pass:false,reason:'no_code'},repair:'not_possible',diagnostics};continue;}
 const off=check(lang,code,task.heldout);const r=repair(lang,code,task.feedback);const on=r.ok?check(lang,r.code,task.heldout):off;row[lang]={kind:draft.kind,off,on,repair:r.ok?(r.attempts?'applied':'not_needed'):r.reason,repairDetail:r.detail||null,attempts:r.attempts};
 }
 results.push(row);
 }
 const report={suite_sha256:crypto.createHash('sha256').update(file).digest('hex'),suite_scope:'50 parameterized tasks from 10 hand-authored families; synthetic, not demonstrably uncontaminated',feedback_per_task:4,heldout_per_task:16,control:ctl,python_repair:'unsupported: on equals off',network:'no external model; run this command under a network namespace; local fetcher',results};
 for(const mode of ['off','on']){report[mode]={js_pass:results.filter(r=>r.js[mode].pass).length,py_pass:results.filter(r=>r.py[mode].pass).length,both_pass:results.filter(r=>r.js[mode].pass&&r.py[mode].pass).length,py_classes:{}};for(const r of results){const c=classify(r.py[mode]);report[mode].py_classes[c]=(report[mode].py_classes[c]||0)+1;}}
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
