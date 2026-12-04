'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const cp = require('node:child_process');
const arch = require('../coding-architect.js');
const web = require('../jarvis-web-agent.js');

function auditBundle(bundle) {
  if (!bundle || typeof bundle['index.html'] !== 'string') return false;
  const html = bundle['index.html'];
  const links = [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="\.\/([^"/]+)"/g)].map(m=>m[1]);
  return links.length === 2 && links.every(name => typeof bundle[name] === 'string' && bundle[name].length > 0) && !/<style>|<script>/.test(html);
}
for (const request of ['칸반 보드 프로젝트 전체 구조 만들어줘','마크다운 에디터 프로젝트 만들어줘','차트 대시보드 프로젝트 만들어줘']) {
  const p=arch.synthesizeProject(request);
  assert(p && p.ok,request);
  assert(auditBundle(p.bundle),request+': linked assets');
  const bad={...p.bundle};delete bad[`${p.slug}-app.js`];
  assert.equal(auditBundle(bad),false,'auditor must reject missing JS');
  assert.doesNotThrow(()=>new vm.Script(p.bundle[`${p.slug}-app.js`]));
  const bytes=web.makeZipBytes(Object.entries(p.bundle).map(([name,content])=>({name,content})));
  // Independently parse central directory and CRC using Python's standard library.
  const py=cp.spawnSync('python3',['-c',"import base64,io,json,sys,zipfile\nz=zipfile.ZipFile(io.BytesIO(base64.b64decode(sys.stdin.read())))\nassert z.testzip() is None\nprint(json.dumps({n:z.read(n).decode('utf8') for n in z.namelist()},ensure_ascii=False))"],{input:Buffer.from(bytes).toString('base64'),encoding:'utf8',timeout:10000});
  assert.equal(py.status,0,py.stderr);
  assert.deepEqual(JSON.parse(py.stdout),p.bundle,'zip contains exact linked files');
}
// Run the linked Kanban JS with a small DOM/storage double and check actual add/delete state.
const kanban=arch.synthesizeProject('칸반 보드 프로젝트 전체 구조 만들어줘');
const elements={inp:{value:''},'col-TODO':{innerHTML:''},'col-DOING':{innerHTML:''},'col-DONE':{innerHTML:''}};
const data={};
const context=vm.createContext({document:{getElementById:id=>elements[id]},localStorage:{getItem:k=>data[k]||null,setItem:(k,v)=>{data[k]=v;}},Date});
vm.runInContext(kanban.bundle['kanban-pro-app.js'],context,{timeout:1000});
elements.inp.value='테스트 작업';vm.runInContext('addCard()',context,{timeout:1000});
assert.match(elements['col-TODO'].innerHTML,/테스트 작업/);
let cards=JSON.parse(data['jvs-kanban-v7']);let id=cards.find(x=>x.title==='테스트 작업').id;
context.cardId=id;vm.runInContext('step(cardId)',context,{timeout:1000});
assert.match(elements['col-DOING'].innerHTML,/테스트 작업/);
vm.runInContext('del(cardId)',context,{timeout:1000});
assert(!JSON.parse(data['jvs-kanban-v7']).some(x=>x.id===id));
const mutantSrc=require('node:fs').readFileSync('coding-mutant.js','utf8');
assert(mutantSrc.includes('bundle: proj.bundle'));
console.log('PASS: three linked project bundles, independent ZIP reader, missing-file control and Kanban actions (DOM double)');
