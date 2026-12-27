import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberFocus, setupKeepFocus } from '@/utils/focusBack'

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

  it('一排按钮里的那个没了，交给这排剩下的；整排换掉了，交给同一块里新的那排', () => {
    document.body.innerHTML = '<main><section id="s"><div data-focus-row><button id="x">单买</button><button id="y">拼团</button></div></section></main>'
    el('y').focus()
    const back = rememberFocus()
    el('y').remove()
    back.restore()
    vi.advanceTimersByTime(10)
    expect(document.activeElement).toBe(el('x'))
    const again = rememberFocus()
    el('s').innerHTML = '<div data-focus-row><button disabled>等等</button><button id="z">单独购买</button></div>'
    again.restore()
    vi.advanceTimersByTime(10)
    expect(document.activeElement).toBe(el('z'))
  })
})

describe('按钮忙完以后的焦点', () => {
  const settle = () => new Promise((r) => setTimeout(r))
  const press = async (b: HTMLButtonElement) => {
    b.focus()
    b.click()
    b.disabled = true
    b.blur()
    await settle()
  }
  beforeEach(() => {
    document.body.innerHTML = '<button id="a">刷新</button><button id="b">别的</button>'
  })
  const btn = (id: string) => document.getElementById(id) as HTMLButtonElement
  setupKeepFocus()

  it('恢复可用时还给它', async () => {
    await press(btn('a'))
    btn('a').disabled = false
    await settle()
    expect(document.activeElement).toBe(btn('a'))
  })

  it('人已经去了别处就不抢', async () => {
    await press(btn('a'))
    btn('b').focus()
    btn('a').disabled = false
    await settle()
    expect(document.activeElement).toBe(btn('b'))
  })
})
