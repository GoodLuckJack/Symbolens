// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT
// Writes notices for the packages whose code is really inside the build.
import { readFileSync, readdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';

export function shippedPackages(meta) {
  const used = new Set();
  for (const o of Object.values(meta.outputs))
    for (const [file, { bytesInOutput }] of Object.entries(o.inputs)) {
      const m = bytesInOutput > 0 && file.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//);
      if (m) used.add(m[1]);
    }
  return [...used].sort();
}
export function notices(names) {
  const apache = readFileSync('licenses/Apache-2.0.txt', 'utf8');
  const parts = names.map((name) => {
    const dir = `node_modules/${name}`, p = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
    const url = String(p.repository?.url ?? p.repository ?? p.homepage ?? '').replace(/^git\+/, '');
    const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f)), extra = readdirSync(dir).find((f) => /^notice/i.test(f));
    const text = p.license === 'Apache-2.0' ? 'License text: see "Apache License 2.0" below.' : file ? readFileSync(`${dir}/${file}`, 'utf8').trim() : 'MISSING LICENSE TEXT';
    const who = name.startsWith('@mathjax/') ? 'Copyright The MathJax Consortium' : '';
    return [`${name} ${p.version}`, `License: ${p.license}`, who, `Source: ${url}`, text, extra ? readFileSync(`${dir}/${extra}`, 'utf8') : ''].filter(Boolean).join('\n');
  });
  return ['THIRD-PARTY NOTICES', 'Symbolens itself is under the MIT License. Its build contains the unmodified packages below, bundled and minified.', ...parts,
    readFileSync('licenses/FONT-NOTE.txt', 'utf8').trim(), 'Apache License 2.0\n\n' + apache.trim(), 'SIL Open Font License 1.1\n\n' + readFileSync('licenses/OFL-1.1.txt', 'utf8').trim(),
  ].join('\n\n' + '-'.repeat(72) + '\n\n') + '\n';
}
export async function writeNotices(names) {
  const text = notices(names);
  await writeFile('THIRD_PARTY_NOTICES.txt', text);
  return text;
}
