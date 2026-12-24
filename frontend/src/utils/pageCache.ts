/**
 * 刚看过的页面内容，只放在内存里：返回时先显示上次的，同时在后台换成最新的。
 * 下单、付款、退单、登录和退出时全部作废，刷新页面也就没了。
 */
const MAX_AGE = 5 * 60_000

const entries = new Map<string, { data: unknown; at: number }>()

export function recall<T>(key: string, maxAge = MAX_AGE): T | undefined {
  const hit = entries.get(key)
  if (!hit) return undefined
  if (Date.now() - hit.at > maxAge) {
    entries.delete(key)
    return undefined
  }
  return hit.data as T
}

export function remember(key: string, data: unknown) {
  entries.set(key, { data, at: Date.now() })
}

export interface SeenPrice {
  original: number
  group: number
}
/** 看过的商品价格留久一点：货架上接着写给买家看，点进去照样查最新的。活动关了就传 null 去掉 */
const PRICE_AGE = 30 * 60_000
export function rememberPrice(id: string, price: SeenPrice | null) {
  remember(`price:${id}`, price)
  remember(`shut:${id}`, !price)
}
export const recallPrice = (id: string) => recall<SeenPrice | null>(`price:${id}`, PRICE_AGE) ?? null

/** 刚看过、确定现在不能拼团的：随时可能重新开，只记几分钟 */
export const recallShut = (id: string) => recall<boolean>(`shut:${id}`) ?? false

export function forgetAll() {
  entries.clear()
}
