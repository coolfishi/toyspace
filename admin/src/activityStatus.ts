import type { Tone } from '@/orderStatus'
import { remainText } from '@/teamStatus'

export interface ActivityLike {
  status: number
  start_time?: string
  end_time?: string
}

/** 活动自己的开关，编辑表单里选的就是这四个 */
export const activityStatus: Record<number, { label: string; tone: Tone }> = {
  0: { label: '未生效', tone: 'muted' },
  1: { label: '生效中', tone: 'ok' },
  2: { label: '已过期', tone: 'warn' },
  3: { label: '已废弃', tone: 'danger' },
}

const WEEK = 7 * 86_400_000

/**
 * 买家现在到底能不能用这个活动：光开着不够，还得在有效期里（和拼团服务下单时的校验一致）。
 * live 是现在能拼；when 说还剩多久、多久后开始或结束了多久；soon 是一周内结束。
 */
export function activityView(a: ActivityLike, now: number) {
  const base = activityStatus[a.status] ?? { label: String(a.status), tone: 'muted' as Tone }
  const off = { ...base, live: false, when: '', soon: false, over: false }
  if (Number(a.status) !== 1) return off
  const start = a.start_time ? new Date(a.start_time).getTime() : 0
  const end = a.end_time ? new Date(a.end_time).getTime() : Infinity
  if (now < start) return { ...off, label: '待开始', tone: 'violet' as Tone, when: `${remainText(start - now)}后开始` }
  if (now > end) return { ...off, label: '已结束', tone: 'warn' as Tone, when: `${remainText(now - end)}前结束`, over: true }
  const soon = end - now <= WEEK
  return { ...base, live: true, when: soon ? `还剩 ${remainText(end - now)}` : '', soon, over: false }
}

/** 活动和商品对不上的地方：开着却没有商品，或者停了还绑着商品 */
export function activityProblem(a: ActivityLike & { sku_count: number }, now: number): string {
  const v = activityView(a, now)
  if (v.live) return a.sku_count ? '' : '没绑商品，买家看不到'
  // 还没开始的，到时间自然能拼
  if (v.when && !v.over) return ''
  return a.sku_count ? `${a.sku_count} 件商品不能拼团` : ''
}

/** 商品列表里：绑的活动现在不能拼，写为什么；能拼就是空 */
export function whyNoTeam(a: ActivityLike | undefined, now: number): string {
  if (!a) return ''
  const v = activityView(a, now)
  if (v.live) return ''
  return v.when && !v.over ? `活动 ${v.when}` : `活动${v.label}，不能拼团`
}
