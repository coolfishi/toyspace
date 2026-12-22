import { describe, expect, it } from 'vitest'
import { isWechat } from '@/utils/wechat'

describe('识别微信内置浏览器', () => {
  it('只认微信', () => {
    expect(isWechat('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 MicroMessenger/8.0.50 NetType/WIFI')).toBe(true)
    expect(isWechat('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1')).toBe(false)
  })
})
