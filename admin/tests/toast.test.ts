import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissToast, toast, toasts } from '@/toast'

describe('带按钮的提示', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    ;[...toasts].forEach((t) => dismissToast(t.id))
    vi.useRealTimers()
  })
  it('比普通提示多留 3 秒，来得及点', () => {
    toast('普通')
    toast('能撤销', 'ok', { label: '撤销', run: () => undefined })
    vi.advanceTimersByTime(3300)
    expect(toasts.map((t) => t.text)).toEqual(['能撤销'])
    vi.advanceTimersByTime(3000)
    expect(toasts).toHaveLength(0)
  })
  it('同一句话再出现，按钮换成最新那次的', () => {
    const second = vi.fn()
    toast('商品已保存', 'ok', { label: '撤销', run: () => undefined })
    toast('商品已保存', 'ok', { label: '撤销', run: second })
    toasts[0].action!.run()
    expect(toasts).toHaveLength(1)
    expect(second).toHaveBeenCalledOnce()
  })

  it('同一件事有了新结果，旧的收掉；别的事不受影响', () => {
    toast('降级开关没有改成', 'error', undefined, 'downgrade')
    toast('切量比例没有改成', 'error', undefined, 'cut')
    toast('降级开关已关闭', 'ok', undefined, 'downgrade')
    expect(toasts.map((t) => t.text)).toEqual(['切量比例没有改成', '降级开关已关闭'])
  })
})
