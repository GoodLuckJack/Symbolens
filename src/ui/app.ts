// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

import { DEFAULT_STYLE, DocError, LIMITS, PALETTE, fromHash, parseDoc, toHash, type Annotation, type Background, type Doc, type Side, type TagStyle } from '../core/document.ts';
import { EXAMPLES, blank } from '../core/examples.ts';
import { describe, extend, levels, sameUnit, unitBox, unitLatex, type MathNode, type Unit } from '../core/targets.ts';
import { cleanSvg, imagePdf, docFromSvg, hasLiveText, jsonText, pdf, png, svgText } from '../render/export.ts';
import { render } from '../render/math.ts';
import { draw, el, measure, type Equation, type Scene } from '../render/scene.ts';
import { ICONS } from './icons.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const paper = document.getElementById('paper') as unknown as SVGSVGElement;
const tex = $<HTMLTextAreaElement>('tex'), labelBox = $<HTMLTextAreaElement>('label'), pop = $<HTMLFormElement>('pop'), popText = $<HTMLInputElement>('popText');
const stage = $('stage'), sheet = $('sheet');
const STORE = 'symbolens.v1';

let doc: Doc = structuredClone(EXAMPLES[0].doc);
let equation: Equation | null = null, scene: Scene;
let selected: string | null = null, reconnect: string | null = null;
let draft: { unit: Unit; leaf: MathNode } | null = null, hover: Unit | null = null;
let zoom: number | null = null;
const past: string[] = [], future: string[] = [];
let lastEdit = { key: '', time: 0 };

// ---------- state ----------
/** Save an undo step. Quick edits of the same kind share one step. */
function remember(key = ''): void {
  const now = Date.now(), join = key !== '' && key === lastEdit.key && now - lastEdit.time < 1200;
  if (!join) { past.push(JSON.stringify(doc)); if (past.length > 100) past.shift(); }
  future.length = 0;
  lastEdit = { key, time: now };
}
const change = (fn: () => void, key = ''): void => { remember(key); fn(); refresh(); };
const current = (): Annotation | undefined => doc.annotations.find((a) => a.id === selected);

function load(next: Doc, undoable = true): void {
  if (undoable) { applySource(); remember(); }
  doc = next; selected = null; reconnect = null; closePop(); zoom = null;
  tex.value = doc.latex;
  compile(); refresh();
}
function travel(from: string[], to: string[]): void {
  applySource();
  const s = from.pop();
  if (!s) return;
  to.push(JSON.stringify(doc));
  doc = JSON.parse(s) as Doc;
  lastEdit = { key: '', time: 0 };
  if (!current()) selected = null;
  closePop(); tex.value = doc.latex; compile(); refresh();
}
/** Typeset the source. On an error the last good figure stays visible. */
function compile(): boolean {
  let message = '';
  try { equation = measure(doc.latex, doc.style.equationSize); } catch (e) { message = e instanceof Error ? e.message : 'This LaTeX cannot be read'; }
  $('error').textContent = message;
  tex.setAttribute('aria-invalid', String(!!message));
  return !message;
}

