import type { Router } from 'vue-router'

/**
 * 连点两下时，第二下常常落在刚换出来的东西上：弹窗刚打开就点到“确认”，刚关上又点到下面的按钮。
 * 画面一换就叫一声 shielded()，随后 0.4 秒内落在同一个位置的点按不算数。
 * 换个位置点、用键盘按都照常。
 */
const WINDOW = 400
const NEAR = 40

let last: { x: number; y: number } | null = null
let until = 0

function onPress(e: MouseEvent) {
  // 键盘触发的点击 detail 是 0
  if (e.detail === 0) return
  const now = performance.now()
  if (last && now < until && Math.hypot(e.clientX - last.x, e.clientY - last.y) <= NEAR) {
    e.preventDefault()
    e.stopImmediatePropagation()
    // 一直连着点就一直不算，停下来才恢复
    if (e.type === 'click') until = now + WINDOW
    return
  }
  if (e.type === 'click') last = { x: e.clientX, y: e.clientY }
}

/** 画面换了：弹窗打开或关上、换了一页 */
export function shielded() {
  until = performance.now() + WINDOW
}

export function setupDoubleTap(router: Router) {
  window.addEventListener('mousedown', onPress, true)
  window.addEventListener('click', onPress, true)
  router.afterEach((to, from) => {
    if (to.path !== from.path && from.matched.length) shielded()
  })
}
