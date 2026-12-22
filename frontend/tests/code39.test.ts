import { describe, expect, it } from 'vitest'
import { products } from '@/data/products'
import { code39 } from '@/utils/code39'

describe('code39', () => {
  it('每个字符 5 条黑线、12 个窄段宽，首尾加起止符', () => {
    const code = code39('NR-01')!
    expect(code.bars).toHaveLength(7 * 5)
    expect(code.width).toBe(7 * 13 - 1)
    // 起止符 * 是 窄 窄 宽 宽 窄
    expect(code.bars.slice(0, 5).map((b) => b.w)).toEqual([1, 1, 2, 2, 1])
  })

  it('不同商品的条码不同', () => {
    const all = products.map((p) => JSON.stringify(code39(p.id)))
    expect(new Set(all).size).toBe(products.length)
  })

  it('不支持的字符返回 null', () => {
    expect(code39('鸣人')).toBeNull()
    expect(code39('A*B')).toBeNull()
  })
})
