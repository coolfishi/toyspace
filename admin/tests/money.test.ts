import { describe, expect, it } from 'vitest'
import { fmtMoney } from '../src/api'

describe('fmtMoney', () => {
  it('上千才加逗号，小数固定两位', () => {
    expect(fmtMoney('169')).toBe('¥169.00')
    expect(fmtMoney(2277)).toBe('¥2,277.00')
    expect(fmtMoney('1234567.5')).toBe('¥1,234,567.50')
    expect(fmtMoney(-1000)).toBe('¥-1,000.00')
    expect(fmtMoney('abc')).toBe('—')
  })
})
