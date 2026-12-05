'use strict';
const assert=require('node:assert/strict'),claw=require('../jarvis-claw');
function store(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}}
(async()=>{
 const mem=store(),bundle={'index.html':'<h1>hi</h1>','style.css':'body{}'},calls=[];
 let fail=false;
 const fetcher=async(url,opt)=>{calls.push({url,opt});const data=[{full_name:'alice/site',permissions:{push:true}},{full_name:'alice/readonly',permissions:{pull:true}},{full_name:'evil/" onmouseover="',permissions:{push:true}},{full_name:'team/site',permissions:{maintain:true}},{full_name:'alice/site',permissions:{push:true}}];return {ok:!fail,status:fail?403:200,text:async()=>JSON.stringify(fail?{message:'denied'}:data)}};
 let ctx={store:mem,siteBundle:bundle,fetcher};
 let r=await claw.handleChat('github 프로젝트 배포해줘',ctx);assert.equal(r.ok,false);assert.equal(calls.length,0); // no auth is not an invented success
 claw.saveSecrets({ghToken:'test-only'},mem);
 r=await claw.handleChat('github 프로젝트 배포해줘',ctx);assert.equal(r.kind,'pages_project_choose_repo');assert.equal(calls.length,1);assert.match(calls[0].url,/\/user\/repos\?sort=updated&per_page=20$/);assert.equal(calls[0].opt.method,'GET');
 assert.deepEqual(r.actions.map(x=>x.cmd),['github alice/site 프로젝트 배포해줘','github team/site 프로젝트 배포해줘']);assert.equal(claw.loadPending(mem),null);assert.equal(claw.loadSecrets(mem).ghDefaultRepo,'');
 fail=true;r=await claw.handleChat('github 프로젝트 배포해줘',ctx);assert.equal(r.ok,false);assert.match(r.reply,/불러오지 못/);
 fail=false;ctx.siteBundle=null;const before=calls.length;r=await claw.handleChat('github 프로젝트 배포해줘',ctx);assert.equal(r.ok,false);assert.equal(calls.length,before);
 console.log('PASS repository picker: no credentials, read-only listing, valid writable repos, error & no-project controls.');
})().catch(e=>{console.error(e);process.exitCode=1});
