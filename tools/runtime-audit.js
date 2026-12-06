'use strict';
// Run: node --expose-internals tools/runtime-audit.js > milestone/runtime-audit.json
// Syntactic file-reference graph, not proof of runtime dead code or complete JS call graph.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),Module=require('node:module');
const acorn=require('internal/deps/acorn/acorn/dist/acorn');const root=path.resolve(__dirname,'..');process.chdir(root);
const tracked=cp.execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const entry=(process.argv.find(x=>x.startsWith('--entry='))||'--entry=index.html').slice(8);
const all=new Set(tracked),dynamic=[],parseErrors=[],edges=[],reached=new Set(),queue=[entry];if(!all.has(entry))throw Error('entry is not tracked: '+entry);
function cleanCandidate(from,s){if(typeof s!=='string'||s.length>300||/^(?:https?:|data:|blob:|#|\/\/)/i.test(s))return null;s=s.split(/[?#]/)[0];if(!s||s.includes('\0')||s.includes('\\')||s.startsWith('/'))return null;const p=path.posix.normalize(path.posix.join(path.posix.dirname(from),s));for(const candidate of [p,p+'.js',p+'.json',p+'/index.js'])if(all.has(candidate))return candidate;return null;}
function add(from,to,method){edges.push({from,to,method});if(!reached.has(to))queue.push(to);}
function visit(node,fn){if(!node||typeof node!=='object')return;const st=[node];while(st.length){const n=st.pop();if(!n||typeof n!=='object')continue;if(typeof n.type==='string')fn(n);for(const [k,v] of Object.entries(n)){if(k==='start'||k==='end'||k==='loc')continue;if(Array.isArray(v)){for(const x of v)if(x&&typeof x==='object')st.push(x);}else if(v&&typeof v==='object')st.push(v);}}}
function parse(from,src,label){let ast;try{ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'script',allowAwaitOutsideFunction:true});}catch(e){try{ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'module',allowAwaitOutsideFunction:true});}catch(e2){parseErrors.push({file:from,segment:label,error:String(e2.message)});return;}}
 visit(ast,n=>{
  // Data paths used by aliased fetchers are retained conservatively; arbitrary output names are not dependency edges.
  if(n.type==='Literal'&&typeof n.value==='string'&&/(?:weights|corpus)\.json$/i.test(n.value)){const target=cleanCandidate(from,n.value);if(target)add(from,target,'data-path-literal');}
  if(n.type==='ImportExpression'){if(n.source.type!=='Literal')dynamic.push({file:from,kind:'import-expression',offset:n.start});}
  if(n.type==='CallExpression'||n.type==='NewExpression'){
   const c=n.callee;const name=c&&c.type==='Identifier'?c.name:c&&c.type==='MemberExpression'&&!c.computed&&c.property.type==='Identifier'?c.property.name:'';
   if(['require','fetch','fetcher','importScripts','Worker','SharedWorker','register','eval','Request','addAll'].includes(name)){
    const aa=n.arguments||[];if(name==='eval'||!aa.length||aa.some(a=>a.type!=='Literal'&&!(a.type==='TemplateLiteral'&&a.expressions.length===0)))dynamic.push({file:from,kind:name,offset:n.start});
    for(const arg of aa)visit(arg,x=>{let value=null;if(x.type==='Literal'&&typeof x.value==='string')value=x.value;else if(x.type==='TemplateLiteral'&&x.expressions.length===0)value=x.quasis[0].value.cooked;if(value!==null){const target=cleanCandidate(from,value);if(target)add(from,target,'call:'+name);}});
   }
  }
 });
}
while(queue.length){const f=queue.shift();if(reached.has(f)||!all.has(f))continue;reached.add(f);if(!/\.(?:js|html|css)$/i.test(f))continue;const src=fs.readFileSync(f,'utf8');if(/\.js$/i.test(f))parse(f,src,'file');else if(/\.html$/i.test(f)){let m,i=0;const re=/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;while((m=re.exec(src))){const sm=m[1].match(/\bsrc\s*=\s*["']([^"']+)["']/i);if(sm){const p=cleanCandidate(f,sm[1]);if(p)add(f,p,'script-src');}else if(m[2].trim())parse(f,m[2],'inline-'+(++i));}const h=/<(?:link|img)\b[^>]*(?:href|src)\s*=\s*["']([^"']+)["']/gi;while((m=h.exec(src))){const p=cleanCandidate(f,m[1]);if(p)add(f,p,'html-asset');}}}
function loc(f){if(f==='milestone/runtime-audit.json'||f==='milestone/coding-runtime-audit.json')return 1;const b=fs.readFileSync(f);let count=0;for(const x of b)if(x===10)count++;return count;}
function summary(arr){return {files:arr.length,lines:arr.reduce((n,f)=>n+loc(f),0)};}
(async()=>{
 const executed=new Set(),loads=[];const original=Module._load;Module._load=function(req,parent,isMain){let resolved;try{resolved=Module._resolveFilename(req,parent,isMain);}catch(_){}if(typeof resolved==='string'&&resolved.startsWith(root+path.sep))executed.add(path.relative(root,resolved));return original.apply(this,arguments);};
 const mutant=require('../coding-mutant');const fetcher=async name=>{const p=path.resolve(root,name);if(!p.startsWith(root+path.sep))throw Error('outside workspace');loads.push(path.relative(root,p));return {ok:fs.existsSync(p),json:async()=>JSON.parse(fs.readFileSync(p,'utf8'))};};
 const inputs=['정수 배열에서 존재하지 않는 가장 작은 양의 정수를 반환해줘','자바스크립트 배열을 오른쪽으로 k칸 회전해줘','문자열 두 개의 애너그램 여부를 파이썬으로 반환해줘'];const outcomes=[];for(const prompt of inputs){const map=new Map(),store={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};try{const d=await mutant.solveMutant(prompt,{store,fetcher});outcomes.push({kind:d.kind||null,ok:!!d.ok});}catch(e){outcomes.push({error:String(e.message)});}}
 Module._load=original;
 const yes=tracked.filter(f=>reached.has(f)),no=tracked.filter(f=>!reached.has(f)),source=tracked.filter(f=>/\.(?:js|html|css|py)$/i.test(f));
 const report={scope:'all git tracked files at audit time; newline counts (wc -l), not semantic SLOC; no untracked files; the two generated reports have one newline each',entry,method:'AST traversal collects static loader-call and data-path literals, HTML assets, and service-worker cache references; syntactic reference reachability only, not proof of execution or dead code',counts:{total:summary(tracked),static_referenced:summary(yes),no_static_reference:summary(no),source_total:summary(source),source_static_referenced:summary(source.filter(f=>reached.has(f))),source_no_static_reference:summary(source.filter(f=>!reached.has(f)))},static_referenced:yes,no_static_reference:no,parseErrors,dynamic_calls:dynamic,edges,dynamic_trace:{method:'Node solveMutant on 3 fixed prompts with instrumentation; this is not the browser; module loads include code loaded but not necessarily called',prompts:inputs,outcomes,node_module_loads:[...executed].sort(),model_fetches:[...new Set(loads)].sort()}};
 console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1});
