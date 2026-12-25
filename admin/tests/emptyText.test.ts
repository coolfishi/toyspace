import { describe, expect, it } from 'vitest'
import { emptyDetail } from '@/emptyText'

describe('搜不到时怎么说', () => {
  it('没输完整：说明要输完整的号码', () => {
    expect(emptyDetail('orders', '1000', '')).toBe('没有找到“1000”。要输完整的订单号、用户 ID、商品 ID 或队伍号，商品名和半截号码搜不到。')
    expect(emptyDetail('teams', '823', '已成团')).toBe('“已成团”里没有找到“823”。要输完整的订单号、队伍号或活动编号，活动名和半截号码搜不到。')
  })
  it('号码已经完整，就不教怎么输', () => {
    expect(emptyDetail('orders', '100000000001', '')).toBe('没有找到“100000000001”。')
    expect(emptyDetail('teams', '82345671', '')).toBe('没有找到“82345671”。')
  })
  it('只筛了状态', () => {
    expect(emptyDetail('orders', '', '待付款')).toBe('“待付款”里现在是空的。')
  })
})
