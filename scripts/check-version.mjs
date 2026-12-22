#!/usr/bin/env node
// One version for the whole repository: the root VERSION file is the source of
// truth and the two package.json files (and their locks) must match it.
//
//   npm run check:version   (from bot/ or the repo root)

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = readFileSync(join(ROOT, 'VERSION'), 'utf8').trim();
const problems = [];

if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  problems.push(`VERSION is not semver: ${JSON.stringify(version)}`);
}

for (const file of ['bot/package.json', 'plugin/frontend/package.json']) {
  const pkg = JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
  if (pkg.version !== version) problems.push(`${file}: version ${pkg.version} != VERSION ${version}`);
}

for (const file of ['bot/package-lock.json', 'plugin/frontend/package-lock.json']) {
  const lock = JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
  if (lock.version !== version) problems.push(`${file}: version ${lock.version} != VERSION ${version}`);
  const rootPkg = lock.packages?.['']?.version;
  if (rootPkg !== undefined && rootPkg !== version) {
    problems.push(`${file}: packages[""].version ${rootPkg} != VERSION ${version}`);
  }
}

if (problems.length) {
  console.error('\nversion problems:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`ok: version ${version} consistent (VERSION, bot, plugin frontend and locks)`);
