// Smoke test: serve the folder, load the game in headless Chromium, and check
// that it starts without errors and that the faces move.
// Run from the repository root: node tests/smoke.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function serve() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
    if (!file.startsWith(ROOT + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

(async () => {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const failures = [];

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('console', (m) => { if (m.type() === 'error') failures.push('console error: ' + m.text()); });
    page.on('pageerror', (e) => failures.push('page error: ' + e.message));
    page.on('requestfailed', (r) => failures.push('request failed: ' + r.url()));
    page.on('response', (r) => { if (r.status() >= 400) failures.push(`HTTP ${r.status()}: ${r.url()}`); });

    await page.goto(url);
    await page.waitForTimeout(500);

    const size = await page.evaluate(() => {
      const c = document.getElementById('game');
      return { w: c.width, h: c.height };
    });
    if (size.w === 0 || size.h === 0) failures.push(`canvas has no size: ${size.w}x${size.h}`);

    if (!(await page.locator('#title').isVisible())) failures.push('title screen is not shown on load');
    if (await page.locator('#music-toggle').count()) failures.push('music toggle should not exist');
    if (await page.evaluate(() => !document.getElementById('music').paused)) failures.push('music played before the start click');

    await page.click('#title');
    if (await page.locator('#title').isVisible()) failures.push('title screen still shown after the start click');
    // The title screen covers the canvas, so check movement after it is gone.
    const before = await page.locator('#game').screenshot();
    await page.waitForTimeout(300);
    const after = await page.locator('#game').screenshot();
    if (before.equals(after)) failures.push('canvas did not change between frames: nothing is moving');

    const music_ = await page.evaluate(() => {
      const a = document.getElementById('music');
      return { paused: a.paused, time: a.currentTime };
    });
    if (music_.paused) console.warn('note: music not playing after start (headless audio may be unavailable)');

    const musicSrc = await page.evaluate(() => document.querySelector('#music source').src);
    const music = await page.request.get(musicSrc);
    if (!music.ok()) failures.push(`music file not served: HTTP ${music.status()}`);
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error('Smoke test FAILED:\n- ' + failures.join('\n- '));
    process.exit(1);
  }
  console.log('Smoke test passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
