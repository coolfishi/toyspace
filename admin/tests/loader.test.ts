import { describe, expect, it, vi } from 'vitest'

// 这里没有页面，只测加载的先后；和顶栏、切换标签页的配合在浏览器里测
vi.mock('vue', async (original) => ({ ...(await original<typeof import('vue')>()), onMounted: () => {}, onBeforeUnmount: () => {} }))

import { freshness, useLoader } from '../src/loader'

const flush = () => new Promise((r) => setTimeout(r))

describe('列表加载', () => {
  it('先发的请求后回来，不盖掉新结果', async () => {
    const waits: ((v: string) => void)[] = []
    const got: string[] = []
    const l = useLoader(() => new Promise<string>((r) => waits.push(r)), (d) => got.push(d))
    l.load()
    l.load()
    waits[1]('新')
    await flush()
    waits[0]('旧')
    await flush()
    expect(got).toEqual(['新'])
    expect(l.loading.value).toBe(false)
  })

  it('悄悄更新失败时不报整页错误，只在顶栏标出来', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce('一').mockRejectedValueOnce(new Error('断网'))
    const l = useLoader(fetcher, () => {})
    await l.load()
    l.refresh()
    await flush()
    expect(l.error.value).toBe('')
    expect(freshness.failed).toBe(true)
  })
})
