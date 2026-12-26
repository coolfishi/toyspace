import { serverNow } from './serverClock'
import type { Tone } from '@/orderStatus'
import { remainText } from '@/teamStatus'
import { fmtCount, toLocalInput } from '@/api'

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

/**
 * 商城里能不能看到价格。拼团服务只认“生效中”的活动，时间没到或过了也查得到价格，还能单独买；
 * 没绑活动、或者活动是别的状态，价格都查不到，单独买也不行
 */
export const hasPrice = (a: ActivityLike | undefined) => Number(a?.status) === 1

/** 活动和商品对不上的地方：开着却没有商品，或者停了还绑着商品 */
export function activityProblem(a: ActivityLike & { sku_count: number }, now: number): string {
  const v = activityView(a, now)
  if (v.live) return a.sku_count ? '' : '没绑商品，买家看不到'
  // 还没开始的，到时间自然能拼
  if (v.when && !v.over) return ''
  return a.sku_count ? `${fmtCount(a.sku_count)} 件商品${hasPrice(a) ? '只能单独买' : '买不了'}` : ''
}

/** 商品列表里：现在不能拼团，写为什么、买家还能不能单独买；能拼就是空 */
export function whyNoTeam(a: ActivityLike | undefined, now: number): string {
  if (!a) return '没绑活动，买家买不了'
  const v = activityView(a, now)
  if (v.live) return ''
  return v.when && !v.over ? `活动 ${v.when}` : `活动${v.label}，${hasPrice(a) ? '只能单独买' : '买家买不了'}`
}

/** 0 买家买不了，1 活动过了只能单独买，2 正常（包括等着开始的） */
export function sellRank(a: ActivityLike | undefined, now: number): 0 | 1 | 2 {
  if (!hasPrice(a)) return 0
  return activityView(a!, now).over ? 1 : 2
}

/** 要处理的排前面，其余保持原来的顺序 */
export const troubleFirst = <T>(list: T[], activityOf: (x: T) => ActivityLike | undefined, now: number): T[] =>
  [0, 1, 2].flatMap((r) => list.filter((x) => sellRank(activityOf(x), now) === r))

/** 概览上要提醒的：买家买不了、只能单独买的商品各有几件、哪些活动快到期、是不是一个能用的都没有 */
export function activityAlerts(list: (ActivityLike & { sku_count: number })[], skuCount: number, now: number) {
  const views = list.map((a) => ({ a, v: activityView(a, now) }))
  const soon = views.filter(({ a, v }) => v.live && v.soon && a.sku_count)
  const first = soon.reduce((min, { a }) => Math.min(min, new Date(a.end_time!).getTime()), Infinity)
  return {
    /** 没绑活动，或者绑的活动没开着：看不到价格，买不了 */
    dead: Math.max(0, skuCount - list.reduce((sum, a) => sum + (hasPrice(a) ? a.sku_count : 0), 0)),
    /** 活动过了时间：只能单独买 */
    singleOnly: views.reduce((sum, { a, v }) => sum + (v.over ? a.sku_count : 0), 0),
    soon: soon.length,
    /** 最早到期的那个还剩多久 */
    left: soon.length ? remainText(first - now) : '',
    none: !views.some(({ v }) => v.live),
    /** 一个能用的都没有时，最近要开始的那个 */
    next: views.filter(({ v }) => v.when && !v.live && !v.over).sort((x, y) => new Date(x.a.start_time!).getTime() - new Date(y.a.start_time!).getTime())[0]?.v.when ?? '',
  }
}

export const extensions = [
  { label: '7 天', days: 7 },
  { label: '30 天', days: 30 },
  { label: '90 天', days: 90 },
]

/** 新建时：从开始那天起开几天；还没选开始时间就从现在算 */
export function endAfter(start: string, days: number, now = serverNow()): string {
  const d = new Date(start ? new Date(start).getTime() || now : now)
  d.setDate(d.getDate() + days)
  return toLocalInput(d)
}

/** 结束时间往后延：还没到期的从原来的时间加，已经过期或没填的从现在加 */
export function extendEnd(end: string, days: number, now = serverNow()): string {
  const d = new Date(Math.max(end ? new Date(end).getTime() || 0 : 0, now))
  d.setDate(d.getDate() + days)
  return toLocalInput(d)
}

/**
 * 编辑表单里要当场说的：时间和状态对不上，存了买家也拼不了。
 * “未生效”“已废弃”是自己关的，不提醒。fix 表示改一下状态就好
 */
export function formConflict(a: ActivityLike, now: number): { text: string; fix: boolean } | null {
  const v = activityView({ ...a, status: 1 }, now)
  if (Number(a.status) === 2 && !v.over) return { text: '结束时间还没到，但状态是“已过期”，绑着的商品买家买不了。', fix: true }
  if (Number(a.status) === 1 && v.over) return { text: '结束时间已经过了，买家只能单独买。要继续就把结束时间往后延。', fix: false }
  return null
}

/**
 * 把开着的活动改停（换状态，或者把时间挪开）会怎样：绑着的商品买不了，正在拼的团没人能再加入。
 * 已经付款的不受影响，到期没凑齐照常退款。teams 是正在拼的团数，没查到传 null
 */
export function stopImpact(before: ActivityLike & { sku_count: number }, after: ActivityLike, teams: number | null, now: number): string {
  if (!activityView(before, now).live || activityView(after, now).live) return ''
  return [
    before.sku_count ? `绑着的 ${fmtCount(before.sku_count)} 件商品${hasPrice(after) ? '只能单独买' : '买家买不了'}。` : '',
    teams === 0 ? '' : `${teams === null ? '还在拼的团' : `还在拼的 ${teams} 个团`}没人能再加入，到期没凑齐会退款。`,
  ].join('')
}

/**
 * 存完以后绑着的商品有什么变化：买不了、只能单独买，或者又能拼了；没变就是空。
 * swap 表示要给它们换个活动
 */
export function savedChange(before: ActivityLike & { sku_count: number }, after: ActivityLike, now: number): { text: string; swap: boolean } | null {
  const [was, is] = [activityView(before, now), activityView(after, now)]
  const n = `${fmtCount(before.sku_count)} 件商品`
  if (!before.sku_count) return null
  if (is.live) return was.live ? null : { text: `${n}可以拼团了`, swap: false }
  const [sold, sells] = [hasPrice(before), hasPrice(after)]
  if (sold && !sells) return { text: `${n}买不了了`, swap: true }
  if (was.live && is.over) return { text: `${n}只能单独买了`, swap: true }
  return was.live ? { text: `${n}暂时不能拼团`, swap: false } : null
}
