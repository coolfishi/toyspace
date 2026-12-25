import { shallowReactive } from 'vue'
import type { LocationQuery, RouteLocationRaw, Router } from 'vue-router'

/** 离开首页、订单页时的样子，只放内存里；隔太久就当新打开的 */
const left = shallowReactive(new Map<string, { query: LocationQuery; top: number; at: number }>())
const MAX_AGE = 15 * 60_000

/** 首页的“拼团”区正在屏幕中间 */
export function inTeamsArea() {
  const box = document.getElementById('teams')?.getBoundingClientRect()
  const mid = window.innerHeight / 2
  return !!box && box.top < mid && box.bottom > mid
}

/** 记下离开时的筛选和位置，手机上切标签回来时用 */
export function setupTabMemory(router: Router) {
  router.beforeEach((to, from) => {
    if (to.name === 'login') left.clear()
    else if (to.path !== from.path && (from.name === 'home' || from.name === 'orders')) {
      // 停在拼团区的算另一个标签，点“首页”照常从头看起
      const top = from.name === 'home' && inTeamsArea() ? 0 : window.scrollY
      left.set(from.path, { query: from.query, top, at: Date.now() })
    }
  })
}

/** 手机底部标签的地址：带上离开时的样子。正看着这一页时用原地址，再点一次照常清掉筛选、回到顶部 */
export function tabTo(path: string, here: string, now = Date.now()): RouteLocationRaw {
  const was = path === here ? undefined : left.get(path)
  if (!was || now - was.at > MAX_AGE) return path
  return { path, query: was.query, state: { scroll: { left: 0, top: was.top } } }
}

/** 切标签带回来的位置，没有就是 0 */
export const tabTop = () => (window.history.state as { scroll?: { top?: number } | null } | null)?.scroll?.top ?? 0
