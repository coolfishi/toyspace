/** 二维码 5 分钟后微信就不认了；商城多留 1 分钟让最后几秒扫的也能登录，这里提前 5 秒收尾 */
export const QR_TTL_MS = 5 * 60_000
export const SCENE_LIFE_MS = QR_TTL_MS + 55_000

/** 正在等扫码的二维码。只存在当前标签页，手机切去微信时页面被回收，回来还能接着等 */
export interface LoginScene {
  sceneStr: string
  ticket: string
  at: number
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
