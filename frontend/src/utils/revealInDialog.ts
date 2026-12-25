/**
 * 弹窗里新出现的提示可能在底部按钮后面或折线下面：滚到露出来为止。
 * 按钮有几行、字号多大都不一定，所以按实际位置算；提示比空位还高时先露出开头。
 */
export function revealInDialog(el: HTMLElement | null) {
  const panel = el?.closest<HTMLElement>('[role="dialog"]')
  if (!el || !panel) return
  const box = panel.getBoundingClientRect()
  const line = el.getBoundingClientRect()
  const actions = panel.querySelector('.actions')
  const sticky = !!actions && getComputedStyle(actions).position === 'sticky'
  const bottom = Math.min(box.bottom, sticky ? actions.getBoundingClientRect().top : box.bottom) - 12
  const below = line.bottom - bottom
  const above = line.top - box.top - 12
  if (above < 0) panel.scrollTop += above
  else if (below > 0) panel.scrollTop += Math.min(below, above)
}