let saveTimer = 0, previous = '';
function flushStorage(): void {
  clearTimeout(saveTimer);
  const value = JSON.stringify(doc);
  if (value === previous) return;
  try {
    localStorage.setItem(STORE, value);
    previous = value;
    $('saved').textContent = 'Saved on this device';
  } catch { $('saved').textContent = 'Storage unavailable. Export JSON to keep your work.'; }
}
addEventListener('pagehide', () => { applySource(); flushStorage(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { applySource(); flushStorage(); }
});
function save(): void {
  clearTimeout(saveTimer);
  if (JSON.stringify(doc) === previous) { $('saved').textContent = 'Saved on this device'; return; }
  $('saved').textContent = 'Saving locally…';
  saveTimer = window.setTimeout(flushStorage, 300);
}

// ---------- drawing ----------
function repaint(): void {
  scene = draw(paper, doc, equation, { selected, draft: draft?.unit ?? null, hover });
  fit();
  $('dimensions').textContent = scene.plan.width + ' × ' + scene.plan.height + ' px';
}
function fit(): void {
  const { width, height } = scene.plan, pad = innerWidth <= 820 ? 30 : 48;
  const best = Math.min(1.6, (stage.clientWidth - pad) / width, (stage.clientHeight - pad) / height);
  const z = zoom ?? Math.max(0.2, best);
  paper.style.width = `${width * z}px`;
  paper.style.height = `${height * z}px`;
  $('fit').textContent = zoom === null ? 'Fit' : `${Math.round(z * 100)}%`;
  sheet.dataset.zoom = String(z);
}
const scaleNow = (): number => Number(sheet.dataset.zoom) || 1;
function setZoom(z: number | null): void { zoom = z === null ? null : Math.min(4, Math.max(0.2, z)); fit(); placePop(); }

function thumb(latex: string): SVGSVGElement | null {
  try {
    const r = render(latex, false);
    const s = el('svg', { viewBox: `${r.x} ${r.y} ${Math.max(r.w, 1)} ${r.h}`, height: Math.min(26, r.h / 42), width: Math.min(84, r.w / 42), class: 'math', 'aria-hidden': 'true' }, r.content);
    r.content.setAttribute('fill', '#23253a'); r.content.setAttribute('stroke', '#23253a');
    return s;
  } catch { return null; }
}
function radios(id: string, options: { value: string; text: string; tone?: string }[], value: string, pick: (v: string) => void): void {
  const box = $(id), focused = box.contains(document.activeElement);
  box.replaceChildren(...options.map((o, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio');
    const on = o.value === value;
    b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    if (o.tone) { b.style.setProperty('--tone', o.tone); b.setAttribute('aria-label', o.text); b.title = o.text; } else b.textContent = o.text;
    b.onclick = () => pick(o.value);
    b.onkeydown = (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (d) { e.preventDefault(); pick(options[(i + d + options.length) % options.length].value); }
    };
    return b;
  }));
  if (focused) box.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
}

function refresh(): void {
  repaint();
  $<HTMLButtonElement>('undo').disabled = !past.length;
  $<HTMLButtonElement>('redo').disabled = !future.length;
  $('total').textContent = doc.annotations.length + (doc.annotations.length === 1 ? ' label' : ' labels');
  const items = $('items'), had = (document.activeElement as HTMLElement | null)?.dataset?.item;
  $('empty').hidden = doc.annotations.length > 0;
  items.replaceChildren(...doc.annotations.map((a) => {
    const li = document.createElement('li'), b = document.createElement('button'), sym = document.createElement('span'), txt = document.createElement('span');
    b.type = 'button'; b.dataset.item = a.id; b.setAttribute('aria-pressed', String(a.id === selected));
    b.style.setProperty('--tone', PALETTE[a.color].light);
    sym.className = 'sym'; txt.className = 'txt'; txt.textContent = a.label || 'No text';
    const t = thumb(a.target.latex);
    sym.append(t ?? a.target.latex);
    if (!scene.units.has(a.id)) {
      const lost = document.createElement('span');
      lost.className = 'lost';
      lost.textContent = reconnect === a.id ? 'Now click its symbol' : 'Not in the equation. Select to reconnect.';
      txt.append(lost);
    }
    b.append(sym, txt);
    b.onclick = () => select(a.id === selected ? null : a.id);
    li.append(b);
    return li;
  }));
  if (had) items.querySelector<HTMLElement>(`[data-item="${CSS.escape(had)}"]`)?.focus();
  const a = current();
  $('detail').hidden = !a;
  $('quick').hidden = !!a;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-look]')) {
    const look = looks[b.dataset.look as keyof typeof looks];
    b.setAttribute('aria-pressed', String(Object.entries(look).every(([k,v]) => doc.style[k as keyof typeof look] === v)));
  }
  if (a) {
    if (labelBox.value !== a.label) labelBox.value = a.label;
    radios('colors', PALETTE.map((p, i) => ({ value: String(i), text: p.name, tone: p.light })), String(a.color), (v) => change(() => { a.color = Number(v); }));
    radios('sides', [['auto', 'Auto'], ['above', 'Above'], ['below', 'Below']].map(([value, text]) => ({ value, text })), a.side, (v) => change(() => { a.side = v as Side; a.dx = a.dy = 0; }));
  }
  const s = doc.style;
  radios('bg', [['white', 'White'], ['transparent', 'Clear'], ['dark', 'Dark']].map(([value, text]) => ({ value, text })), s.background, (v) => change(() => { s.background = v as Background; }));
  radios('tag', [['soft', 'Soft'], ['outline', 'Outline'], ['plain', 'Plain']].map(([value, text]) => ({ value, text })), s.tag, (v) => change(() => { s.tag = v as TagStyle; }));
  for (const k of ['equationSize', 'labelSize', 'lineWidth'] as const) { $<HTMLInputElement>(k).value = String(s[k]); $(`${k}Out`).textContent = `${s[k]} px`; }
  const match = EXAMPLES.findIndex((e) => e.doc.latex === doc.latex);
  $<HTMLSelectElement>('examples').value = match < 0 ? (doc.latex ? 'custom' : 'blank') : String(match);
  save();
}

