/** 后台搜索是整串比对的，输半截号码或商品名一定搜不到；列表空了要把这一点说清楚 */
const HOW = {
  orders: '要输完整的订单号、用户 ID、商品 ID 或队伍号，商品名和半截号码搜不到。',
  teams: '要输完整的订单号、队伍号或活动编号，活动名和半截号码搜不到。',
}

export function emptyDetail(kind: keyof typeof HOW, keyword: string, status: string): string {
  const where = status ? `“${status}”里` : ''
  if (!keyword) return `${where}现在是空的。`
  const said = keyword.length > 20 ? `${keyword.slice(0, 20)}…` : keyword
  // 订单号 12 位、队伍号 8 位：已经输完整了，就不再教怎么输
  const whole = /^(\d{12}|\d{8})$/.test(keyword)
  return `${where}没有找到“${said}”。${whole ? '' : HOW[kind]}`
}
