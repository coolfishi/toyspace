import { nextTick } from 'vue'
import type { Router } from 'vue-router'

/** 用键盘打开一条链接再后退：焦点回到那条链接，接着往下 Tab，不用从页面开头重来 */
type Mark = { href: string; nth: number }
const WAIT_MS = 3000

const linksTo = (href: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('main a[href]')).filter((a) => a.getAttribute('href') === href)

/** 鼠标和触屏点开的不记：后退时不冒出一个焦点框 */
function currentMark(): Mark | undefined {
  const link = document.activeElement
  const href = link?.getAttribute('href')
  if (!href || !link!.closest('main') || !link!.matches(':focus-visible')) return
  return { href, nth: linksTo(href).indexOf(link as HTMLElement) }
}

export function setupFocusReturn(router: Router) {
  const marks = new Map<number, Mark>()
  const position = () => Number(window.history.state?.position ?? 0)
  let at = position()
  let stop = () => {}

  router.beforeEach((to, from) => {
    if (to.path === from.path) return
    const mark = currentMark()
    if (mark) marks.set(at, mark)
    else marks.delete(at)
  })

  router.afterEach((to, from, failure) => {
    if (failure) return
    const before = at
    at = position()
    stop()
    const mark = marks.get(at)
    if (at >= before || !mark || to.path === from.path) return
    void giveBack(mark)
  })

  /** 列表可能还在加载，等它出来；这期间按了键或焦点去了别处就算了 */
  async function giveBack({ href, nth }: Mark) {
    let over = false
    const cancel = () => (over = true)
    stop = cancel
    window.addEventListener('keydown', cancel, { once: true })
    window.addEventListener('pointerdown', cancel, { once: true })
    await nextTick()
    for (const end = Date.now() + WAIT_MS; !over && Date.now() < end; ) {
      const now = document.activeElement
      if (now && now !== document.body && now.tagName !== 'MAIN') break
      const links = linksTo(href)
      const link = links[nth] ?? links[0]
      if (link) {
        link.focus({ preventScroll: true })
        break
      }
      await new Promise((done) => setTimeout(done, 80))
    }
    window.removeEventListener('keydown', cancel)
    window.removeEventListener('pointerdown', cancel)
  }
}
