import { nextTick, onBeforeUnmount, ref } from 'vue'

/** 刚存好、刚建好的那一行亮一下（样式是 .saved），一眼找得到；不在屏幕里就滚出来 */
export function useFlash() {
  const savedId = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  function flash(id: string) {
    savedId.value = id
    clearTimeout(timer)
    timer = setTimeout(() => (savedId.value = ''), 2400)
    // 'nearest'：本来就看得到时不滚
    void nextTick(() => document.querySelector('.saved')?.scrollIntoView?.({ block: 'nearest' }))
  }
  onBeforeUnmount(() => clearTimeout(timer))
  return { savedId, flash }
}
