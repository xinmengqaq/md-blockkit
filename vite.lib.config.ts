import { fileURLToPath, URL } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

import { cssLayerPostcssPlugin } from './cssLayer'

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  css: {
    postcss: {
      plugins: [cssLayerPostcssPlugin],
    },
  },
  plugins: [
    react(),
    dts({
      tsconfigPath: './tsconfig.app.json',
      include: ['src'],
      exclude: ['playground'],
    }),
  ],
  resolve: {
    alias: {
      '@': src('./src'),
      // 该包 browser 入口在模块顶层执行 document.createElement，SSR 导入即崩；
      // 指向纯数据版本，浏览器和 Node 都能跑
      'decode-named-character-reference': src(
        './node_modules/decode-named-character-reference/index.js',
      ),
    },
  },
  build: {
    lib: {
      entry: {
        index: src('./src/index.ts'),
        editor: src('./src/editor/index.ts'),
        loader: src('./src/loader.ts'),
        drafts: src('./src/images/drafts.ts'),
        gsap: src('./src/gsap.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
      cssFileName: 'md-blockkit',
    },
    cssCodeSplit: false,
    rollupOptions: {
      // gsap 有全局 ticker 和插件表，内联会让宿主拿到第二份实例；必须外置由宿主提供
      external: (id) =>
        ['react', 'react-dom', 'react/jsx-runtime', 'gsap'].includes(id) ||
        id.startsWith('gsap/'),
      output: {
        // 组件用到 hooks 和 portal，Next.js App Router 里必须显式声明客户端组件
        banner: "'use client';",
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
})
