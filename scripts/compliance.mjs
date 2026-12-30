// SPDX-FileCopyrightText: 2026 GoodLuckJack
// SPDX-License-Identifier: MIT
// Release gate: licenses, notices, file headers, private data and git history.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SHIPPED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'BlueOak-1.0.0']);
const DEV_ONLY = new Set([...SHIPPED, 'MPL-2.0']);
const problems = [];
const bad = (m) => problems.push(m);

// 1. Every installed package has an allowed license.
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const rows = Object.entries(lock.packages).filter(([k]) => k).map(([k, p]) => ({ name: k.replace(/^.*node_modules\//, ''), version: p.version, license: p.license, dev: !!p.dev || !!p.devOptional , url: p.resolved ?? '' }));
for (const r of rows) {
  if (!(r.dev ? DEV_ONLY : SHIPPED).has(r.license)) bad(`License not allowed: ${r.name} ${r.license}`);
  if (r.url && !r.url.startsWith('https://registry.npmjs.org/')) bad(`Unexpected package source: ${r.name}`);
}

// 2. Notices match the code inside the build.
const notices = readFileSync('THIRD_PARTY_NOTICES.txt', 'utf8'), html = readFileSync('dist/index.html', 'utf8');
if (notices.includes('MISSING LICENSE TEXT')) bad('A shipped package has no license text');
if (notices !== readFileSync('dist/THIRD_PARTY_NOTICES.txt', 'utf8')) bad('Notices are out of date. Run npm run build');
if (/newcm|New Computer Modern/i.test(notices)) bad('The unused default font is in the build');

// 3. The page cannot load or send anything.
if (!/connect-src 'none'/.test(html) || /unsafe-(inline|eval)/.test(html)) bad('The content security policy is too loose');
if (/<(script|link|img|iframe)[^>]+(src|href)="https?:/i.test(html)) bad('The page loads a remote file');

// 4. Source files carry license headers.
const SKIP = new Set(['node_modules', 'dist', '.git', 'package-lock.json']);
const walk = (d) => readdirSync(d).filter((f) => !SKIP.has(f)).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('.');
for (const f of files) if (/\.(ts|mjs|css|html|yml)$/.test(f) && !readFileSync(f, 'utf8').slice(0, 300).includes('SPDX-License-Identifier: MIT')) bad(`No license header: ${f}`);

// 5. No secrets, local paths or email addresses, in files or in any commit.
const RULES = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY/], ['token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|sk-[A-Za-z0-9_-]{24,}|AKIA[0-9A-Z]{16}|xox[abpr]-[\w-]{10,})/],
  ['local path', /(\/Users\/|\/home\/[a-z]|[A-Z]:\\Users\\)/], ['email address', /\b[\w.+-]+@(?!users\.noreply\.github\.com)[\w-]+\.(com|org|net|edu|cn|io)\b/],
];
// Optional: list private words (one per line) in .private-words. Git ignores that file.
if (existsSync('.private-words')) for (const w of readFileSync('.private-words', 'utf8').split('\n').map((s) => s.trim()).filter(Boolean)) RULES.push(['private word', new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')]);
const scan = (text, where) => { for (const [kind, re] of RULES) if (re.test(text)) bad(`Possible ${kind}: ${where}`); };
for (const f of files) if (!/\.(png|gif)$/.test(f) && !['.private-words', join('scripts', 'compliance.mjs')].includes(f)) {
  const t = readFileSync(f, 'utf8');
  scan(f.startsWith('licenses') || f === 'THIRD_PARTY_NOTICES.txt' ? t.replace(/\S+@\S+/g, '') : t, f);
}
if (existsSync('.git')) {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 29 });
  try {
    for (const l of new Set(git('log', '--all', '--format=%an <%ae>%n%cn <%ce>').split('\n').filter(Boolean)))
      if (!/@users\.noreply\.github\.com>$|<noreply@github\.com>$/.test(l)) bad('A commit uses an address that is not a GitHub noreply address');
    scan(git('log', '--all', '--format=%B'), 'commit messages');
    scan(git('log', '--all', '-p', '--format=', '--', '.', ':!package-lock.json', ':!licenses', ':!THIRD_PARTY_NOTICES.txt', ':!scripts/compliance.mjs'), 'git history');
  } catch { bad('Git history scan failed'); }
} else console.log('Note: no git repository here, so history was not checked.');

console.log(`${rows.filter((r) => !r.dev).length} runtime and ${rows.filter((r) => r.dev).length} development packages checked.`);
if (problems.length) { console.error('BLOCKED\n' + problems.map((p) => ` - ${p}`).join('\n')); process.exit(1); }
console.log('PASS: automated checks found no problem. This is not legal advice or a guarantee.');
