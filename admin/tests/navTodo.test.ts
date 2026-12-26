import { beforeEach, describe, expect, it, vi } from 'vitest'

const totals: Record<string, number | Error> = {}
const calls: string[] = []
const cut = (value: string) => [{ key: 'cutRange', label: '切量比例', kind: 'range', value }]
let dcc: ReturnType<typeof cut> | Error = cut('100')
vi.mock('../src/api', () => ({
  api: async (url: string) => {
    calls.push(url)
    const hit = totals[url.split('?')[0]]
    if (hit instanceof Error) throw hit
    if (url === '/dcc') {
      if (dcc instanceof Error) throw dcc
      return dcc
    }
    return { total: hit }
  },
}))
vi.stubGlobal('document', { hidden: false })

import { clearNavTodo, navTodo, refreshNavTodo, setNavTodo, todoText, useTodoCounts } from '../src/todoCounts'

describe('导航上的待办数', () => {
  beforeEach(() => {
    clearNavTodo()
    calls.length = 0
    dcc = cut('100')
    totals['/orders'] = 2
    totals['/notify-tasks'] = 1
  })

  it('两分钟内不重复查；概览给过数就不用查', async () => {
    await refreshNavTodo()
    expect(navTodo).toEqual({ refunds: 2, notifies: 1, held: false })
    await refreshNavTodo()
    expect(calls).toHaveLength(3)
    clearNavTodo()
    setNavTodo(5, 0, [])
    await refreshNavTodo()
    expect(calls).toHaveLength(3)
    expect(navTodo).toEqual({ refunds: 5, notifies: 0, held: false })
  })

  it('一个查不到时留着原来的数，另一个照常更新', async () => {
    setNavTodo(3, 3, [])
    totals['/orders'] = new Error('断网')
    await refreshNavTodo(-1)
    expect(navTodo).toEqual({ refunds: 3, notifies: 1, held: false })
  })

  it('页面上的筛选数变了，导航跟着变；别的状态不影响', async () => {
    setNavTodo(0, 4, [])
    await useTodoCounts('/notify-tasks', ['3', '2']).refresh()
    expect(navTodo.notifies).toBe(1)
    totals['/notify-tasks'] = 9
    await useTodoCounts('/notify-tasks', ['2']).refresh()
    expect(navTodo.notifies).toBe(1)
  })

  it('开关挡着买家时导航上有标记；关回来就没了，查不到时不变', async () => {
    dcc = cut('10')
    await refreshNavTodo(-1)
    expect(navTodo.held).toBe(true)
    dcc = new Error('断网')
    await refreshNavTodo(-1)
    expect(navTodo.held).toBe(true)
    setNavTodo(0, 0, cut('100'))
    expect(navTodo.held).toBe(false)
  })

  it('太多时写 99+', () => {
    expect([todoText(7), todoText(99), todoText(100)]).toEqual(['7', '99', '99+'])
  })
})
