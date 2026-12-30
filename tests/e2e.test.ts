// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { chromium, firefox, webkit, type Browser, type BrowserContext, type Page } from 'playwright';

const dir = mkdtempSync(join(tmpdir(), 'symbolens-'));
const html = readFileSync('dist/index.html');
const server = createServer((_q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(html));
// BROWSER=firefox or BROWSER=webkit runs the same tests elsewhere. Clipboard checks need Chromium.
const name = process.env.BROWSER ?? 'chromium', engine = { chromium, firefox, webkit }[name] ?? chromium;
let browser: Browser, context: BrowserContext, page: Page, url = '', problems: string[] = [], requests: string[] = [];

before(async () => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  browser = await engine.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
});
after(async () => { await browser?.close(); server.close(); });
async function fresh(options: Parameters<Browser['newContext']>[0] = {}, hash = ''): Promise<void> {
  await context?.close();
  context = await browser.newContext({ viewport: { width: 1360, height: 840 }, ...(name === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}), ...options });
  page = await context.newPage(); problems = []; requests = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('dialog', (d) => { problems.push(`dialog ${d.message()}`); void d.dismiss(); });
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url())) requests.push(r.url()); });
  await page.goto(url + hash);
  await page.waitForSelector('html[data-ready]');
}
const setTex = async (s: string): Promise<void> => { await page.fill('#tex', s); await page.waitForTimeout(220); };
const save = async (kind: string): Promise<string> => {
  await page.click('#export');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click(`[data-export=${kind}]`)]);
  const path = join(dir, `${kind}-${Math.random()}.${kind.replace(/\d/, '')}`);
  await d.saveAs(path);
  return path;
};
const openText = (name: string, body: string) => page.setInputFiles('#file', { name, mimeType: 'text/plain', buffer: Buffer.from(body) });
const doc = (latex: string, notes: [string, string][]) => ({ format: 'symbolens', version: 1, latex, annotations: notes.map(([t, label]) => ({ target: { latex: t }, label })) });

test('every example renders and keeps all of its labels', async () => {
  await fresh();
  const n = await page.locator('#examples option').count() - 2;
  assert.equal(n, 12);
  for (let i = 0; i < n; i++) {
    await page.selectOption('#examples', String(i));
    assert.equal(await page.locator('.lost').count(), 0, `example ${i}`);
    assert.equal(await page.locator('#paper [data-label]').count(), await page.locator('#items li').count());
  }
  assert.deepEqual(problems, []);
  assert.deepEqual(requests, [url], 'only the page itself is requested');
});

test('30 kinds of LaTeX render, and the intended part can be labeled', async () => {
  await fresh();
  const cases: [string, string][] = [
    ['\\frac{a+b}{c}', 'a+b'], ['x_{i_j}', 'i_j'], ['x^{2^{n}}', '2^{n}'], ['x_i^2', 'x_i^2'], ['\\sqrt{x+1}', 'x+1'], ['\\sqrt[3]{x}', 'x'],
    ['\\sum_{i=1}^{n} a_i', 'a_i'], ['\\prod_{k} b_k', 'b_k'], ['\\int_0^1 f(x)\\,dx', 'f(x)'], ['\\oint_C F', 'F'], ['\\lim_{x\\to 0} g(x)', 'g(x)'],
    ['\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', 'c'], ['\\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\end{bmatrix}', '1'],
    ['\\begin{aligned} y &= mx + b \\\\ z &= 2y \\end{aligned}', 'mx+b'], ['\\begin{cases} 1 & x>0 \\\\ 0 & x\\le 0 \\end{cases}', 'x>0'],
    ['\\hat{y} + \\bar{x}', '\\bar{x}'], ['\\vec{v}\\cdot\\vec{w}', '\\vec{w}'], ['\\alpha\\beta\\Gamma', '\\beta'], ['a \\pm b \\times c', 'b\\times c'],
    ['\\left( \\frac{1}{n} \\right)^2', '\\frac{1}{n}'], ['\\left[ x \\right]', 'x'], ['p(x) \\text{ if } x > 0', 'x>0'], ['\\operatorname{rank}(A)', '\\operatorname{rank}(A)'],
    ['\\binom{n}{k}', 'k'], ['\\overbrace{a+b}^{c}', 'a+b'], ['\\mathbb{E}[X]', '\\mathbb{E}[X]'], ['\\mathcal{L}(\\theta)', '\\theta'], ['\\boldsymbol{x}^T y', 'y'],
    ['\\langle \\psi | \\phi \\rangle', '\\phi'], ['\\frac{\\partial f}{\\partial x}', '\\partial f'],
  ];
  assert.equal(cases.length, 30);
  const failed: string[] = [];
  for (const [latex, target] of cases) {
    await openText('a.json', JSON.stringify(doc(latex, [[target, 'note']])));
    await page.waitForFunction((l) => (document.getElementById('tex') as HTMLTextAreaElement).value === l, latex);
    if (await page.locator('.lost').count() || await page.locator('#paper [data-label]').count() !== 1 || await page.textContent('#error')) failed.push(`${latex} -> ${target}`);
  }
  assert.deepEqual(failed, []);
  assert.deepEqual(problems, []);
});

