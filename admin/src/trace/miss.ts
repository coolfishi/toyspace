import type { TraceOrder } from './timeline'

export interface Miss {
  detail: string
  /** 队伍号格式是对的，可以去拼团队伍里再看一眼 */
  team?: string
  /** 不是订单号，但可能是用户 ID、商品 ID：带去商城订单里搜 */
  keyword?: string
}

/** 没查到时说清楚差在哪：订单号 12 位、队伍号 8 位 */
export function missNote(id: string): Miss {
  if (/^\d{12}$/.test(id)) return { detail: `没有订单号是 ${id} 的订单，可能抄错了一位。` }
  if (/^\d{8}$/.test(id)) return { detail: `队伍 ${id} 在商城里没有订单。`, team: id }
  // 示例队伍的单号是 D 加 11 位数字，只有拼团那边有
  if (/^D\d{11}$/i.test(id)) return { detail: 'D 开头的是示例队伍的单号，商城里没有对应的订单。' }
  if (/^\d{28}$/.test(id)) return { detail: '这像是支付宝的交易号。这里要用商城的订单号，12 位数字，买家在“我的订单”里能看到。' }
  if (/^\d+$/.test(id)) return { detail: `输了 ${id.length} 位。订单号是 12 位数字，队伍号是 8 位。` }
  const detail = '这里只能查号码：订单号是 12 位数字，队伍号是 8 位。'
  return /^[\w-]+$/.test(id) ? { detail: `${detail}用户 ID、商品 ID 可以去商城订单里搜。`, keyword: id } : { detail }
}

/** 只差一位：多一位、少一位、错一位，或相邻两位写反 */
export function offByOne(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const rest = (s: string, from: number) => s.slice(from)
  if (a.length > b.length) return rest(a, i + 1) === rest(b, i)
  if (a.length < b.length) return rest(a, i) === rest(b, i + 1)
  if (rest(a, i + 1) === rest(b, i + 1)) return true
  return a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2)
}

/** 只有后几位，或者抄错一位：从最近的订单里挑出对得上的。少于 4 位对上的太多，不找 */
export const canGuess = (id: string) => /^\d{4,13}$/.test(id)
export function nearOrders(id: string, orders: TraceOrder[]): TraceOrder[] {
  if (!canGuess(id)) return []
  return orders.filter((o) => o.order_id.includes(id) || offByOne(id, o.order_id) || (!!o.team_id && offByOne(id, o.team_id))).slice(0, 5)
}
