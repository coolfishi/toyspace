/**
 * 点表格行的空白处等于点这一行的主操作；键盘和读屏仍用行里原来的链接或按钮。
 * 点在链接、按钮上，或正在拖选文字时不触发。
 */
export function onRow(e: MouseEvent, act: () => void) {
  if ((e.target as Element).closest('a, button, input, select, textarea')) return
  if (window.getSelection()?.toString()) return
  act()
}
