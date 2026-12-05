'use strict';
// Actual chat router + real builder, mocked storage/worker; no live browser.
const assert=require('node:assert/strict'),vm=require('node:vm'),cp=require('node:child_process');
const {harness}=require('../tools/conversation-evaluation/run');const web=require('../jarvis-web-agent');
function button(){const handlers={},classes=new Set(),attrs={};return {handlers,attrs,classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle:x=>{if(classes.has(x)){classes.delete(x);return false}classes.add(x);return true}},setAttribute:(k,v)=>attrs[k]=v,addEventListener:(k,f)=>handlers[k]=f};}
(async()=>{
 const c=harness();const absent=await c.brain('이 웹사이트 색상을 보라색으로 바꿔줘');assert.match(absent.reply,/없습니다/);
 const make=await c.brain('웹사이트 만들어줘\n이름: 달빛 정원\n소개: 정원 가꾸기\n색상: 초록\n섹션: 소개, 서비스, 문의\n이메일: hi@example.com');assert(make.actions.some(a=>a.type==='project_zip'));
 const before=JSON.parse(JSON.stringify(c.S.lastSiteBundle)),preview=c.S.ws['website-preview.html'];assert.match(before['index.html'],/달빛 정원/);
 const edited=await c.brain('방금 만든 웹사이트 색상을 주황색으로 바꿔줘');assert.match(edited.reply,/#b84b11/);
 const now=c.S.lastSiteBundle;assert.equal(now['index.html'],before['index.html']);assert.equal(now['app.js'],before['app.js']);assert.equal(now['style.css'],before['style.css'].replace('--accent:#167b54;','--accent:#b84b11;'));
 assert.equal(c.S.ws['website-preview.html'],preview.replace('<style>'+before['style.css']+'</style>','<style>'+now['style.css']+'</style>'));assert.equal(c.S.ws['website-index.html'],now['index.html']);
 const action=edited.actions.find(a=>a.type==='project_zip');assert.equal(action.files['style.css'],now['style.css']);const zip=web.makeZipBytes(Object.entries(action.files).map(([name,content])=>({name,content})));
 const py=cp.spawnSync('python3',['-c',"import base64,io,json,sys,zipfile\nz=zipfile.ZipFile(io.BytesIO(base64.b64decode(sys.stdin.read())));print(json.dumps({n:z.read(n).decode() for n in z.namelist()},ensure_ascii=False))"],{input:Buffer.from(zip).toString('base64'),encoding:'utf8',timeout:5000});assert.equal(py.status,0,py.stderr);assert.deepEqual(JSON.parse(py.stdout),JSON.parse(JSON.stringify(now)));
 const els={menu:button(),nav:button(),theme:button(),body:button()},saved={};const ctx=vm.createContext({document:{getElementById:id=>({'menu-button':els.menu,navigation:els.nav,'theme-button':els.theme})[id],body:els.body},localStorage:{getItem:k=>saved[k],setItem:(k,v)=>saved[k]=v}});vm.runInContext(now['app.js'],ctx,{timeout:1000});els.menu.handlers.click();assert(els.nav.classList.contains('open'));els.theme.handlers.click();assert(els.body.classList.contains('dark'));
 const hex=await c.brain('웹사이트 색상을 #2255aa로 바꿔줘');assert.match(hex.reply,/#2255aa/);assert.match(c.S.lastSiteBundle['style.css'],/--accent:#2255aa;/);
 const p2=c.S.ws['website-preview.html'];c.S.ws['website-preview.html']='수동으로 바뀐 미리보기';const stalePreview=await c.brain('웹사이트 색상을 파랑으로 바꿔줘');assert.match(stalePreview.reply,/안전하게 수정할 수 없습니다/);c.S.ws['website-preview.html']=p2;
 const previous=JSON.stringify(c.S.lastSiteBundle);const unsupported=await c.brain('이 사이트에 예약 기능을 추가해줘');assert.match(unsupported.reply,/지원하지 않습니다/);assert.equal(JSON.stringify(c.S.lastSiteBundle),previous);
 const mixed=await c.brain('이 웹사이트 색상을 보라색으로 바꾸고 로고도 추가해줘');assert.match(mixed.reply,/한 가지 색상/);assert.equal(JSON.stringify(c.S.lastSiteBundle),previous);
 c.S.ws['style.css']+='/* user edit */';const stale=await c.brain('이 웹사이트 색상을 보라색으로 바꿔줘');assert.match(stale.reply,/달라 수정을 중단/);assert.equal(JSON.stringify(c.S.lastSiteBundle),previous);assert.match(c.S.ws['style.css'],/user edit/);
 console.log('PASS multi-turn site edit, preservation, ZIP, menu/theme DOM doubles and safe refusals');
})().catch(e=>{console.error(e);process.exitCode=1});
