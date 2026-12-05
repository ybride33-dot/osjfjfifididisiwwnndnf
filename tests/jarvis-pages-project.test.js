'use strict';
const assert=require('node:assert/strict');const claw=require('../jarvis-claw');
function store(){const x={};return {getItem:k=>x[k]||null,setItem:(k,v)=>{x[k]=String(v)},removeItem:k=>{delete x[k]}}}
const H='a'.repeat(40),T='b'.repeat(40),T2='c'.repeat(40),C='d'.repeat(40),OTHER='e'.repeat(40);
function setup(){
 const mem=store();claw.saveSecrets({ghToken:'test-token',ghDefaultRepo:'alice/site'},mem);
 const state={head:H,source:'/docs',truncated:false,symlink:false,failPatch:false,requests:[],writes:0};
 const fetcher=async(url,opts)=>{const p=url.replace('https://api.github.com',''),method=opts.method;state.requests.push({p,method,body:opts.body&&JSON.parse(opts.body)});let data,status=200;
  if(p==='/repos/alice/site/pages')data={build_type:'legacy',source:{branch:'pages',path:state.source},html_url:'https://alice.github.io/site/'};
  else if(p.endsWith('/git/ref/heads/pages'))data={object:{sha:state.head}};
  else if(p.endsWith('/git/commits/'+H)&&method==='GET')data={tree:{sha:T}};
  else if(p.endsWith('/git/trees/'+T+'?recursive=1'))data={truncated:state.truncated,tree:[{path:'docs',type:'tree',mode:'040000'},{path:'docs/index.html',type:'blob',mode:state.symlink?'120000':'100644'},{path:'docs/keep.txt',type:'blob',mode:'100644'}]};
  else if(p.endsWith('/git/trees')&&method==='POST')data={sha:T2};
  else if(p.endsWith('/git/commits')&&method==='POST')data={sha:C};
  else if(p.endsWith('/git/refs/heads/pages')&&method==='PATCH'){state.writes++;status=state.failPatch?409:200;data=state.failPatch?{message:'conflict'}:{object:{sha:C}};}
  else throw Error('unexpected '+method+' '+p);
  return {ok:status<400,status,text:async()=>JSON.stringify(data)};
 };
 return {state,ctx:{store:mem,fetcher,siteBundle:{'index.html':'<link href="style.css">','style.css':'body{color:red}','app.js':'console.log(1)'},ws:{}}};
}
(async()=>{
 let {state,ctx}=setup();let r=await claw.handleChat('github 프로젝트 배포해줘',ctx);
 assert.equal(r.kind,'pages_project_approval');assert.match(r.reply,/docs\/index.html \(덮어씀\)/);assert.match(r.reply,/docs\/style.css \(새 파일\)/);assert.equal(state.writes,0);assert(!state.requests.some(x=>x.method==='POST'));
 ctx.siteBundle['app.js']='changed after approval';r=await claw.handleChat('클로 승인',ctx);assert.equal(r.kind,'pages_project_commit');assert.match(r.reply,/아직 확인되지/);assert.equal(state.writes,1);
 const tree=state.requests.find(x=>x.p.endsWith('/git/trees')&&x.method==='POST').body;assert.equal(tree.base_tree,T);assert.equal(tree.tree.length,3);assert.equal(tree.tree.find(x=>x.path==='docs/app.js').content,'console.log(1)');assert(!tree.tree.some(x=>x.path==='docs/keep.txt'));
 const ref=state.requests.find(x=>x.method==='PATCH');assert.deepEqual(ref.body,{sha:C,force:false});
 ({state,ctx}=setup());await claw.handleChat('github 프로젝트 배포해줘',ctx);state.head=OTHER;r=await claw.handleChat('클로 승인',ctx);assert.equal(r.ok,false);assert(!state.requests.some(x=>x.method==='POST'));assert.equal(state.writes,0);
 ({state,ctx}=setup());await claw.handleChat('github 프로젝트 배포해줘',ctx);state.source='/';r=await claw.handleChat('클로 승인',ctx);assert.equal(r.ok,false);assert.equal(state.writes,0);
 ({state,ctx}=setup());state.symlink=true;r=await claw.handleChat('github 프로젝트 배포해줘',ctx);assert.equal(r.ok,false);assert.equal(state.writes,0);
 ({state,ctx}=setup());state.truncated=true;r=await claw.handleChat('github 프로젝트 배포해줘',ctx);assert.equal(r.ok,false);
 ({state,ctx}=setup());ctx.siteBundle={'index.html':'ok','../evil.js':'bad'};r=await claw.handleChat('github 프로젝트 배포해줘',ctx);assert.equal(r.ok,false);assert.equal(state.requests.length,0);
 ({state,ctx}=setup());await claw.handleChat('github 프로젝트 배포해줘',ctx);state.failPatch=true;r=await claw.handleChat('클로 승인',ctx);assert.equal(r.ok,false);assert.match(r.reply,/미확인/);assert.equal(state.writes,1);
 ({state,ctx}=setup());await claw.handleChat('github 프로젝트 배포해줘',ctx);await claw.handleChat('클로 취소',ctx);r=await claw.handleChat('클로 승인',ctx);assert.equal(r.ok,false);assert.equal(state.writes,0);
 console.log('PASS multi-file approval, snapshot, atomic tree, conflicts, cancellation and safe paths (mocked API)');
})().catch(e=>{console.error(e);process.exitCode=1});
