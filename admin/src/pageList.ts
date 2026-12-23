/** 电脑上的页码：固定 7 格，翻页时按钮不挪位；0 表示省略号 */
export function pageSlots(page: number, pages: number): number[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  if (page <= 4) return [1, 2, 3, 4, 5, 0, pages]
  if (page >= pages - 3) return [1, 0, pages - 4, pages - 3, pages - 2, pages - 1, pages]
  return [1, 0, page - 1, page, page + 1, 0, pages]
}

/** 手机上可选的页：不多就全列；很多时列附近几页、整十页和首尾，免得滚不到头 */
export function pageChoices(page: number, pages: number): number[] {
  const all = Array.from({ length: pages }, (_, i) => i + 1)
  if (pages <= 40) return all
  const step = pages > 400 ? 100 : 10
  return all.filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 5 || n % step === 0)
}
