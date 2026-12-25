import { nextTick } from 'vue'

/** 关掉弹窗后焦点回到打开它的按钮；按钮办完事就没了（退单、删除）时，落在它原来那一条上，不掉回页面最外层 */
const PLACES = 'li, tr, article, section, main'

export interface FocusBack {
  restore: () => void
}

export function rememberFocus(): FocusBack {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const places: HTMLElement[] = []
  for (let e = opener?.parentElement; e; e = e.parentElement) if (e.matches(PLACES)) places.push(e)

  function settle() {
    // 等的时候页面已经没了（测试收尾时会这样）
    if (typeof document === 'undefined') return
    const active = document.activeElement
    // 已经有别的焦点、按钮还在、又开了弹窗：都不插手
    if ((active && active !== document.body) || opener?.isConnected || document.querySelector('[role=dialog]')) return
    const place = places.find((e) => e.isConnected)
    if (!place) return
    if (!place.hasAttribute('tabindex')) place.tabIndex = -1
    place.focus({ preventScroll: true })
  }

  return {
    restore() {
      if (opener?.isConnected) opener.focus()
      // 按钮常常要等列表刷新后才消失
      for (const ms of [0, 300, 1500]) setTimeout(settle, ms)
    },
  }
}

/** “看全部”“清除筛选”点完自己就没了：焦点交给选中的那个筛选标签，键盘接着往下走，不用从页首重来 */
export async function focusChip() {
  await nextTick()
  document.querySelector<HTMLElement>('main .chip[aria-pressed="true"]')?.focus({ preventScroll: true })
}
