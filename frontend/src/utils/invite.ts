import { formatPrice } from './format'

/** 邀请链接：带上队伍号，朋友打开商品页就能直接看到这个团 */
export function inviteUrl(productId: string, teamId: string, base = import.meta.env.BASE_URL, origin = window.location.origin): string {
  const url = new URL(`${base.replace(/\/$/, '')}/products/${encodeURIComponent(productId)}`, origin)
  url.searchParams.set('team', teamId)
  return url.href
}

export interface InviteTeam {
  targetCount: number
  lockCount: number
  validEndTime: number
  /** 拼团价：没登录的人在页面上看不到，跟着话一起带过去 */
  price?: number
}

/** 跟着链接一起发的话：朋友不用点开就知道多少钱、几人团、还差几个、几点截止 */
export function inviteText(name: string, team?: InviteTeam | null): string {
  const price = team?.price ? `拼团价 ¥${formatPrice(team.price)}，` : ''
  const left = team ? team.targetCount - team.lockCount : 0
  if (!team || left <= 0) return `一起拼「${name}」，${price}人齐就成团。`
  const d = new Date(team.validEndTime)
  const p = (n: number) => String(n).padStart(2, '0')
  return `一起拼「${name}」，${price}${team.targetCount} 人成团，还差 ${left} 人，${d.getMonth() + 1} 月 ${d.getDate()} 日 ${p(d.getHours())}:${p(d.getMinutes())} 截止。`
}

/** 地址栏里的队伍号；连着聊天里后面的话一起复制的，只取前面的号；格式不对就当没有 */
export function invitedTeamId(raw: unknown): string | null {
  return typeof raw === 'string' ? (/^([\w-]{1,32})(?:$|[\s，。！？、；：）」】])/.exec(raw)?.[1] ?? null) : null
}

/** 队伍号都是 8 位数字；只剩前几位的，是链接尾巴没复制全 */
export const isCutTeamId = (id: string | null) => !!id && /^\d{1,7}$/.test(id)

/**
 * 有的软件转发时把“?”“=”也编了码，队伍号就混进了商品编号，或成了参数名的一部分。
 * 从这些地方找回来，不然朋友点开看不到要加入的团。
 */
export function buriedTeamId(goodsId: string, query: Record<string, unknown>): string | null {
  for (let text of [goodsId, ...Object.keys(query)]) {
    try {
      text = decodeURIComponent(text)
    } catch {
      /* 解不开就按原样找 */
    }
    const found = /(?:^|[?&])team=(.+)$/i.exec(text)
    if (found) return invitedTeamId(found[1]!.split('&')[0])
  }
  return null
}

/** 复制文字；剪贴板接口用不了时（非 https、部分内置浏览器）退回老办法 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    // 弹窗开着时焦点被锁在弹窗里，放到弹窗内部才能选中
    const host = document.querySelector('dialog[open], [role="dialog"]') ?? document.body
    const before = document.activeElement
    host.appendChild(area)
    area.select()
    let done = false
    try {
      done = document.execCommand('copy')
    } catch {
      /* 不支持 */
    }
    area.remove()
    if (before instanceof HTMLElement) before.focus()
    return done
  }
}