// ---------- selection ----------
function select(id: string | null): void {
  closePop(); selected = id;
  reconnect = id && !scene.units.has(id) ? id : null;
  if (id) tab(false);
  refresh();
}
const nodeById = (id: string | undefined): MathNode | null => equation?.leaves.find((l) => l.id === id) ?? null;
const owner = (u: Unit): Annotation | undefined => doc.annotations.find((a) => sameUnit(scene.units.get(a.id) ?? null, u));

function pick(unit: Unit, leaf: MathNode, focus = true): void {
  if (reconnect) {
    const a = doc.annotations.find((q) => q.id === reconnect), t = equation && describe(equation.root, unit);
    if (a && t) { reconnect = null; change(() => { a.target = t; }); say('Label reconnected'); return; }
  }
  const mine = owner(unit);
  draft = { unit, leaf }; hover = null;
  if (mine) { draft = null; closePop(); selected = mine.id; tab(false); refresh(); say(`${mine.label || 'Label'} selected`); chosen = { unit, leaf }; return; }
  selected = null; chosen = draft;
  refresh(); openPop(focus); say(`Selected ${unitLatex(unit)}`);
}
/** The latest picked part, kept so that a second click or an arrow key can grow it. */
let chosen: { unit: Unit; leaf: MathNode } | null = null;
function grow(step: number): void {
  if (!chosen) return;
  const all = levels(chosen.leaf), at = all.findIndex((u) => sameUnit(u, chosen!.unit));
  const next = all[Math.min(all.length - 1, Math.max(0, at + step))];
  if (next && !sameUnit(next, chosen.unit)) pick(next, chosen.leaf, !pop.hidden && pop.contains(document.activeElement));
}

function openPop(focus: boolean): void {
  if (!draft) return;
  $('popTex').textContent = unitLatex(draft.unit);
  pop.hidden = false; placePop();
  if (focus) popText.focus({ preventScroll: true });
}
function closePop(): void { pop.hidden = true; popText.value = ''; draft = null; chosen = null; }
function placePop(): void {
  if (pop.hidden || !draft) return;
  const z = scaleNow(), b = unitBox(draft.unit), pad = parseFloat(getComputedStyle(sheet).paddingLeft);
  const cx = pad + (scene.plan.eq.x + b.x + b.w / 2) * z, below = pad + (scene.plan.eq.y + b.y + b.h) * z + 14;
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const min = stage.scrollLeft - sheet.offsetLeft + 8, max = min + stage.clientWidth - w - 16;
  pop.style.left = `${Math.max(min, Math.min(max, cx - w / 2))}px`;
  const room = stage.scrollTop + stage.clientHeight - sheet.offsetTop;
  pop.style.top = `${below + h > room ? Math.max(stage.scrollTop - sheet.offsetTop + 6, pad + (scene.plan.eq.y + b.y) * z - h - 14) : below}px`;
}
pop.onsubmit = (e) => {
  e.preventDefault();
  const label = popText.value.trim(), t = draft && equation && describe(equation.root, draft.unit);
  if (!label || !t) { popText.focus(); return; }
  if (doc.annotations.length >= LIMITS.annotations) { say(`Use at most ${LIMITS.annotations} labels`); return; }
  const used = doc.annotations.map((a) => a.color), color = PALETTE.findIndex((_, i) => !used.includes(i));
  let n = doc.annotations.length + 1;
  while (doc.annotations.some((a) => a.id === `a${n}`)) n++;
  const a: Annotation = { id: `a${n}`, target: t, label, color: color < 0 ? doc.annotations.length % PALETTE.length : color, side: 'auto', dx: 0, dy: 0 };
  closePop();
  change(() => { doc.annotations.push(a); selected = a.id; });
  paper.focus({ preventScroll: true }); say('Label added');
};
$('popCancel').onclick = () => { closePop(); repaint(); paper.focus({ preventScroll: true }); };
$('more').onclick = () => grow(1);
$('less').onclick = () => grow(-1);

