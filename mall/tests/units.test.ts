import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { Check, checkMarketExpr } from '../src/admin/validate.js'
import { signToken, verifyToken } from '../src/tokens.js'
import { checkSignature, loginReplyText, parseMessage, textReply } from '../src/wechat.js'

const secret = 'x'.repeat(40)

describe('令牌', () => {
  it('签名校验、角色区分、过期', () => {
    const t = signToken(secret, { sub: 'oUser', role: 'user', exp: Date.now() + 1000 })
    expect(verifyToken(secret, t, 'user')?.sub).toBe('oUser')
    expect(verifyToken(secret, t, 'admin')).toBeNull()
    expect(verifyToken('y'.repeat(40), t, 'user')).toBeNull()
    expect(verifyToken(secret, t, 'user', Date.now() + 5000)).toBeNull()
    const [body] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ sub: 'other', role: 'user', exp: Date.now() + 1000 })).toString('base64url')
    expect(verifyToken(secret, t.replace(body, forged), 'user')).toBeNull()
    expect(verifyToken(secret, 'garbage', 'user')).toBeNull()
  })
})

describe('微信回调', () => {
  it('校验签名', () => {
    const q = { timestamp: '1700000000', nonce: 'abc' }
    const signature = createHash('sha1').update(['tok', q.timestamp, q.nonce].sort().join('')).digest('hex')
    expect(checkSignature('tok', { ...q, signature })).toBe(true)
    expect(checkSignature('tok', { ...q, signature: 'bad' })).toBe(false)
    expect(checkSignature('tok', {})).toBe(false)
  })

  it('扫码后的回复分首次关注、再次登录和二维码失效', () => {
    expect(loginReplyText(true, true)).toMatch(/欢迎来到玩集[^]*登录成功/)
    expect(loginReplyText(true, false)).toMatch(/^✅ 登录成功\n/)
    for (const first of [true, false]) {
      expect(loginReplyText(false, first)).toContain('已失效')
      expect(loginReplyText(false, first)).not.toContain('登录成功')
    }
  })

  it('解析关注与扫码事件的场景值', () => {
    const subscribe = `<xml><ToUserName><![CDATA[gh_1]]></ToUserName><FromUserName><![CDATA[oOpen1]]></FromUserName><CreateTime>1</CreateTime><MsgType><![CDATA[event]]></MsgType><Event><![CDATA[subscribe]]></Event><EventKey><![CDATA[qrscene_ABC123]]></EventKey></xml>`
    expect(parseMessage(subscribe)).toMatchObject({ openid: 'oOpen1', officialId: 'gh_1', event: 'subscribe', sceneStr: 'ABC123' })
    const scan = subscribe.replace('subscribe', 'SCAN').replace('qrscene_ABC123', 'XYZ789')
    expect(parseMessage(scan)).toMatchObject({ event: 'scan', sceneStr: 'XYZ789' })
    expect(parseMessage('<xml><MsgType>text</MsgType></xml>')).toBeNull()
    expect(parseMessage('not xml <<<')).toBeNull()
  })

  it('被动回复转义 CDATA 结束符', () => {
    expect(textReply('a', 'b', 'x]]>y')).toContain('x]]]]><![CDATA[>y')
  })
})

describe('优惠表达式', () => {
  it('各方式的合法与非法写法', () => {
    expect(checkMarketExpr('ZJ', '20')).toBe('20')
    expect(checkMarketExpr('MJ', '100, 10')).toBe('100,10')
    expect(checkMarketExpr('ZK', '0.8')).toBe('0.8')
    expect(checkMarketExpr('N', '9.9')).toBe('9.9')
    expect(() => checkMarketExpr('ZJ', '-1')).toThrow()
    expect(() => checkMarketExpr('MJ', '10,100')).toThrow(/减免小于门槛/)
    expect(() => checkMarketExpr('ZK', '1.2')).toThrow()
    expect(() => checkMarketExpr('XX', '1')).toThrow()
  })
})

describe('金额校验', () => {
  const money = (v: unknown) => new Check({ price: v }).money('price', '商品价格')

  it.each([19.99, 299.9, 10.03, 0.01, 199, 99_999_999])('接受 %s（数字与字符串）', (v) => {
    expect(money(v)).toBe(v)
    expect(money(String(v))).toBe(v)
  })

  it('0.01 到 1000.00 的每一分都接受', () => {
    const rejected: string[] = []
    for (let cents = 1; cents <= 100_000; cents++) {
      const s = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
      try {
        money(s)
        money(Number(s))
      } catch {
        rejected.push(s)
      }
    }
    expect(rejected).toEqual([])
  })

  it.each([1.234, 0.001, 19.999, 99_999_998.991])('拒绝超过两位小数的 %s', (v) => {
    expect(() => money(v)).toThrow('商品价格最多两位小数。')
    expect(() => money(String(v))).toThrow('商品价格最多两位小数。')
  })

  it.each([0, -1, 100_000_000, 'abc', '', undefined])('拒绝超出范围或非数字的 %s', (v) => {
    expect(() => money(v)).toThrow('商品价格应大于 0。')
    expect(() => money(String(v))).toThrow('商品价格应大于 0。')
  })
})
