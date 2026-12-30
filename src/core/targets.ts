// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

/** Find and grow selectable parts of an equation. Works on a plain tree, not on the DOM. */
export interface Box { x: number; y: number; w: number; h: number }
export interface MathNode {
  id: string;
  kind: string;
  latex: string;
  box: Box;
  parent: MathNode | null;
  children: MathNode[];
}
/** One node, or a run of neighbours in the same row, such as P(A|B). */
export interface Unit { nodes: MathNode[] }

const ROWS = new Set(['math', 'mrow', 'TeXAtom', 'mtd', 'mstyle', 'mpadded', 'msqrt', 'menclose', 'mphantom']);
const RELATIONS = new Set(['=', '<', '>', ':=', '\\le', '\\leq', '\\ge', '\\geq', '\\approx', '\\sim', '\\simeq',
  '\\equiv', '\\to', '\\rightarrow', '\\leftarrow', '\\gets', '\\in', '\\propto', '\\neq', '\\ne', '\\coloneqq', '&=', '\\ll', '\\gg']);
const NAMES = new Set(['mi', 'msub', 'msup', 'msubsup', 'mover', 'munder', 'munderover']);

/** Ignore spacing and one pair of outer braces, so {ij} and ij are the same part. */
export function normalize(latex: string): string {
  const s = latex.replace(/\s+/g, '');
  if (!s.startsWith('{') || !s.endsWith('}')) return s;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') depth++;
    if (s[i] === '}' && --depth === 0 && i < s.length - 1) return s;
  }
  return normalize(s.slice(1, -1));
}

export function joinLatex(parts: string[]): string {
  return parts.reduce((a, b) => a + (/\\[a-zA-Z]+$/.test(a) && /^[a-zA-Z]/.test(b) ? ' ' : '') + b, '');
}
export const latexOf = (n: MathNode): string => n.latex || joinLatex(n.children.map(latexOf));
export const unitLatex = (u: Unit): string => joinLatex(u.nodes.map(latexOf));
export const sameUnit = (a: Unit | null, b: Unit | null): boolean =>
  !!a && !!b && a.nodes[0].id === b.nodes[0].id && a.nodes.at(-1)!.id === b.nodes.at(-1)!.id;