// ---------- pointer ----------
let drag: { id: string; x: number; y: number; dx: number; dy: number; moved: boolean } | null = null;
let ghost: { x: number; y: number } | null = null;
paper.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  const t = e.target as Element, move = t.closest<SVGElement>('[data-move]')?.dataset.move;
  if (move) {
    const a = doc.annotations.find((q) => q.id === move)!;
    drag = { id: move, x: e.clientX, y: e.clientY, dx: a.dx, dy: a.dy, moved: false };
    ghost = { ...scene.plan.eq };
    paper.setPointerCapture(e.pointerId);
    e.preventDefault(); return;
  }
  const leaf = nodeById((t as SVGElement).dataset?.leaf);
  if (!leaf) { if (draft || selected) { select(null); } return; }
  e.preventDefault(); e.stopPropagation();
  const all = levels(leaf);
  if (e.shiftKey && chosen) { const u = extend(chosen.unit, leaf); if (u) pick(u, chosen.leaf); return; }
  const at = chosen && chosen.leaf.id === leaf.id ? all.findIndex((u) => sameUnit(u, chosen!.unit)) : -1;
  pick(all[(at + 1) % all.length], leaf);
});
paper.addEventListener('pointermove', (e) => {
  if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    const a = doc.annotations.find((q) => q.id === drag!.id)!, z = scaleNow();
    if (!drag.moved) { remember(); drag.moved = true; selected = a.id; closePop(); }
    const lim = (v: number): number => Math.round(Math.max(-LIMITS.offset, Math.min(LIMITS.offset, v)));
    a.dx = lim(drag.dx + (e.clientX - drag.x) / z); a.dy = lim(drag.dy + (e.clientY - drag.y) / z);
    const keep = zoom; zoom = z; repaint(); zoom = keep;
    // The page may grow while dragging. Keep the equation under the pointer still.
    if (ghost) sheet.style.transform = `translate(${(ghost.x - scene.plan.eq.x) * z}px,${(ghost.y - scene.plan.eq.y) * z}px)`;
    return;
  }
  if (e.pointerType === 'touch') return;
  const leaf = nodeById((e.target as SVGElement).dataset?.leaf), next = leaf ? levels(leaf)[0] : null;
  if (sameUnit(next, hover) || (!next && !hover)) return;
  hover = next; repaint();
});
paper.addEventListener('pointerleave', () => { if (hover && !drag) { hover = null; repaint(); } });
const drop = (): void => {
  if (!drag) return;
  const d = drag; drag = null; ghost = null; sheet.style.transform = '';
  d.moved ? refresh() : select(d.id);
};
paper.addEventListener('pointerup', drop);
paper.addEventListener('pointercancel', drop);
paper.addEventListener('dblclick', (e) => { if ((e.target as Element).closest('[data-move]')) { labelBox.focus(); labelBox.select(); } });

let pan: { x: number; y: number; l: number; t: number } | null = null;
stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button || pop.contains(e.target as Node) || (e.target as Element).closest('[data-move],[data-leaf]')) return;
  pan = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop }; stage.classList.add('pan');
});
addEventListener('pointermove', (e) => { if (pan) { stage.scrollLeft = pan.l + pan.x - e.clientX; stage.scrollTop = pan.t + pan.y - e.clientY; } });
addEventListener('pointerup', () => { pan = null; stage.classList.remove('pan'); });
stage.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(scaleNow() * Math.exp(-e.deltaY / 300)); } }, { passive: false });
new ResizeObserver(() => requestAnimationFrame(() => { fit(); placePop(); })).observe(stage);

