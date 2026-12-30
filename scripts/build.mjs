// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT
// Builds one self-contained page. Its security policy allows only this exact script and style.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { shippedPackages, writeNotices } from './notices.mjs';

// MathJax imports its default font even when another one is set. Point that import to
// the font this app uses, so that the unused font never ships.
const oneFont = {
  name: 'one-font',
  setup: (b) => {
    b.onResolve({ filter: /^#default-font\/svg\/default\.js$/ }, () => ({ path: 'default-font', namespace: 'one-font' }));
    b.onLoad({ filter: /.*/, namespace: 'one-font' }, () => ({
      resolveDir: process.cwd(),
      contents: "import { MathJaxTexFont } from '@mathjax/mathjax-tex-font/mjs/svg.js'; export const Font = { fontName: '@mathjax/mathjax-tex-font', DefaultFont: MathJaxTexFont };",
    }));
  },
};
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const out = await build({
  entryPoints: ['src/ui/app.ts'], plugins: [oneFont], bundle: true, minify: true, format: 'iife', target: 'es2022',
  write: false, metafile: true, legalComments: 'none', charset: 'ascii', logLevel: 'warning',
});
const shipped = shippedPackages(out.metafile);
if (shipped.join(',') !== '@mathjax/mathjax-tex-font,@mathjax/src') throw Error('Unexpected bundle inventory');
const notices = await writeNotices(shipped);
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--').trim();
const css = (await build({ entryPoints: ['src/ui/style.css'], minify: true, write: false, legalComments: 'none' })).outputFiles[0].text.trim();
const sha = (s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const csp = [`default-src 'none'`, `script-src ${sha(js)}`, `style-src ${sha(css)}`, `img-src blob: data:`, `connect-src 'none'`, `base-uri 'none'`, `form-action 'none'`].join('; ');
const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" rx="10" fill="#6041ce"/><path d="M24 9H10l9 9-9 9h14" fill="none" stroke="#fff" stroke-width="2.8" stroke-linejoin="round"/><circle cx="26" cy="18" r="3" fill="#d8ff95"/></svg>');
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const html = (await readFile('src/ui/index.html', 'utf8'))
  .replace('%CSP%', () => csp).replace('%ICON%', () => icon).replace('%CSS%', () => css)
  .replace('%VERSION%', () => version).replace('%NOTICES%', () => escape(notices)).replace('%JS%', () => js);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
await writeFile('dist/.nojekyll', '');
await writeFile('dist/preview.png', await readFile('docs/social.png'));
await writeFile('dist/LICENSE.txt', await readFile('LICENSE'));
await writeFile('dist/THIRD_PARTY_NOTICES.txt', notices);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
