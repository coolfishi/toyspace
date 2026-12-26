import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { Router } from 'vue-router'
import { rememberList, setupTabMemory, tabTo } from '@/listQuery'

type Loc = { path: string; name?: string; meta: { list?: boolean } }

function setup() {
  let guard!: (to: Loc, from: Loc) => void
  setupTabMemory({ beforeEach: (g: typeof guard) => (guard = g) } as unknown as Router)
  vi.stubGlobal('window', { history: { state: {}, replaceState() {} }, scrollY: 600 })
  return (to: Loc, from: Loc) => guard(to, from)
}
const orders: Loc = { path: '/orders', meta: { list: true } }
const teams: Loc = { path: '/teams', meta: { list: true } }

describe('手机底部标签', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('切走再切回来，带上离开时的条件和位置；正在看的那一页、隔久了、退出后都不带', () => {
    const go = setup()
    expect(tabTo('/orders', '/teams')).toBe('/orders')
    rememberList({ status: ref('PAY_WAIT'), page: ref(2) }).save()
    go(teams, orders)
    expect(tabTo('/orders', '/teams')).toEqual({
      path: '/orders',
      state: { list: { status: 'PAY_WAIT', page: 2 }, scroll: { left: 0, top: 600 } },
    })
    expect(tabTo('/orders', '/orders')).toBe('/orders')
    expect(tabTo('/orders', '/teams', Date.now() + 16 * 60_000)).toBe('/orders')
    // 队伍还没加载过就切走，不会错记成订单的条件
    go(orders, teams)
    expect(tabTo('/teams', '/orders')).toBe('/teams')
    go({ path: '/login', name: 'login', meta: {} }, orders)
    expect(tabTo('/orders', '/teams')).toBe('/orders')
  })
})
