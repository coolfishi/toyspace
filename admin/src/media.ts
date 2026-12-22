import { onBeforeUnmount, ref } from 'vue'

/** 手机上列表不是缩小的表格，而是另一套排法；和样式里的 720px 断点一致 */
export function usePhone() {
  const query = window.matchMedia('(max-width: 720px)')
  const phone = ref(query.matches)
  const update = () => (phone.value = query.matches)
  query.addEventListener?.('change', update)
  onBeforeUnmount(() => query.removeEventListener?.('change', update))
  return phone
}
