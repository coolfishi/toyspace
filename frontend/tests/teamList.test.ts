import { describe, expect, it } from 'vitest'
import type { Team } from '@/types'
import { mergeTeams } from '@/utils/teamList'

const NOW = 1_800_000_000_000
const H = 3_600_000
const team = (teamId: string, p: Partial<Team> = {}): Team => ({
  teamId,
  activityId: 100,
  ownerLabel: 'oU***' + teamId,
  targetCount: 3,
  lockCount: 1,
  completeCount: 1,
  validEndTime: NOW + H,
  isMine: false,
  ...p,
})
const ids = (teams: Team[]) => teams.map((t) => t.teamId).join('')

describe('刷新正在拼团的列表', () => {
  it('已显示的留在原位，新来的接在后面，人数换成最新', () => {
    const next = mergeTeams([team('A'), team('B')], [team('C'), team('B', { lockCount: 2 }), team('A')], null, null, NOW)
    expect(ids(next)).toBe('ABC')
    expect(next[1].lockCount).toBe(2)
  })

  it('接口没给的，从公开列表补；公开列表也没有就是满员了', () => {
    const open = { teams: [team('A', { lockCount: 2 })], complete: true }
    expect(ids(mergeTeams([team('A'), team('B')], [], open, null, NOW))).toBe('A')
    const confirming = mergeTeams([team('A'), team('B')], [], open, 'B', NOW)
    expect(confirming[1]).toMatchObject({ teamId: 'B', lockCount: 3 })
  })

  it('拿不准时保持原样：公开列表取满了、没取到，或者快到期', () => {
    const b = [team('B')]
    expect(ids(mergeTeams(b, [], { teams: [], complete: false }, null, NOW))).toBe('B')
    expect(ids(mergeTeams(b, [], null, null, NOW))).toBe('B')
    expect(ids(mergeTeams([team('B', { validEndTime: NOW + 60_000 })], [], { teams: [], complete: true }, null, NOW))).toBe('B')
  })

  it('已经到期的去掉，正在确认的那个除外', () => {
    const old = [team('A', { validEndTime: NOW - 1 }), team('B')]
    expect(ids(mergeTeams(old, [team('B')], null, null, NOW))).toBe('B')
    expect(ids(mergeTeams(old, [team('B')], null, 'A', NOW))).toBe('AB')
  })
})
