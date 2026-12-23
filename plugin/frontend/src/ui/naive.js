// Access to the panel's runtime libraries. The GameAP panel exposes naive-ui
// globally as window.NaiveUI (web/frontend/js/plugins/loader.js); the plugin
// SDK only externalizes vue/vue-router/pinia/axios/@gameap/ui, so naive
// components must be read from that global instead of imported (importing
// naive-ui would bundle the whole library into the plugin).
export function naive() {
  return (typeof window !== 'undefined' && window.NaiveUI) || {}
}
