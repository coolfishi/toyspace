/** 在微信里扫完切回来：查两轮还没登录上，才说没成 */
export const CHECKING_MS = 7_000
/** 只切走一两秒的（误触、看一眼通知）来不及扫，不算 */
export const MIN_AWAY_MS = 3_000

export type ScanBack = 'checking' | 'missed' | null

/** returnedAt 是切回来的时间，没切走过是 0 */
export function scanBack(returnedAt: number, now: number): ScanBack {
  if (!returnedAt) return null
  return now - returnedAt < CHECKING_MS ? 'checking' : 'missed'
}
