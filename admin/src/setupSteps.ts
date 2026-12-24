/** 新店从零到能卖：活动要绑优惠，商品要绑活动，只能按这个顺序来 */
export interface SetupStep {
  key: 'discount' | 'activity' | 'product'
  title: string
  detail: string
  done: boolean
  to: string
  action: string
}

/** 缺商品或一个活动都没有时返回三步；已经走完过的店不再出现，返回 null */
export function setupSteps(count: { skus: number; activities: number; discounts: number }): SetupStep[] | null {
  if (count.skus && count.activities) return null
  return [
    { key: 'discount', title: '建一条优惠规则', detail: '定好拼团便宜多少，比如直减 20 元。', done: count.discounts > 0, to: '/activities', action: '去建优惠' },
    { key: 'activity', title: '开一个拼团活动', detail: '选上优惠，定几个人成团、多久到期。', done: count.activities > 0, to: '/activities', action: '去建活动' },
    {
      key: 'product',
      title: count.skus ? '给商品绑上活动' : '放上商品，绑好活动',
      detail: count.skus ? `已有 ${count.skus} 件商品，绑上活动才有价格、才能买。` : '填好原价，选上刚建的活动，买家就能买了。',
      done: false,
      to: '/products',
      action: count.skus ? '去绑活动' : '去加商品',
    },
  ]
}
