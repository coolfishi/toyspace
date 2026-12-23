/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { productPages } from './scripts/product-pages.mjs'
import { routePreload } from './scripts/route-preload.mjs'

// 开发代理目标只在本地 .env.*.local 中配置，不写入仓库
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy: Record<string, object> = {}
  if (env.GBM_PROXY_TARGET) {
    proxy['/api/v1/gbm'] = { target: env.GBM_PROXY_TARGET, changeOrigin: true }
  }
  if (env.MALL_PROXY_TARGET) {
    for (const path of ['/api/v1/alipay', '/api/v1/login']) {
      proxy[path] = { target: env.MALL_PROXY_TARGET, changeOrigin: true }
    }
  }

  return {
    plugins: [vue(), routePreload(), productPages()],
    // 照顾旧一些的手机：默认目标会把媒体查询转成 iOS 16.4 以前不认识的写法，手机版样式会整个失效
    build: { target: ['chrome87', 'edge88', 'firefox78', 'safari14'] },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { port: 5173, proxy },
    test: {
      environment: 'jsdom',
      include: ['tests/**/*.test.ts'],
      setupFiles: ['tests/setup.ts'],
      // 默认会把 css 清空；字体收录范围的检查要读这一份
      css: { include: [/title-subset/] },
    },
  }
})
