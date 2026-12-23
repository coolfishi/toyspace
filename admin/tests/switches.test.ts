import { describe, expect, it } from 'vitest'
import { buyerImpact, confirmFor, guardOff, parseChannels } from '@/switches'

const item = (key: string, value: string | null, x = {}) => ({ key, label: key, kind: 'text', value, ...x })
const own = ['s01c01']

describe('运行开关的影响', () => {
  it('黑名单认各种分隔写法，去掉重复', () => {
    expect(parseChannels('s02c02，s03c01 s02c02、s04c01')).toEqual(['s02c02', 's03c01', 's04c01'])
    expect(parseChannels('')).toEqual([])
    expect(parseChannels(null)).toEqual([])
  })

  it('拦住商城自己的渠道要提醒并确认，拦别的不用', () => {
    const black = item('scBlacklist', 's02c02')
    expect(confirmFor(black, 's02c02,s01c01', own)?.body).toContain('自动退款')
    expect(confirmFor(black, 's02c02,s03c01', own)).toBeNull()
    expect(buyerImpact(black, 's01c01', own)).toContain('s01c01')
    expect(buyerImpact(black, 's02c02', own)).toBe('')
  })

  it('切量低于 100% 要确认；0% 不说成一个用户都没有', () => {
    const cut = item('cutRange', '100', { kind: 'range' })
    expect(confirmFor(cut, '50')?.body).toContain('约 50%')
    expect(confirmFor(cut, '0')?.body).toContain('几乎所有用户')
    expect(confirmFor(cut, '100')).toBeNull()
    expect(buyerImpact(cut, null)).toBe('')
  })

  it('限流和缓存关掉算少了保护，不算影响买家', () => {
    const limit = item('rateLimiterSwitch', 'close', { on: 'open', off: 'close' })
    expect(guardOff(limit)).toContain('限速')
    expect(buyerImpact(limit, 'close')).toBe('')
    expect(guardOff(item('cacheSwitch', '1', { on: '0', off: '1' }))).toContain('数据库')
  })

  it('关掉限流和缓存都要确认，打开不用', () => {
    const cache = item('cacheSwitch', '0', { kind: 'switch', on: '0', off: '1' })
    const limit = item('rateLimiterSwitch', 'open', { kind: 'switch', on: 'open', off: 'close' })
    expect(confirmFor(cache, '1')?.action).toBe('关闭缓存')
    expect(confirmFor(cache, '0')).toBeNull()
    expect(confirmFor(limit, 'close')?.action).toBe('关闭限流')
    expect(confirmFor(limit, 'open')).toBeNull()
  })
})
