import { serverNow } from '../serverClock'
/** 从那时到现在过了多久，例如“2 天 7 小时” */
export function sinceText(from: string | null, now = new Date(serverNow())): string {
  return gapText(from, now.toISOString()).replace(/后$/, '')
}

/** 两个时间点之间过了多久，例如“48 秒后”“1 小时 57 分后”；缺时间或顺序不对时返回空 */
export function gapText(from: string | null, to: string | null): string {
  if (!from || !to) return ''
  const s = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000)
  if (!(s > 0)) return ''
  if (s < 60) return `${s} 秒后`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} 分钟后`
  const h = Math.floor(m / 60)
  if (h < 24) return m % 60 ? `${h} 小时 ${m % 60} 分后` : `${h} 小时后`
  const d = Math.floor(h / 24)
  return h % 24 ? `${d} 天 ${h % 24} 小时后` : `${d} 天后`
}
