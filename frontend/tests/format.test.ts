import { describe, expect, it } from 'vitest'
import { formatPrice } from '@/utils/format'

describe('formatPrice', () => {
  it('整数不带小数，有角分时两位小数', () => {
    expect(formatPrice(169)).toBe('169')
    expect(formatPrice(99.5)).toBe('99.50')
  })

  it('去掉小数相减的误差', () => {
    expect(formatPrice(12999.99 - 12888.88)).toBe('111.11')
    expect(formatPrice(199.9 - 169.9)).toBe('30')
  })
})
