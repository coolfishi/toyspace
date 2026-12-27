import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onWake } from '../src/onWake'

describe('休眠醒来和换天', () => {
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const win = new EventTarget()
  const nav = { onLine: true }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 26, 9))
    Object.assign(doc, { hidden: false })
    nav.onLine = true
    vi.stubGlobal('document', doc)
    vi.stubGlobal('window', win)
    vi.stubGlobal('navigator', nav)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  /** 计时器没走、钟走了 */
  const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms)

  it('一直开着不查，睡过去再醒来查一次', () => {
    const fn = vi.fn()
    const stop = onWake(fn)
    vi.advanceTimersByTime(10 * 60_000)
    expect(fn).not.toHaveBeenCalled()
    sleep(8 * 3600_000)
    vi.advanceTimersByTime(30_000)
    expect(fn).toHaveBeenCalledTimes(1)
    stop()
    sleep(3600_000)
    vi.advanceTimersByTime(30_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('醒来时没网，连上再查', () => {
    const fn = vi.fn()
    const stop = onWake(fn)
    nav.onLine = false
    sleep(3600_000)
    vi.advanceTimersByTime(10_000)
    expect(fn).not.toHaveBeenCalled()
    win.dispatchEvent(new Event('online'))
    win.dispatchEvent(new Event('online'))
    expect(fn).toHaveBeenCalledTimes(1)
    stop()
  })

  it('在后台时不查', () => {
    const fn = vi.fn()
    const stop = onWake(fn)
    doc.hidden = true
    sleep(3600_000)
    vi.advanceTimersByTime(10_000)
    expect(fn).not.toHaveBeenCalled()
    stop()
  })

  it('开着跨过半夜，查一次', () => {
    vi.setSystemTime(new Date(2026, 11, 26, 23, 59, 30))
    const fn = vi.fn()
    const stop = onWake(fn)
    vi.advanceTimersByTime(20_000)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60_000)
    expect(fn).toHaveBeenCalledTimes(1)
    stop()
  })
})