export function unitBox(u: Unit): Box {
  const boxes = u.nodes.map((n) => n.box).filter((b) => b.w > 0 || b.h > 0);
  if (!boxes.length) return u.nodes[0].box;
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

export function leaves(root: MathNode): MathNode[] {
  return root.children.length ? root.children.flatMap(leaves) : [root];
}

/** Every place where the LaTeX fragment occurs, in reading order. */
export function findAll(root: MathNode, latex: string): Unit[] {
  const want = normalize(latex), out: Unit[] = [];
  if (!want) return out;
  const visit = (node: MathNode): void => {
    if (normalize(latexOf(node)) === want) { out.push({ nodes: [node] }); return; }
    const kids = node.children;
    for (let i = 0; i < kids.length; i++) {
      let run = '', end = -1;
      if (ROWS.has(node.kind))
        for (let j = i; j < kids.length; j++) {
          run += latexOf(kids[j]).replace(/\s+/g, '');
          if (run === want && j > i) end = j;
          if (!want.startsWith(run)) break;
        }
      if (end > 0) { out.push({ nodes: kids.slice(i, end + 1) }); i = end; } else visit(kids[i]);
    }
  };
  visit(root);
  return out;
}
export const findUnit = (root: MathNode, t: { latex: string; occurrence: number }): Unit | null =>
  findAll(root, t.latex)[t.occurrence] ?? null;

export function describe(root: MathNode, unit: Unit): { latex: string; occurrence: number } | null {
  const latex = unitLatex(unit);
  const all = findAll(root, latex);
  let at = all.findIndex((u) => sameUnit(u, unit));
  if (at < 0) {
    // A wrapper with the same content stands for its only child.
    const ids = new Set(unit.nodes.map((n) => n.id));
    at = all.findIndex((u) => u.nodes.some((n) => leaves(n).some((l) => ids.has(l.id) || unit.nodes.some((m) => leaves(m).includes(l)))));
  }
  return at < 0 ? null : { latex, occurrence: at };
}

const bracket = (n: MathNode): number => {
  const s = normalize(latexOf(n)).replace(/^\\(left|right|bigl?|bigr|Bigl?|Bigr)/, '');
  return /^(\(|\[|\\\{|\\lbrace|\\langle|\\lfloor|\\lceil)$/.test(s) ? 1 : /^(\)|\]|\\\}|\\rbrace|\\rangle|\\rfloor|\\rceil)$/.test(s) ? -1 : 0;
};
/** Innermost bracket pair around position i, plus a function name directly before it. */
function call(row: MathNode[], i: number): Unit | null {
  let depth = 0, from = -1, to = -1;
  for (let j = bracket(row[i]) < 0 ? i - 1 : i; j >= 0; j--) {
    const b = bracket(row[j]);
    if (b < 0) depth++;
    if (b > 0 && depth-- === 0) { from = j; break; }
  }
  depth = 0;
  for (let j = bracket(row[i]) > 0 ? i + 1 : i; j < row.length && from >= 0; j++) {
    const b = bracket(row[j]);
    if (b > 0) depth++;
    if (b < 0 && depth-- === 0) { to = j; break; }
  }
  if (from < 0 || to < 0) return null;
  if (from > 0 && NAMES.has(row[from - 1].kind)) from--;
  return { nodes: row.slice(from, to + 1) };
}
const opensCall = (n?: MathNode): boolean =>
  !!n && (bracket(n) > 0 || (['mrow', 'TeXAtom'].includes(n.kind) && !!n.children[0] && bracket(n.children[0]) > 0));

/** Selections that contain a symbol, from the most useful small one to the whole equation. */
export function levels(leaf: MathNode): Unit[] {
  const out: Unit[] = [];
  const add = (u: Unit | null): void => {
    if (u && u.nodes.length && !out.some((o) => sameUnit(o, u) || (normalize(unitLatex(o)) === normalize(unitLatex(u))))) out.push(u);
  };
  const row = leaf.parent?.children ?? [];
  const at = row.indexOf(leaf);
  if (leaf.parent && ROWS.has(leaf.parent.kind)) {
    if (leaf.kind === 'mi' && opensCall(row[at + 1]))
      add(bracket(row[at + 1]) > 0 ? call(row, at + 1) : { nodes: row.slice(at, at + 2) });
    if (bracket(leaf)) add(call(row, at));
  }
  add({ nodes: [leaf] });
  for (let n: MathNode = leaf; n.parent; n = n.parent) {
    const p = n.parent, kids = p.children, i = kids.indexOf(n);
    if (ROWS.has(p.kind)) {
      if (NAMES.has(n.kind) && opensCall(kids[i + 1])) add(bracket(kids[i + 1]) > 0 ? call(kids, i + 1) : { nodes: kids.slice(i, i + 2) });
      if (i > 0 && opensCall(n) && !bracket(n) && NAMES.has(kids[i - 1].kind)) add({ nodes: kids.slice(i - 1, i + 1) });
      for (let u = call(kids, i); u; ) {
        add(u);
        const first = kids.indexOf(u.nodes[0]);
        const next = first > 0 ? call(kids, first - 1) : null;
        u = next && kids.indexOf(next.nodes.at(-1)!) > kids.indexOf(u.nodes.at(-1)!) ? next : null;
      }
      const isRel = (k: MathNode): boolean => RELATIONS.has(normalize(latexOf(k)));
      if (!isRel(n) && kids.some(isRel)) {
        let a = i, b = i;
        while (a > 0 && !isRel(kids[a - 1])) a--;
        while (b < kids.length - 1 && !isRel(kids[b + 1])) b++;
        add({ nodes: kids.slice(a, b + 1) });
      }
    }
    add({ nodes: [p] });
  }
  return out;
}

/** Extend a selection to another symbol when both sit in a common row. */
export function extend(unit: Unit, leaf: MathNode): Unit | null {
  for (let row = unit.nodes[0].parent, first = unit.nodes[0], last = unit.nodes.at(-1)!; row; first = last = row, row = row.parent) {
    if (!ROWS.has(row.kind)) continue;
    let n: MathNode | null = leaf;
    while (n && n.parent !== row) n = n.parent;
    if (!n) continue;
    const k = row.children, i = k.indexOf(n);
    return { nodes: k.slice(Math.min(i, k.indexOf(first)), Math.max(i, k.indexOf(last)) + 1) };
  }
  return null;
}
