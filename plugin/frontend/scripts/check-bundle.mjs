// Fails the build if frontend/dist/plugin.js is not a single-IIFE bundle with the
// unique top-level export. The panel concatenates every plugin bundle into one
// /plugins.js module, so an unwrapped bundle (minified top-level consts) breaks
// the frontend of ALL plugins with "Identifier '...' has already been declared".
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const file = resolve(here, '..', 'dist', 'plugin.js')
const EXPORTED_NAME = 'discordBotConfigPlugin'

const code = readFileSync(file, 'utf8')
const problems = []

if (!code.startsWith(`const ${EXPORTED_NAME} = (function() {\n`)) {
  problems.push(`the bundle must start with "const ${EXPORTED_NAME} = (function() {"`)
}
if (!code.trimEnd().endsWith(`export { ${EXPORTED_NAME} };`)) {
  problems.push(`the bundle must end with "export { ${EXPORTED_NAME} };"`)
}
const header = code.slice(0, code.indexOf('\n'))
if (/window\.Vue/.test(header)) {
  problems.push('the bundle head destructures window.Vue at top level (missing IIFE wrap)')
}
if (/export\s+default\b/.test(code)) {
  problems.push('export default is not allowed (collides when concatenated)')
}
const exportsCount = (code.match(/\nexport\s/g) || []).length
if (exportsCount !== 1) {
  problems.push(`expected exactly 1 export, found ${exportsCount}`)
}
try {
  execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
} catch (err) {
  problems.push(`node --check failed: ${String(err.stderr || err).trim().split('\n').slice(0, 3).join(' ')}`)
}

if (problems.length) {
  for (const problem of problems) console.error(`bundle check: ${problem}`)
  process.exit(1)
}
console.log(`bundle check ok: ${EXPORTED_NAME} wrapped in a single IIFE (${code.length} bytes)`)
