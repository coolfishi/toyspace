import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lastTrouble, saveTrouble } from '@/lastTrouble'

describe('商品页提醒的占位', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => kept.set(k, v),
      removeItem: (k: string) => kept.delete(k),
    })
  })

  it('记住上次的字，没有问题了就清掉', () => {
    expect(lastTrouble()).toBe('')
    saveTrouble('2 件买家买不了')
    expect(lastTrouble()).toBe('2 件买家买不了')
    saveTrouble('')
    expect(lastTrouble()).toBe('')
  })

  it('浏览器不让存时不报错', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('x') },
      setItem: () => { throw new Error('x') },
      removeItem: () => { throw new Error('x') },
    })
    expect(() => saveTrouble('a')).not.toThrow()
    expect(lastTrouble()).toBe('')
  })
})
