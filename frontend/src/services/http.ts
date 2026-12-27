import { syncClock } from '@/utils/serverClock'
import { endpointOf } from '@/xray/mechanisms'
import { recordEnd, recordStart } from '@/xray/trace'

export type ApiErrorKind =
  | 'timeout'
  | 'network'
  | 'http'
  | 'business'
  | 'rate_limit'
  | 'unauthorized'
  | 'config'
  | 'not_purchasable'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly code?: string

  constructor(kind: ApiErrorKind, message: string, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.code = code
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError
}

/** 请求可能已经到了服务器，只是没等到回信：超时、断在半路。点之前就没网的不算 */
export function isUnsure(e: unknown): boolean {
  return isApiError(e) && (e.kind === 'timeout' || (e.kind === 'network' && e.code !== 'offline'))
}

/** 是服务自己出了故障，不是买家或活动的问题：过一会儿再试就行 */
export function isServerDown(e: unknown): boolean {
  return isApiError(e) && (e.kind === 'http' || /^(0001|HTTP_\d+|PAY_UNAVAILABLE)$/.test(e.code ?? ''))
}

/** 面向用户的错误文案：说明发生了什么、下一步怎么做 */
export function errorMessage(e: unknown): string {
  if (!isApiError(e)) return '操作没有完成，请稍后再试。'
  switch (e.kind) {
    case 'timeout':
      return '等了很久没有回应。连着 Wi-Fi 也可能上不了网，可以换个网络再试。'
    case 'network':
      return '无法连接服务，请检查网络后重试。'
    case 'rate_limit':
      return '操作太频繁，请等几秒再试。'
    case 'unauthorized':
      return '登录已失效，请重新登录。'
    case 'http':
      // 收到的是网页：多半是公共 Wi-Fi 的认证页，不是商城坏了
      if (e.code === 'invalid-json') return '没有连到商城。用公共 Wi-Fi 的话，先完成它的登录认证再试。'
      return '服务暂时不可用，请稍后再试。'
    default:
      return e.message
  }
}

/** 后端 Response 结构 */
interface ApiResponse<T> {
  code: string
  info?: string
  data?: T
}

const SUCCESS = '0000'
const RATE_LIMITED = '0006'

// 后端 ResponseCode 中与用户相关的业务错误，转换为可理解的提示
const businessMessages: Record<string, string> = {
  '0001': '系统没有处理成功，请稍后再试。',
  '0002': '请求参数不完整，请刷新页面后重试。',
  E0001: '这件商品的拼团优惠还没设置好。',
  E0002: '这件商品暂时没有拼团活动。',
  E0003: '拼团活动暂时关闭，请稍后再来。',
  E0004: '拼团活动暂未对你开放。',
  // 抢最后一个名额没抢到
  E0005: '这个拼团已满员，可以另开一团。',
  E0006: '这个拼团已满员，可以另开一团。',
  E0007: '你暂时不能参加这个活动。',
  E0008: '拼团名额已抢完。',
  // 后端的意思是活动的状态不是“生效中”，不是时间没到
  E0101: '拼团活动现在没有开放。',
  E0102: '拼团活动已经结束，或者还没开始。',
  E0103: '你参加这个活动的次数已经用完了，取消和退款的也算。',
  E0104: '订单不存在或已退单。',
}

/** 拼团服务的“未知失败”。旧版服务查价格时，没有活动、降级、不在切量里也只回这一个 */
export const UNCLEAR = '0001'
/** 想加入的团满了 */
export const TEAM_FULL = ['E0005', 'E0006', 'E0008']
/** 想加入的团已经结束（商城在锁单前拦下） */
export const TEAM_ENDED = 'TEAM_ENDED'
/** 活动本身不可用：优惠没设好、没配置、已关闭、没开放、没开着、不在时间里。重试没有用 */
export const ACTIVITY_CLOSED = ['E0001', 'E0002', 'E0003', 'E0004', 'E0101', 'E0102']
/** 停的是整个商城，不是这一件：换别的手办也一样。降级时谁都买不了，切量时只有一部分账号能买 */
export const SHOP_WIDE: Record<string, { title: string; detail: string; short: string }> = {
  E0003: { title: '商城暂停售卖', detail: '不只是这件，所有手办现在都查不到价格，也买不了。过一会儿再来看看。', short: '商城暂停售卖' },
  E0004: { title: '你的账号还没开放', detail: '商城正在分批开放，你现在还看不到价格，换别的手办也一样。过些时候再来看看。', short: '账号还没开放' },
}
/** 拼团这条路走不通，但不影响单独购买：再加上人群限定、次数用完 */
export const GROUP_REFUSED = [...ACTIVITY_CLOSED, 'E0007', 'E0103']

/** 拼团服务的错误码是 0001、E0105 这样的，说明写给开发看（“更新记录为0”），没收进上面的就不原样给买家；商城自己的说明可以直接用 */
function messageOf(code: string, info?: string): string {
  if (businessMessages[code]) return businessMessages[code]
  return (/^(E?\d{4}|HTTP_\d+)$/.test(code) ? '' : info) || businessMessages['0001']
}

export interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
  query?: Record<string, string>
  timeoutMs: number
  signal?: AbortSignal
  headers?: Record<string, string>
}

export async function request<T>(url: string, options: RequestOptions): Promise<T> {
  // 透视模式：旁路记录请求与结果，开关关闭时 traceId 为 null、不做任何记录
  const traceId = recordStart({
    source: 'live',
    endpoint: endpointOf(url),
    method: options.method ?? 'POST',
    request: { ...(options.query ?? {}), ...(isPlainObject(options.body) ? options.body : {}) },
  })
  try {
    const data = await send<T>(url, options)
    recordEnd(traceId, { ok: true, code: SUCCESS, response: data })
    return data
  } catch (e) {
    recordEnd(traceId, { ok: false, code: e instanceof ApiError ? (e.code ?? e.kind) : 'error', response: e instanceof Error ? e.message : undefined })
    throw e
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

async function send<T>(url: string, options: RequestOptions): Promise<T> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, options.timeoutMs)
  const onAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onAbort)

  const fullUrl = options.query ? `${url}?${new URLSearchParams(options.query).toString()}` : url

  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  let response: Response
  let text = ''
  try {
    response = await fetch(fullUrl, {
      method: options.method ?? 'POST',
      headers: { ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    })
    syncClock(response.headers)
    // 内容也要在时限内收完：断在半路时不会一直转圈
    if (response.ok) text = await response.text()
  } catch (e) {
    if (timedOut) throw new ApiError('timeout', '请求超时')
    if (options.signal?.aborted) throw e
    throw new ApiError('network', '网络连接失败', offline ? 'offline' : undefined)
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }

  if (response.status === 401 || response.status === 403) {
    throw new ApiError('unauthorized', '登录已失效', String(response.status))
  }
  if (response.status === 429) throw new ApiError('rate_limit', '接口限流', '429')
  if (!response.ok) throw new ApiError('http', `HTTP ${response.status}`, String(response.status))

  let payload: ApiResponse<T>
  try {
    payload = JSON.parse(text) as ApiResponse<T>
  } catch {
    throw new ApiError('http', '响应格式错误', 'invalid-json')
  }

  if (payload.code === SUCCESS) return payload.data as T
  if (payload.code === RATE_LIMITED) throw new ApiError('rate_limit', '接口限流', payload.code)
  throw new ApiError(
    'business',
    messageOf(payload.code, payload.info),
    payload.code,
  )
}
