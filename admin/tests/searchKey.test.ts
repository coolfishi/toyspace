import { afterEach, describe, expect, it } from 'vitest'
import { isMac, isSearchKey, searchKeyLabel } from '@/searchKey'

const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { key: 'k', ...init })

afterEach(() => {
  document.body.innerHTML = ''
})

describe('跳到搜索框的快捷键', () => {
  it('Windows 用 Ctrl K，苹果用 ⌘ K', () => {
    expect([isMac('Win32'), isMac('MacIntel')]).toEqual([false, true])
    expect([searchKeyLabel(false), searchKeyLabel(true)]).toEqual(['Ctrl K', '⌘ K'])
    expect(isSearchKey(key({ ctrlKey: true }), false)).toBe(true)
    expect(isSearchKey(key({ metaKey: true }), false)).toBe(false)
    expect(isSearchKey(key({ metaKey: true }), true)).toBe(true)
    // 苹果的 Ctrl K 是删到行尾，不能抢
    expect(isSearchKey(key({ ctrlKey: true }), true)).toBe(false)
  })
  it('大写锁定开着也认；单按 K 或多按了别的键不算', () => {
    expect(isSearchKey(key({ key: 'K', ctrlKey: true }), false)).toBe(true)
    expect(isSearchKey(key({}), false)).toBe(false)
    expect(isSearchKey(key({ ctrlKey: true, shiftKey: true }), false)).toBe(false)
  })
  it('弹窗开着时不抢焦点', () => {
    document.body.innerHTML = '<div role="dialog"></div>'
    expect(isSearchKey(key({ ctrlKey: true }), false)).toBe(false)
  })
})