// ---------- keyboard ----------
paper.addEventListener('keydown', (e) => {
  if (!equation) return;
  const order = equation.leaves, step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], a = current();
  const nudge = ({ ArrowRight: [4, 0], ArrowLeft: [-4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] } as Record<string, number[]>)[e.key];
  if (e.shiftKey && nudge && a) { e.preventDefault(); change(() => { a.dx += nudge[0]; a.dy += nudge[1]; }, 'nudge'); return; }
  if (step) {
    e.preventDefault();
    const at = chosen ? order.findIndex((l) => l.id === chosen!.leaf.id) : step > 0 ? -1 : 0;
    const leaf = order[(at + step + order.length) % order.length];
    pick({ nodes: [leaf] }, leaf, false);
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); grow(e.key === 'ArrowUp' ? 1 : -1); }
  else if (e.key === 'Enter') { e.preventDefault(); if (draft) popText.focus(); else if (a) labelBox.focus(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && a) { e.preventDefault(); remove(); }
});
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') {
    if (!pop.hidden || selected) { select(null); paper.focus({ preventScroll: true }); } else if (document.body.classList.contains('focus')) $('focus').click();
  }
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === 's') { e.preventDefault(); $('export').click(); }
  // The document owns undo, so text fields and the figure never disagree.
  if (k === 'z' && e.target !== popText) { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); }
  if (k === 'y') { e.preventDefault(); $('redo').click(); }
});

// ---------- fields ----------
let texTimer = 0;
function applySource(): void {
  clearTimeout(texTimer);
  if (tex.value === doc.latex) return;
  closePop();
  change(() => { doc.latex = tex.value; compile(); }, 'tex');
}
tex.oninput = () => {
  clearTimeout(texTimer);
  texTimer = window.setTimeout(applySource, 140);
};
labelBox.oninput = () => { const a = current(); if (a) change(() => { a.label = labelBox.value.replace(/\n/g, ' '); }, `label-${a.id}`); };
labelBox.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); labelBox.blur(); } };
function remove(): void { const id = selected; change(() => { doc.annotations = doc.annotations.filter((a) => a.id !== id); selected = null; }); say('Label deleted'); }
$('remove').onclick = remove;
for (const k of ['equationSize', 'labelSize', 'lineWidth'] as const)
  $<HTMLInputElement>(k).oninput = (e) => change(() => { doc.style[k] = Number((e.target as HTMLInputElement).value); if (k === 'equationSize') compile(); }, k);
const looks = {
  paper: {background:'white',tag:'plain',equationSize:48,labelSize:16,lineWidth:1},
  talk: {background:'white',tag:'soft',equationSize:64,labelSize:24,lineWidth:2},
  night: {background:'dark',tag:'outline',equationSize:60,labelSize:22,lineWidth:2},
} as const;
const mini = $('presets').cloneNode(true) as HTMLElement;
mini.id = 'shortStyles';
$('quick').append(mini);
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-look]')) {
  const tile = el('svg', {viewBox:'0 0 66 42','aria-hidden':'true'});
  const card = button.dataset.look;
  const colors = card === 'night' ? ['#baadff','#66ddcb'] : ['#6448cf','#04796e'];
  for (const [i,x] of [18,48].entries()) {
    const y = i ? 31 : 2, color = colors[i];
    if (card !== 'paper') tile.append(el('rect',{x:x-14,y,width:28,height:10,rx:3,stroke:color,fill:color,'fill-opacity':.12,'stroke-width':.65}));
    tile.append(el('path',{d:`M${x-9} ${y+5}h18 M${x} ${i?30:12}v${i?-3:3}`,stroke:color,fill:'none','stroke-width':1.5}));
  }
  tile.append(el('path',{d:'M11 17l10 8m-11 0 12-8m7 2h8m-8 4h8m7-6 4 5 6-5m-6 5-3 4',stroke:'currentColor','stroke-width':1.8,fill:'none'}));
  button.prepend(tile);
  button.onclick = () => change(() => {
    Object.assign(doc.style, looks[button.dataset.look as keyof typeof looks]);
    compile();
  });
}
$('resetStyle').onclick = () => change(() => { doc.style = { ...DEFAULT_STYLE }; compile(); });
$('auto').onclick = () => change(() => { for (const a of doc.annotations) { a.dx = a.dy = 0; a.side = 'auto'; } });
$('undo').onclick = () => travel(past, future);
$('redo').onclick = () => travel(future, past);
$('in').onclick = () => setZoom(scaleNow() * 1.25);
$('out').onclick = () => setZoom(scaleNow() / 1.25);
$('fit').onclick = () => setZoom(null);
$('focus').onclick = () => { const on = document.body.classList.toggle('focus'); $('focus').setAttribute('aria-pressed', String(on)); fit(); };

