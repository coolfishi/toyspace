import { expect, it } from 'vitest'
import { bindRows, bulkPick } from '@/bindSkus'

const now = new Date('2026-12-20T00:00:00Z').getTime()
const act = (id: number, over: object = {}) => ({ activity_id: id, activity_name: `活动${id}`, status: 1, start_time: '2026-12-01T00:00:00Z', end_time: '2027-01-01T00:00:00Z', market_plan: 'ZJ', market_expr: '30', ...over })
const sku = (id: string, activity_id: number | null, original_price = 200) => ({ goods_id: id, goods_name: id, original_price, activity_id })

it('给活动选商品：还拼不了的排前面，已经绑着的不列，写明现在的样子和换过来的价', () => {
  const target = act(3, { market_expr: '50' })
  const all = [act(1), act(2, { end_time: '2026-12-10T00:00:00Z' }), target]
  const rows = bindRows([sku('A', 1), sku('B', null), sku('C', 2), sku('D', 3), sku('E', null, 40)], all, target, now)
  expect(rows.map((r) => [r.sku.goods_id, r.state, r.from, r.price])).toEqual([
    ['B', '现在买不了', '', 150],
    ['C', '现在只能单独买', '', 150],
    ['E', '现在买不了', '', 0.01],
    ['A', '现在用着“活动1”', '活动1', 150],
  ])
  expect(rows[0].doubt).toBe('')
  expect(rows[2].doubt).toContain('只剩')
  // 全选不勾一分钱的，也不动别的活动正在卖的
  expect(bulkPick(rows)).toEqual({ sure: ['B', 'C'], held: 1 })
})
