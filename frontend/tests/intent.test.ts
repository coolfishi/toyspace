import { afterEach, expect, it, vi } from 'vitest'
import { clearIntent, peekIntent, saveIntent, takeIntent } from '@/utils/intent'

afterEach(() => {
  clearIntent()
  vi.useRealTimers()
})

it('登录页只看不取，回到商品页取一次就没了', () => {
  saveIntent({ productId: 'NR-01', type: 'join', teamId: '82345671' })
  expect(peekIntent('NR-01')).toMatchObject({ type: 'join', teamId: '82345671' })
  expect(peekIntent('JJ-01')).toBeNull()
  expect(takeIntent('NR-01')?.teamId).toBe('82345671')
  expect(takeIntent('NR-01')).toBeNull()
})

it('过了半小时不再接着', () => {
  vi.useFakeTimers()
  saveIntent({ productId: 'NR-01', type: 'open' })
  vi.advanceTimersByTime(31 * 60_000)
  expect(peekIntent('NR-01')).toBeNull()
})
