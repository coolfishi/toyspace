import { expect, it } from 'vitest'
import { refundSheet } from '@/refundSheet'

const order = (x = {}) => ({ order_id: '123456780001', product_name: '粘土人 旗木卡卡西', pay_amount: 1169, pay_time: '2026-12-15T01:19:00+08:00', status: 'WAIT_REFUND', market_type: 1, settle_status: 1, close_reason: null, ...x })

it('一笔一行、制表符分列，金额不带符号和逗号', () => {
  const [head, row] = refundSheet([order()]).split('\n')
  expect(head.split('\t')).toEqual(['商户订单号', '金额', '付款时间', '退款原因', '商品'])
  expect(row.split('\t')).toEqual(['123456780001', '1169.00', '2026-12-15 01:19', '买家申请退单', '粘土人 旗木卡卡西'])
})

it('0 开头的订单号贴进表格不丢前面的 0；名称里的换行不打乱列', () => {
  const lines = refundSheet([order({ order_id: '012345670001', product_name: 'a\tb\nc' })]).split('\n')
  expect(lines).toHaveLength(2)
  expect(lines[1].split('\t')).toEqual(['="012345670001"', '1169.00', '2026-12-15 01:19', '买家申请退单', 'a b c'])
})
