// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_STYLE, PALETTE, fromHash, parseDoc, toHash } from '../src/core/document.ts';
import { EXAMPLES } from '../src/core/examples.ts';
import { layout, type Item } from '../src/core/layout.ts';
import { makePdf, pathToPdf } from '../src/core/pdf.ts';
import { findAll, levels, normalize, unitLatex, type MathNode } from '../src/core/targets.ts';

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const mix = (a: string, b: string, t: number): string => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, '0')).join('');
const contrast = (a: string, b: string): number => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('label colors meet WCAG AA on every background and tag', () => {
  for (const p of PALETTE) {
    for (const bg of ['#ffffff', mix(p.light, '#ffffff', 0.1)]) assert.ok(contrast(p.light, bg) >= 4.5, `${p.name} light ${contrast(p.light, bg)}`);
    for (const bg of ['#17182a', mix(p.dark, '#17182a', 0.18)]) assert.ok(contrast(p.dark, bg) >= 4.5, `${p.name} dark ${contrast(p.dark, bg)}`);
  }
});

test('documents survive validation and share links', () => {
  for (const e of EXAMPLES) { assert.deepEqual(parseDoc(e.doc), e.doc); assert.deepEqual(fromHash(toHash(e.doc)), e.doc); }
  const zh = structuredClone(EXAMPLES[0].doc);
  zh.annotations[0].label = '后验概率 🎯';
  assert.deepEqual(fromHash(toHash(zh)), zh);
});

test('bad documents are refused with a code and path', () => {
  const good = EXAMPLES[0].doc;
  const cases: [unknown, string][] = [
    [null, 'format'], [[], 'format'], [{ ...good, version: 2 }, 'version'], [{ ...good, latex: 5 }, 'latex'],
    [{ ...good, latex: 'x'.repeat(2001) }, 'latex'], [{ ...good, annotations: {} }, 'annotations'],
    [{ ...good, annotations: Array(25).fill(good.annotations[0]) }, 'annotations'],
    [{ ...good, annotations: [{ ...good.annotations[0], color: 99 }] }, 'annotations[0].color'],
    [{ ...good, annotations: [{ ...good.annotations[0], dx: Infinity }] }, 'annotations[0].dx'],
    [{ ...good, style: { ...DEFAULT_STYLE, background: 'url(x)' } }, 'style.background'],
  ];
  for (const [bad, path] of cases) assert.throws(() => parseDoc(bad), (e: { path?: string }) => e.path === path, path);
  const extra = parseDoc(JSON.parse('{"format":"symbolens","version":1,"latex":"x","__proto__":{"a":1},"onload":"alert(1)"}'));
  assert.deepEqual(Object.keys(extra).sort(), ['annotations', 'format', 'latex', 'style', 'version']);
});

// A small tree for P(A|B)=x+P(C)
let id = 0;
const node = (kind: string, latex: string, children: MathNode[] = []): MathNode => {
  const n: MathNode = { id: `t${id++}`, kind, latex, box: { x: 0, y: 0, w: 1, h: 1 }, parent: null, children };
  for (const c of children) c.parent = n;
  return n;
};
test('targets are found by LaTeX, whatever the spacing or braces', () => {
  const kids = [['mi', 'P'], ['mo', '('], ['mi', 'A'], ['mo', '\\mid'], ['mi', 'B'], ['mo', ')'], ['mo', '='], ['mi', 'x'], ['mo', '+'], ['mi', 'P'], ['mo', '('], ['mi', 'C'], ['mo', ')']].map(([k, l]) => node(k, l));
  const root = node('math', 'P(A\\mid B)=x+P(C)', kids);
  assert.equal(findAll(root, 'P').length, 2);
  assert.equal(findAll(root, 'P(A \\mid B)')[0].nodes.length, 6);
  assert.equal(normalize('{ {i j} }'), 'ij');
  assert.equal(normalize('{a}{b}'), '{a}{b}');
  const names = (n: MathNode): string[] => levels(n).map(unitLatex);
  assert.deepEqual(names(kids[0]).slice(0, 2), ['P(A\\mid B)', 'P']);
  assert.deepEqual(names(kids[2]).slice(0, 2), ['A', 'P(A\\mid B)']);
  assert.ok(names(kids[7]).includes('x+P(C)'));
});

