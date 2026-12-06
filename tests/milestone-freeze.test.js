'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const raw=fs.readFileSync('milestone/benchmark-50.json'),suite=JSON.parse(raw),baseline=JSON.parse(fs.readFileSync('milestone/baseline.json'));
const hash=crypto.createHash('sha256').update(raw).digest('hex');assert.equal(hash,'70908f3d932eaa594a3c09fc88ebc9cf212d1eb42a6baffdabaada76d715b302');assert.equal(suite.cases.length,50);assert.equal(new Set(suite.cases.map(c=>c.id)).size,50);
for(const c of suite.cases){assert(c.prompt&&c.tests.length>=2);for(const t of c.tests)assert(Array.isArray(t.args)&&Object.hasOwn(t,'output'));}
assert.equal(baseline.suite_sha256,hash);assert.equal(baseline.total,50);assert.equal(baseline.milestone_passed,false);assert.equal(baseline.debug_attempted,false);assert.equal(baseline.controls.negative,'rejected in JS/Python');console.log('PASS frozen milestone integrity and recorded control status (does not run the benchmark)');
