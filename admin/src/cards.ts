import type { ObjectDirective } from 'vue'

/** 粗估一行文字的宽度（px）：中文约 14，其余约 8 */
function textWidth(s: string) {
  return Array.from(s).reduce((w, c) => w + (c > '\u2e80' ? 14 : 8), 0)
}

/** 手机卡片里半行的宽度，放不下就独占一行；嵌在卡片里的明细表更窄 */
const HALF = 153
const HALF_INNER = 115

/** 把表头文字写到每个单元格的 data-label，手机上表格变卡片时当列名用（样式在 base.css 的 .cards） */
function label(table: HTMLTableElement) {
  const heads = Array.from(table.tHead?.rows[0]?.cells ?? []).map((th) =>
    // 只给读屏用的表头（操作列）不显示列名
    th.querySelector('.visually-hidden') ? '' : (th.textContent ?? '').trim(),
  )
  const numeric = Array.from(table.tHead?.rows[0]?.cells ?? []).map((th) => th.classList.contains('num'))
  const state = Array.from(table.tHead?.rows[0]?.cells ?? []).findIndex((th) => th.classList.contains('state'))
  const half = table.classList.contains('inner') ? HALF_INNER : HALF
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      if (row.classList.contains('detail')) continue
      Array.from(row.cells).forEach((cell, i) => {
        cell.dataset.label = heads[i] ?? ''
        cell.toggleAttribute('data-start', !numeric[i])
        cell.toggleAttribute('data-wide', textWidth(`${heads[i] ?? ''} ${(cell.textContent ?? '').trim()}`) > half)
        // 状态列在卡片里放到标题行右侧
        cell.toggleAttribute('data-state', i === state)
        cell.toggleAttribute('data-empty', !cell.textContent?.trim())
      })
    }
  }
}

/** 表格没超出容器就标上 fits：容器不必横向滚动，表头才能吸顶；超出了标 wide，可以横向滑动（样式在 base.css） */
const observers = new WeakMap<HTMLTableElement, ResizeObserver>()
function watchFit(table: HTMLTableElement) {
  const wrap = table.parentElement
  if (!wrap?.classList.contains('table-wrap') || typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(() => {
    const fits = table.offsetWidth <= wrap.clientWidth
    wrap.classList.toggle('fits', fits)
    wrap.classList.toggle('wide', !fits)
  })
  observer.observe(table)
  observer.observe(wrap)
  observers.set(table, observer)
}

export const vCards: ObjectDirective<HTMLTableElement, boolean | undefined> = {
  mounted(el, { value }) {
    // v-cards="false"：这张表在窄处也保持表格
    if (value === false) return
    el.classList.add('cards')
    label(el)
    watchFit(el)
  },
  updated(el, { value }) {
    if (value !== false) label(el)
  },
  unmounted(el) {
    observers.get(el)?.disconnect()
  },
}

/** 只看放不放得下，不改成卡片：平板的紧凑表格用 */
export const vFit: ObjectDirective<HTMLTableElement> = {
  mounted: watchFit,
  unmounted(el) {
    observers.get(el)?.disconnect()
  },
}
