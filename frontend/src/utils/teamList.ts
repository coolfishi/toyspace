import { serverNow } from '@/utils/serverClock'
import type { ActiveTeam, Team } from '@/types'

/** 公开列表不给快到期的团（两分钟内），留一点余量 */
const HIDDEN_BEFORE_END_MS = 130_000

export function isJoinable(team: Team | undefined, now = serverNow()): boolean {
  return !!team && !team.isMine && team.validEndTime > now && team.lockCount < team.targetCount
}

/**
 * 把新查到的队伍并进正在看的列表。接口每次随机给几个团，满员的又直接不返回，所以：
 * - 已经显示着的留在原位，新来的接在后面，手指正要点的按钮不会换成别的团；
 * - 没返回的到公开列表里找最新人数；
 * - 公开列表是完整的、里面也没有，说明已经满员：从列表去掉，正在确认的那个和自己的团标成满员；
 * - 拿不准就保持原样。
 * watching 是正看着这一段：满员、到期的先留在原处标出来，下面的团不会顶到手指底下；滑走后再收。
 */
export function mergeTeams(
  before: Team[],
  fresh: Team[],
  open: { teams: Team[]; complete: boolean } | null,
  confirming: string | null = null,
  now = serverNow(),
  watching = false,
): Team[] {
  const latest = new Map(fresh.map((t) => [t.teamId, t]))
  const kept = before.flatMap((t) => {
    const hit = latest.get(t.teamId)
    if (hit) return [hit]
    const mine = t.isMine && t.validEndTime > now
    if (!mine && !isJoinable(t, now)) return watching || t.teamId === confirming ? [t] : []
    const found = open?.teams.find((o) => o.teamId === t.teamId)
    // 公开列表不知道哪个是自己的，沿用正在显示的
    if (found) return [{ ...found, ownerLabel: t.ownerLabel, isMine: t.isMine }]
    if (!open?.complete || t.validEndTime <= now + HIDDEN_BEFORE_END_MS) return [t]
    return mine || watching || t.teamId === confirming ? [{ ...t, lockCount: t.targetCount }] : []
  })
  const shown = new Set(before.map((t) => t.teamId))
  return [...kept, ...fresh.filter((t) => !shown.has(t.teamId))]
}

/**
 * 登录后接口只随机给两个别人的团，差一人就成的可能不在里面，用公开列表补全。
 * 自己参加的团（joined，来自订单）标成自己的；看着像自己开的（团长名和自己打码后一样）不补，免得花钱加入自己的团。
 */
export function addPublicTeams(teams: Team[], open: Team[], joined: ReadonlySet<string>, myLabel: string): Team[] {
  const own = (t: Team) => (joined.has(t.teamId) ? { ...t, isMine: true } : t)
  const shown = new Set(teams.map((t) => t.teamId))
  return [...teams.map(own), ...open.filter((t) => !shown.has(t.teamId) && (joined.has(t.teamId) || t.ownerLabel !== myLabel)).map(own)]
}

/**
 * 首页固定几个位置：还在的团不换位置，新来的顶替走掉的，正要点的那张不会变成别的团。
 * pinned 是鼠标或键盘焦点停着的那个，没到期就先不换走。
 */
export function fillSlots<T extends Team>(before: T[], fresh: T[], size: number, pinned: string | null = null, now = serverNow()): T[] {
  const latest = new Map(fresh.map((t) => [t.teamId, t]))
  const shown = new Set(before.map((t) => t.teamId))
  const incoming = fresh.filter((t) => !shown.has(t.teamId))
  const slots = before.map((t) => latest.get(t.teamId) ?? (t.teamId === pinned && t.validEndTime > now ? t : incoming.shift()))
  return [...slots, ...incoming].filter((t): t is T => !!t).slice(0, size)
}

/**
 * 第一次显示时的顺序（之后刷新都留在原位）：想看的那个、自己的、差人少的。
 * 都只差一人时先救快到期的；差得多的，剩余时间长的更可能凑齐。
 */
export function rankTeams<T extends Team>(teams: T[], wantedId: string | null = null): T[] {
  const left = (t: Team) => t.targetCount - t.lockCount
  return [...teams].sort(
    (a, b) =>
      Number(b.teamId === wantedId) - Number(a.teamId === wantedId) ||
      Number(b.isMine) - Number(a.isMine) ||
      left(a) - left(b) ||
      (left(a) === 1 ? a.validEndTime - b.validEndTime : b.validEndTime - a.validEndTime),
  )
}

/** 换过去还要付款，剩这么久以内的来不及 */
const TIME_TO_PAY_MS = 180_000

/** 想加入的团没赶上：别的能加入的里面最好凑齐的一个。正在推荐的还能加入就不换，免得手指要点时变成别的 */
export function nextBest(teams: Team[], missed: ReadonlySet<string>, shown: string | null = null, now = serverNow()): Team | undefined {
  const ok = teams.filter((t) => isJoinable(t, now) && !missed.has(t.teamId) && t.validEndTime > now + TIME_TO_PAY_MS)
  return ok.find((t) => t.teamId === shown) ?? rankTeams(ok)[0]
}

/** 首页位置少：先每件商品挑最好凑齐的一个，还有空位再放同一件的别的团 */
export function pickTeams<T extends ActiveTeam>(teams: T[], size: number): T[] {
  const ranked = rankTeams(teams)
  const seen = new Set<string>()
  const first = ranked.filter((t) => !seen.has(t.productId) && seen.add(t.productId))
  return rankTeams([...first, ...ranked.filter((t) => !first.includes(t))].slice(0, size))
}

/** 列表太长就先收着，免得把商品介绍推得很远；只多一个时不值得收。进不去的不占名额，往后多露一个 */
export const FOLD_AT = 3
export function foldTeams<T extends Team>(teams: T[], open: boolean, now = serverNow()): T[] {
  const gone = (t: Team) => !t.isMine && !isJoinable(t, now)
  let size = 0
  for (let live = 0; size < teams.length && live < FOLD_AT; size++) if (!gone(teams[size]!)) live += 1
  return open || teams.length <= size + 1 ? teams : teams.slice(0, size)
}
