#!/usr/bin/env node
/* J.A.R.V.I.S Local Playwright Browser Bridge (Optional PC/Termux Companion on 127.0.0.1:17777, Zero eval) */
'use strict';

const http = require('http');
const PORT = Number(process.env.JVS_BRIDGE_PORT || 17777);

let browser = null;
let page = null;

async function ensurePage() {
  if (page && !page.isClosed()) return page;
  let pw = null;
  try { pw = require('playwright'); } catch (_) {
    throw new Error('로컬 브릿지 실행에는 playwright 패키지가 필요합니다: npm i playwright && npx playwright install chromium');
  }
  if (!browser) {
    browser = await pw.chromium.launch({ headless: process.env.HEADLESS === '1' });
  }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  page = await ctx.newPage();
  return page;
}

async function runMissionOnPlaywright(mission) {
  const pg = await ensurePage();
  const steps = Array.isArray(mission && mission.steps) ? mission.steps : [];
  const logs = [];
  for (const st of steps) {
    if (st.op === 'goto' && st.url) {
      await pg.goto(st.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
      logs.push('이동 완료: ' + st.url);
    } else if (st.op === 'type') {
      const loc = pg.locator('input:visible, textarea:visible').first();
      await loc.fill(String(st.value || ''));
      if (st.submit) await loc.press('Enter');
      await pg.waitForTimeout(600);
      logs.push('입력 완료: "' + st.value + '"' + (st.submit ? ' + Enter' : ''));
    } else if (st.op === 'click') {
      const btn = pg.getByText(String(st.targetHint || ''), { exact: false }).first();
      await btn.click({ timeout: 5000 });
      await pg.waitForTimeout(500);
      logs.push('클릭 완료: [' + st.targetHint + ']');
    }
  }
  const extracted = await pg.evaluate(() => ({
    url: location.href,
    title: document.title,
    headings: Array.from(document.querySelectorAll('h1, h2, h3')).slice(0, 6).map(x => (x.innerText || '').trim()).filter(Boolean),
    paragraphs: Array.from(document.querySelectorAll('main p, article p, p, li')).map(x => (x.innerText || '').trim()).filter(t => t.length >= 10).slice(0, 6),
    tables: []
  }));
  return { ok: true, transport: 'local_daemon', logs, extracted };
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  if (req.url === '/ping') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, bridge: 'jarvis-playwright-bridge', version: '1.0.0' }));
    return;
  }
  if (req.method === 'POST' && req.url === '/exec') {
    let body = '';
    req.on('data', c => { if (body.length < 250000) body += c; });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const out = await runMissionOnPlaywright(payload.mission);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      } catch (err) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: String(err && err.message ? err.message : err) }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end('Not Found');
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log('[J.A.R.V.I.S Browser Bridge] Listening on http://127.0.0.1:' + PORT);
  });
}

module.exports = { server };
