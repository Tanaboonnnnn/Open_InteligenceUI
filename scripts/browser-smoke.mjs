import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';

const root = resolve('browser-dist');
let blockedProbeRequests = 0;
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path === '/must-not-fetch') blockedProbeRequests++;
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    const bytes = await readFile(file);
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    }).end(bytes);
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const url = `http://127.0.0.1:${server.address().port}/`;
let browser;
try {
  // Do not turn off the Chromium sandbox to get a green test.
  browser = await chromium.launch({ headless: true, chromiumSandbox: true });
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.getByRole('button', { name: 'First:0', exact: true }).click();
    await page.getByRole('button', { name: 'First:1', exact: true }).waitFor();
    assert.equal(await page.getByRole('button').count(), 1);
    assert.equal(await page.evaluate(() => window.fixture.regionCount()), 2);
    await page.evaluate(() => window.fixture.release());
    await page.getByRole('button', { name: 'Updated:1', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.fixture.unrelatedLabel()), 'Unrelated');
    assert.equal(await page.getByRole('button').count(), 1);

    await page.evaluate(() => {
      window.cspViolation = null;
      document.addEventListener('securitypolicyviolation', event => { window.cspViolation = event.effectiveDirective; });
      void fetch('/must-not-fetch').catch(() => {});
    });
    await page.waitForFunction(() => window.cspViolation === 'connect-src');
    assert.equal(blockedProbeRequests, 0, 'CSP must prevent the network request');
    assert.deepEqual(errors, []);
    await page.close();
  }

  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.getByRole('button', { name: 'First:0', exact: true }).waitFor();
  await page.waitForFunction(() => window.fixture.waiting());
  await page.evaluate(() => { window.fixture.unmount(); window.fixture.release(); });
  await page.waitForFunction(() => window.fixture.finished());
  assert.equal(await page.getByRole('button').count(), 0);
  assert.equal(await page.evaluate(() => window.fixture.regionCount()), 1);
  assert.equal(await page.evaluate(() => window.fixture.unrelatedLabel()), 'Unrelated');
  assert.deepEqual(errors, []);
  await page.close();
  const nested = await browser.newPage();
  nested.setDefaultTimeout(10000);
  await nested.goto(url + '?mode=progressive');
  await nested.locator('[data-openui-preview]').getByText('Nested preview', { exact: true }).waitFor();
  assert.equal(await nested.getByRole('button').count(), 0);
  assert.equal(await nested.evaluate(() => window.fixture.regionCount()), 1);
  await nested.waitForFunction(() => window.fixture.waiting());
  await nested.evaluate(() => window.fixture.release());
  await nested.getByRole('button', { name: 'Ready:0', exact: true }).waitFor();
  assert.equal(await nested.locator('[data-openui-preview]').count(), 0);
  assert.equal(await nested.evaluate(() => window.fixture.regionCount()), 2);
  await nested.close();
  const resource = await browser.newPage();
  resource.setDefaultTimeout(10000);
  await resource.goto(url + '?mode=resource');
  await resource.getByText('pending', { exact: true }).waitFor();
  await resource.waitForFunction(() => window.fixture.resourceCalls() === 1);
  await resource.evaluate(() => window.fixture.release());
  await resource.getByText('Resource ready', { exact: true }).waitFor();
  assert.equal(await resource.evaluate(() => window.fixture.resourceCalls()), 1);
  await resource.close();
  const cancelledResource = await browser.newPage();
  cancelledResource.setDefaultTimeout(10000);
  await cancelledResource.goto(url + '?mode=resource');
  await cancelledResource.waitForFunction(() => window.fixture.resourceCalls() === 1);
  await cancelledResource.evaluate(() => { window.fixture.unmount(); window.fixture.release(); });
  await cancelledResource.waitForFunction(() => window.fixture.resourceFinished());
  assert.equal(await cancelledResource.evaluate(() => window.fixture.resourceAborted()), true);
  assert.equal(await cancelledResource.evaluate(() => window.fixture.regionCount()), 1);
  assert.equal(await cancelledResource.locator('#root').textContent(), '');
  await cancelledResource.close();
  const broken = await browser.newPage();
  broken.setDefaultTimeout(10000);
  await broken.goto(url + '?mode=error');
  await broken.getByText('Host fallback', { exact: true }).waitFor();
  assert.equal(await broken.evaluate(() => window.fixture.regionCount()), 1);
  await broken.close();
  console.log('PASS: real Chromium desktop/mobile region updates, nested inert preview, resource lifecycle, render boundary, state, cancellation, scope and CSP');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
