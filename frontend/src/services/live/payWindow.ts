/** 支付页的窗口名：重新打开时复用同一个窗口 */
export const PAY_WINDOW = 'toyspace-pay'

const css = `
  :root { color-scheme: light; }
  body {
    display: grid; place-content: center; justify-items: center; gap: 14px;
    min-height: 100vh; margin: 0; padding: 24px; box-sizing: border-box;
    background: #161a3a; color: #fff; text-align: center;
    font-family: system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  }
  .brand { margin: 0; font-weight: 900; letter-spacing: 0.04em; color: #ffd92e; }
  h1 { margin: 0; font-size: 1.75rem; line-height: 1.3; }
  .tip { margin: 0; max-width: 22em; line-height: 1.7; color: rgba(255, 255, 255, 0.78); }
  .run { width: 160px; height: 6px; margin-top: 10px; border-radius: 3px; background: rgba(255, 255, 255, 0.16); overflow: hidden; }
  .run i { display: block; width: 40%; height: 100%; border-radius: 3px; background: #ffd92e; animation: run 1s ease-in-out infinite alternate; }
  @keyframes run { from { transform: translateX(0); } to { transform: translateX(150%); } }
  @media (prefers-reduced-motion: reduce) { .run i { width: 100%; animation: none; } }
`

/**
 * 在点击当下打开支付窗口，避免被浏览器拦截；被拦截时返回 null。
 * 支付信息要等接口返回，这段时间窗口里先放过渡页，不让用户对着一张白页。
 */
export function openPayWindow(): Window | null {
  const win = window.open('', PAY_WINDOW)
  if (!win) return null
  try {
    const doc = win.document
    const el = (tag: string, text = '', className = '') => {
      const node = doc.createElement(tag)
      node.textContent = text
      if (className) node.className = className
      return node
    }
    const viewport = doc.createElement('meta')
    viewport.name = 'viewport'
    viewport.content = 'width=device-width, initial-scale=1'
    const run = el('div', '', 'run')
    run.append(el('i'))
    doc.documentElement.lang = 'zh-CN'
    doc.title = '正在打开支付页 | 玩集 TOYSPACE'
    doc.head.replaceChildren(viewport, el('style', css), el('title', doc.title))
    doc.body.replaceChildren(
      el('p', '玩集 TOYSPACE', 'brand'),
      el('h1', '正在打开支付页'),
      el('p', '马上跳转到支付宝，请不要关闭这个页面。', 'tip'),
      run,
    )
  } catch {
    // 窗口里还是上一次的支付页（跨域，不能改），等表单提交后会直接换掉
  }
  return win
}
