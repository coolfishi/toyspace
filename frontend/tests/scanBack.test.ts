import { describe, expect, it } from 'vitest'
import { CHECKING_MS, scanBack } from '@/utils/scanBack'

describe('扫码后切回来', () => {
  it('没切走过不说话；先说正在确认，过几秒还没登录上才说没成', () => {
    expect(scanBack(0, 1000)).toBeNull()
    expect(scanBack(1000, 1000)).toBe('checking')
    expect(scanBack(1000, 999 + CHECKING_MS)).toBe('checking')
    expect(scanBack(1000, 1000 + CHECKING_MS)).toBe('missed')
  })
})
