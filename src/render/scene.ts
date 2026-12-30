// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

import { PALETTE, type Annotation, type Doc } from '../core/document.ts';
import { layout, leaderPath, roundRect, type Layout } from '../core/layout.ts';
import { findUnit, leaves, unitBox, type Box, type MathNode, type Unit } from '../core/targets.ts';
import { labelLines, render, renderLabel, type Rendered } from './math.ts';

const NS = 'http://www.w3.org/2000/svg';
export function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...kids: (Node | string)[]): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}

export interface Equation { rendered: Rendered; root: MathNode; leaves: MathNode[]; k: number; w: number; h: number; obstacles: Box[] }
export interface Scene {
  doc: Doc; eq: Equation | null; plan: Layout;
  units: Map<string, Unit>;
  svg: SVGSVGElement;
}

/** Hidden drawing used to read true glyph bounds. */
let gauge: SVGSVGElement | null = null;
export function measure(latex: string, size: number): Equation | null {
  if (!latex.trim()) return null;
  const rendered = render(latex), k = size / 1000;
  if (!gauge) {
    gauge = el('svg', { width: 10, height: 10, 'aria-hidden': 'true' });
    gauge.classList.add('gauge');
    document.body.append(gauge);
  }
  const holder = el('g', { transform: `translate(${-rendered.x * k} ${-rendered.y * k}) scale(${k})` }, rendered.content);
  gauge.replaceChildren(holder);
  const base = gauge.getCTM()?.inverse() ?? new DOMMatrix();
  let id = 0;
  const read = (g: SVGGraphicsElement, parent: MathNode | null): MathNode => {
    const b = g.getBBox(), m = base.multiply(g.getCTM() ?? new DOMMatrix());
    const p = [[b.x, b.y], [b.x + b.width, b.y + b.height]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
    const box = b.width || b.height
      ? { x: Math.min(p[0].x, p[1].x), y: Math.min(p[0].y, p[1].y), w: Math.abs(p[1].x - p[0].x), h: Math.abs(p[1].y - p[0].y) }
      : { x: p[0].x, y: p[0].y, w: 0, h: 0 };
    const node: MathNode = { id: `n${id++}`, kind: g.dataset.mmlNode ?? '', latex: g.dataset.latex ?? '', box, parent, children: [] };
    g.setAttribute('data-id', node.id);
    const walk = (e: Element): void => {
      for (const c of e.children) {
        if (c instanceof SVGGElement && c.dataset.mmlNode) {
          // Drawn-only parts such as the root sign carry no LaTeX and are not targets.
          if (c.dataset.latex || c.querySelector('[data-latex]')) node.children.push(read(c, node));
        } else walk(c);
      }
    };
    walk(g);
    return node;
  };
  const top = rendered.content.querySelector<SVGGElement>('[data-mml-node]');
  if (!top) return null;
  const root = read(top, null);
  const glyphs = leaves(root).filter((l) => l.box.w > 0 && l.box.h > 0);
  const rules = [...rendered.content.querySelectorAll('rect')].map((r): Box => {
    const b = r.getBBox(), m = base.multiply(r.getCTM() ?? new DOMMatrix());
    const p = new DOMPoint(b.x, b.y).matrixTransform(m), q = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(m);
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) };
  });
  return { rendered, root, leaves: glyphs, k, w: rendered.w * k, h: rendered.h * k, obstacles: [...glyphs.map((g) => g.box), ...rules] };
}

export const inkOf = (doc: Doc): string => (doc.style.background === 'dark' ? '#f2f2f7' : '#23253a');
export const colorOf = (doc: Doc, a: Annotation): string => PALETTE[a.color][doc.style.background === 'dark' ? 'dark' : 'light'];

export interface View { selected: string | null; draft: Unit | null; hover: Unit | null }

function place(r: Rendered, x: number, y: number, k: number, fill: string): SVGGElement {
  const c = r.content.cloneNode(true) as SVGGElement;
  c.setAttribute('fill', fill);
  c.setAttribute('stroke', fill);
  return el('g', { transform: `translate(${(x - r.x * k).toFixed(3)} ${(y - r.y * k).toFixed(3)}) scale(${k})` }, c);
}

