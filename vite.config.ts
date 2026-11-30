import { resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte()],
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
