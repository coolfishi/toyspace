import { afterEach, describe, expect, it } from 'vitest'
import { serverNow, syncClock } from '@/utils/serverClock'

const T = Date.parse('2026-12-24T12:00:00Z')
const head = (x: Record<string, string> = { date: new Date(T).toUTCString() }) => new Headers(x)
const gap = () => Math.round((serverNow() - Date.now()) / 1000)

afterEach(() => syncClock(new Headers({ date: new Date().toUTCString() })))

describe('手机时间不准时以服务器为准', () => {
  it('快了慢了都补回来', () => {
    syncClock(head(), T + 40 * 60_000)
    expect(gap()).toBe(-2400)
    syncClock(head(), T - 40 * 60_000)
    expect(gap()).toBe(2400)
  })
  it('差几秒不管；对准以后不再补', () => {
    syncClock(head(), T + 3_600_000)
    syncClock(head(), T + 8_000)
    expect(gap()).toBe(0)
  })
  it('没有时间、认不出来或来自缓存的不算', () => {
    syncClock(head({}), T + 3_600_000)
    syncClock(head({ date: 'x' }), T + 3_600_000)
    syncClock(head({ date: new Date(T).toUTCString(), age: '600' }), T + 3_600_000)
    expect(gap()).toBe(0)
  })
})
