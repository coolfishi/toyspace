import { onBeforeUnmount, ref } from 'vue'

/** 宽度断点都用 em：按用户设的字号算，默认字号下 45em 就是 720px。字调大到表格放不下时，平板和电脑也换成手机的排法 */
function useMedia(text: string) {
  const query = window.matchMedia(text)
  const on = ref(query.matches)
  const update = () => (on.value = query.matches)
  query.addEventListener?.('change', update)
  onBeforeUnmount(() => query.removeEventListener?.('change', update))
  return on
}

/** 手机上列表不是缩小的表格，而是另一套排法；和样式里的 45em 断点一致 */
export const usePhone = () => useMedia('(max-width: 45em)')

/** 平板和小窗口：放不下电脑端的全部列，用两行一格的紧凑表格 */
export const useTablet = () => useMedia('(min-width: 45.0625em) and (max-width: 78.75em)')