test('automatic layout never overlaps labels or crosses leaders (2,000 random figures)', () => {
  let seed = 7;
  const rnd = (): number => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  for (let round = 0; round < 2000; round++) {
    const eq = { w: 60 + rnd() * 900, h: 40 + rnd() * 160 }, n = 1 + Math.floor(rnd() * 12);
    const items: Item[] = Array.from({ length: n }, (_, i) => {
      const w = 6 + rnd() * 120, h = 12 + rnd() * 40;
      return { id: `a${i}`, box: { x: rnd() * Math.max(0, eq.w - w), y: rnd() * Math.max(0, eq.h - h), w: Math.min(w, eq.w), h: Math.min(h, eq.h) }, w: 40 + rnd() * 200, h: 30 + rnd() * 50, side: 'auto', dx: 0, dy: 0 };
    });
    const plan = layout(eq, items.map((i) => i.box), items);
    assert.deepEqual(plan, layout(eq, items.map((i) => i.box), items));
    const top = plan.eq.y, bottom = plan.eq.y + eq.h;
    plan.items.forEach((a, i) => {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= plan.width && a.y + a.h <= plan.height, 'inside the page');
      assert.ok(a.above ? a.y + a.h < top : a.y > bottom, 'clear of the equation');
      for (const b of plan.items.slice(i + 1)) {
        assert.ok(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y || b.y + b.h <= a.y, 'labels are apart');
        const parts = (p: [number, number][]) => p.slice(1).map((q, k) => [p[k], q] as const);
        for (const [p, q] of parts(a.points)) for (const [r, s] of parts(b.points)) {
          const hit = (h1: readonly number[], h2: readonly number[], v1: readonly number[], v2: readonly number[]): boolean =>
            h1[1] === h2[1] && v1[0] === v2[0] && (h1[1] < top || h1[1] > bottom) &&
            Math.min(h1[0], h2[0]) < v1[0] - 1e-6 && v1[0] < Math.max(h1[0], h2[0]) - 1e-6 &&
            Math.min(v1[1], v2[1]) < h1[1] - 1e-6 && h1[1] < Math.max(v1[1], v2[1]) - 1e-6;
          const flat = p[1] === q[1] && r[1] === s[1] && Math.abs(p[1] - r[1]) < 1 && p[0] !== q[0] && r[0] !== s[0] &&
            Math.max(Math.min(p[0], q[0]), Math.min(r[0], s[0])) < Math.min(Math.max(p[0], q[0]), Math.max(r[0], s[0])) - 1e-6;
          assert.ok(!flat, `leaders share a line in round ${round}`);
          assert.ok(!hit(p, q, r, s) && !hit(r, s, p, q), `leaders cross in round ${round}`);
        }
      }
    });
  }
});

test('PDF writer converts curves and writes a correct file index', () => {
  assert.equal(pathToPdf('M0 0L10 0V5H0Z', [1, 0, 0, 1, 2, 3]), '2 3 m\n12 3 l\n12 8 l\n2 8 l\nh');
  assert.match(pathToPdf('M0 0Q3 3 6 0T12 0', [1, 0, 0, 1, 0, 0]), /2 2 4 2 6 0 c\n8 -2 10 -2 12 0 c/);
  assert.throws(() => pathToPdf('M0 0A1 1 0 0 0 2 2', [1, 0, 0, 1, 0, 0]));
  const s = Buffer.from(makePdf(100, 50, [{ d: 'M0 0H9V9Z', m: [1, 0, 0, 1, 0, 0], fill: '#ff0000', opacity: 0.5 }], 'x²)')).toString('latin1');
  const start = Number(s.match(/startxref\n(\d+)/)![1]);
  assert.equal(s.slice(start, start + 4), 'xref');
  s.slice(start).match(/\d{10} 00000 n/g)!.forEach((l, i) => assert.ok(s.slice(Number(l.slice(0, 10))).startsWith(`${i + 1} 0 obj`)));
});
