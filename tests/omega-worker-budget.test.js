'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('/* Omega-Mutant v6 Zero-Jank WebWorker Bridge');
const end=html.indexOf('</script>',start);
assert(start>=0 && end>start);
const code=html.slice(start,end);
let timeoutCb, workers=[], fallbackCalls=0;
class FakeWorker {
  constructor(){this.terminated=false;workers.push(this);}
  postMessage(m){this.last=m;}
  terminate(){this.terminated=true;}
}
const context=vm.createContext({
  window:{}, Worker:FakeWorker,
  localStorage:{getItem(){return null;},setItem(){},removeItem(){}},
  document:{documentElement:{dataset:{}},addEventListener(){},hidden:false},
  JVSOmegaMutant:{getPersona(){return 'jarvis';},async solveMutant(){fallbackCalls++;return {ok:true};}},
  setTimeout(fn){timeoutCb=fn;return 1;},clearTimeout(){},setInterval(){},clearInterval(){},console
});
vm.runInContext(code,context);
(async()=>{
  const p=context.window.runMutantWorker('solve_mutant','긴 문제');
  assert.equal(workers.length,1);
  timeoutCb();
  const result=await p;
  assert.equal(result.ok,false);
  assert.equal(result.kind,'worker_failed');
  assert.match(result.reply,/시간 제한/);
  assert.equal(workers[0].terminated,true);
  assert.equal(fallbackCalls,0,'do not retry expensive work on the main thread');
  const p2=context.window.runMutantWorker('solve_mutant','다음 문제');
  assert.equal(workers.length,2,'worker should be restarted after timeout');
  const second=workers[1];
  second.onmessage({data:{id:second.last.id,ok:true,result:{ok:true,code:'done'}}});
  assert.equal((await p2).code,'done');
  assert.match(html,/omega_example_conflict/,'conflicting examples must be surfaced in chat');
  console.log('PASS worker timeout terminates computation, reports failure and restarts without main-thread retry');
})().catch(e=>{console.error(e);process.exitCode=1;});
