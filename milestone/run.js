'use strict';
/* Linux-only, offline fixed-suite evaluator. This is defense in depth, NOT a security boundary
 * for arbitrary hostile code. Only use with the repository's own fixed prompts. */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');const solver=require('../coding-mutant');
const root=path.resolve(__dirname,'..');process.chdir(root);
const file=fs.readFileSync(path.join(__dirname,'benchmark-50.json'));const suite=JSON.parse(file);
const fetcher=async name=>{const p=path.resolve(root,name);if(!p.startsWith(root+path.sep))throw Error('outside workspace');return {ok:fs.existsSync(p),json:async()=>JSON.parse(fs.readFileSync(p,'utf8'))};};
const nodeCode=`const fs=require('fs'),vm=require('vm');const input=JSON.parse(fs.readFileSync(0,'utf8'));const ctx=vm.createContext({});try{vm.runInContext(input.code,ctx,{timeout:300});if(typeof ctx.solution!=='function')throw Error('solution not found');const results=[];for(const t of input.tests){ctx.args=t.args;try{const v=vm.runInContext('solution(...args)',ctx,{timeout:200});results.push(v===undefined?{error:'undefined'}:{value:v});}catch(e){results.push({error:String(e.message),type:e.name});}}console.log(JSON.stringify(results));}catch(e){console.log(JSON.stringify({error:String(e.message),type:e.name}));}`;
const pyCode=`import sys,json,signal,contextlib,io\np=json.load(sys.stdin)\ntry:\n ns={}\n with contextlib.redirect_stdout(io.StringIO()): exec(p['code'],ns)\n f=ns.get('solution')\n if not callable(f): raise Exception('solution not found')\n out=[]\n for t in p['tests']:\n  try:\n   with contextlib.redirect_stdout(io.StringIO()): v=f(*t['args'])\n   out.append({'value':v})\n  except Exception as e: out.append({'error':str(e),'type':type(e).__name__})\n print(json.dumps(out,allow_nan=False))\nexcept BaseException as e: print(json.dumps({'error':str(e),'type':type(e).__name__}))`;
const shell=`set -eu
base=$(mktemp -d)
cleanup(){ cd /; umount "$base/usr" 2>/dev/null || :; umount "$base" 2>/dev/null || :; rmdir "$base" 2>/dev/null || :; }
trap cleanup EXIT
mount -t tmpfs -o size=8M tmpfs "$base"
mkdir "$base/usr"
mount --bind /usr "$base/usr"
mount -o remount,bind,ro "$base/usr"
ln -s usr/lib "$base/lib"; ln -s usr/lib64 "$base/lib64"
cd "$base"
ulimit -t 3; ulimit -f 1024; ulimit -n 32
/usr/sbin/chroot "$base" /usr/bin/setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs "$@"
`;
function check(lang,code,tests){
 const command=lang==='js'?['/usr/local/bin/node','-e',nodeCode]:['/usr/bin/python3','-I','-S','-c',pyCode];
 const r=cp.spawnSync('unshare',['--user','--map-root-user','--net','--mount','--pid','--fork','sh','-c',shell,'bench',...command],{input:JSON.stringify({code,tests}),encoding:'utf8',timeout:6000,maxBuffer:1024*1024});
 if(r.error&&r.error.code==='ETIMEDOUT')return {pass:false,reason:'execution time limit'};
 if(r.error||[125,126,127].includes(r.status)){const e=Error('runner infrastructure failure: '+(r.error?r.error.message:String(r.stderr).slice(0,160)));e.infrastructure=true;throw e;}
 if(r.status!==0)return {pass:false,reason:'execution exit '+r.status};
 let values;try{values=JSON.parse(r.stdout)}catch(e){return {pass:false,reason:'invalid runner output'}}
 if(!Array.isArray(values)||values.length!==tests.length)return {pass:false,reason:values.error||'wrong output count',type:values.type||null};
 for(let i=0;i<tests.length;i++){if(!Object.prototype.hasOwnProperty.call(values[i],'value')||!isDeepStrictEqual(values[i].value,tests[i].output))return {pass:false,reason:'case '+(i+1),actual:values[i],expected:tests[i].output};}
 return {pass:true};
}
function controls(){const tests=[{args:[1,2],output:3},{args:[-7,2],output:-5}];for(const [lang,pos,neg] of [['js','function solution(a,b){return a+b}','function solution(a,b){return a-b}'],['py','def solution(a,b):\n return a+b','def solution(a,b):\n return a-b']]){const a=check(lang,pos,tests),b=check(lang,neg,tests);if(!a.pass||b.pass||!/^case /.test(b.reason||''))throw Error(lang+' control failed: '+JSON.stringify({positive:a,negative:b}));}return {positive:'pass in JS/Python',negative:'rejected in JS/Python'};}
if(require.main===module)(async()=>{if(suite.cases.length!==50||new Set(suite.cases.map(c=>c.id)).size!==50)throw Error('suite is not 50 distinct IDs');const ctrl=controls();if(process.argv.includes('--controls')){console.log(JSON.stringify(ctrl));return;}
 const results=[];for(const task of suite.cases){const row={id:task.id};for(const lang of ['js','py']){try{const d=await solver.solveMutant(task.prompt+(lang==='js'?' 자바스크립트로 solution 함수를 작성해줘':' 파이썬으로 solution 함수를 작성해줘'),{fetcher});const code=lang==='js'?d.jsCode:d.pyCode;row[lang]=d.ok&&typeof code==='string'?check(lang,code,task.tests):{pass:false,reason:'no emitted code',kind:d.kind};}catch(e){if(e.infrastructure)throw e;row[lang]={pass:false,reason:String(e.message).slice(0,180)};}}results.push(row);}
 const report={suite_sha256:crypto.createHash('sha256').update(file).digest('hex'),controls:ctrl,attempts:1,debug_attempted:false,milestone_passed:false,note:'Existing data is not a blind holdout; generated code was executed in a Linux namespace with restricted rootfs. General automatic debugging was not exercised. See README.',total:results.length,js_pass:results.filter(x=>x.js.pass).length,py_pass:results.filter(x=>x.py.pass).length,both_pass:results.filter(x=>x.js.pass&&x.py.pass).length,results};console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});

module.exports={check,controls};
