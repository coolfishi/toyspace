import { nextTick } from 'vue'

/** 看得见的那一块：扣掉吸在上面的顶栏和手机底栏 */
function visibleArea() {
  const stuck = (sel: string) => {
    const el = document.querySelector<HTMLElement>(sel)
    return el && el.offsetHeight && /sticky|fixed/.test(getComputedStyle(el).position) ? el.getBoundingClientRect() : null
  }
  return { top: Math.max(0, stuck('header.top')?.bottom ?? 0), bottom: stuck('.tabbar')?.top ?? window.innerHeight }
}

/** 该往下滚多少：露出整条；比屏幕还高时，这一条的开头停在最上面 */
export function revealBy(row: { top: number; bottom: number }, area: { top: number; bottom: number }, gap = 8): number {
  const below = row.bottom + gap - area.bottom
  return below > 0 ? Math.max(0, Math.min(below, row.top - gap - area.top)) : 0
}

/**
 * 点开列表里的一条：展开的内容在底栏后面或屏幕外时滚上来，不然像没点上。
 * 内容要现取的，取到后再对一次。
 */
export async function followOpen(e: Event, loaded?: Promise<unknown>) {
  const row = (e.target as Element | null)?.closest('li, tr')
  if (!row) return
  const show = () => {
    const next = row.nextElementSibling
    const end = next?.matches('tr.detail') ? next : row
    const by = revealBy({ top: row.getBoundingClientRect().top, bottom: end.getBoundingClientRect().bottom }, visibleArea())
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (by > 0) window.scrollBy({ top: by, behavior: calm ? 'auto' : 'smooth' })
  }
  await nextTick()
  show()
  if (!loaded) return
  await loaded
  await nextTick()
  // 等的时候又收起来了、换了一页就算了
  if (row.isConnected && row.querySelector('[aria-expanded="true"]')) show()
}

/** 回到列表时那一条不在屏幕里（详情里往后翻了几笔）：放到中间。看得见就不动 */
export function centerBy(row: { top: number; bottom: number }, area: { top: number; bottom: number }): number {
  if (row.top >= area.top && row.bottom <= area.bottom) return 0
  return (row.top + row.bottom) / 2 - (area.top + area.bottom) / 2
}

/** 露出刚看过的那一条，并把键盘焦点放回去 */
export function returnTo(row: HTMLElement | null) {
  if (!row) return
  const area = visibleArea()
  // 电脑上表头吸在顶上
  const head = row.closest('table')?.tHead
  if (head && head.offsetHeight) area.top += head.offsetHeight
  const by = centerBy(row.getBoundingClientRect(), area)
  if (by) window.scrollBy({ top: by })
  const link = row.matches('a') ? row : row.querySelector<HTMLElement>('a.btn')
  link?.focus({ preventScroll: true })
}
