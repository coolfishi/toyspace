import type { Order, PurchaseRequest } from '@/types'

/**
 * 下单没等到回信，之后在订单里查到的这笔是不是刚才那笔：还没付款，而且买法一样。
 * 锁名额的那一下（CREATE）还没下完，等它变成待付款再说。
 */
export function isLostOrder(o: Order | null, req: PurchaseRequest): o is Order {
  if (o?.status !== 'PAY_WAIT') return false
  if (req.type === 'single') return !o.team
  return !!o.team && (req.type === 'open' || o.team.teamId === req.teamId)
}