export function draw(svg: SVGSVGElement, doc: Doc, eq: Equation | null, view: View): Scene {
  const { style } = doc, labelK = style.labelSize / 1000, lineH = style.labelSize * 1.32;
  const padX = style.tag === 'plain' ? 5 : 13, padY = style.tag === 'plain' ? 3 : 8;
  const units = new Map<string, Unit>();
  const shown = doc.annotations.flatMap((a) => {
    const unit = eq && findUnit(eq.root, a.target);
    if (!unit) return [];
    units.set(a.id, unit);
    if (!a.label.trim()) return [];
    const lines = labelLines(a.label).map(renderLabel);
    const w = Math.max(24, ...lines.map((l) => l.w * labelK)) + padX * 2;
    return [{ a, unit, lines, w, h: lines.length * lineH + padY * 2 }];
  });
  const size = eq ?? { w: 420, h: 90 };
  const plan = layout(size, eq?.obstacles ?? [], shown.map(({ a, unit, w, h }) => ({
    id: a.id, box: unitBox(unit), w, h, side: a.side, dx: a.dx, dy: a.dy,
  })));

  svg.setAttribute('viewBox', `0 0 ${plan.width} ${plan.height}`);
  svg.replaceChildren(
    el('title', {}, doc.latex),
    el('desc', {}, doc.annotations.filter((a) => a.label).map((a) => `${a.target.latex}: ${a.label}`).join('; ')),
  );
  if (style.background !== 'transparent')
    svg.append(el('path', { d: `M0 0H${plan.width}V${plan.height}H0Z`, fill: style.background === 'dark' ? '#17182a' : '#ffffff' }));

  if (eq) {
    const g = place(eq.rendered, plan.eq.x, plan.eq.y, eq.k, inkOf(doc));
    const area = (u: Unit): number => { const b = unitBox(u); return b.w * b.h; };
    // Paint large parts first, so that a smaller part inside keeps its own color.
    for (const a of [...doc.annotations].filter((q) => units.has(q.id) && q.label.trim()).sort((p, q) => area(units.get(q.id)!) - area(units.get(p.id)!)))
      for (const n of units.get(a.id)!.nodes) {
        const t = g.querySelector(`[data-id="${n.id}"]`);
        t?.setAttribute('fill', colorOf(doc, a));
        t?.setAttribute('stroke', colorOf(doc, a));
      }
    svg.append(g);
  }

  for (const { a, unit, lines } of shown) {
    const p = plan.items.find((q) => q.id === a.id)!, color = colorOf(doc, a), b = unitBox(unit), dir = p.above ? -1 : 1;
    const label = el('g', { 'data-label': a.id });
    const [x0, y0] = p.points[0];
    if (leaves(unit.nodes[0]).length + unit.nodes.length > 2) {
      const l = b.x + plan.eq.x, r = l + b.w;
      label.append(el('path', { d: `M${l.toFixed(2)} ${(y0 - dir * 3).toFixed(2)}V${y0.toFixed(2)}H${r.toFixed(2)}V${(y0 - dir * 3).toFixed(2)}`, fill: 'none', stroke: color, 'stroke-width': style.lineWidth, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    } else label.append(el('path', { d: roundRect(x0 - 2.8, y0 - 2.8, 5.6, 5.6, 2.8), fill: color }));
    label.append(el('path', { d: leaderPath(p.points), fill: 'none', stroke: color, 'stroke-width': style.lineWidth, 'stroke-linecap': 'round' }));
    const tag = el('g', { 'data-move': a.id });
    if (style.tag === 'soft') tag.append(el('path', { d: roundRect(p.x, p.y, p.w, p.h, 9), fill: color, 'fill-opacity': style.background === 'dark' ? 0.18 : 0.1 }));
    if (style.tag === 'outline') tag.append(el('path', { d: roundRect(p.x, p.y, p.w, p.h, 9), fill: 'none', stroke: color, 'stroke-width': Math.min(1.6, style.lineWidth) }));
    lines.forEach((l, i) => {
      // Share one baseline per line: l.y is the distance from baseline to the top.
      const base = p.y + padY + lineH * i + style.labelSize * 0.98;
      tag.append(place(l, p.x + p.w / 2 - (l.w * labelK) / 2, base + l.y * labelK, labelK, color));
    });
    label.append(tag);
    svg.append(label);
  }

  // Editor-only layer. It is removed from every export.
  if (eq) {
    const ui = el('g', { 'data-ui': '' });
    const outline = (u: Unit, cls: string): void => {
      const b = unitBox(u);
      ui.append(el('path', { d: roundRect(b.x + plan.eq.x - 4, b.y + plan.eq.y - 4, b.w + 8, b.h + 8, 5), class: cls }));
    };
    if (view.hover) outline(view.hover, 'hover');
    const sel = view.draft ?? (view.selected ? units.get(view.selected) : null);
    if (sel) outline(sel, 'selected');
    for (const l of eq.leaves)
      ui.append(el('rect', { x: l.box.x + plan.eq.x - 2, y: l.box.y + plan.eq.y - 3, width: l.box.w + 4, height: l.box.h + 6, fill: 'transparent', 'data-leaf': l.id }));
    svg.append(ui);
  }
  return { doc, eq, plan, units, svg };
}
