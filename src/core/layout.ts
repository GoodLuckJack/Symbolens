// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

import type { Box } from './targets.ts';
import type { Side } from './document.ts';

/**
 * Label placement. Labels form one row above and one row below the equation, in the
 * same order as their targets. Order, exact spacing and ranked bends are what keep
 * automatic labels from overlapping and leaders from crossing outside the equation.
 */
export interface Item { id: string; box: Box; w: number; h: number; side: Side; dx: number; dy: number }
export interface Placed { id: string; above: boolean; x: number; y: number; w: number; h: number; points: [number, number][] }
export interface Layout { width: number; height: number; eq: { x: number; y: number }; items: Placed[] }
export interface Options { padding: number; gap: number; stem: number; bend: number }
export const DEFAULTS: Options = { padding: 44, gap: 18, stem: 30, bend: 11 };

/** Closest positions to `want` that keep each minimum distance (pool adjacent violators). */
export function spread(want: number[], half: number[], gap: number): number[] {
  const shift: number[] = [0];
  for (let i = 1; i < want.length; i++) shift[i] = shift[i - 1] + half[i - 1] + half[i] + gap;
  const blocks: { sum: number; n: number }[] = [];
  want.forEach((w, i) => {
    let b = { sum: w - shift[i], n: 1 };
    while (blocks.length && blocks.at(-1)!.sum / blocks.at(-1)!.n > b.sum / b.n) {
      const p = blocks.pop()!;
      b = { sum: b.sum + p.sum, n: b.n + p.n };
    }
    blocks.push(b);
  });
  return blocks.flatMap((b) => Array<number>(b.n).fill(b.sum / b.n)).map((v, i) => v + shift[i]);
}

/** Give bends a depth so that no vertical part of one leader meets another's bend. */
export function ranks(from: number[], to: number[]): number[] {
  const n = from.length, r = Array<number>(n).fill(0);
  const right = (i: number): boolean => to[i] > from[i] + 0.5, left = (i: number): boolean => to[i] < from[i] - 0.5;
  for (let i = n - 2; i >= 0; i--) if (right(i))
    for (let j = i + 1; j < n; j++) if (from[j] <= to[i] + 2) r[i] = Math.max(r[i], right(j) ? r[j] + 1 : 0);
  for (let i = 1; i < n; i++) if (left(i))
    for (let j = i - 1; j >= 0; j--) if (from[j] >= to[i] - 2) r[i] = Math.max(r[i], left(j) ? r[j] + 1 : 0);
  return r;
}

