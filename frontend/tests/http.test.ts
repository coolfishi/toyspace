import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, errorMessage, request, isUnsure, isServerDown } from '@/services/http'

function mockFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('request', () => {
  it('成功时返回 data，并以 JSON 发送请求体', async () => {
    const fetch = mockFetch(async () => json({ code: '0000', info: '成功', data: { ok: 1 } }))
    await expect(request('/x', { body: { a: 1 }, timeoutMs: 1000 })).resolves.toEqual({ ok: 1 })
    const init = fetch.mock.calls[0][1]
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"a":1}')
  })

  it('业务失败码转换为可读提示', async () => {
    mockFetch(async () => json({ code: 'E0006', info: '拼团组队完结，锁单量已达成' }))
    const err = await request<never>('/x', { timeoutMs: 1000 }).catch((e: ApiError) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.kind).toBe('business')
    expect(err.code).toBe('E0006')
    expect(err.message).toContain('满员')
  })

  it('未知业务码使用后端 info', async () => {
    mockFetch(async () => json({ code: 'X9', info: '库存同步中' }))
    await expect(request('/x', { timeoutMs: 1000 })).rejects.toMatchObject({ kind: 'business', message: '库存同步中' })
  })

  it('拼团服务写给开发看的说明不原样给买家', async () => {
    for (const [code, info] of [['0001', '未知失败'], ['0004', '更新记录为0'], ['E0105', '更新记录为0'], ['HTTP_500', '拼团服务不可用（500）']]) {
      mockFetch(async () => json({ code, info }))
      await expect(request('/x', { timeoutMs: 1000 })).rejects.toMatchObject({ code, message: '系统没有处理成功，请稍后再试。' })
    }
    mockFetch(async () => json({ code: 'E0005', info: '拼团组队失败，记录更新为0' }))
    await expect(request('/x', { timeoutMs: 1000 })).rejects.toMatchObject({ message: expect.stringContaining('满员') })
  })

  it('服务自己的故障和活动、买家的问题分得开，文案不带内部代码', () => {
    for (const [kind, code] of [['http', '500'], ['business', '0001'], ['business', 'HTTP_502'], ['business', 'PAY_UNAVAILABLE']] as const)
      expect(isServerDown(new ApiError(kind, 'x', code))).toBe(true)
    for (const [kind, code] of [['business', 'E0103'], ['business', 'TEAM_ENDED'], ['network', undefined], ['timeout', undefined]] as const)
      expect(isServerDown(new ApiError(kind, 'x', code))).toBe(false)
    expect(errorMessage(new ApiError('http', 'HTTP 500', '500'))).not.toMatch(/\d/)
  })

  it('限流码 0006 与 HTTP 429 归为 rate_limit', async () => {
    mockFetch(async () => json({ code: '0006', info: '接口限流' }))
    await expect(request('/x', { timeoutMs: 1000 })).rejects.toMatchObject({ kind: 'rate_limit' })
    mockFetch(async () => new Response('', { status: 429 }))
    await expect(request('/x', { timeoutMs: 1000 })).rejects.toMatchObject({ kind: 'rate_limit' })
  })

  it('401/403 视为登录失效', async () => {
    mockFetch(async () => new Response('', { status: 401 }))
    const err = await request<never>('/x', { timeoutMs: 1000 }).catch((e: ApiError) => e)
    expect(err.kind).toBe('unauthorized')
    expect(errorMessage(err)).toContain('重新登录')
  })

  it('超时后中止请求', async () => {
    vi.useFakeTimers()
    mockFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    const pending = request<never>('/x', { timeoutMs: 500 }).catch((e: ApiError) => e)
    await vi.advanceTimersByTimeAsync(600)
    const err = await pending
    expect(err.kind).toBe('timeout')
    expect(errorMessage(err)).toContain('没有回应')
  })

  it('网络错误与 5xx', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(request('/x', { timeoutMs: 1000 })).rejects.toMatchObject({ kind: 'network' })
    mockFetch(async () => new Response('', { status: 502 }))
    await expect(request('/x', { timeoutMs: 1000 })).rejects.toMatchObject({ kind: 'http', code: '502' })
  })

  it('断在半路算结果未知；点之前就没网的不算', async () => {
    const fail = () => mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    fail()
    expect(isUnsure(await request('/x', { timeoutMs: 1000 }).catch((e: unknown) => e))).toBe(true)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(isUnsure(await request('/x', { timeoutMs: 1000 }).catch((e: unknown) => e))).toBe(false)
    vi.restoreAllMocks()
  })

  it('回信传到一半断掉也会超时，不会一直等', async () => {
    vi.useFakeTimers()
    mockFetch(async (_url, init) => {
      const body = new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode('{"code"'))
          init.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')))
        },
      })
      return new Response(body)
    })
    const pending = request<never>('/x', { timeoutMs: 500 }).catch((e: ApiError) => e)
    await vi.advanceTimersByTimeAsync(600)
    expect((await pending).kind).toBe('timeout')
  })

  it('GET 请求拼接查询参数', async () => {
    const fetch = mockFetch(async () => json({ code: '0000', data: 't' }))
    await request('/login', { method: 'GET', query: { sceneStr: 'A B' }, timeoutMs: 1000 })
    expect(fetch.mock.calls[0][0]).toBe('/login?sceneStr=A+B')
  })
})

describe('公共 Wi-Fi', () => {
  it('收到的是认证网页：说没连到商城，不说商城坏了', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Wi-Fi 登录</html>', { status: 200 })))
    const err = await request<never>('/x', { timeoutMs: 1000 }).catch((e: ApiError) => e)
    expect(errorMessage(err)).toContain('Wi-Fi')
    vi.unstubAllGlobals()
  })
})

it('整个商城停了的两种，都算活动不可用，说明里讲清换别的手办也一样', async () => {
  const { ACTIVITY_CLOSED, SHOP_WIDE } = await import('../src/services/http')
  expect(Object.keys(SHOP_WIDE)).toEqual(['E0003', 'E0004'])
  for (const [code, say] of Object.entries(SHOP_WIDE)) {
    expect(ACTIVITY_CLOSED).toContain(code)
    expect(say.detail).toMatch(/所有手办|别的手办也一样/)
  }
  // 只是这一件没有活动：照旧请他看别的
  expect(SHOP_WIDE.E0002).toBeUndefined()
})
