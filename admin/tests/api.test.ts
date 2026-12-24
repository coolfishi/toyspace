import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'

afterEach(() => vi.unstubAllGlobals())

describe('连不上时说清原因', () => {
  it('公共 Wi-Fi 的认证网页：不说“请求没有成功（200）”', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>登录</html>', { status: 200 })))
    await expect(api('/orders')).rejects.toMatchObject({ message: expect.stringContaining('认证') })
  })
  it('服务器报错页不是 JSON 时，照旧按状态码说', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>500</html>', { status: 500 })))
    await expect(api('/orders')).rejects.toMatchObject({ message: '服务器出错了（500），请稍后再试。', status: 500 })
  })
})
