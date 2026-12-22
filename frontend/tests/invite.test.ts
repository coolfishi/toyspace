import { describe, expect, it } from 'vitest'
import { invitedTeamId, inviteUrl } from '@/utils/invite'

describe('邀请链接', () => {
  it('带上商品和队伍号，兼容子目录部署', () => {
    expect(inviteUrl('NR-01', '82345671', '/', 'https://a.test')).toBe('https://a.test/products/NR-01?team=82345671')
    expect(inviteUrl('NR-01', 'T-1', '/demo/', 'https://a.test')).toBe('https://a.test/demo/products/NR-01?team=T-1')
  })
  it('队伍号格式不对就忽略', () => {
    expect(invitedTeamId('82345671')).toBe('82345671')
    expect(invitedTeamId('<b>')).toBeNull()
    expect(invitedTeamId(['1', '2'])).toBeNull()
    expect(invitedTeamId(undefined)).toBeNull()
  })
})
