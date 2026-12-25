import { describe, expect, it } from 'vitest'
import { activityAlerts, activityProblem, activityView, endAfter, extendEnd, formConflict, savedChange, stopImpact, troubleFirst, whyNoTeam } from '@/activityStatus'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const DAY = 86_400_000
const act = (status: number, start: number, end: number, sku_count = 1) => ({
  status,
  start_time: new Date(NOW + start * DAY).toISOString(),
  end_time: new Date(NOW + end * DAY).toISOString(),
  sku_count,
})

describe('活动现在能不能拼', () => {
  it('开着并且在有效期里才算生效中；一周内结束写还剩多久', () => {
    expect(activityView(act(1, -1, 30), NOW)).toMatchObject({ label: '生效中', live: true, when: '', soon: false })
    expect(activityView(act(1, -1, 2), NOW)).toMatchObject({ label: '生效中', live: true, when: '还剩 2 天', soon: true })
  })

  it('开着但没到时间、过了时间，不能写生效中', () => {
    expect(activityView(act(1, 3, 30), NOW)).toMatchObject({ label: '待开始', live: false, when: '3 天后开始' })
    expect(activityView(act(1, -60, -3), NOW)).toMatchObject({ label: '已结束', live: false, when: '3 天前结束' })
  })

  it('没开的照原来的状态写', () => {
    expect(activityView(act(3, -1, 30), NOW)).toMatchObject({ label: '已废弃', live: false, when: '' })
  })

  it('活动和商品对不上时提醒', () => {
    expect(activityProblem(act(1, -1, 30, 0), NOW)).toContain('没绑商品')
    expect(activityProblem(act(1, -60, -3, 2), NOW)).toBe('2 件商品只能单独买')
    expect(activityProblem(act(2, -1, 30, 1), NOW)).toBe('1 件商品买不了')
    expect(activityProblem(act(1, 3, 30, 1), NOW)).toBe('')
    expect(activityProblem(act(3, -1, 30, 0), NOW)).toBe('')
  })

  it('商品列表写清为什么不能拼', () => {
    expect(whyNoTeam(act(1, -1, 30), NOW)).toBe('')
    expect(whyNoTeam(undefined, NOW)).toBe('没绑活动，买家买不了')
    expect(whyNoTeam(act(2, -1, 30), NOW)).toBe('活动已过期，买家买不了')
    expect(whyNoTeam(act(1, 3, 30), NOW)).toBe('活动 3 天后开始')
    expect(whyNoTeam(act(1, -60, -3), NOW)).toBe('活动已结束，只能单独买')
  })
})

describe('概览上的活动提醒', () => {
  it('快到期的只算绑了商品的，写最早那个还剩多久', () => {
    const r = activityAlerts([act(1, -1, 5), act(1, -1, 2), act(1, -1, 1, 0), act(1, -1, 30)], 3, NOW)
    expect(r).toMatchObject({ soon: 2, left: '2 天', dead: 0, singleOnly: 0, none: false })
  })
  it('没绑活动、活动没开着的算买不了；过了时间的只能单独买；还没开始的不算', () => {
    expect(activityAlerts([act(1, -60, -3, 2), act(0, -1, 30, 1), act(1, 3, 30, 4)], 9, NOW)).toMatchObject({ dead: 3, singleOnly: 2, none: true, next: '3 天后开始' })
    expect(activityAlerts([], 6, NOW)).toMatchObject({ dead: 6, singleOnly: 0, soon: 0, none: true, next: '' })
  })
})

describe('延长结束时间', () => {
  it('没到期的接着原来的时间，过期的和没填的从现在算', () => {
    const now = new Date('2026-12-23T12:00').getTime()
    expect(extendEnd('2026-12-25T18:30', 7, now)).toBe('2027-01-01T18:30')
    expect(extendEnd('2026-12-01T00:00', 30, now)).toBe('2027-01-22T12:00')
    expect(extendEnd('', 7, now)).toBe('2026-12-30T12:00')
    // 新建时从开始那天算，没选开始时间就从现在算
    expect(endAfter('2027-01-05T09:30', 30, now)).toBe('2027-02-04T09:30')
    expect(endAfter('', 7, now)).toBe('2026-12-30T12:00')
  })
})

describe('表单里时间和状态对不上', () => {
  it('延长了却还是已过期：给改状态；开着但时间过了：提醒延长', () => {
    expect(formConflict(act(2, -60, 30), NOW)).toMatchObject({ fix: true })
    expect(formConflict(act(1, -60, -3), NOW)).toMatchObject({ fix: false })
  })
  it('对得上的、自己关掉的不提醒', () => {
    for (const a of [act(1, -1, 30), act(1, 3, 30), act(2, -60, -3), act(0, -1, 30), act(3, -1, 30)]) expect(formConflict(a, NOW)).toBeNull()
  })
})

describe('把开着的活动改停会影响谁', () => {
  const live = act(1, -1, 30, 2)
  it('换状态：商品买不了；时间挪开：只能单独买；都说还在拼的团', () => {
    expect(stopImpact(live, act(3, -1, 30), 4, NOW)).toBe('绑着的 2 件商品买家买不了。还在拼的 4 个团没人能再加入，到期没凑齐会退款。')
    expect(stopImpact(live, act(1, -9, -1), 0, NOW)).toBe('绑着的 2 件商品只能单独买。')
    expect(stopImpact(act(1, -1, 30, 0), act(0, -1, 30), null, NOW)).toContain('还在拼的团没人能再加入')
  })
  it('没改停、本来就停着、谁也不影响：不说', () => {
    expect(stopImpact(live, act(1, -1, 60), 4, NOW)).toBe('')
    expect(stopImpact(act(3, -1, 30, 2), act(0, -1, 30), 4, NOW)).toBe('')
    expect(stopImpact(act(1, -1, 30, 0), act(3, -1, 30), 0, NOW)).toBe('')
  })
})

it('商品列表：买不了的在最前，其次只能单独买，其余保持原来的顺序', () => {
  const now = new Date('2026-12-20T00:00:00Z').getTime()
  const live = { status: 1, end_time: '2027-01-01T00:00:00Z' }
  const acts: Record<string, { status: number; start_time?: string; end_time?: string } | undefined> = {
    a: live,
    b: { status: 1, end_time: '2026-12-01T00:00:00Z' },
    c: { status: 1, start_time: '2026-12-25T00:00:00Z', end_time: '2027-01-01T00:00:00Z' },
    d: { ...live, status: 0 },
    e: undefined,
    f: live,
  }
  expect(troubleFirst(['a', 'b', 'c', 'd', 'e', 'f'], (x) => acts[x], now)).toEqual(['d', 'e', 'b', 'a', 'c', 'f'])
})

it('存完活动后说清绑着的商品怎么样了', () => {
  const live = act(1, -1, 30, 2)
  expect(savedChange(live, act(3, -1, 30), NOW)).toEqual({ text: '2 件商品买不了了', swap: true })
  expect(savedChange(live, act(1, -9, -1), NOW)).toEqual({ text: '2 件商品只能单独买了', swap: true })
  expect(savedChange(live, act(1, 3, 30), NOW)).toEqual({ text: '2 件商品暂时不能拼团', swap: false })
  expect(savedChange(act(1, -9, -1, 2), live, NOW)).toEqual({ text: '2 件商品可以拼团了', swap: false })
  expect(savedChange(live, act(1, -1, 60), NOW)).toBeNull()
  expect(savedChange(act(3, -1, 30, 2), act(0, -1, 30), NOW)).toBeNull()
  expect(savedChange(act(1, -1, 30, 0), act(3, -1, 30), NOW)).toBeNull()
})
