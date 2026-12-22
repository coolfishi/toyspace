/** 邀请链接：带上队伍号，朋友打开商品页就能直接看到这个团 */
export function inviteUrl(productId: string, teamId: string, base = import.meta.env.BASE_URL, origin = window.location.origin): string {
  const url = new URL(`${base.replace(/\/$/, '')}/products/${encodeURIComponent(productId)}`, origin)
  url.searchParams.set('team', teamId)
  return url.href
}

/** 地址栏里的队伍号；格式不对就当没有 */
export function invitedTeamId(raw: unknown): string | null {
  return typeof raw === 'string' && /^[\w-]{1,32}$/.test(raw) ? raw : null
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
