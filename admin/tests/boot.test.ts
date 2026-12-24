import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { preloadForPath } from '../scripts/route-preload.mjs'

describe('启动画面', () => {
  it('骨架里的标题和页面标题一致', () => {
    const html = readFileSync('index.html', 'utf8')
    const main = readFileSync('src/main.ts', 'utf8')
    const pages = [...main.matchAll(/path: '\/(\w+)'.*meta: \{ title: '([^']+)'(?:, list: true)? \}/g)]
    expect(pages.length).toBeGreaterThan(5)
    for (const [, path, title] of pages) expect(html).toContain(`${path}: '${title}'`)
  })

  it('按地址提前下载，没登录一律是登录页', () => {
    const files = { overview: ['o.js'], login: ['l.js'], orders: ['r.js'] }
    expect(preloadForPath(files, '/admin', true)).toEqual(['o.js'])
    expect(preloadForPath(files, '/admin/', true)).toEqual(['o.js'])
    expect(preloadForPath(files, '/admin/orders', true)).toEqual(['r.js'])
    expect(preloadForPath(files, '/admin/login', true)).toEqual(['o.js'])
    expect(preloadForPath(files, '/admin/constructor', true)).toEqual(['o.js'])
    expect(preloadForPath(files, '/admin/orders', false)).toEqual(['l.js'])
  })
})
