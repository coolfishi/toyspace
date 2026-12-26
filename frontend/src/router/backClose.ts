import { onBeforeUnmount, watch } from 'vue'
import type { Router, RouterHistory } from 'vue-router'

/** 开着的弹窗，后开的在最后 */
const layers: (() => void)[] = []

/** 还有没有弹窗开着 */
export const anyLayer = () => layers.length > 0

/** 弹窗开着时按返回（安卓返回键、边缘右滑、浏览器后退），只关弹窗，不离开这一页 */
export function useBackClose(isOpen: () => boolean, close: () => void) {
  const layer = () => close()
  const drop = () => {
    const i = layers.indexOf(layer)
    if (i >= 0) layers.splice(i, 1)
  }
  watch(
    isOpen,
    (open) => {
      drop()
      if (open) layers.push(layer)
    },
    { immediate: true, flush: 'sync' },
  )
  onBeforeUnmount(drop)
}

/** 要在其他导航守卫之前装上，被拦下的后退不该惊动它们 */
export function setupBackClose(router: Router, history: RouterHistory) {
  let popped = false
  // 点链接、代码跳转不走这里，只有后退、前进会触发
  history.listen(() => (popped = true))
  router.beforeEach(() => {
    const back = popped
    popped = false
    const top = layers[layers.length - 1]
    if (!back || !top) return
    top()
    return false
  })
}
