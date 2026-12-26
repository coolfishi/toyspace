import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { rememberList } from '@/listQuery'

function fakeHistory(state: unknown) {
  const history = { state, replaceState: (s: unknown) => (history.state = s) }
  const scrollTo = vi.fn()
  vi.stubGlobal('window', { history, scrollTo })
  return { history, scrollTo }
}

describe('列表位置', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('新打开的列表不改筛选，只记下来', async () => {
    const { history, scrollTo } = fakeHistory({ position: 3 })
    const page = ref(1)
    const memo = rememberList({ status: ref('A'), page })
    page.value = 2
    memo.save()
    expect(history.state).toEqual({ position: 3, list: { status: 'A', page: 2 } })
    await memo.restoreScroll()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('返回时恢复筛选、页码，位置只恢复一次', async () => {
    const { scrollTo } = fakeHistory({ list: { status: 'B', page: 3 }, scroll: { top: 420 } })
    const status = ref('')
    const page = ref(1)
    const memo = rememberList({ status, page })
    expect([status.value, page.value]).toEqual(['B', 3])
    await memo.restoreScroll()
    await memo.restoreScroll()
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 420 })
  })

  it('记录里的内容类型不对就忽略', () => {
    fakeHistory({ list: { status: 5, page: 'x' } })
    const status = ref('')
    const page = ref(1)
    rememberList({ status, page })
    expect([status.value, page.value]).toEqual(['', 1])
  })

  it('地址跟着条件走，页码不写；清掉条件地址也干净', () => {
    const replaceState = vi.fn()
    vi.stubGlobal('window', { history: { state: { current: '/orders?status=CLOSE&from=x' }, replaceState }, location: { pathname: '/admin/orders' } })
    const status = ref('PAY_WAIT')
    const keyword = ref('')
    const memo = rememberList({ status, keyword, page: ref(2) })
    memo.save()
    expect(replaceState.mock.lastCall).toEqual([
      { current: '/orders?status=PAY_WAIT&from=x', list: { status: 'PAY_WAIT', keyword: '', page: 2 } },
      '',
      '/admin/orders?status=PAY_WAIT&from=x',
    ])
    status.value = ''
    memo.save()
    expect(replaceState.mock.lastCall?.[2]).toBe('/admin/orders?from=x')
  })
})
