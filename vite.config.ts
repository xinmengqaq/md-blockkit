import { fileURLToPath, URL } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

import { cssLayerPostcssPlugin } from './cssLayer'

export default defineConfig({
  plugins: [react()],
  css: {
    postcss: {
      plugins: [cssLayerPostcssPlugin],
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: './tests/setup.ts',
    globals: true,
  },
})
