import { describe, expect, it } from 'vitest'
import type { ActiveTeam, Team } from '@/types'
import { addPublicTeams, fillSlots, foldTeams, mergeTeams, nextBest, pickTeams, rankTeams } from '@/utils/teamList'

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

describe('没赶上时换一个', () => {
  const list = [
    team('A', { lockCount: 2 }),
    team('B', { lockCount: 2, validEndTime: NOW + 60_000 }),
    team('C', { lockCount: 2, isMine: true }),
    team('D', { lockCount: 3 }),
    team('E', { lockCount: 2, validEndTime: NOW + 2 * H }),
    team('F'),
  ]
  it('没赶上的、来不及付款的、自己的、满员的都不推荐', () => {
    expect(nextBest(list, new Set(['A']), null, NOW)?.teamId).toBe('E')
    expect(nextBest(list, new Set(['A', 'E']), null, NOW)?.teamId).toBe('F')
    expect(nextBest(list, new Set(['A', 'E', 'F']), null, NOW)).toBeUndefined()
  })
  it('正在推荐的还能加入就不换', () => {
    expect(nextBest(list, new Set(['A']), 'F', NOW)?.teamId).toBe('F')
  })
})

describe('自己的团', () => {
  const mine = team('M', { isMine: true, lockCount: 1 })
  it('公开列表里有就只换人数，还是自己的；没有就是满员了，不从列表里消失', () => {
    expect(mergeTeams([mine], [], { teams: [team('M', { lockCount: 2 })], complete: true }, null, NOW)[0]).toMatchObject({ isMine: true, lockCount: 2 })
    expect(mergeTeams([mine], [], { teams: [], complete: true }, null, NOW)[0]).toMatchObject({ isMine: true, lockCount: 3 })
    expect(mergeTeams([mine], [], null, null, NOW)).toEqual([mine])
  })
  it('到期的去掉', () => {
    expect(mergeTeams([{ ...mine, validEndTime: NOW - 1 }], [], null, null, NOW)).toEqual([])
  })
})

describe('登录后补全别人的团', () => {
  const open = [team('A'), team('B', { lockCount: 2 }), team('C'), team('D', { ownerLabel: 'oM****me' })]
  it('接口没给的补上，已经有的不重复', () => {
    expect(ids(addPublicTeams([team('A')], open, new Set(), 'oX****xx'))).toBe('ABCD')
  })
  it('订单里参加过的标成自己的；像是自己开的不补', () => {
    const next = addPublicTeams([team('A')], open, new Set(['A', 'C']), 'oM****me')
    expect(next.map((t) => t.teamId + (t.isMine ? '*' : ''))).toEqual(['A*', 'B', 'C*'])
  })
})

describe('首页拼团的位置', () => {
  const before = [team('A'), team('B'), team('C'), team('D')]

  it('还在的不换位置，新来的顶替走掉的', () => {
    const fresh = [team('D', { lockCount: 2 }), team('E'), team('B')]
    const next = fillSlots(before, fresh, 4, null, NOW)
    expect(ids(next)).toBe('EBD')
    expect(next[2].lockCount).toBe(2)
  })

  it('正停着的那张没到期就不换走，总数不超', () => {
    const fresh = [team('E'), team('F'), team('G'), team('H')]
    expect(ids(fillSlots(before, fresh, 4, 'B', NOW))).toBe('EBFG')
    expect(ids(fillSlots([team('B', { validEndTime: NOW })], fresh, 4, 'B', NOW))).toBe('EFGH')
    expect(ids(fillSlots([], fresh, 4, null, NOW))).toBe('EFGH')
  })
})

describe('第一次显示的顺序', () => {
  it('想看的、自己的在前，然后差人少的；只差一人的先救快到期的，其余剩得久的在前', () => {
    const list = [
      team('A', { validEndTime: NOW + H }),
      team('B', { validEndTime: NOW + 5 * H }),
      team('C', { lockCount: 2, validEndTime: NOW + 5 * H }),
      team('D', { lockCount: 2, validEndTime: NOW + H }),
      team('E', { isMine: true }),
      team('F'),
    ]
    expect(ids(rankTeams(list, 'F'))).toBe('FEDCBA')
  })
  it('超过四个才收起，收起时留三个', () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map((id) => team(id, { lockCount: 1, targetCount: 3, validEndTime: NOW + H }))
    expect(foldTeams(list.slice(0, 4), false, NOW)).toHaveLength(4)
    expect(foldTeams(list, false, NOW).map((t) => t.teamId)).toEqual(['a', 'b', 'c'])
    expect(foldTeams(list, true, NOW)).toHaveLength(5)
  })
})

describe('首页挑四个团', () => {
  const at = (teamId: string, productId: string, left: number): ActiveTeam => ({ ...team(teamId, { targetCount: 5, lockCount: 5 - left }), productId })
  it('先不重复商品，再按差的人数排', () => {
    const list = [at('A', 'x', 1), at('B', 'x', 1), at('C', 'x', 1), at('D', 'y', 3), at('E', 'z', 2), at('F', 'x', 4)]
    expect(ids(pickTeams(list, 4))).toBe('ABED')
  })
  it('不够四件商品时用同一件的别的团补满', () => {
    expect(ids(pickTeams([at('A', 'x', 2), at('B', 'x', 1), at('C', 'x', 3)], 4))).toBe('BAC')
  })
})

describe('正看着列表时', () => {
  const T = 1_800_000_000_000
  const at = (teamId: string, lockCount = 2, mins = 60): Team =>
    ({ teamId, ownerLabel: 'x', targetCount: 3, lockCount, completeCount: lockCount, validEndTime: T + mins * 60_000 }) as Team
  const ids = (l: Team[]) => l.map((t) => t.teamId).join('')
  it('满员、到期的留在原处，下面的不顶上来；没在看就收掉', () => {
    const before = [at('a', 2, -1), at('b'), at('c')]
    const open = { teams: [at('c')], complete: true }
    const kept = mergeTeams(before, [], open, null, T, true)
    expect(ids(kept)).toBe('abc')
    expect(kept[1]!.lockCount).toBe(3)
    expect(ids(mergeTeams(before, [], open, null, T, false))).toBe('c')
  })
  it('收着的列表里，进不去的不占名额', () => {
    const list = [at('a', 3), at('b'), at('c'), at('d'), at('e'), at('f')]
    expect(ids(foldTeams(list, false, T))).toBe('abcd')
    expect(ids(foldTeams(list, true, T))).toBe('abcdef')
  })
})
