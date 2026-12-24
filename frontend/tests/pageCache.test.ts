import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { withForget } from '@/services'
import type { ShopApi } from '@/services/types'
import { useSessionStore } from '@/stores/session'
import { forgetAll, recall, recallPrice, recallShut, remember, rememberPrice } from '@/utils/pageCache'

beforeEach(() => {
  forgetAll()
  setActivePinia(createPinia())
})

describe('刚看过的页面内容', () => {
  it('五分钟内能取回，过期就没有', () => {
    vi.useFakeTimers()
    remember('orders', [1])
    vi.advanceTimersByTime(4 * 60_000)
    expect(recall('orders')).toEqual([1])
    vi.advanceTimersByTime(61_000)
    expect(recall('orders')).toBeUndefined()
    vi.useRealTimers()
  })

  it('看过的价格留半小时；活动关了、换账号就不再写', () => {
    vi.useFakeTimers()
    rememberPrice('NR-01', { original: 199, group: 169 })
    vi.advanceTimersByTime(29 * 60_000)
    expect(recallPrice('NR-01')?.group).toBe(169)
    vi.advanceTimersByTime(61_000)
    expect(recallPrice('NR-01')).toBeNull()
    vi.useRealTimers()
    rememberPrice('NR-01', { original: 199, group: 169 })
    rememberPrice('NR-01', null)
    expect(recallPrice('NR-01')).toBeNull()
    rememberPrice('NR-01', { original: 199, group: 169 })
    forgetAll()
    expect(recallPrice('NR-01')).toBeNull()
  })

  it('刚看过、现在不能拼团的记五分钟；又查到价格就不再算', () => {
    vi.useFakeTimers()
    expect(recallShut('NR-02')).toBe(false)
    rememberPrice('NR-02', null)
    expect(recallShut('NR-02')).toBe(true)
    vi.advanceTimersByTime(6 * 60_000)
    expect(recallShut('NR-02')).toBe(false)
    rememberPrice('NR-02', null)
    rememberPrice('NR-02', { original: 219, group: 189 })
    expect(recallShut('NR-02')).toBe(false)
    vi.useRealTimers()
  })

  it('登录、退出时清空，不会看到别人的订单', () => {
    const session = useSessionStore()
    remember('orders', [1])
    session.login({ userId: 'a', displayName: 'a' })
    expect(recall('orders')).toBeUndefined()
    remember('orders', [1])
    session.logout()
    expect(recall('orders')).toBeUndefined()
  })

  it('下单、付款、退单不论成败都作废', async () => {
    const inner = { checkout: () => Promise.resolve('好'), refund: () => Promise.reject(new Error('超时')), settleDemoPayment: vi.fn(), repay: vi.fn() }
    const api = withForget(inner as unknown as ShopApi)
    remember('orders', [1])
    await expect(api.checkout({} as never, {} as never)).resolves.toBe('好')
    expect(recall('orders')).toBeUndefined()
    remember('orders', [1])
    await expect(api.refund({} as never, '1')).rejects.toThrow('超时')
    expect(recall('orders')).toBeUndefined()
  })
})
