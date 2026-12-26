/* Exercise the hosted artifact at a real project subpath, never against a PVE host. */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

async function run() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'orbit-pages-test-'));
  let server, browser;
  try {
    const dest = path.join(temp, 'site');
    execFileSync('python3', [path.resolve(__dirname, '../build_pages.py'), dest]);
    const html = await fs.readFile(path.join(dest, 'index.html'));
    server = http.createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/Orbit/') {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    });
    await new Promise((ok, reject) => server.once('error', reject).listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${server.address().port}/Orbit/`;
    browser = await chromium.launch({
      ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
      args: ['--disable-background-networking', '--disable-sync', '--no-first-run']
    });
    for (const [width, language] of [[320, 'ru'], [390, 'en'], [1280, 'en']]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        const unexpected = [], errors = [], reqs = [];
        await ctx.route('**/*', route => {
          const req = route.request();
          if (req.url() === base && req.method() === 'GET' && req.resourceType() === 'document') {
            reqs.push(req.url()); return route.continue();
          }
          unexpected.push(req.url()); return route.abort();
        });
        await ctx.routeWebSocket('**/*', ws => { unexpected.push(ws.url()); ws.close(); });
        const page = await ctx.newPage();
        page.on('pageerror', e => errors.push(String(e)));
        await page.goto(base + '#' + language);
        await page.locator('#rows .guest').nth(7).waitFor();
        assert.equal(await page.locator('html').getAttribute('lang'), language);
        const firstMode = await page.locator('html').getAttribute('data-mode');
        const otherLanguage = language === 'ru' ? 'en' : 'ru';
        await page.locator('[data-lang=' + otherLanguage + ']').click();
        await page.locator('#theme').click();
        await page.locator('[data-mode-choice=' + (firstMode === 'dark' ? 'light' : 'dark') + ']').click();
        await page.locator('#apply').click();
        await page.locator('#rows .guest').first().click();
        await page.locator('#guest-monitor').click();
        await page.locator('#monitor:not([hidden])').waitFor();
        await page.locator('[data-page=drivers]').click();
        await page.locator('#driver-state').selectOption('missing');
        assert.equal(await page.locator('#devices .device').count(), 1);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'Horizontal overflow at ' + width);
        assert.deepEqual(await ctx.storageState(), { cookies: [], origins: [] });
        await page.reload();
        await page.locator('#rows .guest').nth(7).waitFor();
        assert.equal(await page.locator('html').getAttribute('lang'), language);
        assert.equal(await page.locator('html').getAttribute('data-mode'), firstMode);
        assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
        assert.deepEqual(unexpected, []); assert.deepEqual(errors, []);
        assert.deepEqual(reqs, [base, base]);
      } finally { await ctx.close(); }
    }
    console.log('PASS hosted Orbit Web preview: EN/RU, subpath, mobile and desktop, no saved preferences or subrequests.');
  } finally {
    if (browser) await browser.close();
    if (server && server.listening) await new Promise(resolve => server.close(resolve));
    await fs.rm(temp, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
