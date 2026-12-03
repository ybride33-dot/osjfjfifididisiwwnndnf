'use strict';
const assert = require('assert');
const agent = require('../jarvis-web-agent.js');

(async () => {
  const memory = {data: {}, getItem(k) {return this.data[k] || null;}, setItem(k,v) {this.data[k] = v;}};
  const profile = await agent.executeWebMission('웹파일럿 내 정보 최사장 010-1111-2222 boss@company.kr 저장해놔', {store: memory});
  assert.strictEqual(profile.profile.name, '최사장');
  assert.strictEqual(profile.profile.email, 'boss@company.kr');
  const missing = agent.analyzeHighLevelGoal('https://example.com 가서 등록까지 다 해놔', {});
  assert.strictEqual(missing.personName, '');
  assert.strictEqual(missing.phone, '');
  assert.strictEqual(missing.email, '');
  assert.strictEqual(missing.date, '');
  assert.strictEqual(missing.time, '');
  const portal = await agent.executeWebMission('세미나 신청 사이트 가서 박민수 010-7777-8888 등록까지 다 해놔', {});
  assert.strictEqual(portal.kind, 'webpilot_need_site');
  assert.strictEqual(portal.ok, false);
  assert.deepStrictEqual(portal.actions, []);

  const calls = [];
  const fetcher = async (url, options) => {
    calls.push([String(url), options]);
    if (url === 'https://conf.example.org/') return {ok:true, text:async()=>'<html><title>Conference</title><a href="/apply">참가 신청하기</a></html>'};
    if (url === 'https://conf.example.org/apply') return {ok:true, text:async()=>'<html><title>Apply</title><form action="/submit" method="post"><input name="applicant_name"><input name="phone" type="tel"><input name="email" type="email"><input type="checkbox" name="privacy_agree"><button type="submit">신청</button></form></html>'};
    return {ok:false, text:async()=>''};
  };
  const result = await agent.executeWebMission('https://conf.example.org/ 가서 이영희 010-5555-4444 참가 신청 등록까지 다 해놔', {fetcher});
  assert.strictEqual(result.stageUrl, 'https://conf.example.org/apply');
  assert(result.stageSteps.some(s => s.op === 'type' && s.value === '이영희'));
  assert(result.stageSteps.some(s => s.op === 'type' && s.value === '010-5555-4444'));
  assert(!result.stageSteps.some(s => s.op === 'click' || s.op === 'check'));
  assert(!result.stageSteps.some(s => s.value === 'pilot@example.com'));
  assert(/확인되지/.test(result.reply));
  assert(!calls.some(([url, opts]) => opts && opts.method === 'POST'));

  // A single simple same-origin POST is actually sent, once, with known values only.
  const sent = [];
  const simpleFetch = async (url, options) => {
    sent.push([String(url), options]);
    if (options && options.method === 'POST') return {ok:true, text:async()=>'{"message":"received, pending review"}'};
    return {ok:true, text:async()=>'<html><title>Apply</title><form method="post" action="/submit"><input name="applicant_name" required><input type="tel" name="phone" required><button type="submit">신청</button></form></html>'};
  };
  const done = await agent.executeWebMission('https://simple.example.org/ 가서 이영희 010-5555-4444 신청 등록까지 다 해놔', {fetcher:simpleFetch});
  assert.strictEqual(done.submissionStatus, 'responded');
  const posts = sent.filter(x => x[1] && x[1].method === 'POST');
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0][0], 'https://simple.example.org/submit');
  const body = new URLSearchParams(posts[0][1].body);
  assert.strictEqual(body.get('applicant_name'), '이영희');
  assert.strictEqual(body.get('phone'), '010-5555-4444');
  assert(/확인되지/.test(done.reply));
  const missingCalls = [];
  const missingFetcher = async (url,options) => { missingCalls.push([url,options]); return {ok:true,text:async()=>'<form method="post" action="/submit"><input name="email" type="email" required><button>신청</button></form>'}; };
  const missingRes = await agent.executeWebMission('https://simple.example.org/ 가서 신청 등록까지 다 해놔', {fetcher:missingFetcher});
  assert.strictEqual(missingRes.submissionStatus, 'blocked');
  assert(!missingCalls.some(x => x[1] && x[1].method === 'POST'));
  const unknownCalls = [];
  const uncertain = await agent.executeWebMission('https://simple.example.org/ 가서 이영희 010-5555-4444 신청 등록까지 다 해놔', {fetcher:async (url,options)=>{unknownCalls.push([url,options]); if(options && options.method === 'POST') throw Error('lost response'); return {ok:true,text:async()=>'<form method="post" action="/submit"><input name="applicant_name" required><input type="tel" name="phone" required><button>신청</button></form>'};}});
  assert.strictEqual(uncertain.submissionStatus, 'unknown');
  assert.strictEqual(unknownCalls.filter(x=>x[1] && x[1].method === 'POST').length, 1);
  assert(/중복 제출/.test(uncertain.reply));

  const requests = [];
  const fail = async (url, options) => { requests.push([String(url), options]); throw new Error('network/CORS'); };
  const submission = await agent.submitExternalFormZeroInstall({action:'https://conf.example.org/submit', method:'POST', fields:[['phone','010-5555-4444']]}, {fetcher:fail});
  assert.strictEqual(submission, null);
  assert.strictEqual(requests.length, 1, 'failed POST must not be retried as GET or sent to public relay');
  assert.strictEqual(requests[0][1].method, 'POST');
  const getRequests = [];
  await agent.submitExternalFormZeroInstall({action:'https://conf.example.org/submit', method:'GET', fields:[['phone','010-5555-4444']]}, {fetcher:async url=>{getRequests.push(String(url)); throw Error('CORS');}});
  assert.strictEqual(getRequests.length, 1, 'GET form content must not be sent to a public relay');
  const json = agent.parseExternalPageContent({body:'{"error":"registration rejected"}', isJsonPayload:true}, 'https://conf.example.org/submit');
  assert(!/등록 완료/.test(JSON.stringify(json)), 'JSON response alone is not proof of registration');
  console.log('Web-Pilot high-level draft and safety tests passed');
})().catch(err => {console.error(err); process.exitCode = 1;});
