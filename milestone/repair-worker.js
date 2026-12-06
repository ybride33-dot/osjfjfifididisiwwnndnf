'use strict';
// Child process performs bounded symbolic AST repair, not source execution.
const debuggerModule=require('../coding-debugger');
try {let raw='';process.stdin.setEncoding('utf8');process.stdin.on('data',c=>{raw+=c;if(raw.length>32000)process.exit(2);});process.stdin.on('end',()=>{try{const input=JSON.parse(raw);const result=debuggerModule.repairJS(input.code,input.examples,{maxCandidates:300,allowResynthesis:false});process.stdout.write(JSON.stringify(result));}catch(e){process.stdout.write(JSON.stringify({error:String(e.message)}));}});}catch(e){process.exitCode=1;}
