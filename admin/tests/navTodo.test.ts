import { beforeEach, describe, expect, it, vi } from 'vitest'

const totals: Record<string, number | Error> = {}
const calls: string[] = []
vi.mock('../src/api', () => ({
  api: async (url: string) => {
    calls.push(url)
    const hit = totals[url.split('?')[0]]
    if (hit instanceof Error) throw hit
    return { total: hit }
  },
}))
vi.stubGlobal('document', { hidden: false })

import { clearNavTodo, navTodo, refreshNavTodo, setNavTodo, todoText, useTodoCounts } from '../src/todoCounts'

describe('导航上的待办数', () => {
  beforeEach(() => {
    clearNavTodo()
    calls.length = 0
    totals['/orders'] = 2
    totals['/notify-tasks'] = 1
  })

  it('两分钟内不重复查；概览给过数就不用查', async () => {
    await refreshNavTodo()
    expect(navTodo).toEqual({ refunds: 2, notifies: 1 })
    await refreshNavTodo()
    expect(calls).toHaveLength(2)
    clearNavTodo()
    setNavTodo(5, 0)
    await refreshNavTodo()
    expect(calls).toHaveLength(2)
    expect(navTodo).toEqual({ refunds: 5, notifies: 0 })
  })

  it('一个查不到时留着原来的数，另一个照常更新', async () => {
    setNavTodo(3, 3)
    totals['/orders'] = new Error('断网')
    await refreshNavTodo(-1)
    expect(navTodo).toEqual({ refunds: 3, notifies: 1 })
  })

  it('页面上的筛选数变了，导航跟着变；别的状态不影响', async () => {
    setNavTodo(0, 4)
    await useTodoCounts('/notify-tasks', ['3', '2']).refresh()
    expect(navTodo.notifies).toBe(1)
    totals['/notify-tasks'] = 9
    await useTodoCounts('/notify-tasks', ['2']).refresh()
    expect(navTodo.notifies).toBe(1)
  })

  it('太多时写 99+', () => {
    expect([todoText(7), todoText(99), todoText(100)]).toEqual(['7', '99', '99+'])
  })
})
