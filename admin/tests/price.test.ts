import { describe, expect, it } from 'vitest'
import { groupPrice } from '../src/price'

describe('拼团价预览', () => {
  it('直减，最低 1 分钱', () => {
    expect(groupPrice(199, 'ZJ', '30')).toBe(169)
    expect(groupPrice(20, 'ZJ', '30')).toBe(0.01)
  })
  it('满减，没到门槛按原价', () => {
    expect(groupPrice(200, 'MJ', '200,50')).toBe(150)
    expect(groupPrice(199, 'MJ', '200, 50')).toBe(199)
  })
  it('折扣去掉小数，不受浮点误差影响', () => {
    expect(groupPrice(199, 'ZK', '0.8')).toBe(159)
    expect(groupPrice(100, 'ZK', '0.29')).toBe(29)
    expect(groupPrice(1, 'ZK', '0.5')).toBe(0.01)
  })
  it('N 元购', () => {
    expect(groupPrice(199, 'N', '9.9')).toBe(9.9)
  })
  it('没填完或格式不对时不显示', () => {
    expect(groupPrice(0, 'ZJ', '30')).toBeNull()
    expect(groupPrice(199, 'ZJ', '')).toBeNull()
    expect(groupPrice(199, 'MJ', '200')).toBeNull()
    expect(groupPrice(199, 'ZK', 'abc')).toBeNull()
    expect(groupPrice(199, null, null)).toBeNull()
  })
})
