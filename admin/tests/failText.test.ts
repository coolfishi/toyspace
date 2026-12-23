import { describe, expect, it } from 'vitest'
import { failText } from '../src/api'

describe('服务器没说原因时的提示', () => {
  it('分清服务没响应、服务器出错、太频繁和其他', () => {
    expect(failText(502)).toContain('没有响应')
    expect(failText(500)).toContain('服务器出错')
    expect(failText(429)).toContain('太频繁')
    expect(failText(404)).toContain('404')
  })
})
