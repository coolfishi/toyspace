import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'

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
      if (route.path === path) apply()
    },
  )
}

/**
 * 把筛选和页码记在这一条浏览记录里：看完链路点返回，还在原来那一页、那个位置。
 * 从侧栏重新进来是新记录，照常从第一页开始。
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
      window.history.replaceState({ ...window.history.state, list }, '')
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