test('a person can label a symbol with the mouse, grow the selection and undo', async () => {
  await fresh();
  await setTex('E = mc^2');
  assert.equal(await page.locator('.lost').count(), 4, 'old labels are kept and marked, not deleted');
  await page.selectOption('#examples', 'blank');
  await setTex('E = mc^2');
  const c = page.locator('#paper [data-leaf]').nth(3);
  await c.click(); assert.equal(await page.textContent('#popTex'), 'c');
  await c.click(); assert.equal(await page.textContent('#popTex'), 'c^2');
  await page.fill('#popText', 'speed of light, squared');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#items li').count(), 1);
  await page.keyboard.press('Control+z'); assert.equal(await page.locator('#items li').count(), 0);
  await page.keyboard.press('Control+Shift+z'); assert.equal(await page.locator('#items li').count(), 1);
  await setTex('E^2 = (mc^2)^2 + p^2');
  assert.equal(await page.locator('.lost').count(), 0, 'the label follows its symbol');
  await setTex('\\frac{a}{');
  assert.ok((await page.textContent('#error'))!.length > 3);
  assert.equal(await page.locator('#paper [data-leaf]').count() > 5, true, 'the last good figure stays');
});

test('a person can do the same with the keyboard only', async () => {
  await fresh();
  await page.selectOption('#examples', 'blank');
  await setTex('E = mc^2');
  await page.focus('#paper');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  await page.keyboard.type('speed squared'); await page.keyboard.press('Enter');
  assert.equal(await page.locator('#items .txt').textContent(), 'speed squared');
  const before = await page.locator('#paper').getAttribute('viewBox');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowDown');
  assert.notEqual(await page.locator('#paper').getAttribute('viewBox'), before);
  await page.keyboard.press('Delete');
  assert.equal(await page.locator('#items li').count(), 0);
});

test('labels can be dragged, and work survives a reload', async () => {
  await fresh();
  const tag = page.locator('#paper [data-move]').first(), b = (await tag.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + 10); await page.mouse.down();
  await page.mouse.move(b.x + 70, b.y + 50, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('symbolens.v1')!));
  assert.ok(stored.annotations[0].dx > 20 && stored.annotations[0].dy > 20);
  await page.reload(); await page.waitForSelector('html[data-ready]');
  await page.waitForTimeout(400);
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('symbolens.v1')!)), stored);
});

