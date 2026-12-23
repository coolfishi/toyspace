import { onScopeDispose, ref, watch, type Ref } from 'vue'

/** 提交了几秒还没回音就变成 true，用来说一声还在等；一有结果就收起 */
export function useSlow(busy: Ref<boolean>, after = 4000) {
  const slow = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(busy, (b) => {
    clearTimeout(timer)
    slow.value = false
    if (b) timer = setTimeout(() => (slow.value = true), after)
  })
  onScopeDispose(() => clearTimeout(timer))
  return slow
}
