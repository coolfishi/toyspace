/** 非 https 地址下没有剪贴板接口，退回老办法 */
function legacyCopy(text: string) {
  const box = document.createElement('textarea')
  box.value = text
  box.style.cssText = 'position:fixed;opacity:0'
  document.body.append(box)
  box.select()
  const ok = document.execCommand('copy')
  box.remove()
  return ok
}

/** 复制成功返回 true。老办法会抢走焦点，做完还给按钮 */
export async function copyText(text: string, button?: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ok = legacyCopy(text)
    button?.focus({ preventScroll: true })
    return ok
  }
}
