import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { XMLParser } from 'fast-xml-parser'
import type { Pool } from 'mysql2/promise'
import type { Row } from './db.js'

/** 微信公众号带参二维码登录（与原 s-pay-mall 流程一致） */
export interface WechatConfig {
  appId: string
  appSecret: string
  token: string
}

const API = 'https://api.weixin.qq.com'
const SCENE_TTL_SECONDS = 300
/** 微信的临时素材 3 天后失效：满 2 天就换新的，换不成时旧的最多用到差 1 小时满 3 天 */
const MEDIA_REFRESH_MS = 48 * 3600_000
const MEDIA_LIFE_MS = 71 * 3600_000
/** 上传失败后隔一会儿再试，不占用每天的接口次数 */
const MEDIA_RETRY_MS = 10 * 60_000

export function checkSignature(token: string, q: { signature?: string; timestamp?: string; nonce?: string }): boolean {
  if (!q.signature || !q.timestamp || !q.nonce) return false
  const digest = createHash('sha1').update([token, q.timestamp, q.nonce].sort().join('')).digest('hex')
  return digest === q.signature
}

export interface WechatEvent {
  openid: string
  officialId: string
  msgType: string
  event?: string
  sceneStr?: string
}

const parser = new XMLParser({ processEntities: false, parseTagValue: false })

export function parseMessage(xml: string): WechatEvent | null {
  let doc: Record<string, Record<string, string>>
  try {
    doc = parser.parse(xml)
  } catch {
    return null
  }
  const m = doc?.xml
  if (!m?.FromUserName || !m?.ToUserName) return null
  const event = m.Event ? String(m.Event).toLowerCase() : undefined
  let sceneStr: string | undefined
  if (event === 'subscribe' && typeof m.EventKey === 'string' && m.EventKey.startsWith('qrscene_')) {
    sceneStr = m.EventKey.slice('qrscene_'.length)
  } else if (event === 'scan' && m.EventKey) {
    sceneStr = String(m.EventKey)
  }
  return { openid: String(m.FromUserName), officialId: String(m.ToUserName), msgType: String(m.MsgType), event, sceneStr }
}

