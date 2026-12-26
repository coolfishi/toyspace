import { nextTick } from 'vue'

/** 一排按钮标上 data-focus-row：其中一个没了，焦点交给这排剩下的第一个，不去圈住整块内容 */
const ROW = '[data-focus-row]'

/** 关掉弹窗后焦点回到打开它的按钮；按钮办完事就没了（退单、删除）时，落在它原来那一条上，不掉回页面最外层 */
const PLACES = 'li, tr, article, section, main'

export interface FocusBack {
  restore: () => void
}

export function rememberFocus(): FocusBack {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const places: HTMLElement[] = []
  const row = opener?.closest<HTMLElement>(ROW)
  for (let e = opener?.parentElement; e; e = e.parentElement) if (e.matches(PLACES)) places.push(e)

  function settle() {
    // 等的时候页面已经没了（测试收尾时会这样）
    if (typeof document === 'undefined') return
    const active = document.activeElement
    // 已经有别的焦点、按钮还在、又开了弹窗：都不插手
    if ((active && active !== document.body) || opener?.isConnected || document.querySelector('[role=dialog]')) return
    const place = places.find((e) => e.isConnected)
    if (!place) return
    // 整排都换掉了，就找同一块里新换上的那排
    const near = row?.isConnected ? row : place.querySelector<HTMLElement>(ROW)
    for (const button of near?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []) {
      button.focus({ preventScroll: true })
      // 收起来看不见的接不住焦点
      if (document.activeElement === button) return
    }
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

/**
 * 按下后要等结果的按钮，忙的时候是禁用的，浏览器会把焦点收走，用键盘的人掉回页面开头。
 * 恢复可用时如果焦点还空着，就还给它；期间已经去了别处，或按钮没了，就不管。
 */
export function setupKeepFocus() {
  let watching: MutationObserver | undefined
  document.addEventListener(
    'click',
    (e) => {
      const button = e.target instanceof Element ? e.target.closest('button') : null
      watching?.disconnect()
      // 有的浏览器点按钮不给焦点，那就没有要还的
      if (!button || document.activeElement !== button) return
      watching = new MutationObserver(() => {
        if (button.disabled) return
        const active = document.activeElement
        if (button.isConnected && (!active || active === document.body)) button.focus({ preventScroll: true })
      })
      watching.observe(button, { attributes: true, attributeFilter: ['disabled'] })
    },
    true,
  )
}
