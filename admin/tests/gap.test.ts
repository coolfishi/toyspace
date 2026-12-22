import { describe, expect, it } from 'vitest'
import { gapText } from '../src/trace/gap'

const at = (s: number) => new Date(Date.UTC(2026, 11, 22) + s * 1000).toISOString()

describe('步骤间隔', () => {
  it('按长短换单位', () => {
    expect(gapText(at(0), at(48))).toBe('48 秒后')
    expect(gapText(at(0), at(150))).toBe('2 分钟后')
    expect(gapText(at(0), at(7020))).toBe('1 小时 57 分后')
    expect(gapText(at(0), at(7200))).toBe('2 小时后')
    expect(gapText(at(0), at(90000))).toBe('1 天 1 小时后')
  })
  it('没有时间、同一时刻或顺序不对时不显示', () => {
    expect(gapText(null, at(1))).toBe('')
    expect(gapText(at(1), null)).toBe('')
    expect(gapText(at(1), at(1))).toBe('')
    expect(gapText(at(2), at(1))).toBe('')
  })
})
