import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { products } from '@/data/products'
import { productHtml } from '../scripts/product-pages.mjs'

const html = readFileSync('index.html', 'utf8')

describe('商品链接的分享卡片', () => {
  it('每件商品都有卡片图，没有就重跑 scripts/build-share-cards.mjs', () => {
    expect(products.filter((p) => !existsSync(`public/share/${p.id}.jpg`)).map((p) => p.id)).toEqual([])
  })

  it('标题、简介和图片换成这件商品，且不带会丢掉队伍号的 og:url', () => {
    const out = productHtml(html, products[0])
    expect(out).toContain(`<meta property="og:title" content="${products[0].name}" />`)
    expect(out).toContain(`/share/${products[0].id}.jpg"`)
    expect(out).toContain(`<title>${products[0].name} | 玩集 TOYSPACE</title>`)
    expect(out).not.toContain('og:url')
  })

  it('商品文字里的特殊字符不会弄坏标签', () => {
    expect(productHtml(html, { ...products[0], name: 'A "B" <C> $&' })).toContain('content="A &quot;B&quot; &lt;C> $&amp;"')
  })
})
