// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

/** A small PDF writer for filled and stroked paths. The result is one vector page. */
export type Matrix = [number, number, number, number, number, number];
export interface Shape { d: string; m: Matrix; fill?: string; stroke?: string; lineWidth?: number; opacity?: number }

const n = (v: number): string => {
  const s = v.toFixed(3).replace(/\.?0+$/, '');
  return s === '-0' || s === '' ? '0' : s;
};
const rgb = (hex: string): string => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

/** Convert SVG path data to PDF operators. Arcs are not used by this app and are refused. */
export function pathToPdf(d: string, m: Matrix): string {
  const t = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const out: string[] = [];
  const at = (x: number, y: number): string => `${n(m[0] * x + m[2] * y + m[4])} ${n(m[1] * x + m[3] * y + m[5])}`;
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, last = '';
  const cubic = (a: number, b: number, c: number, e: number, X: number, Y: number): void => {
    out.push(`${at(a, b)} ${at(c, e)} ${at(X, Y)} c`); px = c; py = e; x = X; y = Y;
  };
  const quad = (a: number, b: number, X: number, Y: number): void => {
    cubic(x + (2 / 3) * (a - x), y + (2 / 3) * (b - y), X + (2 / 3) * (a - X), Y + (2 / 3) * (b - Y), X, Y); px = a; py = b;
  };
  while (i < t.length) {
    if (/[a-zA-Z]/.test(t[i])) cmd = t[i++];
    else if (cmd === 'M') cmd = 'L'; else if (cmd === 'm') cmd = 'l';
    const U = cmd.toUpperCase(), rel = cmd !== U, bx = rel ? x : 0, by = rel ? y : 0;
    const v = (): number => {
      const r = Number(t[i++]);
      if (!Number.isFinite(r)) throw new Error('Invalid path data');
      return r;
    };
    if (U === 'Z') { out.push('h'); x = sx; y = sy; }
    else if (U === 'M') { x = sx = bx + v(); y = sy = by + v(); out.push(`${at(x, y)} m`); }
    else if (U === 'L') { x = bx + v(); y = by + v(); out.push(`${at(x, y)} l`); }
    else if (U === 'H') { x = bx + v(); out.push(`${at(x, y)} l`); }
    else if (U === 'V') { y = by + v(); out.push(`${at(x, y)} l`); }
    else if (U === 'C') cubic(bx + v(), by + v(), bx + v(), by + v(), bx + v(), by + v());
    else if (U === 'S') { const s = 'CS'.includes(last); cubic(s ? 2 * x - px : x, s ? 2 * y - py : y, bx + v(), by + v(), bx + v(), by + v()); }
    else if (U === 'Q') quad(bx + v(), by + v(), bx + v(), by + v());
    else if (U === 'T') { const s = 'QT'.includes(last); quad(s ? 2 * x - px : x, s ? 2 * y - py : y, bx + v(), by + v()); }
    else throw new Error(`Unsupported path command: ${cmd}`);
    last = U;
  }
  return out.join('\n');
}

export function makePdf(width: number, height: number, shapes: Shape[], title: string): Uint8Array<ArrayBuffer> {
  const s = 0.75; // CSS pixels to points
  const alphas = [...new Set(shapes.map((q) => q.opacity ?? 1))];
  const body = shapes.map((q) => {
    const m = q.m, k: Matrix = [m[0] * s, -m[1] * s, m[2] * s, -m[3] * s, m[4] * s, (height - m[5]) * s];
    const path = pathToPdf(q.d, k);
    if (!path) return '';
    const paint = q.fill && q.stroke ? 'B' : q.fill ? 'f' : 'S';
    return `q /G${alphas.indexOf(q.opacity ?? 1)} gs${q.fill ? ` ${rgb(q.fill)} rg` : ''}${q.stroke ? ` ${rgb(q.stroke)} RG ${n((q.lineWidth ?? 1) * s)} w 1 J 1 j` : ''}\n${path}\n${paint} Q`;
  }).join('\n');
  const hex = 'FEFF' + [...title].flatMap((c) => c.length === 2 ? [c.charCodeAt(0), c.charCodeAt(1)] : [c.charCodeAt(0)]).map((c) => c.toString(16).padStart(4, '0')).join('');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(width * s)} ${n(height * s)}] /Contents 4 0 R /Resources << /ExtGState << ${alphas.map((a, i) => `/G${i} << /ca ${n(a)} /CA ${n(a)} >>`).join(' ')} >> >> >>`,
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    `<< /Title <${hex}> /Producer (Symbolens) >>`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}` +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0));
}
