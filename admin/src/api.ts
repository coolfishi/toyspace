import { syncClock } from './serverClock'
import { reactive } from 'vue'
import { forgetAll } from './pageCache'

const TOKEN_KEY = 'toyspace.admin.token'

export const session = reactive({
  token: read(),
  username: '',
  /** 用着用着登录失效了：登录页要说明为什么回到这里 */
  expired: false,
})

/** 令牌存进去了没有：没存进去的只在这一页有效 */
let stored = true

function read(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setToken(token: string, username: string) {
  session.token = token
  session.username = username
  session.expired = false
  stored = true
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    stored = false
  }
}

export function clearToken() {
  forgetAll()
  session.token = ''
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * 别的标签页登录或退出了，这一页跟着变。存不进去的（隐私模式）没有通知，不受影响。
 * 睡着的、后退缓存里的页面收不到通知，醒来时补一次。
 */
export function followOtherTabs(changed: (signedIn: boolean) => void) {
  function sync() {
    const next = read()
    if (next === session.token || (!next && !stored)) return
    const flipped = !next !== !session.token
    session.token = next
    if (!flipped) return
    forgetAll()
    session.expired = false
    changed(!!next)
  }
  window.addEventListener('storage', (e) => (e.key === null || e.key === TOKEN_KEY) && sync())
  window.addEventListener('pageshow', sync)
  document.addEventListener('visibilitychange', () => document.hidden || sync())
}

export class AdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** 没等到结果：改动可能已经生效，不能说成“没有保存” */
    readonly unsure = false,
  ) {
    super(message)
  }
}

let onUnauthorized: () => void = () => {}
export function handleUnauthorized(fn: () => void) {
  onUnauthorized = fn
}

/** 服务器没说原因时，按状态码说清楚是哪边的问题、接下来怎么办 */
export function failText(status: number) {
  if ([502, 503, 504].includes(status)) return `商城服务没有响应（${status}），可能正在重启，请稍等一会儿再试。`
  if (status >= 500) return `服务器出错了（${status}），请稍后再试。`
  if (status === 429) return '操作太频繁，请等几秒再试。'
  return `请求没有成功（${status}），请刷新页面再试。`
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const writes = !!init.method && init.method !== 'GET' && path !== '/login'
  const unsureText = '没有等到服务器的结果，可能已经生效。请刷新页面核对，再决定要不要重试。'
  // 有改动，记着的页面数据都不算数了；改动前后发出的查询也不记
  if (writes) forgetAll()
  // 点之前就没网：肯定没发出去
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  let res: Response
  try {
    res = await fetch(`/api/admin${path}`, {
      method: init.method ?? 'GET',
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(15_000),
    })
    syncClock(res.headers)
  } catch (e) {
    const timeout = e instanceof DOMException && e.name === 'TimeoutError'
    // 连接断在半路和超时一样，服务器可能已经收到了
    if (writes && !offline) throw new AdminError(unsureText, 0, true)
    throw new AdminError(timeout ? '等了很久没有回应。连着 Wi-Fi 也可能上不了网，可以换个网络再试。' : '无法连接服务，请检查网络。', 0)
  } finally {
    if (writes) forgetAll()
  }
  let payload: { code?: string; info?: string; data?: T } = {}
  let page = false
  try {
    payload = await res.json()
  } catch (e) {
    // 回信传到一半断了
    if (writes && !(e instanceof SyntaxError)) throw new AdminError(unsureText, 0, true)
    page = res.ok && e instanceof SyntaxError
  }
  if (res.status === 401 && path !== '/login') {
    clearToken()
    session.expired = true
    onUnauthorized()
    throw new AdminError('登录已失效，请重新登录。', 401)
  }
  if ([502, 504].includes(res.status) && writes) throw new AdminError(unsureText, 504, true)
  // 收到的是网页：多半是公共 Wi-Fi 的认证页
  if (page) throw new AdminError('没有连到商城服务。用公共 Wi-Fi 的话，先完成它的登录认证再试。', 0)
  if (!res.ok || payload.code !== '0000') throw new AdminError(payload.info || failText(res.status), res.status)
  return payload.data as T
}

export interface Page<T> {
  total: number
  page: number
  pageSize: number
  list: T[]
}

export function fmtTime(v: unknown): string {
  if (!v) return '—'
  const d = new Date(v as string)
  if (Number.isNaN(d.getTime())) return '—'
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 列表里用的时间：今年的省掉年份 */
export function fmtShortTime(v: unknown): string {
  const s = fmtTime(v)
  return s.startsWith(`${new Date().getFullYear()}-`) ? s.slice(5) : s
}

/** 上千的金额每三位加逗号，一眼看出量级 */
/** 笔数、人数：过千加分隔 */
export function fmtCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',')
}

export function fmtMoney(v: unknown): string {
  const n = Number(v)
  return Number.isFinite(n) ? `¥${n.toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ',')}` : '—'
}

/** datetime-local 输入框的值 */
export function toLocalInput(v: unknown): string {
  const d = v ? new Date(v as string) : new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
