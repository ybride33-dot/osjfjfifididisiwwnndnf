'use strict';
const assert=require('node:assert/strict');
const claw=require('../jarvis-claw.js');
function store(){const x={};return {getItem:k=>x[k]||null,setItem:(k,v)=>{x[k]=String(v)},removeItem:k=>{delete x[k]}};}
(async()=>{
 const mem=store();claw.saveSecrets({ghToken:'test-token',ghDefaultRepo:'alice/site'},mem);
 const calls=[];let fileSha='abc';let sourcePath='/docs';let failWrite=false;
 const fetcher=async(url,options)=>{calls.push({url,options});let body,status=200;
  if(url.endsWith('/pages'))body={build_type:'legacy',source:{branch:'pages',path:sourcePath},html_url:'https://alice.github.io/site/'};
  else if(url.includes('/contents/docs/index.html?ref=')){body={sha:fileSha,type:'file'};}
  else if(url.endsWith('/contents/docs/index.html')&&options.method==='PUT'){status=failWrite?409:200;body=failWrite?{message:'changed'}:{commit:{sha:'123456789'}};}
  else throw Error('unexpected '+url);
  return {ok:status<400,status,text:async()=>JSON.stringify(body)};
 };
 const ctx={store:mem,ws:{'hello.html':'<h1>안녕</h1>'},fetcher};
 assert(claw.isClawCommand('github alice/site hello.html 배포해줘'));
 let r=await claw.handleChat('github alice/site hello.html 배포해줘',ctx);
 assert.equal(r.kind,'pages_approval');assert.match(r.reply,/덮어씀/);assert(!calls.some(x=>x.options.method==='PUT'));
 r=await claw.handleChat('클로 승인',ctx);assert.equal(r.kind,'pages_commit');assert.match(r.reply,/아직 확인되지/);
 const req=calls.find(x=>x.options.method==='PUT');const body=JSON.parse(req.options.body);
 assert.equal(req.url,'https://api.github.com/repos/alice/site/contents/docs/index.html');assert.equal(body.branch,'pages');assert.equal(body.sha,'abc');assert.equal(Buffer.from(body.content,'base64').toString(),'<h1>안녕</h1>');
 r=await claw.handleChat('github alice/site hello.html 배포해줘',ctx);fileSha='def';const count=calls.filter(x=>x.options.method==='PUT').length;r=await claw.handleChat('클로 승인',ctx);assert.equal(r.ok,false);assert.equal(calls.filter(x=>x.options.method==='PUT').length,count);
 fileSha='abc';r=await claw.handleChat('github alice/site hello.html 배포해줘',ctx);sourcePath='/';r=await claw.handleChat('클로 승인',ctx);assert.equal(r.ok,false);assert.equal(calls.filter(x=>x.options.method==='PUT').length,count);
 r=await claw.handleChat('surge 배포해줘',ctx);assert.equal(r.kind,'surge_not_supported');
 const html=require('node:fs').readFileSync('index.html','utf8');assert(html.indexOf('/* 배포는 일반 웹 탐색보다 먼저')<html.indexOf('const _activePilot='));
 console.log('PASS GitHub Pages source, approval, conflict and Surge limitations');
})().catch(e=>{console.error(e);process.exitCode=1;});
