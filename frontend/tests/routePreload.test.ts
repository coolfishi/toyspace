import { describe, expect, it } from 'vitest'
import { preloadForPath } from '../scripts/route-preload.mjs'

const files = { home: ['h.js'], product: ['p.js', 'p.css'], login: ['l.js'], orders: ['o.js'] }

describe('按地址提前下载', () => {
  it('商品页带上这件商品的主图', () => {
    expect(preloadForPath('/', files, '/products/JJ-01')).toEqual(['p.js', 'p.css', 'art/JJ-01-1.webp'])
    expect(preloadForPath('/demo/', files, '/demo/products/NR-02/')).toEqual(['p.js', 'p.css', 'art/NR-02-1.webp'])
    // 不能改动原来的清单
    expect(files.product).toHaveLength(2)
  })
  it('首页、登录、订单各取各的', () => {
    expect(preloadForPath('/', files, '/')).toEqual(['h.js'])
    expect(preloadForPath('/demo/', files, '/demo/')).toEqual(['h.js'])
    expect(preloadForPath('/', files, '/orders')).toEqual(['o.js'])
  })
  it('不认识的地址什么都不下载', () => {
    for (const path of ['/nope', '/products/abc', '/constructor', '/toString']) expect(preloadForPath('/', files, path)).toEqual([])
    expect(preloadForPath('/demo/', files, '/demo')).toEqual([])
  })
})
