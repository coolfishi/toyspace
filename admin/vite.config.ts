import { fileURLToPath, URL } from 'node:url'
/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { routePreload } from './scripts/route-preload.mjs'

// 管理台部署在 /admin/ 路径下；本地开发时 /api 代理到商城服务
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: '/admin/',
    plugins: [vue(), routePreload()],
    // 照顾旧一些的手机：默认目标会把媒体查询转成 iOS 16.4 以前不认识的写法，手机版样式会整个失效
    build: { target: ['chrome87', 'edge88', 'firefox78', 'safari14'] },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // 单测默认把 css 清空；字体收录范围的检查要读这一份
    test: { css: { include: [/title-subset/] } },
    server: {
      port: 5180,
      proxy: env.MALL_PROXY_TARGET ? { '/api/admin': { target: env.MALL_PROXY_TARGET, changeOrigin: true } } : undefined,
    },
  }
})
