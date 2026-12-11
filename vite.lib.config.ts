import { fileURLToPath, URL } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

export default defineConfig({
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
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // 该包 browser 入口在模块顶层执行 document.createElement，SSR 导入即崩；
      // 指向纯数据版本，浏览器和 Node 都能跑
      'decode-named-character-reference': fileURLToPath(
        new URL(
          './node_modules/decode-named-character-reference/index.js',
          import.meta.url,
        ),
      ),
    },
  },
  build: {
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'md-blockkit',
    },
    rollupOptions: {
      // gsap 有全局 ticker 和插件表，内联会让宿主拿到第二份实例；必须外置由宿主提供
      external: (id) =>
        ['react', 'react-dom', 'react/jsx-runtime', 'gsap'].includes(id) ||
        id.startsWith('gsap/'),
      output: {
        // 组件用到 hooks 和 portal，Next.js App Router 里必须显式声明客户端组件
        banner: "'use client';",
      },
    },
  },
})
