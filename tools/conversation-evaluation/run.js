'use strict';
// Calls actual extracted chat routing and actual solver in Node; DOM/worker/storage are doubles.
// No browser, network, deployment or arbitrary untrusted code execution.
const fs=require('node:fs'),vm=require('node:vm'),mutant=require('../../coding-mutant'), free=require('../../coding-freeform'),arch=require('../../coding-architect');
const source=fs.readFileSync('index.html','utf8'),start=source.indexOf('async function brain(text){'),end=source.indexOf('\nfunction selfTest(){',start);if(start<0||end<0)throw Error('brain not found');
function harness(){const data=new Map(),store={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
 const c=vm.createContext({typoFix:x=>x,detectLang:()=> 'ko',singularCore:()=>null,S:{ws:{},xp:0},store,customIdx:null,DOJO_CUR:null,JVSOmegaMutant:mutant,JVSFreeCoding:free,JVSSingularityArchitect:arch,
 runMutantWorker:async(action,text)=>action==='solve_mutant'?mutant.solveMutant(text,{store}):action==='followup_edit'?mutant.applyFollowUpEdit(text,store,{}):null,saveS(){},ctxTouch(){},addXP(){},evo(){},pickKnow:()=>null,fresh:a=>a[0],APP_KEYS:[],APPS:{},ELEMENTS:{},CAPITALS:{},CONSTS:[],lastFact:null,FAQS:[],dialogueEngine:()=>({reply:'[일반 대화 경로로 전달됨: 대화 응답 미시험]'}),setTimeout});vm.runInContext(source.slice(start,end),c);return c;}
if(require.main===module)(async()=>{const c=harness();const prompts=['소개 웹사이트 만들어줘\n이름: 나무 공방\n소개: 나무로 만드는 작은 물건\n색상: 파랑\n섹션: 소개, 작업, 문의','이 웹사이트 색상을 보라색으로 바꿔줘','이 사이트에 예약 기능을 추가해줘'];const results=[];
 for(const prompt of prompts){const before=JSON.stringify(c.S.lastSiteBundle||null);try{const r=await c.brain(prompt);const bundle=c.S.lastSiteBundle||null;results.push({prompt,reply:r.reply,actions:(r.actions||[]).map(a=>a.type),bundleChanged:before!==JSON.stringify(bundle),accent:bundle&&bundle['style.css'].match(/--accent:#[0-9a-f]{6}/i)?.[0],files:bundle&&Object.keys(bundle)});}catch(e){results.push({prompt,error:String(e.stack||e).slice(0,500)});}}
 console.log(JSON.stringify(results,null,2));})();

module.exports={harness};
