import { describe, expect, it } from 'vitest'
import { buyerImpact, confirmFor, doneText, guardOff, mergeChannels, parseChannels, notApplied, notAppliedText } from '@/switches'

const item = (key: string, value: string | null, x = {}) => ({ key, label: key, kind: 'text', value, ...x })
const own = ['s01c01']

describe('运行开关的影响', () => {
  it('改名单时别人也改了：两边加的都在，两边去掉的都没了', () => {
    expect(mergeChannels('a', 'a, c', 'a,b')).toBe('a,b,c')
    expect(mergeChannels('a,b', 'a', 'a,b,c')).toBe('a,c')
    expect(mergeChannels('a,b', 'a,b,c', 'b')).toBe('b,c')
    expect(mergeChannels('a', 'a,b', 'a,b')).toBe('a,b')
  })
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

  it('改好以后说清改成了什么', () => {
    const down = item('downgradeSwitch', '0', { label: '降级开关', kind: 'switch', on: '1', off: '0' })
    expect(doneText(down, '1')).toBe('降级开关已开启')
    expect(doneText(down, '0')).toBe('降级开关已关闭')
    expect(doneText(item('cutRange', '100', { label: '切量比例', kind: 'range' }), '50')).toBe('切量比例已改为 50%')
    expect(doneText(item('scBlacklist', '', { label: '渠道黑名单' }), 's02c02,s03c03')).toBe('渠道黑名单已保存，现在有 2 个渠道')
    expect(doneText(item('scBlacklist', 's02c02', { label: '渠道黑名单' }), '')).toBe('渠道黑名单已清空')
  })
})

describe('保存后核对有没有生效', () => {
  const item = (key: string, kind: string, value: string | null) => ({ key, label: '某项', kind, on: '1', off: '0', value })
  it('只挑出还没变成新值的，没改过的不管', () => {
    const list = [item('a', 'switch', '0'), item('b', 'range', '50'), item('c', 'text', null), item('d', 'switch', '1')]
    expect(notApplied(list, { a: '1', b: '50', c: '' })).toEqual(['a'])
  })
  it('说清现在实际是什么', () => {
    expect(notAppliedText(item('a', 'switch', '0'))).toContain('没有生效，现在仍是关闭')
    expect(notAppliedText(item('b', 'range', '100'))).toContain('现在仍是 100%')
    expect(notAppliedText(item('c', 'text', null))).toContain('现在仍是空')
  })
})
