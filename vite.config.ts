import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { join, normalize, resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// dataset/ sits at the top level so other projects can reuse it, outside
// public/, so Vite doesn't know about it. This serves it at /dictionaries/ in
// dev and copies it into dist/dictionaries/ on build, without a second
// committed copy (ADR 0010).
function dictionaries(): Plugin {
  const source = resolve(import.meta.dirname, 'dataset')
  let outDir = 'dist'
  return {
    name: 'proofpanel-dictionaries',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/dictionaries', (req, res, next) => {
        const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]))
        const file = join(source, path)
        if (!file.startsWith(source) || !existsSync(file) || !statSync(file).isFile()) return next()
        res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8')
        createReadStream(file).pipe(res)
      })
    },
    writeBundle() {
      cpSync(source, join(outDir, 'dictionaries'), { recursive: true })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte(), dictionaries()],
  build: {
    rollupOptions: {
      // Two pages: the checker, and a static FAQ that never loads the engine.
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        faq: resolve(import.meta.dirname, 'faq/index.html'),
      },
    },
  },
  test: {
    // Pure unit tests sit beside their modules; the Harper engine tests live
    // in tests/ because they need LocalLinter, which must never be under src/.
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
  },
})
