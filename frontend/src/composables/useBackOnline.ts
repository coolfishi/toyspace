import { onScopeDispose } from 'vue'

/** 断网后网络恢复时调用一次；离开页面自动停止 */
export function useBackOnline(fn: () => void) {
  window.addEventListener('online', fn)
  onScopeDispose(() => window.removeEventListener('online', fn))
}
