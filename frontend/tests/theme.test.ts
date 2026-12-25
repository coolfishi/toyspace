import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { nextTheme, setTheme, theme, THEME_KEY, toTheme } from '@/theme'

describe('外观', () => {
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
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    setTheme('auto')
    expect(theme.value).toBe('auto')
    expect(localStorage.getItem(THEME_KEY)).toBeNull()
  })
  it('启动画面用的是同一个记录', () => {
    expect(readFileSync('index.html', 'utf8')).toContain(`localStorage.getItem('${THEME_KEY}')`)
  })
})
