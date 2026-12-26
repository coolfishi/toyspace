import { nextTick, onBeforeUnmount, onScopeDispose, ref, shallowReactive, watch, type Ref } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw, type Router } from 'vue-router'

/** 地址栏里的筛选条件，重复或不是文字的当没有 */
export function queryText(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

/** 列表页停留时地址变了（从别处点链接、点侧栏、按后退），按新条件重新加载 */
export function useQueryChange(apply: () => void) {
  const route = useRoute()
  const path = route.path
  watch(
    () => route.fullPath,
    () => {
      // 是后退回到看过的列表：整页按记着的条件重来（见 useListReset），这里不抢着按地址加载
      if (route.path === path && !savedList()) apply()
    },
  )
}

const savedList = () => (window.history.state as { list?: Record<string, unknown> } | null)?.list

/** 列表现在是不是筛选过、搜过或翻过页 */
export function isListChanged(list: Record<string, unknown> | undefined): boolean {
  return !!list && Object.entries(list).some(([key, v]) => (key === 'page' ? Number(v) > 1 : v !== ''))
}

/**
 * 正看着列表时再点一次它的菜单：筛选过就回到最初的列表，没筛选就回到顶上。
 * 回到最初的列表算新的一条记录，点错了按返回，条件、页码和位置都回来。
 * round 用作页面的 key，变了这一页就重来。
 */
export function useListReset() {
  const router = useRouter()
  const round = ref(0)
  const stop = router.afterEach((to, from, failure) => {
    if (failure || to.path !== from.path || !to.meta.list) return
    if (to.fullPath === from.fullPath || savedList()) round.value += 1
    // 返回来的列表，地址带着条件：再点菜单换成不带条件的，同样从顶上看
    else window.scrollTo({ top: 0 })
  })
  onScopeDispose(stop)

  function again(e: MouseEvent, path: string) {
    const here = router.currentRoute.value
    // 地址带着条件的，点了本来就会换成不带条件的
    if (here.path !== path || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    if (here.fullPath === path && here.meta.list && isListChanged(savedList())) {
      void router.push({ path, force: true }).then(() => window.scrollTo({ top: 0 }))
    } else if (here.fullPath === path) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    }
  }
  return { round, again }
}

type ListState = Record<string, string | number>
/** 离开时的样子，只放内存里；隔太久就当新打开的 */
const left = shallowReactive(new Map<string, { list: ListState; top: number; at: number }>())
const LEFT_MAX_AGE = 15 * 60_000
let current: ListState | undefined

/** 记下离开每个列表时的条件、页码和位置，手机上切标签回来时用 */
export function setupTabMemory(router: Router) {
  router.beforeEach((to, from) => {
    if (from.meta.list && to.path !== from.path && current) {
      left.set(from.path, { list: current, top: window.scrollY, at: Date.now() })
    }
    if (to.path !== from.path) current = undefined
    if (to.name === 'login') left.clear()
  })
}

/** 手机底部标签的地址：列表页带上离开时的样子。正看着这一页时用原地址，再点一次照常清掉筛选 */
export function tabTo(path: string, here: string, now = Date.now()): RouteLocationRaw {
  const was = path === here ? undefined : left.get(path)
  if (!was || now - was.at > LEFT_MAX_AGE) return path
  return { path, state: { list: was.list, scroll: { left: 0, top: was.top } } }
}

/**
 * 条件记进这条记录，地址也跟着换：复制链接、收藏、在新标签页打开，看到的是现在这份列表。
 * 只换地址栏，不走路由，不会重新加载。state.current 是 vue-router 离开时写回来的地址，要一起换。
 */
function syncAddress(list: ListState) {
  const state = { ...window.history.state, list } as { current?: unknown }
  if (typeof state.current !== 'string') return window.history.replaceState(state, '')
  const [path, query] = state.current.split('?')
  const params = new URLSearchParams(query)
  for (const [key, v] of Object.entries(list)) {
    if (key === 'page') continue
    if (v) params.set(key, String(v))
    else params.delete(key)
  }
  const qs = params.toString()
  const now = qs ? `${path}?${qs}` : path
  window.history.replaceState({ ...state, current: now }, '', window.location.pathname + (qs ? `?${qs}` : ''))
}

/** 换页后该停在哪：切标签带回来的位置，没有就是顶上 */
export const tabTop = () => (window.history.state as { scroll?: { top?: number } | null } | null)?.scroll?.top ?? 0

/**
 * 把筛选和页码记在这一条浏览记录里：看完链路点返回，还在原来那一页、那个位置。
 * 从侧栏重新进来是新记录，照常从第一页开始；手机底部标签见 tabTo。
 */
export function rememberList(fields: Record<string, Ref<string> | Ref<number>>) {
  const state = window.history.state as { list?: Record<string, unknown>; scroll?: { top?: number } } | null
  const saved = state?.list
  // 离开时 vue-router 会把滚动位置写进同一条记录
  let top = saved ? (state?.scroll?.top ?? 0) : 0
  let alive = true
  onBeforeUnmount(() => (alive = false))
  if (saved) {
    for (const [key, field] of Object.entries(fields)) {
      if (typeof saved[key] === typeof field.value) (field as Ref<unknown>).value = saved[key]
    }
  }
  return {
    /** 是不是返回到这条记录的，不是新点进来的 */
    returned: !!saved,
    /** 发请求前调用 */
    save() {
      const list = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]))
      current = list
      syncAddress(list)
    },
    /** 列表出来后调用，只在返回后的第一次生效 */
    async restoreScroll() {
      if (!top) return
      const to = top
      top = 0
      await nextTick()
      if (alive) window.scrollTo({ top: to })
    },
  }
}
