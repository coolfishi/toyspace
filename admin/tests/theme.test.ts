import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
// 先载入它：下面换上假的 document 后就载入不了了
import 'vue'

const saved = new Map<string, string>()
const root = { dataset: {} as Record<string, string> }
vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) })
vi.stubGlobal('document', { documentElement: root })
vi.stubGlobal('window', {})
const { nextTheme, setTheme, theme, THEME_KEY, toTheme } = await import('@/theme')

describe('外观', () => {
  beforeEach(() => saved.clear())
  it('先换成和系统相反的，三下回到跟随系统', () => {
    expect(nextTheme('auto', false)).toBe('dark')
    expect(nextTheme('dark', false)).toBe('light')
    expect(nextTheme('light', false)).toBe('auto')
    expect(nextTheme('auto', true)).toBe('light')
    expect(nextTheme('light', true)).toBe('dark')
    expect(nextTheme('dark', true)).toBe('auto')
  })
  it('存的东西认不出就跟随系统', () => {
    expect(toTheme('黑')).toBe('auto')
    expect(toTheme(null)).toBe('auto')
  })
  it('选了深色马上换并记住；回到跟随系统就不留记录', () => {
    setTheme('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    setTheme('auto')
    expect(theme.value).toBe('auto')
    expect(localStorage.getItem(THEME_KEY)).toBeNull()
  })
  it('启动画面用的是同一个记录', () => {
    expect(readFileSync('index.html', 'utf8')).toContain(`localStorage.getItem('${THEME_KEY}')`)
  })
})
