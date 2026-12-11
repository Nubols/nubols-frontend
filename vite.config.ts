import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
// KaTeX lists each math font as woff2, woff and ttf; library builds inline them
// all. Every engine that runs Desktop or Cloud reads woff2, so keep only that.
const katexWoff2Only = {
  postcssPlugin: 'katex-woff2-only',
  AtRule: {
    'font-face': (rule: { walkDecls: (prop: string, visit: (decl: { value: string }) => void) => void }) => {
      rule.walkDecls('src', decl => {
        if (!decl.value.includes('KaTeX_')) return
        const woff2 = decl.value.split(/,(?=\s*url\()/).find(source => source.includes('format("woff2")') || source.includes("format('woff2')"))
        if (woff2) decl.value = woff2.trim()
      })
    },
  },
}
const external = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.peerDependencies ?? {})]
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  // End-to-end tests point the dev page at a real runtime (tests/e2e).
  server: process.env.NUBOLS_E2E_RUNTIME ? {
    proxy: { '/api': { target: process.env.NUBOLS_E2E_RUNTIME, changeOrigin: true, rewrite: (path: string) => path.replace(/^\/api/, '') } },
  } : undefined,
  // Its own dependency cache: another dev server rebuilding the shared one
  // (--force) would pull it out from under the e2e server.
  cacheDir: process.env.NUBOLS_E2E_RUNTIME ? 'node_modules/.vite-e2e' : undefined,
  css: { postcss: { plugins: [katexWoff2Only] } },
  build: command === 'build' ? {
    lib: {
      entry: {
        index: resolve('src/runtime/index.ts'),
        primitives: resolve('src/runtime/primitives.ts'),
        workspace: resolve('src/runtime/workspace.ts'),
        dashboard: resolve('src/dashboard/index.ts'),
        transport: resolve('src/runtime/transport.ts'),
        testing: resolve('src/runtime/mockRuntime.ts'),
        brand: resolve('src/components/ui/NebulaMark.tsx'),
        shader: resolve('src/components/shader/NebulaBackground.tsx'),
        theme: resolve('src/theme/theme.ts'),
        code: resolve('src/components/ui/code-block.tsx'),
      },
      formats: ['es'],
      fileName: (_format, entry) => `${entry}.js`,
      cssFileName: 'runtime-ui',
    },
    rolldownOptions: { external: (id: string) => external.some(name => id === name || id.startsWith(`${name}/`)) },
    sourcemap: true,
  } : undefined,
}))
