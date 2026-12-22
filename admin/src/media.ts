import { onBeforeUnmount, ref } from 'vue'

function useMedia(text: string) {
  const query = window.matchMedia(text)
  const on = ref(query.matches)
  const update = () => (on.value = query.matches)
  query.addEventListener?.('change', update)
  onBeforeUnmount(() => query.removeEventListener?.('change', update))
  return on
}

/** 手机上列表不是缩小的表格，而是另一套排法；和样式里的 720px 断点一致 */
export const usePhone = () => useMedia('(max-width: 720px)')

/** 平板和小窗口：放不下电脑端的全部列，用两行一格的紧凑表格 */
export const useTablet = () => useMedia('(min-width: 721px) and (max-width: 1260px)')
