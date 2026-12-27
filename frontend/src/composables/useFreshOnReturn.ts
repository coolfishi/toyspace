import { onScopeDispose } from 'vue'
import { onWake } from '@/utils/onWake'

/** 没加载出来时去换网络，几秒就回来了：回来就重试，不等一分钟 */
export const RETRY_AWAY_MS = 2_000

/**
 * 页面放在后台一阵子（切走、锁屏、过夜、浏览器后退缓存）或电脑休眠后再回来时，悄悄换成最新数据。
 * 离开不到 staleMs 就不查，来回切换不会反复请求。
 */
export function useFreshOnReturn(refresh: () => unknown, staleMs = 60_000) {
  let leftAt = document.hidden ? Date.now() : 0

  function onChange() {
    if (document.hidden) {
      leftAt = Date.now()
      return
    }
    const away = leftAt ? Date.now() - leftAt : 0
    leftAt = 0
    if (away >= staleMs) refresh()
  }
  document.addEventListener('visibilitychange', onChange)
  const stopWake = onWake(refresh)
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', onChange)
    stopWake()
  })
}
