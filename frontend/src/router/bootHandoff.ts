import { nextTick } from 'vue'
import type { Router } from 'vue-router'

/** 启动骨架已经露面这么久，就当访客看见了 */
const SEEN_MS = 300

/**
 * 网慢时首页骨架里的三只盒子早已摆好，正式页面接上时不再播“盒子落下”，免得消失一下又出现；
 * 网快时骨架一闪而过，照常播。离开首页后恢复。
 */
export function skipDropAfterBoot(router: Router) {
  const painted = performance.getEntriesByName?.('first-contentful-paint')[0]?.startTime
  if (painted === undefined || performance.now() - painted < SEEN_MS) return
  const root = document.documentElement
  root.classList.add('from-boot')
  const stop = router.afterEach((to) => {
    if (to.name === 'home') return
    stop()
    void nextTick(() => root.classList.remove('from-boot'))
  })
}