export function layout(eq: { w: number; h: number }, glyphs: Box[], items: Item[], options: Partial<Options> = {}): Layout {
  const o = { ...DEFAULTS, ...options };
  // Cost of leaving the equation on one side: symbols and rules in the way, then distance.
  const route = (b: Box, above: boolean): { x: number; cost: number } => {
    let best = { x: b.x + b.w / 2, cost: Infinity };
    const travel = (above ? b.y : eq.h - b.y - b.h) / Math.max(1, eq.h);
    for (const f of [0.5, 0.38, 0.62, 0.25, 0.75, 0.12, 0.88]) {
      const x = b.x + b.w * f;
      const hits = glyphs.filter((g) => g.x - 3 < x && x < g.x + g.w + 3 && (above ? g.y + g.h <= b.y + 1 : g.y >= b.y + b.h - 1)).length;
      const cost = hits + travel + Math.abs(f - 0.5) * 0.4;
      if (cost < best.cost - 1e-9) best = { x, cost };
    }
    return best;
  };
  const load = { up: 0, down: 0 };
  const sided = [...items]
    .map((item) => ({ item, up: route(item.box, true), down: route(item.box, false) }))
    .sort((a, b) => Math.abs(b.up.cost - b.down.cost) - Math.abs(a.up.cost - a.down.cost) || a.up.x - b.up.x || (a.item.id < b.item.id ? -1 : 1))
    .map(({ item, up, down }) => {
      const above = item.side === 'above' || (item.side === 'auto' &&
        (Math.abs(up.cost - down.cost) > 0.3 ? up.cost < down.cost : load.up <= load.down));
      above ? (load.up += item.w) : (load.down += item.w);
      return { item, above, x: above ? up.x : down.x };
    });

  const items2: Placed[] = [];
  for (const above of [true, false]) {
    const row = sided.filter((s) => s.above === above).sort((a, b) => a.x - b.x || a.item.box.y - b.item.box.y || (a.item.id < b.item.id ? -1 : 1));
    for (let i = 1; i < row.length; i++) row[i].x = Math.max(row[i].x, row[i - 1].x + 9);
    const xs = spread(row.map((r) => r.x), row.map((r) => r.item.w / 2), o.gap);
    const ends = row.map((r, i) => {
      const reach = Math.max(0, r.item.w / 2 - 12);
      return Math.min(xs[i] + reach, Math.max(xs[i] - reach, r.x));
    });
    const depth = ranks(row.map((r) => r.x), ends);
    const deepest = Math.max(0, ...depth), dir = above ? -1 : 1, edge = above ? 0 : eq.h;
    row.forEach((r, i) => {
      const { item } = r, cx = xs[i] + item.dx, start = above ? item.box.y - 5 : item.box.y + item.box.h + 5;
      const near = edge + dir * (o.stem + deepest * o.bend);
      const cy = near + dir * item.h / 2 + item.dy;
      const moved = item.dx !== 0 || item.dy !== 0;
      const reach = Math.max(0, item.w / 2 - 12);
      const ex = moved ? Math.min(cx + reach, Math.max(cx - reach, r.x)) : ends[i];
      const flip = moved && dir * (cy - dir * item.h / 2 - start) < 6;
      const ey = flip ? cy + dir * item.h / 2 : cy - dir * item.h / 2;
      const bend = moved ? start + (ey - start) / 2 : edge + dir * (13 + depth[i] * o.bend);
      const points: [number, number][] = Math.abs(ex - r.x) < 0.5 ? [[r.x, start], [r.x, ey]] : [[r.x, start], [r.x, bend], [ex, bend], [ex, ey]];
      items2.push({ id: item.id, above, x: cx - item.w / 2, y: cy - item.h / 2, w: item.w, h: item.h, points });
    });
  }
  const half = Math.max(eq.w / 2, ...items2.map((p) => Math.max(eq.w / 2 - p.x, p.x + p.w - eq.w / 2)));
  const top = Math.min(0, ...items2.map((p) => p.y)), bottom = Math.max(eq.h, ...items2.map((p) => p.y + p.h));
  const ox = half - eq.w / 2 + o.padding, oy = o.padding - top;
  return {
    width: Math.ceil(2 * (half + o.padding)), height: Math.ceil(bottom - top + 2 * o.padding), eq: { x: ox, y: oy },
    items: items2.map((p) => ({ ...p, x: p.x + ox, y: p.y + oy, points: p.points.map(([x, y]): [number, number] => [x + ox, y + oy]) })),
  };
}

const f = (n: number): string => String(Math.round(n * 100) / 100);
export function leaderPath(p: [number, number][]): string {
  if (p.length === 2) return `M${f(p[0][0])} ${f(p[0][1])}L${f(p[1][0])} ${f(p[1][1])}`;
  const [a, b, c, d] = p, sx = Math.sign(c[0] - b[0]), s1 = Math.sign(b[1] - a[1]) || 1, s2 = Math.sign(d[1] - c[1]) || 1;
  const r = Math.min(7, Math.abs(c[0] - b[0]) / 2, Math.abs(b[1] - a[1]), Math.abs(d[1] - c[1]));
  return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1] - s1 * r)}Q${f(b[0])} ${f(b[1])} ${f(b[0] + sx * r)} ${f(b[1])}` +
    `L${f(c[0] - sx * r)} ${f(c[1])}Q${f(c[0])} ${f(c[1])} ${f(c[0])} ${f(c[1] + s2 * r)}L${f(d[0])} ${f(d[1])}`;
}
export function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  r = Math.min(r, w / 2, h / 2);
  return `M${f(x + r)} ${f(y)}L${f(x + w - r)} ${f(y)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + r)}L${f(x + w)} ${f(y + h - r)}Q${f(x + w)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)}` +
    `L${f(x + r)} ${f(y + h)}Q${f(x)} ${f(y + h)} ${f(x)} ${f(y + h - r)}L${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Z`;
}
