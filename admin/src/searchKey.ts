/** 电脑上按 Ctrl K（苹果是 ⌘ K）跳到搜索框 */
export const isMac = (platform = navigator.platform) => /^(Mac|iP)/.test(platform)

export const searchKeyLabel = (mac = isMac()) => (mac ? '⌘ K' : 'Ctrl K')

/** 弹窗开着时不抢焦点；多按了 Shift、Alt 的是别的快捷键 */
export function isSearchKey(e: KeyboardEvent, mac = isMac()): boolean {
  if (e.key.toLowerCase() !== 'k' || e.shiftKey || e.altKey || e.isComposing) return false
  if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return false
  return !document.querySelector('[role="dialog"]')
}
