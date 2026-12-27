/** 多久看一次钟 */
const LOOK_MS = 10_000
/** 两次看钟之间多出这么久，中间是睡过去了 */
export const SLEPT_MS = 60_000

/**
 * 电脑合上盖子再打开时，窗口若一直在最前面，浏览器不会说“切回来了”。
 * 计时器在休眠时不走，醒来一看钟跳了一大截，就当作刚回来，调用一次 fn；换了一天也调用。
 * 刚醒来网多半还没连上，等连上再说。返回停止函数。
 */
export function onWake(fn: () => unknown, now = () => Date.now()): () => void {
  const dayOf = () => new Date(now()).toDateString()
  let last = Date.now()
  let day = dayOf()

  const timer = setInterval(() => {
    const at = Date.now()
    const slept = at - last - LOOK_MS >= SLEPT_MS
    last = at
    // 切到后台时计时器本来就走得慢，回来时另有人管
    if (document.hidden) return
    const today = dayOf()
    if (!slept && today === day) return
    day = today
    window.removeEventListener('online', fn)
    if (navigator.onLine) fn()
    else window.addEventListener('online', fn, { once: true })
  }, LOOK_MS)
  const onVisible = () => {
    last = Date.now()
  }
  document.addEventListener('visibilitychange', onVisible)

  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', fn)
  }
}
