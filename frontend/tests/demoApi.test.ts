import { describe, expect, it } from 'vitest'
import { filterProducts, nearProducts, products } from '@/data/products'
import { createDemoApi, DEMO_STORAGE_KEY } from '@/services/demo/demoApi'
import { characterName } from '@/utils/format'

const user = { userId: 'demo_player', displayName: '体验玩家' }

function setup(start = Date.UTC(2026, 0, 1)) {
  let t = start
  const api = createDemoApi({ storage: window.localStorage, now: () => t, latencyMs: 0 })
  return { api, advance: (ms: number) => (t += ms), reopen: () => createDemoApi({ storage: window.localStorage, now: () => t, latencyMs: 0 }) }
}

describe('商品筛选', () => {
  it('按分类与关键词过滤，无结果时返回空', () => {
    expect(filterProducts(products, '', 'jjk').map((p) => p.id)).toEqual(['JJ-01', 'JJ-02', 'JJ-03'])
    expect(filterProducts(products, 'pop up parade', 'all')).toHaveLength(5)
    expect(filterProducts(products, '五条悟', 'all').map((p) => p.id)).toEqual(['JJ-01'])
    expect(filterProducts(products, ' 五条悟　POP ', 'all').map((p) => p.id)).toEqual(['JJ-01'])
    expect(filterProducts(products, '五条悟 火影', 'all')).toEqual([])
    expect(filterProducts(products, '不存在的东西', 'all')).toEqual([])
    expect(filterProducts(products, '粘土人', 'jjk')).toEqual([])
  })

  it('拼音、英文、日文名也搜得到', () => {
    const ids = (q: string) => filterProducts(products, q, 'all').map((p) => p.id)
    expect(ids('wutiao')).toEqual(['JJ-01'])
    expect(ids('Satoru Gojo')).toEqual(['JJ-01'])
    expect(ids('kakaxi')).toEqual(['NR-03'])
    expect(ids('伏黒恵')).toEqual(['JJ-03'])
    expect(ids('naruto')).toEqual(['NR-01', 'NR-02', 'NR-03'])
    // 字母只按开头对，不会因为夹在中间就算
    expect(ids('tiaowu')).toEqual([])
  })

  it('顺口带上的词、标点、编号和厂商简称都认得', () => {
    const ids = (q: string) => filterProducts(products, q, 'all').map((p) => p.id)
    for (const [q, id] of [['鸣人手办', 'NR-01'], ['卡卡西老师', 'NR-03'], ['悠仁！', 'JJ-02'], ['nr-01', 'NR-01'], ['jj01', 'JJ-01'], ['GSC 五条', 'JJ-01']]) expect(ids(q), q).toEqual([id])
    expect(ids('《火影忍者》')).toEqual(['NR-01', 'NR-02', 'NR-03'])
    expect(ids('popup')).toHaveLength(5)
    // 只说“手办”就是都想看看；只有标点就是没说
    expect(ids('手办')).toHaveLength(6)
    expect(ids('！！')).toEqual([])
  })

  it('没对上时找相近的，毫不相干的不硬凑', () => {
    const near = (q: string) => nearProducts(products, q).map((p) => p.id)
    expect(near('五条吾')).toEqual(['JJ-01'])
    expect(near('五条老师')).toEqual(['JJ-01'])
    expect(near('wutaiowu')).toEqual(['JJ-01'])
    expect(near('sasukee')).toEqual(['NR-02'])
    expect(near('粘土人 鸣人')).toEqual(['NR-01', 'NR-03'])
    for (const q of ['路飞', '银魂', '狼人', 'luffy', '初音未来', '']) expect(near(q), q).toEqual([])
  })
})

describe('角色名', () => {
  it('去掉系列前缀', () => {
    expect(products.map(characterName)).toEqual(['漩涡鸣人', '宇智波佐助', '旗木卡卡西', '五条悟', '虎杖悠仁', '伏黑惠'])
  })
})

