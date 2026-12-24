import type { Pool } from 'mysql2/promise'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWechatService } from '../src/wechat.js'

const HOUR = 3600_000
let uploads: { name: string; size: number }[]
let fail: boolean

beforeEach(() => {
  uploads = []
  fail = false
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('/token?')) return Response.json({ access_token: 'at', expires_in: 7200 })
    expect(url).toContain('/media/upload?access_token=at&type=image')
    const file = (init!.body as FormData).get('media') as File
    if (fail) return Response.json({ errcode: 45009, errmsg: 'limit' })
    uploads.push({ name: file.name, size: file.size })
    return Response.json({ media_id: `m${uploads.length}` })
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const service = () => createWechatService({ appId: 'a', appSecret: 'b', token: 't' }, {} as Pool)
const later = (ms: number) => vi.setSystemTime(Date.now() + ms)

describe('登录图片素材', () => {
  it('两张都传，有效期内不重复传，快过期时换新的', async () => {
    const s = service()
    expect(s.loginImage('back')).toBeNull()
    await s.refreshImages()
    await s.refreshImages()
    expect(uploads.map((u) => u.name)).toEqual(['login-welcome.jpg', 'login-back.jpg'])
    expect(uploads.every((u) => u.size > 10_000)).toBe(true)
    expect([s.loginImage('welcome'), s.loginImage('back')]).toEqual(['m1', 'm2'])
    later(49 * HOUR)
    await s.refreshImages()
    expect(s.loginImage('back')).toBe('m4')
  })

  it('续期失败先用旧图，失效后回 null；失败后隔 10 分钟才再试', async () => {
    const s = service()
    await s.refreshImages()
    later(49 * HOUR)
    fail = true
    await expect(s.refreshImages()).rejects.toThrow('45009')
    expect(s.loginImage('back')).toBe('m2')
    fail = false
    await s.refreshImages()
    expect(uploads).toHaveLength(2)
    later(23 * HOUR)
    expect(s.loginImage('back')).toBeNull()
    await s.refreshImages()
    expect(s.loginImage('back')).toBe('m4')
  })
})
