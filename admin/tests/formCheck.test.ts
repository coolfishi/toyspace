import { describe, expect, it } from 'vitest'
import { activityErrors, discountErrors, exprError, meantRate, namedTarget, previewGap, priceRefused, skuErrors } from '../src/formCheck'

const act = { activityName: '两人团', discountId: '1', takeLimitCount: 1, target: 2, validTime: 60, startTime: '2026-12-01T10:00', endTime: '2026-12-02T10:00' }

describe('表单填写检查，和后端的规则一致', () => {
  it('活动', () => {
    expect(activityErrors(act)).toEqual({})
    expect(activityErrors({ ...act, activityName: ' ', target: 21, takeLimitCount: '', validTime: 1.5 })).toEqual({
      activityName: '还没填活动名称',
      target: '填 1 到 20 的整数',
      takeLimitCount: '填 1 到 100 的整数',
      validTime: '填 1 到 10080 的整数（最长 7 天）',
    })
    expect(activityErrors({ ...act, endTime: act.startTime }).endTime).toBe('要晚于开始时间')
    expect(activityErrors({ ...act, startTime: '', endTime: '' })).toEqual({ startTime: '还没选开始时间', endTime: '还没选结束时间' })
  })

  it('名称里的人数和成团人数对不上', () => {
    expect(namedTarget('五条悟 2 人团', 3)).toBe(2)
    expect(namedTarget('两人团直减', '5')).toBe(2)
    for (const [name, n] of [['五条悟 2 人团', 2], ['两人团', 2], ['新番周边', 3], ['十二人团', 5], ['3人拼团', ''], ['100 人团', 'x']] as const) expect(namedTarget(name, n), name).toBeNull()
  })

  it('优惠规则', () => {
    for (const [plan, ok] of [['ZJ', '20'], ['ZJ', '0.5'], ['MJ', '100,10'], ['ZK', '0.8'], ['ZK', '.85'], ['N', '9.9']]) expect(exprError(plan, ok)).toBeUndefined()
    for (const [plan, bad] of [['ZJ', '0'], ['ZJ', '1.234'], ['ZJ', '-1'], ['MJ', '100'], ['MJ', '100,'], ['MJ', '10,10'], ['ZK', '8'], ['ZK', '1'], ['ZK', '0.00'], ['N', 'abc'], ['N', '']]) expect(exprError(plan, bad), `${plan} ${bad}`).toBeTruthy()
    expect(discountErrors({ discountName: '', marketPlan: 'ZJ', marketExpr: '5' })).toEqual({ discountName: '还没填优惠名称' })
  })

  it('商品：新增时查重，不分大小写', () => {
    const sku = { goodsId: 'NR-09', goodsName: '鸣人', originalPrice: '199' }
    expect(skuErrors(sku, ['NR-01'])).toEqual({})
    expect(skuErrors({ ...sku, goodsId: 'nr-01' }, ['NR-01']).goodsId).toBe('这个 ID 已经有商品了')
    expect(skuErrors({ goodsId: '手办', goodsName: '', originalPrice: '' })).toEqual({ goodsId: '只能用字母、数字和横线', goodsName: '还没填商品名称', originalPrice: '还没填原价' })
    expect(skuErrors({ ...sku, originalPrice: '19.999' }).originalPrice).toBeTruthy()
  })
})

describe('后台误判小数位数的价格', () => {
  it('说明不是填错，给出两边能存的价格；别的错误原样', () => {
    expect(priceRefused(69.9, '商品价格最多两位小数。')).toBe('你没有填错，是后台暂时存不了 ¥69.90 这个数。可以先用 ¥69.89 或 ¥69.91。')
    expect(priceRefused(69.9, '商品 ID 已存在。')).toBe('商品 ID 已存在。')
    expect(skuErrors({ goodsId: 'A', goodsName: 'a', originalPrice: 1_000_000 })).toEqual({ originalPrice: '最多 999999.99' })
  })
})

describe('填错时帮一把', () => {
  it('按平时说法填的折扣换成小数，看不出来的不猜', () => {
    for (const [said, rate] of [['8', '0.8'], ['8.5', '0.85'], ['85', '0.85'], ['80', '0.8'], ['8折', '0.8'], [' 9 折', '0.9']]) {
      expect(meantRate(said)).toBe(rate)
      expect(exprError('ZK', rate)).toBeUndefined()
    }
    for (const no of ['', '0', '100', '8.55', 'abc', '-8']) expect(meantRate(no)).toBeNull()
  })
  it('摘要只说哪几格没填对，不拿错的去算', () => {
    const ok = { activityName: '', discountId: '', takeLimitCount: 1, target: 3, validTime: 60, startTime: '2027-01-01T00:00', endTime: '2027-02-01T00:00' }
    expect(previewGap(ok)).toBe('')
    expect(previewGap({ ...ok, validTime: 99999 })).toBe('拼团时长填对后，这里会写出活动怎么进行。')
    expect(previewGap({ ...ok, takeLimitCount: 0, validTime: '', endTime: '2026-01-01T00:00' })).toBe('每人参与次数、拼团时长和结束时间填对后，这里会写出活动怎么进行。')
  })
})
