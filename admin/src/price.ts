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
