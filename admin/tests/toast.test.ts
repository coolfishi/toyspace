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
})