function tab(style: boolean): void {
  for (const { t, p, on } of [{ t: 'tabLabels', p: 'paneLabels', on: !style }, { t: 'tabStyle', p: 'paneStyle', on: style }]) {
    $(t).setAttribute('aria-selected', String(on)); $(t).tabIndex = on ? 0 : -1; $(p).hidden = !on;
  }
}
$('tabLabels').onclick = () => tab(false);
$('tabStyle').onclick = () => tab(true);
document.querySelector<HTMLElement>('.tabs')!.onkeydown = (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const s = !!$('paneStyle').hidden; tab(s); $(s ? 'tabStyle' : 'tabLabels').focus(); }
};

for (const [face, code, back] of [['x/y', '\\frac{}{}', 3], ['xⁿ', '^{}', 1], ['xₙ', '_{}', 1], ['√', '\\sqrt{}', 1], ['Σ', '\\sum_{i=1}^{n} ', 0], ['∫', '\\int_{a}^{b} ', 0], ['α', '\\alpha ', 0], ['β', '\\beta ', 0], ['θ', '\\theta ', 0], ['λ', '\\lambda ', 0], ['μ', '\\mu ', 0], ['σ', '\\sigma ', 0], ['π', '\\pi ', 0], ['∂', '\\partial ', 0], ['∇', '\\nabla ', 0], ['≤', '\\le ', 0], ['≈', '\\approx ', 0], ['∞', '\\infty ', 0], ['(…)', '\\left(  \\right)', 8]] as const) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = face; b.title = code.trim(); b.setAttribute('aria-label', `Insert ${code.trim()}`);
  b.onclick = () => { tex.focus(); tex.setRangeText(code, tex.selectionStart, tex.selectionEnd, 'end'); tex.selectionStart = tex.selectionEnd -= back; tex.dispatchEvent(new Event('input')); };
  $('keys').append(b);
}
{
  const s = $<HTMLSelectElement>('examples'), groups = new Map<string, HTMLOptGroupElement>();
  s.append(new Option('Blank', 'blank'));
  EXAMPLES.forEach((x, i) => {
    let g = groups.get(x.group);
    if (!g) { g = document.createElement('optgroup'); g.label = x.group; groups.set(x.group, g); s.append(g); }
    g.append(new Option(x.name, String(i)));
  });
  const custom = new Option('Your equation', 'custom'); custom.disabled = true; s.append(custom);
  s.onchange = () => { load(s.value === 'blank' ? blank() : structuredClone(EXAMPLES[Number(s.value)].doc)); if (s.value === 'blank') tex.focus(); };
}

// ---------- files ----------
let sayTimer = 0;
function say(message: string): void { $('status').textContent = message; clearTimeout(sayTimer); sayTimer = window.setTimeout(() => { $('status').textContent = ''; }, 5000); }
const problem = (e: unknown): string => (e instanceof DocError || e instanceof Error ? e.message : 'Something went wrong');
async function openFile(f: File): Promise<void> {
  try {
    if (f.size > LIMITS.file * 10) throw new Error('This file is too large');
    const t = await f.text();
    load(parseDoc(t.trimStart().startsWith('<') ? docFromSvg(t) : JSON.parse(t)));
    say(`Opened ${f.name}`);
  } catch (e) { say(e instanceof SyntaxError ? 'This file is not valid JSON' : problem(e)); }
}
$('open').onclick = () => $('file').click();
$<HTMLInputElement>('file').onchange = (e) => { const t = e.target as HTMLInputElement; if (t.files?.[0]) void openFile(t.files[0]); t.value = ''; };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) void openFile(f); });

