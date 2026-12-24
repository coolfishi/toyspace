import { activityView, sellRank, type ActivityLike } from './activityStatus'
import { groupPrice, priceDoubt } from './price'

export interface BindSku {
  goods_id: string
  goods_name: string
  original_price: number | string
  activity_id: number | null
}
export interface BindActivity extends ActivityLike {
  activity_id: number
  activity_name: string
  market_plan: string | null
  market_expr: string | null
}
export interface BindRow {
  sku: BindSku
  /** 现在的样子：买不了、只能单独买，或者正在别的活动里卖 */
  state: string
  /** 现在正在别的活动里拼：换过来会影响那边 */
  from: string
  /** 换过来以后的拼团价 */
  price: number | null
  /** 价格看着不对 */
  doubt: string
}

/** “全选”只勾放心的：还拼不了、换过来价格也正常的；价格可疑的另数出来，要人自己勾 */
export function bulkPick(rows: BindRow[]) {
  const idle = rows.filter((r) => !r.from)
  return { sure: idle.filter((r) => !r.doubt).map((r) => r.sku.goods_id), held: idle.filter((r) => r.doubt).length }
}

/** 能给这个活动选的商品：还拼不了的排前面，已经绑着的不列 */
export function bindRows(skus: BindSku[], activities: BindActivity[], target: BindActivity, now: number): BindRow[] {
  return skus
    .filter((s) => s.activity_id !== target.activity_id)
    .map((sku) => {
      const a = activities.find((x) => x.activity_id === sku.activity_id)
      const rank = sellRank(a, now)
      const single = Number(sku.original_price)
      const price = groupPrice(single, target.market_plan, target.market_expr)
      const was = a && activityView(a, now).live ? groupPrice(single, a.market_plan, a.market_expr) : null
      const state = rank === 0 ? '现在买不了' : rank === 1 ? '现在只能单独买' : `现在用着“${a!.activity_name}”`
      return { sku, state, from: rank === 2 ? a!.activity_name : '', price, doubt: price === was ? '' : priceDoubt({ single, group: price }, { single, group: was }) }
    })
    .sort((x, y) => Number(!!x.from) - Number(!!y.from))
}