const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`

function reply(to: string, from: string, type: string, body: string, now: number): string {
  return `<xml><ToUserName>${cdata(to)}</ToUserName><FromUserName>${cdata(from)}</FromUserName><CreateTime>${Math.floor(now / 1000)}</CreateTime><MsgType>${cdata(type)}</MsgType>${body}</xml>`
}

export function textReply(to: string, from: string, content: string, now = Date.now()): string {
  return reply(to, from, 'text', `<Content>${cdata(content)}</Content>`, now)
}

/** 图片消息。图片要先传到微信换成 mediaId，见 createWechatService 的 refreshImages */
export function imageReply(to: string, from: string, mediaId: string, now = Date.now()): string {
  return reply(to, from, 'image', `<Image><MediaId>${cdata(mediaId)}</MediaId></Image>`, now)
}

export type LoginKind = 'welcome' | 'back'

/**
 * 依次想用的图片名，对应 assets/login-<图片名>.jpg。
 * 从商品页来登录的，登录页会在场景值末尾带上 G（看商品）或 T（朋友邀请参团）和商品编号，见前端 utils/loginScene.ts
 */
export function loginImageNames(sceneStr: string, kind: LoginKind): string[] {
  const m = /^[0-9A-F]{24}([GT])([A-Z0-9]{1,20})$/.exec(sceneStr)
  if (!m) return [kind]
  return m[1] === 'T' ? [`${m[2]}-join`, m[2], kind] : [m[2], kind]
}

/** 图片还没传好时用文字代替 */
export const LOGIN_TEXT: Record<LoginKind, string> = {
  welcome: ['🎉 欢迎来到玩集 TOYSPACE', '', '你已登录成功。', '回到刚才的网页，就能接着开团、参团。'].join('\n'),
  back: ['✅ 登录成功，欢迎回来', '', '回到刚才的网页，就能接着开团、参团。'].join('\n'),
}

/** 没登录成功用文字说清怎么办，不放图片，免得看着像成功了 */
export const SCENE_INVALID_TEXT = ['⚠️ 这个二维码已失效', '', '每个二维码 5 分钟内有效，只能用一次。', '请回到网页刷新二维码，再扫一次。'].join('\n')

export function createWechatService(config: WechatConfig, db: Pool) {
  let accessToken: { value: string; expiresAt: number } | null = null
  const images = new Map<string, { mediaId: string; at: number }>()
  let retryAt = 0

  async function getAccessToken(): Promise<string> {
    if (accessToken && accessToken.expiresAt > Date.now() + 60_000) return accessToken.value
    const url = `${API}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(config.appId)}&secret=${encodeURIComponent(config.appSecret)}`
    const res = (await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json()) as {
      access_token?: string
      expires_in?: number
      errcode?: number
      errmsg?: string
    }
    if (!res.access_token) throw new Error(`获取微信 access_token 失败：${res.errcode} ${res.errmsg}`)
    accessToken = { value: res.access_token, expiresAt: Date.now() + (res.expires_in ?? 7200) * 1000 }
    return accessToken.value
  }

  /** 通用的两张排最前：商品图没传完时先用它们 */
  async function imageNames(): Promise<string[]> {
    const files = await readdir(new URL('../assets/', import.meta.url))
    const names = files.flatMap((f) => /^login-(.+)\.jpg$/.exec(f)?.[1] ?? [])
    const first = ['welcome', 'back']
    return [...first, ...names.filter((n) => !first.includes(n)).sort()]
  }

  async function uploadImage(name: string): Promise<string> {
    const file = await readFile(new URL(`../assets/login-${name}.jpg`, import.meta.url))
    const token = await getAccessToken()
    const body = new FormData()
    body.append('media', new Blob([new Uint8Array(file)], { type: 'image/jpeg' }), `login-${name}.jpg`)
    const res = (await (
      await fetch(`${API}/cgi-bin/media/upload?access_token=${token}&type=image`, { method: 'POST', body, signal: AbortSignal.timeout(15_000) })
    ).json()) as { media_id?: string; errcode?: number; errmsg?: string }
    if (!res.media_id) {
      if (res.errcode === 40001 || res.errcode === 42001) accessToken = null
      throw new Error(`上传登录图片失败：${res.errcode} ${res.errmsg}`)
    }
    return res.media_id
  }

  return {
    /** 提前把登录图片传到微信，由定时任务调用；扫码时微信只等 5 秒，不能现传 */
    async refreshImages(): Promise<void> {
      if (Date.now() < retryAt) return
      try {
        for (const name of await imageNames()) {
          const cur = images.get(name)
          if (cur && Date.now() - cur.at < MEDIA_REFRESH_MS) continue
          images.set(name, { mediaId: await uploadImage(name), at: Date.now() })
        }
      } catch (e) {
        retryAt = Date.now() + MEDIA_RETRY_MS
        throw e
      }
    },

    /** 按顺序找第一张能用的图片素材；都没有时返回 null，改发文字 */
    loginImage(names: string[]): string | null {
      for (const name of names) {
        const cur = images.get(name)
        if (cur && Date.now() - cur.at < MEDIA_LIFE_MS) return cur.mediaId
      }
      return null
    },

    async createTicket(sceneStr: string): Promise<string> {
      const token = await getAccessToken()
      const res = (await (
        await fetch(`${API}/cgi-bin/qrcode/create?access_token=${token}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expire_seconds: SCENE_TTL_SECONDS,
            action_name: 'QR_STR_SCENE',
            action_info: { scene: { scene_str: sceneStr } },
          }),
          signal: AbortSignal.timeout(8000),
        })
      ).json()) as { ticket?: string; errcode?: number; errmsg?: string }
      if (!res.ticket) {
        if (res.errcode === 40001 || res.errcode === 42001) accessToken = null
        throw new Error(`创建微信二维码失败：${res.errcode} ${res.errmsg}`)
      }
      await db.query('REPLACE INTO wx_login_scene (scene_str, openid, create_time) VALUES (?, NULL, NOW())', [sceneStr])
      return res.ticket
    },

    /** 扫码事件：把场景值和 openid 绑定（仅绑定一次、仅限有效期内） */
    async bindScene(sceneStr: string, openid: string): Promise<boolean> {
      const [res] = await db.query(
        `UPDATE wx_login_scene SET openid = ? WHERE scene_str = ? AND openid IS NULL
         AND create_time > DATE_SUB(NOW(), INTERVAL ${SCENE_TTL_SECONDS} SECOND)`,
        [openid, sceneStr],
      )
      return (res as { affectedRows: number }).affectedRows > 0
    },

    async checkScene(sceneStr: string): Promise<string | null> {
      const [rows] = await db.query<Row[]>(
        `SELECT openid FROM wx_login_scene WHERE scene_str = ? AND openid IS NOT NULL
         AND create_time > DATE_SUB(NOW(), INTERVAL ${SCENE_TTL_SECONDS + 60} SECOND)`,
        [sceneStr],
      )
      if (!rows[0]) return null
      // 一个场景值只能换一次登录
      await db.query('DELETE FROM wx_login_scene WHERE scene_str = ?', [sceneStr])
      return String(rows[0].openid)
    },

    async cleanup() {
      await db.query('DELETE FROM wx_login_scene WHERE create_time < DATE_SUB(NOW(), INTERVAL 1 HOUR)')
    },
  }
}
