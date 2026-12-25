const KEY = 'toyspace.admin.skuTrouble'

/** 商品页上次有没有“几件买家买不了”那一条：有就用同样的字先占位，列表出来后不往下掉 */
export function lastTrouble(): string {
  try {
    return (localStorage.getItem(KEY) ?? '').slice(0, 60)
  } catch {
    return ''
  }
}

export function saveTrouble(text: string) {
  try {
    if (text) localStorage.setItem(KEY, text)
    else localStorage.removeItem(KEY)
  } catch {
    // 存不了就不先占位
  }
}
