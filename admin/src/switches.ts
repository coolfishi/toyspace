export interface SwitchItem {
  key: string
  label: string
  kind: 'switch' | 'range' | 'text' | string
  on?: string
  off?: string
  value: string | null
}

/** 黑名单按“来源加渠道”记，例如 s02c02；中文逗号、顿号、空格和换行都当分隔 */
export const parseChannels = (text: string | null | undefined) => [
  ...new Set((text ?? '').split(/[\s,，、;；]+/).filter(Boolean)),
]

/** 切量 0% 时仍有约 1% 的用户在范围里（拼团服务按“小于等于”判断），不说成一个都没有 */
const cutText = (value: string) => (Number(value) <= 0 ? '几乎所有用户都看不到价格，买不了' : `只有约 ${Number(value)}% 的用户看得到价格、买得了`)

const ownBlocked = (value: string | null, own: string[]) => parseChannels(value).filter((c) => own.includes(c))

/** 正在影响买家的设置；own 是商城自己的“来源加渠道”。没有影响返回空 */
export function buyerImpact(item: SwitchItem, value: string | null, own: string[] = []): string {
  if (item.key === 'downgradeSwitch' && value === item.on) return '所有用户都看不到价格，单独购买也不行'
  if (item.key === 'cutRange' && value && Number(value) < 100) return cutText(value)
  if (item.key === 'scBlacklist' && ownBlocked(value, own).length) return `商城自己的渠道 ${ownBlocked(value, own).join('、')} 在名单里，买家付款后会被自动退款`
  return ''
}

/** 开关正让一部分或全部买家买不了。商城自己的渠道被拦要另查商品才知道，这里不算 */
export const holdsBuyers = (list: SwitchItem[]) => list.some((i) => !!buyerImpact(i, i.value))

/** 不影响买家，但少了保护，值得留意 */
export function guardOff(item: SwitchItem): string {
  if (item.key === 'rateLimiterSwitch' && item.value === item.off) return '拼团查询没有限速'
  if (item.key === 'cacheSwitch' && item.value === item.off) return '每次查询都直接读数据库'
  return ''
}

/** 改好以后的提示：说清改成了什么，不只说“已更新” */
export function doneText(item: SwitchItem, value: string): string {
  if (item.kind === 'switch') return `${item.label}已${value === item.on ? '开启' : '关闭'}`
  if (item.kind === 'range') return `${item.label}已改为 ${value}%`
  const n = parseChannels(value).length
  return n ? `${item.label}已保存，现在有 ${n} 个渠道` : `${item.label}已清空`
}

/** 保存过却还没变成新值的那几项 */
export function notApplied(list: Pick<SwitchItem, 'key' | 'value'>[], wanted: Record<string, string>): string[] {
  return list.filter((i) => i.key in wanted && (i.value ?? '') !== wanted[i.key]).map((i) => i.key)
}

/** 核对几次还是旧值：说清现在实际是什么 */
export function notAppliedText(item: SwitchItem): string {
  const now = item.kind === 'switch' ? (item.value === item.on ? '开启' : '关闭') : item.kind === 'range' ? (item.value ? `${item.value}%` : '未设置') : item.value || '空'
  return `${item.label}没有生效，现在仍是${/^[\dA-Za-z]/.test(now) ? ' ' : ''}${now}。请再改一次，还不行就检查拼团服务`
}

export interface Ask {
  title: string
  action: string
  body: string
}

/** 会影响买家或去掉保护的改动，保存前要确认；不用确认返回 null */
export function confirmFor(item: SwitchItem, value: string, own: string[] = []): Ask | null {
  if (item.key === 'downgradeSwitch' && value === item.on)
    return { title: '开启降级？', action: '开启降级', body: '开启后，所有用户都看不到价格，拼团和单独购买都不行，直到手动关闭。人数已满的团照常成团；还没满的加不进新人，到期会退款。' }
  if (item.key === 'cutRange' && Number(value) < 100)
    return {
      title: `切量比例改为 ${value}%？`,
      action: `改为 ${value}%`,
      body: `现在是 ${item.value ? `${item.value}%` : '未设置'}。改为 ${value}% 后，${cutText(value)}。人数已满的团不受影响。`,
    }
  if (item.key === 'scBlacklist') {
    const mine = ownBlocked(value, own)
    if (mine.length)
      return { title: '拦住商城自己的渠道？', action: '仍要拦住', body: `${mine.join('、')} 是这个商城正在用的渠道。拦住后，买家还能付款，但付完会被自动退款，成不了团。` }
  }
  if (item.key === 'rateLimiterSwitch' && value === item.off) return { title: '关闭限流？', action: '关闭限流', body: '关闭后，拼团查询接口不再按用户限速。' }
  if (item.key === 'cacheSwitch' && value === item.off) return { title: '关闭缓存？', action: '关闭缓存', body: '关闭后，每次查询都直接读数据库，买家多的时候会变慢。拼团照常进行。' }
  return null
}

/** 改名单时别人也改了：在最新的名单上，加上我加的、去掉我去掉的，谁的都不丢 */
export function mergeChannels(before: string, mine: string, latest: string): string {
  const [was, want, now] = [before, mine, latest].map(parseChannels)
  return [...new Set([...now.filter((c) => !was.includes(c) || want.includes(c)), ...want.filter((c) => !was.includes(c))])].join(',')
}
