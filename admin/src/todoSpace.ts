const KEY = 'toyspace.admin.todoHeight'

/**
 * 手机概览最上面的“需要处理”有几行，要等数据到了才知道；记住上次的高度，加载时先按它留位置，
 * 下面的数字不会往下掉。index.html 里的骨架也读这个值。
 */
export function saveTodoSpace(height: number) {
  const px = Math.round(height)
  // 超出一屏的不记，免得占位把数字全推到屏幕外
  if (!(px >= 40 && px <= 480)) return
  document.documentElement.style.setProperty('--todo-h', `${px}px`)
  try {
    localStorage.setItem(KEY, String(px))
  } catch {
    // 存不了就按一行留
  }
}
