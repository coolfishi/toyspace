import { watch } from 'vue'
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
