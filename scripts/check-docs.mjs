#!/usr/bin/env node
// Documentation guard for the repository (English-only docs):
//   - every markdown file under docs/ and bot/docs/ (plus the READMEs) has valid
//     relative links and anchors;
//   - no doc or source line matches a local pattern in .docs-leaks.
//
//   npm run check:docs   (from bot/ or the repo root)

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOC_TREES = [join(ROOT, 'docs'), join(ROOT, 'bot', 'docs')];
const READMES = [join(ROOT, 'README.md'), join(ROOT, 'bot', 'README.md'), join(ROOT, 'plugin', 'README.md')];
const problems = [];
const notes = [];

const read = (p) => readFileSync(p, 'utf8');

function markdownFiles(dir) {
  if (!existsSync(dir)) {
    problems.push(`${relative(ROOT, dir)}: missing directory`);
    return [];
  }
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...markdownFiles(full));
    else if (entry.name.endsWith('.md')) files.push(full);
  }
  return files.sort();
}

// GitHub's heading slug: strip markdown/inline code/punctuation, lowercase,
// spaces to hyphens. Accents are kept on purpose.
function slug(heading) {
  return heading
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|\*|_/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N} \-_]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function headings(file) {
  return read(file)
    .split('\n')
    .filter((l) => /^#{1,6}\s/.test(l))
    .map((l) => slug(l.replace(/^#{1,6}\s+/, '')));
}

function checkLinks(file) {
  const text = read(file);
  const dir = dirname(file);
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:)/.test(target)) continue;
    const [path, anchor] = target.split('#');
    let file2 = file;
    if (path) {
      const resolved = resolve(dir, path);
      if (!existsSync(resolved) || !statSync(resolved).isFile()) {
        problems.push(`${relative(ROOT, file)}: link to a missing file -> ${target}`);
        continue;
      }
      file2 = resolved;
    }
    if (anchor) {
      const want = decodeURIComponent(anchor).toLowerCase();
      if (!headings(file2).includes(want)) {
        problems.push(`${relative(ROOT, file)}: dead anchor -> ${target}`);
      }
    }
  }
}

// Internal details that must not reach the public repo.
//
// The strings depend on your machine (guild ids, host paths, real server
// aliases, usernames), so they live in a gitignored file — one regular
// expression per line, '#' starts a comment, matching is case-insensitive —
// and NOT in this script: a checker that ships the very secrets it protects is
// worse than no checker at all.
//
//   cp .docs-leaks.example .docs-leaks   # then list your own patterns
//
// Without that file the leak check is skipped (and reported as skipped).
const LEAKS_FILE = process.env.DOCS_LEAKS_FILE ?? join(ROOT, '.docs-leaks');

const LEAKS = existsSync(LEAKS_FILE)
  ? read(LEAKS_FILE)
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => new RegExp(line, 'i'))
  : null;

function checkLeaks(files) {
  if (!LEAKS) return;
  for (const file of files) {
    const lines = read(file).split('\n');
    lines.forEach((line, i) => {
      // The pattern itself is never printed: it is machine-specific data.
      if (LEAKS.some((re) => re.test(line))) {
        problems.push(`${relative(ROOT, file)}:${i + 1}: matches a pattern in .docs-leaks`);
      }
    });
  }
}

// ---- collect, check links, leaks -------------------------------------------

const docs = [...new Set([...DOC_TREES.flatMap(markdownFiles), ...READMES.filter(existsSync)])];
for (const dir of DOC_TREES) {
  const count = docs.filter((f) => f.startsWith(dir + '/')).length;
  if (count) notes.push(`${relative(ROOT, dir)}/: ${count} markdown files`);
}
docs.forEach(checkLinks);

// Leak check also covers the code: /help examples and test fixtures live there.
const codeFiles = [
  ...readdirSync(join(ROOT, 'bot', 'src')).filter((f) => f.endsWith('.js')).map((f) => join(ROOT, 'bot', 'src', f)),
  ...readdirSync(join(ROOT, 'bot', 'src', 'commands')).map((f) => join(ROOT, 'bot', 'src', 'commands', f)),
  ...readdirSync(join(ROOT, 'plugin')).filter((f) => f.endsWith('.go')).map((f) => join(ROOT, 'plugin', f)),
  ...readdirSync(join(ROOT, 'plugin', 'frontend', 'src'))
    .filter((f) => /\.(js|ts|vue)$/.test(f))
    .map((f) => join(ROOT, 'plugin', 'frontend', 'src', f)),
];
checkLeaks([...docs, ...codeFiles]);

// ---- report ----------------------------------------------------------------

if (!LEAKS) {
  notes.push(`leak check skipped: no ${relative(ROOT, LEAKS_FILE)} (see .docs-leaks.example)`);
}

for (const n of notes) console.log(`note: ${n}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`\nok: ${docs.length} markdown files checked (links, anchors)`);
