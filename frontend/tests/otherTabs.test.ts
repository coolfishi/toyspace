import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_KEY, useSessionStore } from '@/stores/session'
import { recall, remember } from '@/utils/pageCache'

const A = { userId: 'oA', displayName: '甲', token: '1' }
const B = { userId: 'oB', displayName: '乙', token: '2' }
/** 别的标签页改了存储 */
function elsewhere(user: object | null) {
  if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user))
  else localStorage.removeItem(SESSION_KEY)
  window.dispatchEvent(new StorageEvent('storage', { key: SESSION_KEY }))
}

describe('几个标签页的登录状态', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('别处退出、登录、换账号都跟着变，记着的页面内容作废', () => {
    const s = useSessionStore()
    s.login(A)
    remember('orders', '甲的订单')
    elsewhere(B)
    expect(s.user?.userId).toBe('oB')
    expect(s.shift?.kind).toBe('switch')
    expect(recall('orders')).toBeUndefined()
    elsewhere(null)
    expect([s.user, s.shift?.kind]).toEqual([null, 'out'])
    elsewhere(A)
    expect([s.user?.userId, s.shift?.kind]).toEqual(['oA', 'in'])
  })

  it('同一个账号重新登录过，只换令牌', () => {
    const s = useSessionStore()
    s.login(A)
    elsewhere({ ...A, token: '9' })
    expect([s.user?.token, s.shift]).toEqual(['9', null])
  })

  it('存储用不了时只在这一页登录，不会被当成退出', () => {
    const s = useSessionStore()
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    s.login(A)
    spy.mockRestore()
    window.dispatchEvent(new Event('pageshow'))
    expect(s.user?.userId).toBe('oA')
  })
})
