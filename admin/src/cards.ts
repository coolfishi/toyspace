import type { ObjectDirective } from 'vue'

/** 把表头文字写到每个单元格的 data-label，手机上表格变卡片时当列名用（样式在 base.css 的 .cards） */
function label(table: HTMLTableElement) {
  const heads = Array.from(table.tHead?.rows[0]?.cells ?? []).map((th) =>
    // 只给读屏用的表头（操作列）不显示列名
    th.querySelector('.visually-hidden') ? '' : (th.textContent ?? '').trim(),
  )
  const numeric = Array.from(table.tHead?.rows[0]?.cells ?? []).map((th) => th.classList.contains('num'))
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      if (row.classList.contains('detail')) continue
      Array.from(row.cells).forEach((cell, i) => {
        cell.dataset.label = heads[i] ?? ''
        cell.toggleAttribute('data-start', !numeric[i])
        cell.toggleAttribute('data-empty', !cell.textContent?.trim())
      })
    }
  }
}

export const vCards: ObjectDirective<HTMLTableElement> = {
  mounted(el) {
    el.classList.add('cards')
    label(el)
  },
  updated: label,
}
