import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToastStore } from '@/stores/toast'

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
})
afterEach(() => vi.useRealTimers())

describe('提示条', () => {
  const texts = () => useToastStore().items.map((t) => t.text)

  it('同一句话不叠两条，从头计时', () => {
    const toast = useToastStore()
    toast.show('订单已取消', 'success')
    vi.advanceTimersByTime(3000)
    toast.show('订单已取消', 'success')
    expect(texts()).toEqual(['订单已取消'])
    vi.advanceTimersByTime(3000)
    expect(texts()).toHaveLength(1)
    vi.advanceTimersByTime(300)
    expect(texts()).toEqual([])
  })

  it('长句子停得更久', () => {
    const toast = useToastStore()
    toast.show('邀请链接已复制。演示的拼团只存在这个浏览器里，朋友打开看不到。', 'success')
    vi.advanceTimersByTime(5000)
    expect(texts()).toHaveLength(1)
    vi.advanceTimersByTime(2000)
    expect(texts()).toHaveLength(0)
  })

  it('按住时不消失，松开后再走；最多三条', () => {
    const toast = useToastStore()
    toast.show('一')
    toast.hold()
    vi.advanceTimersByTime(20_000)
    expect(texts()).toEqual(['一'])
    toast.release()
    vi.advanceTimersByTime(2000)
    expect(texts()).toEqual([])
    ;['一', '二', '三', '四'].forEach((t) => toast.show(t))
    expect(texts()).toEqual(['二', '三', '四'])
  })

  it('重新去做同一件事，上次的结果收掉，别的留着', () => {
    const toast = useToastStore()
    toast.show('支付页没打开', 'error', undefined, 'pay')
    toast.show('订单号已复制', 'success')
    toast.clear('pay')
    expect(texts()).toEqual(['订单号已复制'])
  })
})
