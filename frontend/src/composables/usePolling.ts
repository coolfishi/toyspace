import { onScopeDispose } from 'vue'

/**
 * 串行轮询：上一次完成后再计时下一次；离开页面（作用域销毁）自动停止。
 * 从别的页面或应用（支付宝、微信）切回来时马上查一次，不等下一轮。
 * task 返回 true 表示结束轮询。
 */
export function usePolling(task: () => Promise<boolean>, intervalMs: number, maxDurationMs = Infinity) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let active = false
  let startedAt = 0
  // 重新开始后，上一轮还没回来的请求不再接着排下一次
  let round = 0

  async function tick() {
    if (!active) return
    const mine = round
    let done = false
    try {
      done = await task()
    } catch {
      done = false
    }
    if (!active || mine !== round) return
    if (done || Date.now() - startedAt >= maxDurationMs) {
      stop()
      return
    }
    timer = setTimeout(tick, intervalMs)
  }

  function start(immediate = false) {
    stop()
    active = true
    round++
    startedAt = Date.now()
    timer = setTimeout(tick, immediate ? 0 : intervalMs)
  }

  function stop() {
    active = false
    if (timer) clearTimeout(timer)
    timer = null
  }

  function onVisible() {
    if (document.hidden || !active) return
    if (timer) clearTimeout(timer)
    round++
    void tick()
  }
  document.addEventListener('visibilitychange', onVisible)

  onScopeDispose(() => {
    stop()
    document.removeEventListener('visibilitychange', onVisible)
  })
  return { start, stop, isActive: () => active }
}
