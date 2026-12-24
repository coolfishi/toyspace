import { describe, expect, it } from 'vitest'
import { setupSteps } from '@/setupSteps'

const done = (c: Parameters<typeof setupSteps>[0]) => setupSteps(c)?.map((s) => s.done)
describe('新店开张步骤', () => {
  it('按做到哪一步打勾', () => {
    expect(done({ skus: 0, activities: 0, discounts: 0 })).toEqual([false, false, false])
    expect(done({ skus: 0, activities: 0, discounts: 1 })).toEqual([true, false, false])
    expect(done({ skus: 0, activities: 1, discounts: 1 })).toEqual([true, true, false])
  })
  it('有商品没活动：最后一步是绑活动，不叫人再加商品', () => {
    expect(setupSteps({ skus: 3, activities: 0, discounts: 1 })?.[2].title).toBe('给商品绑上活动')
  })
  it('都有了就不出现', () => {
    expect(setupSteps({ skus: 1, activities: 1, discounts: 0 })).toBeNull()
  })
})
