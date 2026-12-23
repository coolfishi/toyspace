import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { usePolling } from '@/composables/usePolling'

let hidden = false
const switchTo = (h: boolean) => {
  hidden = h
  document.dispatchEvent(new Event('visibilitychange'))
}
beforeEach(() => {
  vi.useFakeTimers()
  hidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
})
afterEach(() => vi.useRealTimers())

function setup(task: () => Promise<boolean>) {
  const scope = effectScope()
  const poller = scope.run(() => usePolling(task, 10_000, 60_000))!
  poller.start()
  return { poller, scope }
}

describe('轮询', () => {
  it('过了时限放慢到每分钟一次，不会停掉', async () => {
    const task = vi.fn(async () => false)
    const { scope } = setup(task)
    await vi.advanceTimersByTimeAsync(60_000)
    task.mockClear()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(task).toHaveBeenCalledTimes(5)
    scope.stop()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(task).toHaveBeenCalledTimes(5)
  })
  it('放慢后切到后台就不查，回来马上查并恢复原来的频率', async () => {
    const task = vi.fn(async () => false)
    const { scope } = setup(task)
    await vi.advanceTimersByTimeAsync(70_000)
    switchTo(true)
    task.mockClear()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(task).not.toHaveBeenCalled()
    switchTo(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(task).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(task).toHaveBeenCalledTimes(4)
    scope.stop()
  })
  it('有结果就停', async () => {
    const task = vi.fn(async () => true)
    const { poller } = setup(task)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(task).toHaveBeenCalledTimes(1)
    expect(poller.isActive()).toBe(false)
  })
})
