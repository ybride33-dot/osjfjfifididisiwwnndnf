'use strict';
// Evaluation-only prototype; JS AST edits only. Python and arbitrary programs are not supported.
const cp=require('node:child_process'),path=require('node:path'),{check}=require('./run');
function repair(lang,code,examples){
 if(lang!=='js')return {ok:false,reason:'python_repair_unsupported',attempts:0};
 if(typeof code!=='string'||code.length>6000||!Array.isArray(examples)||examples.length<2||examples.length>8||JSON.stringify(examples).length>16000)return {ok:false,reason:'invalid_input',attempts:0};
 const initial=check('js',code,examples);
 if(initial.pass)return {ok:true,code,attempts:0,before:initial,after:initial};
 const child=cp.spawnSync(process.execPath,[path.join(__dirname,'repair-worker.js')],{input:JSON.stringify({code,examples}),encoding:'utf8',timeout:1500,maxBuffer:100000});
 if(child.error||child.status!==0)return {ok:false,reason:child.error?.code==='ETIMEDOUT'?'repair_timeout':'repair_worker_error',before:initial,attempts:1};
 let result;try{result=JSON.parse(child.stdout)}catch(_){return {ok:false,reason:'invalid_worker_output',before:initial,attempts:1};}
 if(!result.repaired||typeof result.js!=='string')return {ok:false,reason:'no_candidate',detail:result.error||null,before:initial,attempts:1};
 const after=check('js',result.js,examples);
 if(!after.pass)return {ok:false,reason:'candidate_failed',before:initial,after,attempts:1};
 return {ok:true,code:result.js,before:initial,after,attempts:1,patch:result.patchKind==='none'?'parser_regeneration':(result.patchKind||'parser_regeneration')};
}
module.exports={repair};
