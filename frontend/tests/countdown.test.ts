import { describe, expect, it } from 'vitest'
import { endsSoon } from '@/utils/format'

describe('快结束的拼团', () => {
  it('半小时以内才算，已截止的不算', () => {
    expect(endsSoon(30 * 60_000 + 1)).toBe(false)
    expect(endsSoon(30 * 60_000)).toBe(true)
    expect(endsSoon(1)).toBe(true)
    expect(endsSoon(0)).toBe(false)
  })
})
