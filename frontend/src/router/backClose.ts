import { nextTick, onBeforeUnmount, watch } from 'vue'
import type { Router, RouterHistory } from 'vue-router'

/** 开着的弹窗，后开的在最后 */
const layers: (() => void)[] = []

/** 还有没有弹窗开着 */
export const anyLayer = () => layers.length > 0

/**
 * 从链接直接打开的页面，前面没有站内的页，按返回会离开整个网站，下面的导航守卫拦不到。
 * 开弹窗时先垫一条同地址的浏览记录，返回时只用掉这一条；layer 是垫到第几条，on 是垫在哪个地址上。
 */
interface PadState { position?: number; back?: string | null; layer?: number; on?: string }
const stateNow = () => (window.history.state ?? {}) as PadState
const here = { layer: 0, position: 0, href: '' }
function mark() {
  const state = stateNow()
  Object.assign(here, { layer: state.layer ?? 0, position: state.position ?? 0, href: window.location.href })
}
function pad() {
  const state = stateNow()
  // 没有 position 就不是路由管着的记录；有上一页的由导航守卫拦
  if (state.position === undefined || state.back) return
  // 上次垫的还在，接着用
  if (state.layer && state.on === window.location.href) return mark()
  window.history.pushState({ ...state, layer: (state.layer ?? 0) + 1, on: window.location.href }, '')
  mark()
}
function onPop(e: PopStateEvent) {
  const before = { ...here }
  mark()
  if (here.href !== before.href || here.position !== before.position || here.layer === before.layer) return
  // 只是在垫的记录之间走，页面没变，不惊动路由
  e.stopImmediatePropagation()
  if (here.layer > before.layer) return
  const top = layers[layers.length - 1]
  // 弹窗已经用别的办法关了：多垫的那条不算，接着退
  if (!top) return window.history.back()
  top()
  // 下面还有一层，或正在处理关不掉：再垫上
  void nextTick(() => anyLayer() && pad())
}
// 模块加载时就装上，赶在路由自己的监听前面
if (typeof window !== 'undefined') window.addEventListener('popstate', onPop)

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
      if (!open) return
      layers.push(layer)
      pad()
    },
    { immediate: true, flush: 'sync' },
  )
  onBeforeUnmount(drop)
}

/** 要在其他导航守卫之前装上，被拦下的后退不该惊动它们 */
export function setupBackClose(router: Router, history: RouterHistory) {
  let popped = false
  router.afterEach((_to, _from, failure) => {
    if (!failure) mark()
  })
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
