import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue', async (original) => ({ ...(await original<typeof import('vue')>()), onMounted: () => {}, onBeforeUnmount: () => {} }))

import { freshness, useLoader } from '../src/loader'
import { cacheGeneration, forgetAll, recall, remember } from '../src/pageCache'

const flush = () => new Promise((r) => setTimeout(r))
beforeEach(forgetAll)

describe('刚看过的页面', () => {
  it('再打开先给上次的内容，后台更新后换成新的', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce('旧').mockResolvedValueOnce('新')
    const got: string[] = []
    const open = () => useLoader(fetcher, (d: string) => got.push(d), { cacheKey: () => 'a' })
    await open().load()
    const again = open()
    void again.load()
    // 不用等请求，马上就有
    expect(got).toEqual(['旧', '旧'])
    expect(again.loading.value).toBe(false)
    await flush()
    expect(got).toEqual(['旧', '旧', '新'])
  })

  it('同一页里再加载（保存之后）不用旧内容', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce('一').mockResolvedValueOnce('二')
    const got: string[] = []
    const l = useLoader(fetcher, (d: string) => got.push(d), { cacheKey: () => 'a' })
    await l.load()
    await l.load()
    expect(got).toEqual(['一', '二'])
  })

  it('后台更新失败，留着旧内容并在顶栏标出来', async () => {
    remember('a', '旧', cacheGeneration())
    const l = useLoader(vi.fn().mockRejectedValue(new Error('断网')), () => {}, { cacheKey: () => 'a' })
    await l.load()
    await flush()
    expect(l.error.value).toBe('')
    expect(freshness.failed).toBe(true)
  })

  it('有改动后全部作废，改动前发出的请求回来也不记', () => {
    const born = cacheGeneration()
    remember('a', 1, born)
    forgetAll()
    expect(recall('a')).toBeUndefined()
    remember('a', 1, born)
    expect(recall('a')).toBeUndefined()
  })

  it('过了五分钟不再用', () => {
    vi.useFakeTimers()
    remember('a', 1, cacheGeneration())
    vi.advanceTimersByTime(5 * 60_000 + 1)
    expect(recall('a')).toBeUndefined()
    vi.useRealTimers()
  })
})
