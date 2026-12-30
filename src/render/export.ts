// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

import type { Doc } from '../core/document.ts';
import { makePdf, type Shape } from '../core/pdf.ts';
import { el, type Scene } from './scene.ts';

/** A clean copy: no editor layer, no internal attributes, no scripts. */
export function cleanSvg(scene: Scene, editable = true): SVGSVGElement {
  const { width, height } = scene.plan;
  const out = el('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img' });
  for (const c of scene.svg.childNodes) out.append(c.cloneNode(true));
  out.querySelectorAll('[data-ui]').forEach((n) => n.remove());
  if (!editable) {
    out.querySelector('title')?.replaceChildren('Annotated equation');
    out.querySelector('desc')?.remove();
  }
  if (editable) out.insertBefore(el('metadata', { id: 'symbolens' }, JSON.stringify(scene.doc)), out.children[2] ?? null);
  for (const n of out.querySelectorAll('*'))
    for (const a of [...n.attributes]) if (a.name.startsWith('data-') || a.name === 'class' || a.name === 'style') n.removeAttribute(a.name);
  return out;
}
export const svgText = (scene: Scene, editable = true): string => new XMLSerializer().serializeToString(cleanSvg(scene, editable));

/** Read the document stored in an exported SVG. The markup itself is never inserted into the page. */
export function docFromSvg(text: string): unknown {
  const meta = new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('metadata#symbolens');
  if (!meta?.textContent) throw new Error('This SVG was not made with Symbolens');
  return JSON.parse(meta.textContent);
}

async function raster(scene: Scene, factor: number): Promise<HTMLCanvasElement> {
  const { width, height } = scene.plan;
  if (Math.max(width,height)*factor > 16000 || width*height*factor*factor > 24000000) throw new Error("Figure too large. Reduce its size or export SVG.");
  const url = URL.createObjectURL(new Blob([svgText(scene, false)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = scene.plan.width * factor;
    c.height = scene.plan.height * factor;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/** True when some letters are not in the built-in math font and stay as live text. */
export const hasLiveText = (scene: Scene): boolean => !!scene.svg.querySelector('text');

export function pdf(scene: Scene): Blob {
  if (hasLiveText(scene)) throw new Error('PDF supports Latin and Greek labels. Use SVG or PNG for this figure.');
  const svg = scene.svg, shapes: Shape[] = [];
  const walk = (n: Element, m: DOMMatrix, inherited: { fill: string; stroke: string; width: number }): void => {
    if (!(n instanceof SVGGraphicsElement) || n.hasAttribute('data-ui')) return;
    const t = n.transform.baseVal.consolidate()?.matrix;
    const at = t ? m.multiply(DOMMatrix.fromMatrix(t)) : m;
    const now = {
      fill: n.getAttribute('fill') ?? inherited.fill, stroke: n.getAttribute('stroke') ?? inherited.stroke,
      width: Number(n.getAttribute('stroke-width') ?? inherited.width),
    };
    if (n instanceof SVGGElement || n instanceof SVGSVGElement) { for (const c of n.children) walk(c, at, now); return; }
    let d = n.getAttribute('d') ?? '';
    if (n instanceof SVGRectElement) {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(n.getAttribute(k) ?? 0));
      d = `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    } else if (n instanceof SVGLineElement) {
      const [a, b, c, e] = ['x1', 'y1', 'x2', 'y2'].map((k) => Number(n.getAttribute(k) ?? 0));
      d = `M${a} ${b}L${c} ${e}`;
    } else if (!(n instanceof SVGPathElement)) throw new Error('This equation uses a shape that PDF export does not support yet. Use SVG.');
    if (!d) return;
    const scale = Math.sqrt(Math.abs(at.a * at.d - at.b * at.c));
    shapes.push({
      d, m: [at.a, at.b, at.c, at.d, at.e, at.f],
      fill: now.fill === 'none' ? undefined : now.fill,
      stroke: now.stroke === 'none' || now.width === 0 ? undefined : now.stroke,
      lineWidth: now.width * scale, opacity: Number(n.getAttribute('fill-opacity') ?? 1),
    });
  };
  for (const c of svg.children) walk(c, new DOMMatrix(), { fill: 'none', stroke: 'none', width: 0 });
  return new Blob([makePdf(scene.plan.width, scene.plan.height, shapes, scene.doc.latex)], { type: 'application/pdf' });
}

export const jsonText = (doc: Doc): string => JSON.stringify(doc, null, 2) + '\n';

export async function png(scene: Scene, factor: number): Promise<Blob> {
  const c = await raster(scene, factor);
  return new Promise((ok,no) => c.toBlob(b => b ? ok(b) : no(new Error('Image too large')), 'image/png'));
}

/** Preserve browser-rendered fallback scripts without embedding a system font. */
export async function imagePdf(scene: Scene): Promise<Blob> {
  const c = await raster(scene, 4);
  const ctx = c.getContext('2d')!;
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  const rgb = new Uint8Array(c.width * c.height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i]; rgb[j++] = rgba[i+1]; rgb[j++] = rgba[i+2];
  }
  const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
  const data = await new Response(stream).blob();
  const w = scene.plan.width * .75, h = scene.plan.height * .75;
  const content = `q ${w} 0 0 ${h} 0 0 cm /Figure Do Q`;
  let file = new Blob(['%PDF-1.4\n']);
  const offsets: string[] = [];
  function object(...parts: BlobPart[]): void {
    offsets.push(String(file.size).padStart(10,'0') + ' 00000 n \n');
    file = new Blob([file, offsets.length + ' 0 obj\n', ...parts, '\nendobj\n']);
  }
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object('<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Figure 5 0 R >> >> /Contents 4 0 R >>`);
  object(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  object(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${data.size} >>\nstream\n`, data, '\nendstream');
  return new Blob([file, 'xref\n0 6\n0000000000 65535 f \n', ...offsets,
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${file.size}\n%%EOF\n`], {type:'application/pdf'});
}
