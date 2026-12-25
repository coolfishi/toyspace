import { onBeforeUnmount, onMounted, ref } from 'vue'

/** 几秒还没加载完就说一声还在等，不让人对着灰块猜 */
export function useSlow() {
  const slow = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  onMounted(() => (timer = setTimeout(() => (slow.value = true), 4000)))
  onBeforeUnmount(() => clearTimeout(timer))
  return slow
}
