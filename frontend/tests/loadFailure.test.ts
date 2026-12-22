import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { firstPageFailed, setupLoadFailure } from '@/router/loadFailure'

const broken = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'))

function setup() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<i />' } },
      { path: '/orders', component: broken },
    ],
  })
  const notify = vi.fn()
  const open = vi.fn()
  setupLoadFailure(router, notify, open)
  return { router, notify, open }
}

describe('页面脚本加载失败', () => {
  beforeEach(() => {
    sessionStorage.clear()
    firstPageFailed.value = false
  })
  afterEach(() => vi.unstubAllGlobals())

  it('网站连得上：整页打开目标地址，短时间内只自动刷新一次', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    const { router, notify, open } = setup()
    await router.push('/')
    await router.push('/orders').catch(() => {})
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith('/orders'))
    await router.push('/orders').catch(() => {})
    await vi.waitFor(() => expect(notify).toHaveBeenCalledOnce())
    expect(open).toHaveBeenCalledOnce()
  })

  it('断网：留在原页提示，不整页刷新', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    const { router, notify, open } = setup()
    await router.push('/')
    await router.push('/orders').catch(() => {})
    await vi.waitFor(() => expect(notify).toHaveBeenCalledOnce())
    expect(open).not.toHaveBeenCalled()
    expect(firstPageFailed.value).toBe(false)
  })

  it('第一个页面就打不开：显示整页提示', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    const { router } = setup()
    await router.push('/orders').catch(() => {})
    await vi.waitFor(() => expect(firstPageFailed.value).toBe(true))
  })
})