test('exports are valid, clean and can be reopened', async () => {
  await fresh();
  await page.locator('#items button').first().click();
  const svg = readFileSync(await save('svg'), 'utf8');
  assert.ok(!/transparent|<rect[^>]*rx/.test(svg) && !svg.includes('#7a5cf0'), 'no editor marks');
  assert.ok(!/<text|<script|foreignObject|href=|data-|currentColor|class=|style=/.test(svg), 'outlines only, nothing active');
  await page.selectOption('#examples', '3');
  await openText('figure.svg', svg);
  await page.waitForFunction(() => (document.getElementById('tex') as HTMLTextAreaElement).value.startsWith('P(H'));
  const json = JSON.parse(readFileSync(await save('json'), 'utf8'));
  assert.equal(json.annotations.length, 4);
  const png = readFileSync(await save('png2'));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const pdf = await save('pdf');
  assert.ok(readFileSync(pdf).subarray(0, 8).toString().startsWith('%PDF-1.4'));
  if (existsSync('/usr/local/bin/pdflatex') || existsSync('/usr/bin/pdflatex')) {
    writeFileSync(join(dir, 'paper.tex'), `\\documentclass{article}\\usepackage{graphicx}\\begin{document}\\includegraphics[width=\\linewidth]{${pdf}}\\end{document}`);
    assert.match(execFileSync('pdflatex', ['-interaction=nonstopmode', '-output-directory', dir, join(dir, 'paper.tex')], { encoding: 'utf8' }), /Output written/);
  }
  if (name === 'chromium') {
    await page.click('#export'); await page.click('[data-export=copy]');
    await page.waitForFunction(() => document.getElementById('status')!.textContent === 'Image copied');
  }
  assert.deepEqual(problems, []);
});

test('hostile files, links and LaTeX cannot run code or reach the network', async () => {
  await fresh();
  const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  await openText('a.json', JSON.stringify(doc('x', [['x', evil]])));
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#items img, #items script, #paper image, #paper script').count(), 0);
  await openText('a.svg', `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(3)"><script>alert(4)</script><metadata id="symbolens">${JSON.stringify(doc('y', [['y', 'ok']]))}</metadata></svg>`);
  await page.waitForTimeout(200);
  for (const t of ['\\href{javascript:alert(5)}{x}', '\\require{html}\\style{background:url(https://example.com)}{x}', '\\unicode{x3c}', '\\class{a}{x}', '\\cssId{a}{x}', '\\includegraphics{https://example.com/a.png}', '\\def\\x{\\x\\x}\\x', '\\newcommand{\\a}{\\a}\\a']) {
    await setTex(t);
    assert.ok(await page.textContent('#error'), `refused: ${t}`);
  }
  assert.equal(await page.locator('#paper a, #paper image, #paper foreignObject').count(), 0);
  const blocked = await page.evaluate(() => fetch('https://example.com').then(() => false, () => true));
  assert.ok(blocked, 'the security policy blocks connections');
  assert.ok(!problems.some((p) => p.startsWith('dialog')), problems.join());
  assert.deepEqual(requests, [url]);
  for (const bad of ['{"a":', '{}', 'null', '<svg xmlns="http://www.w3.org/2000/svg"/>', '<svg']) { await openText('b', bad); await page.waitForTimeout(60); assert.ok((await page.textContent('#status'))!.length > 5, bad); }
});

test('share links restore the figure, and damaged links are harmless', { skip: name !== 'chromium' }, async () => {
  await fresh();
  await page.selectOption('#examples', '4'); await page.click('#share');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await fresh({}, link.slice(url.length));
  assert.match(await page.inputValue('#tex'), /theta/);
  assert.equal(new URL(page.url()).hash, '', 'the figure does not stay in the address bar');
  await fresh({}, '#d=%%%broken');
  assert.equal(await page.textContent('#status'), 'This share link is damaged');
});

