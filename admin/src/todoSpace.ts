const KEY = 'toyspace.admin.todoHeight'
// 平板和电脑的行高、宽度不一样，分开记；平板横着竖着折行也不一样，再分开
const wideKey = () => `toyspace.admin.todoHeight${window.innerWidth < window.innerHeight ? 'Tall' : 'Wide'}`
const WIDE_VAR = '--todo-h-wide'

/**
 * 手机概览最上面的“需要处理”有几行，要等数据到了才知道；记住上次的高度，加载时先按它留位置，
 * 下面的数字不会往下掉。index.html 里的骨架也读这个值。
 */
export function saveTodoSpace(height: number, phone = true) {
  const px = Math.round(height)
  // 超出一屏的不记，免得占位把数字全推到屏幕外
  if (!(px >= 40 && px <= 480)) return
  document.documentElement.style.setProperty(phone ? '--todo-h' : WIDE_VAR, `${px}px`)
  try {
    localStorage.setItem(phone ? KEY : wideKey(), String(px))
  } catch {
    // 存不了就按一行留
  }
}

/** 平板和电脑没有骨架要抢先画，进概览时再读上次的高度 */
export function restoreTodoSpace() {
  try {
    const px = Number(localStorage.getItem(wideKey()))
    if (px >= 40 && px <= 480) document.documentElement.style.setProperty(WIDE_VAR, `${px}px`)
  } catch {
    // 读不到就按内容的高度
  }
}
