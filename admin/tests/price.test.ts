import { describe, expect, it } from 'vitest'
import { byConcern, groupPrice, priceDoubt, priceRows, rowsDoubt } from '../src/price'

describe('拼团价预览', () => {
  it('直减，最低 1 分钱', () => {
    expect(groupPrice(199, 'ZJ', '30')).toBe(169)
    expect(groupPrice(20, 'ZJ', '30')).toBe(0.01)
  })
  it('满减，没到门槛按原价', () => {
    expect(groupPrice(200, 'MJ', '200,50')).toBe(150)
    expect(groupPrice(199, 'MJ', '200, 50')).toBe(199)
  })
  it('折扣去掉小数，不受浮点误差影响', () => {
    expect(groupPrice(199, 'ZK', '0.8')).toBe(159)
    expect(groupPrice(100, 'ZK', '0.29')).toBe(29)
    expect(groupPrice(1, 'ZK', '0.5')).toBe(0.01)
  })
  it('N 元购', () => {
    expect(groupPrice(199, 'N', '9.9')).toBe(9.9)
  })
  it('没填完或格式不对时不显示', () => {
    expect(groupPrice(0, 'ZJ', '30')).toBeNull()
    expect(groupPrice(199, 'ZJ', '')).toBeNull()
    expect(groupPrice(199, 'MJ', '200')).toBeNull()
    expect(groupPrice(199, 'ZK', 'abc')).toBeNull()
    expect(groupPrice(199, null, null)).toBeNull()
  })
})

describe('改价看着不对', () => {
  const was = { single: 199, group: 169 }
  it('少打、多打一位都要提醒，平常的调价不打扰', () => {
    expect(priceDoubt({ single: 1990, group: 1960 }, was)).toContain('一倍以上')
    expect(priceDoubt({ single: 80, group: 50 }, was)).toContain('一倍以上')
    expect(priceDoubt({ single: 189, group: 159 }, was)).toBe('')
    expect(priceDoubt({ single: 199, group: 60 }, was)).toContain('拼团价和现在差了')
  })
  it('优惠把拼团价减到底，新增时也提醒；没填完不说', () => {
    expect(priceDoubt({ single: 19.9, group: 0.01 }, null)).toContain('0.01')
    expect(priceDoubt({ single: 1999, group: null }, null)).toBe('')
    expect(priceDoubt({ single: NaN, group: null }, was)).toBe('')
  })
})

describe('改优惠会影响哪些商品', () => {
  const skus = [
    { goods_id: 'A', goods_name: '鸣人', original_price: '199.00' },
    { goods_id: 'B', goods_name: '小挂件', original_price: 40 },
  ]
  const cut = (n: string) => ({ market_plan: 'ZJ', market_expr: n })
  it('逐件列出前后的拼团价；规则没填好就没有新价', () => {
    expect(priceRows(skus, cut('30'), cut('35')).map((r) => [r.was, r.now])).toEqual([[169, 164], [10, 5]])
    expect(priceRows(skus, cut('30'), null)[0]).toMatchObject({ was: 169, now: null })
  })
  it('有一件不对就指出是哪件；没变的不说', () => {
    expect(rowsDoubt(priceRows(skus, cut('30'), cut('50')))).toContain('“小挂件”减完优惠')
    expect(rowsDoubt(priceRows(skus, cut('50'), cut('50')))).toBe('')
    expect(rowsDoubt(priceRows(skus, cut('30'), cut('28')))).toBe('')
  })
  it('好几件不对就说有几件；列表把不对的排前面，没变的放最后', () => {
    const many = [{ goods_id: 'A', goods_name: '甲', original_price: 199 }, { goods_id: 'B', goods_name: '乙', original_price: 40 }, { goods_id: 'C', goods_name: '丙', original_price: 45 }]
    expect(rowsDoubt(priceRows(many, cut('30'), cut('50')))).toBe('有 2 件商品减完优惠，拼团价只剩 ¥0.01')
    expect(byConcern(priceRows(many, cut('30'), cut('50'))).map((r) => r.id)).toEqual(['B', 'C', 'A'])
    const full = (n: string) => ({ market_plan: 'MJ', market_expr: `100,${n}` })
    expect(byConcern(priceRows([many[1], many[0]], full('30'), full('35'))).map((r) => r.id)).toEqual(['A', 'B'])
  })
  it('规则还没填好时不说不对；名字太长只留开头', () => {
    const one = [{ goods_id: 'A', goods_name: '咒术回战五条悟高专时期特别版附赠替换表情零件', original_price: 40 }]
    expect(rowsDoubt(priceRows(one, cut('30'), null))).toBe('')
    expect(rowsDoubt(priceRows(one, cut('30'), cut('50')))).toContain('附赠…”减完优惠')
  })
})
