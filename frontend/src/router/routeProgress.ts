import type { Router } from 'vue-router'

/** 换页要等脚本下载时，过了这么久还没好才出进度条；平时一闪而过反而干扰 */
const WAIT = 160

/** 网速慢时点了链接，顶部出一条细进度条，让人知道点上了（样式在 base.css 的 .route-bar） */
export function setupRouteProgress(router: Router) {
  let timer = 0
  let bar: HTMLElement | null = null

  function done() {
    clearTimeout(timer)
    const el = bar
    bar = null
    if (!el) return
    el.classList.add('done')
    setTimeout(() => el.remove(), 320)
  }

  router.beforeEach((to, from) => {
    // 首次打开有启动画面；同一页换筛选条件不用等
    if (!from.matched.length || to.path === from.path) return
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      if (bar) return
      bar = document.createElement('div')
      bar.className = 'route-bar'
      bar.setAttribute('aria-hidden', 'true')
      document.body.append(bar)
    }, WAIT)
  })
  router.afterEach(done)
  router.onError(done)
}

/** 等屏幕里的图片到齐，最多等 4 秒，免得和它们抢网速 */
function visibleImages() {
  const waiting = Array.from(document.images)
    .filter((img) => {
      const { top, bottom } = img.getBoundingClientRect()
      return !img.complete && bottom > 0 && top < window.innerHeight
    })
    .map((img) => new Promise((resolve) => ['load', 'error'].forEach((type) => img.addEventListener(type, resolve, { once: true }))))
  return Promise.race([Promise.all(waiting), new Promise((resolve) => setTimeout(resolve, 4000))])
}

/** 当前页显示后，趁空闲把其他页面的脚本先取来（合计三十多 KB），点了就能换页。省流量模式下不取 */
export function preloadPages(router: Router) {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  if (connection?.saveData || /2g/.test(connection?.effectiveType ?? '')) return
  const run = async () => {
    for (const route of router.getRoutes()) {
      const page = route.components?.default
      if (typeof page !== 'function') continue
      try {
        await (page as () => Promise<unknown>)()
      } catch {
        // 取不到就算了，真点进去时会再取，失败由 loadFailure 处理
        return
      }
    }
  }
  const idle = () => (window.requestIdleCallback ? window.requestIdleCallback(() => void run(), { timeout: 3000 }) : setTimeout(run, 1200))
  // load 事件会早于页面挂载，要等首个页面画出来、图片插进去再看
  const start = () => router.isReady().then(() => setTimeout(() => void visibleImages().then(idle), 100), () => {})
  if (document.readyState === 'complete') void start()
  else window.addEventListener('load', () => void start(), { once: true })
}
