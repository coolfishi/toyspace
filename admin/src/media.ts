import { computed, onBeforeUnmount, ref } from 'vue'

/**
 * 打印时一律用紧凑表格，纸上放得下。要在打印开始前就换好：
 * 等浏览器按纸宽通知再换，页数已经按宽表格算完了，末尾会多出几张白纸。
 */
const printing = ref(false)
window.addEventListener('beforeprint', () => (printing.value = true))
window.addEventListener('afterprint', () => (printing.value = false))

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
export function usePhone() {
  const on = useMedia('(max-width: 45em)')
  return computed(() => on.value && !printing.value)
}

/** 平板和小窗口：放不下电脑端的全部列，用两行一格的紧凑表格 */
export function useTablet() {
  const on = useMedia('(min-width: 45.0625em) and (max-width: 78.75em)')
  return computed(() => on.value || printing.value)
}
