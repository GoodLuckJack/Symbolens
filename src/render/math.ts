// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT

import { mathjax } from '@mathjax/src/mjs/mathjax.js';
import { TeX } from '@mathjax/src/mjs/input/tex.js';
import { SVG } from '@mathjax/src/mjs/output/svg.js';
import { browserAdaptor } from '@mathjax/src/mjs/adaptors/browserAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/mjs/handlers/html.js';
import { MathJaxTexFont } from '@mathjax/mathjax-tex-font/mjs/svg.js';
import '@mathjax/src/mjs/input/tex/base/BaseConfiguration.js';
import '@mathjax/src/mjs/input/tex/ams/AmsConfiguration.js';
import '@mathjax/src/mjs/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import '@mathjax/src/mjs/input/tex/braket/BraketConfiguration.js';
import '@mathjax/src/mjs/input/tex/textmacros/TextMacrosConfiguration.js';

RegisterHTMLHandler(browserAdaptor());
/*
 * Packages that can add links, scripts, classes, styles or load code (html, require,
 * action, unicode, autoload) are left out on purpose. Do not add them.
 */
const engine = mathjax.document(document, {
  InputJax: new TeX({
    packages: ['base', 'ams', 'boldsymbol', 'braket', 'textmacros'],
    maxMacros: 500, maxBuffer: 8192,
    formatError: (_jax: unknown, error: Error) => { throw error; },
  }),
  OutputJax: new SVG({ fontCache: 'none', fontData: MathJaxTexFont, displayOverflow: 'overflow', linebreaks: { inline: false } } as never),
});

/** Math as SVG content in units of 1/1000 em, with its top-left corner at (x, y). */
export interface Rendered { content: SVGGElement; x: number; y: number; w: number; h: number }

export function render(latex: string, display = true): Rendered {
  const out = engine.convert(latex, { display, em: 16, ex: 8, containerWidth: 1e6 }) as HTMLElement;
  const svg = out.querySelector('svg');
  const content = svg?.querySelector(':scope > g') as SVGGElement | null;
  const box = svg?.getAttribute('viewBox')?.split(' ').map(Number);
  if (!content || !box || box.some((v) => !Number.isFinite(v))) throw new Error('This expression cannot be drawn');
  return { content, x: box[0], y: box[1], w: box[2], h: box[3] };
}

const ESCAPES: Record<string, string> = {
  '\\': '\\backslash', '{': '\\{', '}': '\\}', '#': '\\#', '%': '\\%', '&': '\\&', '_': '\\_', '$': '\\$', '^': '\\hat{}', '~': '\\sim',
};
const escapeText = (s: string): string => s.replace(/[\\{}#%&_$^~]/g, (c) =>
  '\\{}^~'.includes(c) && c !== '{' && c !== '}' ? `}${c === '^' ? '\\wedge ' : ESCAPES[c] + ' '}\\textsf{` : ESCAPES[c]);

const wide = (w: string): number => (w.length > 1 && w.startsWith('$')
  ? Math.max(1, w.replace(/\\[a-z]+/gi, 'x').replace(/[${}^_]/g, '').length)
  : [...w].reduce((n, c) => n + (c > '\u2e80' ? 2 : 1), 0));
function wrap(words: string[], max: number): string[] {
  const lines: string[] = [];
  let size = 0;
  for (const w of words) {
    if (lines.length && size + 1 + wide(w) <= max) { lines[lines.length - 1] += ` ${w}`; size += 1 + wide(w); } else { lines.push(w); size = wide(w); }
  }
  return lines;
}
/** Split "prior $P(A)$" into words and math, then wrap to lines of similar length. */
export function labelLines(label: string, max = 24): string[] {
  const words = (label.trim().match(/\$[^$]+\$|[^\s$]+|\$/g) ?? [])
    .flatMap((w) => (!w.startsWith('$') && wide(w) > max ? [...w].reduce<string[]>((a, c) => { if (!a.length || wide(a.at(-1)! + c) > max) a.push(c); else a[a.length - 1] += c; return a; }, []) : [w]));
  let best = wrap(words, max);
  for (let m = max - 1; m > 6; m--) {
    const t = wrap(words, m);
    if (t.length > best.length) break;
    best = t;
  }
  return best;
}
export function renderLabel(line: string): Rendered {
  const tex = line.split(/(\$[^$]+\$)/).filter(Boolean)
    .map((p) => (p.length > 2 && p.startsWith('$') && p.endsWith('$') ? p.slice(1, -1) : `\\textsf{${escapeText(p)}}`)).join('');
  try { return render(tex, false); }
  catch { return render(`\\textsf{${escapeText(line)}}`, false); }
}
