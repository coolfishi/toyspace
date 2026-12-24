import type { Pool } from 'mysql2/promise'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWechatService } from '../src/wechat.js'

let uploads: File[]
let fail: boolean

beforeEach(() => {
  uploads = []
  fail = false
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('/token?')) return Response.json({ access_token: 'at', expires_in: 7200 })
    expect(url).toContain('/media/uploadimg?access_token=at')
    if (fail) return Response.json({ errcode: 45009, errmsg: 'limit' })
    uploads.push((init!.body as FormData).get('media') as File)
    return Response.json({ url: `http://mmbiz.qpic.cn/${uploads.length}` })
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const service = () => createWechatService({ appId: 'a', appSecret: 'b', token: 't' }, {} as Pool)

describe('卡片小图', () => {
  it('两张各传一次，地址统一用 https', async () => {
    const s = service()
    expect(s.thumbUrl('back')).toBeNull()
    await s.uploadThumbs()
    await s.uploadThumbs()
    expect(uploads.map((f) => f.name)).toEqual(['login-welcome.jpg', 'login-back.jpg'])
    expect(uploads.every((f) => f.size > 1000 && f.size < 32 * 1024)).toBe(true)
    expect([s.thumbUrl('welcome'), s.thumbUrl('back')]).toEqual(['https://mmbiz.qpic.cn/1', 'https://mmbiz.qpic.cn/2'])
  })

  it('失败后隔 10 分钟才再试', async () => {
    const s = service()
    fail = true
    await expect(s.uploadThumbs()).rejects.toThrow('45009')
    fail = false
    await s.uploadThumbs()
    expect(uploads).toHaveLength(0)
    vi.setSystemTime(Date.now() + 11 * 60_000)
    await s.uploadThumbs()
    expect(s.thumbUrl('back')).not.toBeNull()
  })
})
