import { createPluginConfig } from '@gameap/plugin-sdk/vite'

// GameAP concatenates every plugin frontend bundle into one /plugins.js module.
// Rollup leaves minified top-level bindings (w, A, L, ...) that collide with the
// other plugins: the panel then fails with "Identifier 'w' has already been
// declared" and NO plugin loads. Wrap this bundle in an IIFE so every internal
// binding is function-scoped; the only top-level binding is the plugin's unique
// exported name.
//
// Do NOT export default: two concatenated plugins using `export default`
// collide too ("Identifier '.default' has already been declared").
const EXPORTED_NAME = 'discordBotConfigPlugin'

const wrapForConcatenation = {
  name: 'wrap-for-concatenation',
  generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== 'chunk' || !file.isEntry) continue
      // Accept `$` in identifiers: Rollup renames the local binding to `$0`
      // (or similar) depending on mangling, and a `\w+` pattern would miss it.
      const match = file.code.match(
        /\nexport\s*\{\s*([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)\s*\};?\s*$/,
      )
      if (!match) {
        throw new Error(
          `${file.fileName}: expected a single \`export { x as ${EXPORTED_NAME} }\` at the end of the bundle; ` +
            'refusing to emit an unwrapped bundle that would break the panel /plugins.js',
        )
      }
      const [, local, exported] = match
      if (exported !== EXPORTED_NAME) {
        throw new Error(`${file.fileName}: exported name is "${exported}", expected "${EXPORTED_NAME}"`)
      }
      const body = file.code.slice(0, match.index)
      if (/\nexport\s/.test(body)) {
        throw new Error(`${file.fileName}: more than one export in the bundle; only ${EXPORTED_NAME} is allowed`)
      }
      file.code =
        `const ${exported} = (function() {\n${body}\nreturn ${local};\n})();\n` +
        `export { ${exported} };\n`
      file.map = null
    }
  },
}

const config = createPluginConfig({
  entry: 'src/index.ts',
  name: 'plugin',
  outDir: 'dist',
})
config.plugins = [...(config.plugins || []), wrapForConcatenation]

export default config
