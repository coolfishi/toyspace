/** 二维码 5 分钟后微信就不认了；商城多留 1 分钟让最后几秒扫的也能登录，这里提前 5 秒收尾 */
export const QR_TTL_MS = 5 * 60_000
export const SCENE_LIFE_MS = QR_TTL_MS + 55_000

/** 正在等扫码的二维码。只存在当前标签页，手机切去微信时页面被回收，回来还能接着等 */
export interface LoginScene {
  sceneStr: string
  ticket: string
  at: number
}

/**
 * 二维码的场景值：24 位随机数，从商品页来的末尾再带上商品，公众号回的图片就是这件手办。
 * G 是看商品，T 是朋友邀请参团；商城服务 wechat.ts 的 loginImageNames 按这个格式认
 */
export function sceneTag(productId: string | undefined, invited: boolean): string {
  return productId ? (invited ? 'T' : 'G') + productId.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : ''
}

export function newSceneStr(tag: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase() + tag
}

const KEY = 'toyspace.loginScene'

export function saveLoginScene(s: LoginScene) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* 存不了就只在页面活着的时候等 */
  }
}

/** 还有可能登录成功的才返回 */
export function readLoginScene(now = Date.now()): LoginScene | null {
  try {
    const s = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as LoginScene | null
    if (!s || typeof s.sceneStr !== 'string' || typeof s.ticket !== 'string' || typeof s.at !== 'number') return null
    const age = now - s.at
    return age >= 0 && age < SCENE_LIFE_MS ? s : null
  } catch {
    return null
  }
}

export function clearLoginScene() {
  try {
    window.sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
