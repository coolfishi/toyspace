import { afterEach, describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'
import { setupTabMemory, tabTo } from '@/router/tabMemory'

type Loc = { path: string; name: string; query: Record<string, string> }
let go!: (to: Loc, from: Loc) => void
setupTabMemory({ beforeEach: (g: typeof go) => (go = g) } as unknown as Router)
const home: Loc = { path: '/', name: 'home', query: { c: 'jjk' } }
const orders: Loc = { path: '/orders', name: 'orders', query: {} }

describe('手机底部标签', () => {
  afterEach(() => {
    go({ path: '/login', name: 'login', query: {} }, home)
    document.body.innerHTML = ''
    window.scrollY = 0
  })

  it('切走再切回来，带上离开时的筛选和位置', () => {
    window.scrollY = 742
    go(orders, home)
    expect(tabTo('/', '/orders')).toEqual({ path: '/', query: { c: 'jjk' }, state: { scroll: { left: 0, top: 742 } } })
  })

  it('正在看的那一页、隔久了、去过登录页，都从头看起', () => {
    go(orders, home)
    expect(tabTo('/', '/')).toBe('/')
    expect(tabTo('/', '/orders', Date.now() + 16 * 60_000)).toBe('/')
    go({ path: '/login', name: 'login', query: {} }, orders)
    expect(tabTo('/', '/orders')).toBe('/')
  })

  it('从拼团区切走的，回首页时在顶上', () => {
    document.body.innerHTML = '<section id="teams"></section>'
    document.getElementById('teams')!.getBoundingClientRect = () => ({ top: 60, bottom: 2000 }) as DOMRect
    window.scrollY = 1775
    go(orders, home)
    expect(tabTo('/', '/orders')).toMatchObject({ state: { scroll: { top: 0 } } })
  })
})
