const MIN = 0.01

/**
 * 按优惠规则估算拼团价，只用于表单里的预览；成交价以拼团服务试算为准。
 * 规则与后端 ZJ / MJ / ZK / N 四个 CalculateService 保持一致。填写不完整时返回 null。
 */
export function groupPrice(original: number, plan: string | null, expr: string | null): number | null {
  if (!(original > 0) || !plan || !expr?.trim()) return null
  const parts = expr.split(',').map((v) => (v.trim() === '' ? NaN : Number(v)))
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null
  const [a, b] = parts
  // 避免 0.1 + 0.2 这类误差影响取整
  const clean = (n: number) => Number(n.toFixed(8))
  let price: number
  if (plan === 'ZJ' && parts.length === 1) price = original - a
  else if (plan === 'MJ' && parts.length === 2) price = original < a ? original : original - b
  else if (plan === 'ZK' && parts.length === 1) price = Math.floor(clean(original * a))
  else if (plan === 'N' && parts.length === 1) return a
  else return null
  return Math.max(MIN, Number(clean(price).toFixed(2)))
}

export interface Selling {
  /** 单买价 */
  single: number
  /** 拼团价；没绑活动或算不出来是 null */
  group: number | null
}

/** 差出一倍以上，多半是多打或少打了一位 */
const farOff = (was: number, now: number) => now > was * 2 || now < was / 2

/** 填的价格看着不对：拼团价减到底了，或者和原来差太多。没问题返回空 */
export function priceDoubt(now: Selling, was: Selling | null): string {
  if (!(now.single > 0)) return ''
  if (now.group !== null && now.group <= MIN && now.single > MIN) return `减完优惠，拼团价只剩 ¥${MIN}`
  if (was && farOff(was.single, now.single)) return '原价和现在差了一倍以上'
  if (was && was.group !== null && now.group !== null && farOff(was.group, now.group)) return '拼团价和现在差了一倍以上'
  return ''
}

type Rule = { market_plan: string | null; market_expr: string | null }
export interface PriceRow {
  id: string
  name: string
  single: number
  was: number | null
  /** 规则没填好时是 null */
  now: number | null
}
/** 同一批商品，换规则前后各卖多少 */
export function priceRows(skus: { goods_id: string; goods_name: string; original_price: number | string }[], was: Rule | null, now: Rule | null): PriceRow[] {
  return skus.map((s) => {
    const single = Number(s.original_price)
    const at = (r: Rule | null) => (r ? groupPrice(single, r.market_plan, r.market_expr) : null)
    return { id: s.goods_id, name: s.goods_name, single, was: at(was), now: at(now) }
  })
}
/** 这一件换过来以后价格看着不对的原因；没变或没问题返回空 */
export const rowDoubt = (r: PriceRow) => (r.now === null || r.now === r.was ? '' : priceDoubt({ single: r.single, group: r.now }, { single: r.single, group: r.was }))

/** 名字太长时只留开头，说得清是哪件就行 */
const brief = (name: string) => ([...name].length > 18 ? `${[...name].slice(0, 16).join('')}…` : name)

/** 只有一件不对就指出是哪件，好几件就说有几件 */
export function rowsDoubt(rows: PriceRow[]): string {
  const bad = rows.map((r) => ({ name: r.name, why: rowDoubt(r) })).filter((r) => r.why)
  if (!bad.length) return ''
  if (bad.length === 1) return `“${brief(bad[0].name)}”${bad[0].why}`
  return bad.every((r) => r.why === bad[0].why) ? `有 ${bad.length} 件商品${bad[0].why}` : `有 ${bad.length} 件商品的拼团价看着不对`
}

/** 先看不对的，再看会变的，没变的放最后 */
export function byConcern(rows: PriceRow[]): (PriceRow & { doubt: string })[] {
  const rank = (r: PriceRow & { doubt: string }) => (r.doubt ? 0 : r.now !== null && r.now !== r.was ? 1 : 2)
  return rows.map((r) => ({ ...r, doubt: rowDoubt(r) })).sort((a, b) => rank(a) - rank(b))
}
