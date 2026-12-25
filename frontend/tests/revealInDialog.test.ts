import { afterEach, describe, expect, it, vi } from 'vitest'
import { revealInDialog } from '@/utils/revealInDialog'

/** 弹窗在 0–300，提示和底部按钮的位置由用例给 */
function setup(line: [number, number], actionsTop: number, sticky = true) {
  document.body.innerHTML = '<div role="dialog"><p class="error"></p><div class="actions"></div></div>'
  const rect = (el: Element, top: number, bottom: number) => {
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top, bottom } as DOMRect)
  }
  const panel = document.querySelector<HTMLElement>('[role="dialog"]')!
  const error = document.querySelector<HTMLElement>('.error')!
  const actions = document.querySelector<HTMLElement>('.actions')!
  if (sticky) actions.style.position = 'sticky'
  rect(panel, 0, 300)
  rect(error, ...line)
  rect(actions, actionsTop, actionsTop + 60)
  revealInDialog(error)
  return panel.scrollTop
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('弹窗里的提示滚到看得见的地方', () => {
  it('被吸底按钮挡住时，滚到按钮上方', () => {
    expect(setup([200, 280], 240)).toBe(52)
  })
  it('本来就看得见时不动', () => {
    expect(setup([100, 180], 240)).toBe(0)
  })
  it('按钮不吸底时，只看弹窗底边', () => {
    expect(setup([200, 280], 320, false)).toBe(0)
    expect(setup([260, 340], 360, false)).toBe(52)
  })
  it('提示比空位还高时，先露出开头', () => {
    expect(setup([200, 600], 240)).toBe(188)
  })
})