function download(blob: Blob, ext: string): void {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = `symbolens-figure.${ext}`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const dlg = $<HTMLDialogElement>('dlgExport');
$('export').onclick = () => {
  applySource(); flushStorage(); hover = null; repaint();
  const invalid = !!$('error').textContent || !doc.latex.trim();
  const missing = doc.annotations.filter(a => !scene.units.has(a.id)).length;
  $('warning').textContent = invalid ? 'Correct the equation first. You can still save a JSON draft.' :
    missing ? missing + ' disconnected label(s) will be absent from the figure.' : '';
  for (const b of dlg.querySelectorAll<HTMLButtonElement>('[data-export]')) b.disabled = invalid && b.dataset.export !== 'json';
  $('proof').replaceChildren(...(invalid ? [] : [cleanSvg(scene,false)]));
  $('proof').hidden = invalid;
  dlg.querySelector('[data-export=pdf] span')!.textContent = hasLiveText(scene) ? '4× image PDF · white backing' : 'Vector figure for LaTeX and print.';
  $('exportNote').textContent = hasLiveText(scene) ? 'Some letters are not in the built-in font. In SVG they use the viewer’s own font. PNG keeps the exact look.' : 'SVG and PDF use vector outlines. Uncheck the box above for an artwork-only SVG.';
  dlg.showModal();
};
dlg.addEventListener('click', async (e) => {
  const kind = (e.target as Element).closest<HTMLElement>('[data-export]')?.dataset.export;
  if (!kind) return;
  try {
    if (kind === 'svg') download(new Blob([svgText(scene, $<HTMLInputElement>('embed').checked)], { type: 'image/svg+xml' }), 'svg');
    if (kind === 'json') download(new Blob([jsonText(doc)], { type: 'application/json' }), 'json');
    if (kind === 'pdf') download(hasLiveText(scene) ? await imagePdf(scene) : pdf(scene), 'pdf');
    if (kind === 'png2') download(await png(scene, 2), 'png');
    if (kind === 'png4') download(await png(scene, 4), 'png');
    if (kind === 'copy') await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(scene, 2) })]);
    dlg.close(); say(kind === 'copy' ? 'Image copied' : 'Figure exported');
  } catch (err) { $('exportNote').textContent = kind === 'copy' ? 'This browser blocked copying. Download the PNG instead.' : problem(err); }
});
$('share').onclick = async () => {
  applySource(); if ($('error').textContent) { say('Correct the source before sharing.'); return; }
  if (location.protocol === 'file:') { $('export').click(); $('exportNote').textContent = 'For offline sharing, choose editable SVG or JSON. Both include the project data.'; return; }
  let url: string;
  try { url = location.origin + location.pathname + toHash(doc); } catch (err) { say(problem(err)); return; }
  try { await navigator.clipboard.writeText(url); say('Link copied. It contains the whole figure.'); }
  catch { history.replaceState(null, '', url); say('Copy the link from the address bar'); }
};
$('help').onclick = () => $<HTMLDialogElement>('dlgHelp').showModal();
$('about').onclick = () => $<HTMLDialogElement>('dlgAbout').showModal();

for (const b of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  b.prepend(el('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, el('path', { d: ICONS[b.dataset.icon!] })));
  const name = b.title || b.textContent?.trim();
  if (name) b.setAttribute('aria-label', name);
}

// ---------- start ----------
let first: Doc | null = null, note = '';
try { first = fromHash(location.hash); if (first) { history.replaceState(null, '', location.pathname + location.search); note = 'Opened a shared figure'; } } catch { note = 'This share link is damaged'; }
if (!first) try { const s = localStorage.getItem(STORE); if (s) first = parseDoc(JSON.parse(s)); } catch { /* start with the example */ }
load(first ?? doc, false);
if (note) say(note);
document.documentElement.dataset.ready = 'true';
