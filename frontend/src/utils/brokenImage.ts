/**
 * 商品图没加载出来：不露出浏览器的破图图标，只留模糊小样；
 * 过几秒自动再试两次，恢复联网时也再试。大图查看另有自己的提示。
 */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
const WAITS = [3000, 10000]

const broken = new Map<HTMLImageElement, string>()
const tries = new WeakMap<HTMLImageElement, { src: string; n: number }>()

function retry(img: HTMLImageElement) {
  const src = broken.get(img)
  broken.delete(img)
  // 已经离开页面，或这期间换成了别的图
  if (src && img.isConnected && img.src === BLANK) img.src = src
}

export function setupBrokenImages() {
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target
      if (!(img instanceof HTMLImageElement) || !img.src.includes('/art/') || img.dataset.ownError !== undefined) return
      const src = img.src
      const last = tries.get(img)
      const n = last?.src === src ? last.n : 0
      tries.set(img, { src, n: n + 1 })
      broken.set(img, src)
      img.src = BLANK
      if (n < WAITS.length) setTimeout(retry, WAITS[n], img)
    },
    true,
  )
  window.addEventListener('online', () => [...broken.keys()].forEach(retry))
}
