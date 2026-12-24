import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberFocus } from '@/utils/focusBack'

describe('关掉弹窗后的焦点', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = '<main><ul><li id="a"><button id="b">退单</button></li></ul><button id="c">别的</button></main>'
  })
  afterEach(() => vi.useRealTimers())
  const el = (id: string) => document.getElementById(id)!

  it('按钮还在就回到按钮', () => {
    el('b').focus()
    const back = rememberFocus()
    el('c').focus()
    back.restore()
    expect(document.activeElement).toBe(el('b'))
  })

  it('按钮过一会儿才消失，落在原来那一条上', () => {
    el('b').focus()
    const back = rememberFocus()
    back.restore()
    el('b').remove()
    vi.advanceTimersByTime(400)
    expect(document.activeElement).toBe(el('a'))
  })

  it('整条都没了就落在外层；人已经点到别处时不抢', () => {
    el('b').focus()
    const back = rememberFocus()
    el('a').remove()
    back.restore()
    vi.advanceTimersByTime(10)
    expect(document.activeElement?.tagName).toBe('MAIN')
    el('c').focus()
    vi.advanceTimersByTime(2000)
    expect(document.activeElement).toBe(el('c'))
  })
})