describe('演示模式完整流程', () => {
  it('开团 → 模拟支付 → 订单 → 退单 → 退款完成，刷新后保持', async () => {
    const { api, advance, reopen } = setup()
    const market = await api.getMarket('NR-01', user)
    const res = await api.checkout(user, { productId: 'NR-01', type: 'open', activityId: market.activityId })
    if (res.kind !== 'demo') throw new Error('expected demo')
    expect(res.order).toMatchObject({ status: 'PAY_WAIT', payAmount: 169 })

    const paid = await api.settleDemoPayment(user, res.order.orderId, 'confirm')
    expect(paid.status).toBe('PAY_SUCCESS')
    expect(paid.teamProgress).toEqual({ target: 3, complete: 1 })

    // 模拟刷新：新实例读取同一份本地存储
    const again = reopen()
    const page = await again.listOrders(user, null, 10)
    expect(page.orders).toHaveLength(1)
    expect((await again.getMarket('NR-01', user)).teams[0].isMine).toBe(true)

    await expect(again.refund(user, paid.orderId)).resolves.toBe('WAIT_REFUND')
    expect((await again.listOrders(user, null, 10)).orders[0].status).toBe('WAIT_REFUND')
    advance(9_000)
    expect((await again.listOrders(user, null, 10)).orders[0]).toMatchObject({ status: 'CLOSE', closeReason: '已退款' })
    // 自己的队伍释放后移除
    expect((await again.getMarket('NR-01', user)).teams.some((t) => t.isMine)).toBe(false)
  })

  it('稍后再付：从订单继续付款，拼团到期后不能再付', async () => {
    const { api, advance } = setup()
    const market = await api.getMarket('NR-01', user)
    const res = await api.checkout(user, { productId: 'NR-01', type: 'open', activityId: market.activityId })
    if (res.kind !== 'demo') throw new Error('expected demo')
    const again = await api.repay(user, res.order.orderId)
    expect(again).toMatchObject({ kind: 'demo', order: { orderId: res.order.orderId, status: 'PAY_WAIT' } })
    await expect(api.repay({ userId: 'someone', displayName: 'x' }, res.order.orderId)).rejects.toMatchObject({ kind: 'business' })

    advance(3 * 24 * 3600_000)
    await expect(api.repay(user, res.order.orderId)).rejects.toMatchObject({ code: 'TEAM_ENDED' })
  })

  it('拼团到期没凑齐：已付款订单自动退款', async () => {
    const { api, advance } = setup()
    const market = await api.getMarket('NR-01', user)
    const res = await api.checkout(user, { productId: 'NR-01', type: 'open', activityId: market.activityId })
    if (res.kind !== 'demo') throw new Error('expected demo')
    await api.settleDemoPayment(user, res.order.orderId, 'confirm')
    advance(25 * 3600_000)
    expect((await api.listOrders(user, null, 10)).orders[0]).toMatchObject({ status: 'WAIT_REFUND' })
    advance(9_000)
    expect((await api.listOrders(user, null, 10)).orders[0]).toMatchObject({ status: 'CLOSE', closeReason: '拼团到期未成团，已自动退款' })
  })

  it('参团补齐最后一人即拼团成功', async () => {
    const { api } = setup()
    const market = await api.getMarket('JJ-01', user)
    const team = market.teams.find((t) => t.lockCount === t.targetCount - 1 && t.validEndTime > Date.UTC(2026, 0, 1))!
    const res = await api.checkout(user, { productId: 'JJ-01', type: 'join', teamId: team.teamId, activityId: market.activityId })
    if (res.kind !== 'demo') throw new Error('expected demo')
    const paid = await api.settleDemoPayment(user, res.order.orderId, 'confirm')
    expect(paid.status).toBe('DEAL_DONE')
  })

  it('取消支付会关闭订单并释放名额', async () => {
    const { api } = setup()
    const before = await api.getMarket('NR-02', user)
    const team = before.teams.find((t) => t.lockCount < t.targetCount)!
    const res = await api.checkout(user, { productId: 'NR-02', type: 'join', teamId: team.teamId, activityId: before.activityId })
    if (res.kind !== 'demo') throw new Error('expected demo')
    const closed = await api.settleDemoPayment(user, res.order.orderId, 'cancel')
    expect(closed).toMatchObject({ status: 'CLOSE', closeReason: '已取消支付' })
    const after = await api.getMarket('NR-02', user)
    expect(after.teams.find((t) => t.teamId === team.teamId)?.lockCount).toBe(team.lockCount)
  })

  it('过期、满员、重复参团都会被拒绝', async () => {
    const { api } = setup()
    const expired = (await api.getMarket('JJ-02', user)).teams.find((t) => t.teamId.endsWith('EXP'))!
    await expect(api.checkout(user, { productId: 'JJ-02', type: 'join', teamId: expired.teamId })).rejects.toMatchObject({ code: 'E0102' })

    const full = (await api.getMarket('NR-01', user)).teams.find((t) => t.teamId.endsWith('FULL'))!
    expect(full.lockCount).toBe(full.targetCount)
    await expect(api.checkout(user, { productId: 'NR-01', type: 'join', teamId: full.teamId })).rejects.toMatchObject({ code: 'E0006' })

    const open = (await api.getMarket('JJ-03', user)).teams.find((t) => t.targetCount - t.lockCount >= 2)!
    await api.checkout(user, { productId: 'JJ-03', type: 'join', teamId: open.teamId })
    await expect(api.checkout(user, { productId: 'JJ-03', type: 'join', teamId: open.teamId })).rejects.toMatchObject({ code: 'E0103' })
  })

  it('同一商品提交中重复点击会被拦截', async () => {
    const api = createDemoApi({ storage: window.localStorage, latencyMs: 20 })
    const first = api.checkout(user, { productId: 'NR-03', type: 'single' })
    await expect(api.checkout(user, { productId: 'NR-03', type: 'single' })).rejects.toMatchObject({ code: 'DUPLICATE' })
    await expect(first).resolves.toMatchObject({ kind: 'demo' })
  })

  it('订单分页', async () => {
    const { api } = setup()
    for (let i = 0; i < 7; i++) await api.checkout(user, { productId: 'NR-03', type: 'single' })
    const p1 = await api.listOrders(user, null, 5)
    expect(p1.orders).toHaveLength(5)
    expect(p1.hasMore).toBe(true)
    const p2 = await api.listOrders(user, p1.lastId, 5)
    expect(p2.orders).toHaveLength(2)
    expect(p2.hasMore).toBe(false)
    expect(new Set([...p1.orders, ...p2.orders].map((o) => o.orderId)).size).toBe(7)
  })

  it('待支付订单可直接取消，已关闭订单不能退单', async () => {
    const { api } = setup()
    const res = await api.checkout(user, { productId: 'NR-03', type: 'single' })
    if (res.kind !== 'demo') throw new Error('expected demo')
    await expect(api.refund(user, res.order.orderId)).resolves.toBe('CLOSE')
    await expect(api.refund(user, res.order.orderId)).rejects.toMatchObject({ code: 'REFUND_DENIED' })
  })

  it('损坏的本地数据会重新初始化', async () => {
    window.localStorage.setItem(DEMO_STORAGE_KEY, '{broken')
    const { api } = setup()
    await expect(api.listActiveTeams(4)).resolves.toHaveLength(4)
  })
})
