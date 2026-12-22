import { afterEach, describe, expect, it, vi } from 'vitest'
import { safeLocalStorage } from '@/utils/storage'

describe('safeLocalStorage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('能用时就是浏览器自己的存储', () => {
    expect(safeLocalStorage()).toBe(window.localStorage)
  })

  it('读取就报错时退回内存', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const s = safeLocalStorage()
    s.setItem('a', '1')
    expect(s.getItem('a')).toBe('1')
    s.removeItem('a')
    expect(s.getItem('a')).toBeNull()
  })
})