test('math inside labels is drawn in full, beyond an equals sign', async () => {
  await fresh();
  await openText('a.json', JSON.stringify(doc('x', [['x', 'where $a = b + c$']])));
  await page.waitForTimeout(150);
  assert.equal(await page.locator('#paper [data-move] [data-latex="c"]').count(), 1);
  await page.selectOption('#examples', '0');
  assert.equal(await page.locator('#items .sym').first().locator('[data-mml-node=mi],[data-mml-node=mo]').count(), 6);
});

test('Chinese labels use a disclosed image PDF', async () => {
  await fresh();
  await openText('a.json', JSON.stringify(doc('P(A)', [['P(A)', '先验概率 $p$']])));
  await page.waitForTimeout(150);
  assert.ok(await page.locator('#paper text').count() > 0);
  await page.click('#export');
  assert.match((await page.textContent('[data-export=pdf]'))!, /4× image PDF/);
  await page.keyboard.press('Escape');
  const out = readFileSync(await save('pdf'));
  assert.ok(out.includes('/Subtype /Image'));
  assert.ok(out.includes('%%EOF'));
});

test('no accessibility violations in light, dark, dialogs and phone views', async () => {
  const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  for (const o of [{}, { colorScheme: 'dark' as const }, { viewport: { width: 390, height: 844 } }]) {
    await fresh({ ...o, bypassCSP: true });
    await page.evaluate(axe);
    for (const act of ['', '#items button', '#tabStyle', '#export']) {
      if (act) await page.locator(act).first().click();
      await page.waitForTimeout(160);
      const found = await page.evaluate(async () => (await (window as unknown as { axe: { run: (o: object) => Promise<{ violations: { id: string; nodes: { html: string; failureSummary: string }[] }[] }> } }).axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140) + n.failureSummary.slice(0, 200)).join(' | ')}`));
      assert.deepEqual(found, [], `${JSON.stringify(o)} ${act}`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling');
  }
});

test('redrawing eight labels takes under 100 ms', async () => {
  await fresh();
  await openText('a.json', JSON.stringify(doc('a+b+c+d+e+f+g+h', [...'abcdefgh'].map((c) => [c, `meaning of ${c}`]))));
  await page.waitForTimeout(200);
  const ms = await page.evaluate(() => { const b = document.getElementById('labelSize') as HTMLInputElement, t: number[] = []; for (let i = 0; i < 15; i++) { const s = performance.now(); b.value = String(15 + i % 5); b.dispatchEvent(new Event('input')); t.push(performance.now() - s); } return t.sort((x, y) => x - y)[7]; });
  assert.ok(ms < 100, `${ms} ms`);
  console.log(`# median redraw ${ms.toFixed(1)} ms`);
});

test('immediate export applies pending edits and rejects stale artwork', async () => {
  await fresh();
  await page.evaluate(() => {
    const tex = document.querySelector<HTMLTextAreaElement>('#tex')!;
    tex.value = '\\frac{a}{';
    tex.dispatchEvent(new Event('input'));
    document.getElementById('export')!.click();
  });
  assert.ok(await page.isDisabled('[data-export=svg]'));
  assert.ok(await page.isEnabled('[data-export=json]'));
  assert.equal(await page.locator('#proof svg').count(),0);
});

test('presentation presets undo and metadata exclusion', async () => {
  await fresh();
  await page.click('#tabStyle');
  const before = await page.inputValue('#labelSize');
  await page.click('#presets [data-look=night]');
  assert.equal(await page.inputValue('#labelSize'),'22');
  await page.click('#undo');
  assert.equal(await page.inputValue('#labelSize'),before);
  await page.click('#export');
  await page.uncheck('#embed');
  await page.keyboard.press('Escape');
  const artwork = readFileSync(await save('svg'),'utf8');
  assert.doesNotMatch(artwork, /<metadata|belief|P\(H/);
});

test('closing immediately keeps the final keystroke', async () => {
  await fresh();
  await page.fill('#tex','x+y=42');
  await page.reload();
  await page.waitForSelector('html[data-ready=true]');
  assert.equal(await page.inputValue('#tex'),'x+y=42');
});
