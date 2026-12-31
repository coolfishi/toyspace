import { createHash } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'
import { describe, expect, it } from 'vitest'
import type { AdminService } from '../src/admin/adminService.js'
import { buildApp, type AppDeps, type WechatLike } from '../src/app.js'
import type { MallConfig } from '../src/config.js'
import { createOrderService } from '../src/orders.js'
import { createMockProvider } from '../src/pay/mock.js'
import { signToken } from '../src/tokens.js'
import { fakeGbm, memoryStore } from './fakes.js'

const secret = 's'.repeat(40)

function config(overrides: Partial<MallConfig> = {}): MallConfig {
  return {
    port: 0,
    sessionSecret: secret,
    publicBaseUrl: 'https://shop.example.com',
    payNotifyUrl: '',
    gbmBaseUrl: 'http://gbm',
    internalBaseUrl: 'http://mall:3100',
    source: 's01',
    channel: 'c01',
    mallDb: { host: '', port: 0, user: '', password: 'x', database: 'm' },
    gbmDb: { host: '', port: 0, user: '', password: 'x', database: 'g' },
    redis: { host: '', port: 0 },
    admin: { username: 'admin', password: 'correct-horse-battery' },
    pay: { provider: 'mock', alipay: { appId: '', privateKey: '', alipayPublicKey: '', gateway: '', keyType: '' } },
    wechat: { appId: '', appSecret: '', token: '' },
    devLogin: false,
    payTimeoutMinutes: 30,
    demoTeamsMin: 0,
    ...overrides,
  }
}

function build(overrides: Partial<MallConfig> = {}, wechat: WechatLike | null = null, teams?: AppDeps['teams']) {
  const pay = createMockProvider('https://pay.example.com')
  const gbm = fakeGbm()
  const store = memoryStore([{ goodsId: 'TS-2001', goodsName: '星轨旅人·澪', originalPrice: 699 }], gbm.openedOrders)
  const orders = createOrderService({
    store,
    gbm: gbm.client,
    pay,
    publicBaseUrl: 'https://shop.example.com',
    internalBaseUrl: 'http://mall:3100',
    payTimeoutMinutes: 30,
  })
  const admin = { dcc: async () => [] } as unknown as AdminService
  return { app: buildApp({ config: config(overrides), orders, pay, admin, wechat, teams }), store }
}

const userToken = signToken(secret, { sub: 'oUserA', role: 'user', exp: Date.now() + 60_000 })

describe('商城接口', () => {
  it('正在拼团接口返回参团价 payPrice', async () => {
    const team = {
      teamId: '12345678', productId: 'JJ-02', activityId: 200205, targetCount: 3, lockCount: 1, completeCount: 1,
      validEndTime: 1, ownerLabel: 'sa****27', payPrice: 169,
    }
    const { app } = build({}, null, { listOpen: async () => [team] })
    const res = await app.inject({ method: 'GET', url: '/api/v1/mall/active_teams' })
    expect(res.json()).toMatchObject({ code: '0000', data: [team] })
  })

  it('没有令牌返回 401', async () => {
    const { app } = build()
    const res = await app.inject({ method: 'POST', url: '/api/v1/alipay/query_user_order_list', payload: {} })
    expect(res.statusCode).toBe(401)
  })

  it('用户身份来自令牌，忽略请求体里的 userId', async () => {
    const { app, store } = build()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/alipay/create_pay_order',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { userId: 'someone-else', productId: 'TS-2001', marketType: 0 },
    })
    expect(res.json()).toMatchObject({ code: '0000', data: { orderId: store.all[0].orderId } })
    expect(res.json().data.form).toContain('<form')
    expect(store.all[0].userId).toBe('oUserA')
  })

  it('参数校验', async () => {
    const { app } = build()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/alipay/create_pay_order',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { productId: "'; drop table", marketType: 0 },
    })
    expect(res.statusCode).toBe(400)
  })

  it('支付未配置时拒绝下单', async () => {
    const { app } = build({ pay: { provider: 'alipay', alipay: { appId: '', privateKey: '', alipayPublicKey: '', gateway: '', keyType: '' } } })
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/alipay/create_pay_order',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { productId: 'TS-2001', marketType: 0 },
    })
    expect(res.json()).toMatchObject({ code: 'PAY_UNCONFIGURED' })
  })

  it('微信未配置时给出明确提示，测试登录默认关闭', async () => {
    const { app } = build()
    const res = await app.inject({ method: 'GET', url: '/api/v1/login/weixin_qrcode_ticket_scene?sceneStr=ABCDEF0123456789ABCD' })
    expect(res.json()).toMatchObject({ code: 'WECHAT_UNCONFIGURED' })
    const dev = await app.inject({ method: 'GET', url: '/api/v1/login/dev_login?openid=abcd' })
    expect(dev.statusCode).toBe(404)
  })

  it('支付宝通知验签失败返回 fail', async () => {
    const { app } = build()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/alipay/alipay_notify_url',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'out_trade_no=123456789012&trade_status=TRADE_SUCCESS&sign=fake',
    })
    expect(res.body).toBe('fail')
  })
})

