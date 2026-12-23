/** 刷新后回到原来的滚动位置。vue-router 只记前进后退，刷新时写入的位置会丢 */
const KEY = 'toyspace:reload-scroll'

export function rememberScrollOnLeave() {
  window.addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ url: location.href, top: Math.round(window.scrollY) }))
    } catch {
      // 存储不可用时刷新后从顶部开始，不影响使用
    }
  })
}

/** 只在刷新同一地址时返回位置，读一次就清掉 */
export function takeReloadScroll(): { top: number } | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (!raw || nav?.type !== 'reload') return null
    const saved = JSON.parse(raw) as { url?: unknown; top?: unknown }
    return saved.url === location.href && typeof saved.top === 'number' ? { top: saved.top } : null
  } catch {
    return null
  }
}

/** 字体、接口数据后到会把页面撑高：几秒内跟着对准原位置（或某个锚点），用户一动手就停 */
export function holdScroll(top: number | (() => number | null), ms = 5000) {
  if (typeof ResizeObserver === 'undefined') return
  const stopEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  const apply = () => {
    const to = typeof top === 'number' ? top : top()
    if (to !== null) window.scrollTo({ top: to, behavior: 'instant' })
  }
  const observer = new ResizeObserver(apply)
  const timer = window.setTimeout(stop, ms)
  function stop() {
    observer.disconnect()
    window.clearTimeout(timer)
    stopEvents.forEach((name) => window.removeEventListener(name, stop))
  }
  stopEvents.forEach((name) => window.addEventListener(name, stop, { passive: true }))
  observer.observe(document.body)
}