describe('扫码后公众号的回复', () => {
  async function scan(event: string, bound: boolean, uploaded = true, scene = 'ABC') {
    const { app } = build(
      { wechat: { appId: 'a', appSecret: 'b', token: 'tk' } },
      { createTicket: async () => 't', bindScene: async () => bound, checkScene: async () => null, loginImage: (names) => (uploaded ? `media-${names.join('>')}` : null) },
    )
    const signature = createHash('sha1').update(['tk', '1', '2'].sort().join('')).digest('hex')
    const key = event === 'subscribe' ? `qrscene_${scene}` : scene
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/weixin/portal/receive?signature=${signature}&timestamp=1&nonce=2`,
      headers: { 'content-type': 'text/xml' },
      payload: `<xml><ToUserName>gh_1</ToUserName><FromUserName>oUser</FromUserName><MsgType>event</MsgType><Event>${event}</Event><EventKey>${key}</EventKey></xml>`,
    })
    return new XMLParser().parse(res.body).xml
  }

  it.each([
    ['subscribe', 'welcome', '欢迎来到玩集'],
    ['SCAN', 'back', '欢迎回来'],
  ])('%s 登录成功回图片，图片没传好时回文字', async (event, name, words) => {
    expect(await scan(event, true)).toMatchObject({ ToUserName: 'oUser', FromUserName: 'gh_1', MsgType: 'image', Image: { MediaId: `media-${name}` } })
    const text = await scan(event, true, false)
    expect(text.MsgType).toBe('text')
    expect(text.Content).toContain(words)
  })

  it('从商品页来的先用这件商品的图，受邀参团的先用参团图', async () => {
    const id = 'A1'.repeat(12)
    expect((await scan('SCAN', true, true, `${id}GJJ01`)).Image.MediaId).toBe('media-JJ01>back')
    expect((await scan('subscribe', true, true, `${id}TNR02`)).Image.MediaId).toBe('media-NR02-join>NR02>welcome')
    expect((await scan('SCAN', true, true, id)).Image.MediaId).toBe('media-back')
  })

  it('二维码失效回文字，不发成功图片', async () => {
    const xml = await scan('SCAN', false)
    expect(xml.MsgType).toBe('text')
    expect(xml.Content).toContain('已失效')
  })
})

describe('管理接口', () => {
  it('需要管理员令牌，用户令牌无效', async () => {
    const { app } = build()
    expect((await app.inject({ method: 'GET', url: '/api/admin/dcc' })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: '/api/admin/dcc', headers: { authorization: `Bearer ${userToken}` } })).statusCode).toBe(401)
  })

  it('登录成功拿到令牌；连续失败后锁定', async () => {
    const { app } = build()
    const good = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: 'admin', password: 'correct-horse-battery' } })
    const token = good.json().data.token
    expect((await app.inject({ method: 'GET', url: '/api/admin/dcc', headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200)

    for (let i = 0; i < 5; i++) {
      const bad = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: 'admin', password: 'wrong' } })
      expect(bad.statusCode).toBe(401)
    }
    const locked = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: 'admin', password: 'correct-horse-battery' } })
    expect(locked.statusCode).toBe(429)
  })
})
