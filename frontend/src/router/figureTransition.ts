import { nextTick } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'

/**
 * 货架和商品页之间，让同一张手办图从卡片放大成主图、返回时缩回去。
 * 浏览器不支持 View Transitions、用户要求减少动效、或图不在屏幕里时，照常走 App 里的淡入。
 */
const NAME = 'figure'

function inView(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
}

export function setupFigureTransition(router: Router) {
  // 首页同一件商品可能有两张卡（主视觉和货架），记住点的是第几张
  let clicked: { id: string; index: number } | null = null

  const cards = (id: string) =>
    [...document.querySelectorAll<HTMLElement>('main a.box')].filter((a) => a.getAttribute('href')?.endsWith(`/products/${id}`))
  function cardImage(id: string) {
    const list = cards(id)
    const first = clicked?.id === id ? list[clicked.index] : undefined
    const card = [first, ...list].find((el) => el && inView(el))
    return card?.querySelector<HTMLElement>('.window img') ?? null
  }
  function mainImage() {
    const el = document.querySelector<HTMLElement>('.gallery .main')
    return el && inView(el) ? el : null
  }
  const productId = (to: RouteLocationNormalized) => (to.name === 'product' ? String(to.params.goodsId) : null)

  document.addEventListener(
    'click',
    (e) => {
      const card = (e.target as Element).closest?.<HTMLElement>('main a.box')
      const id = card?.getAttribute('href')?.split('/products/')[1]
      if (card && id) clicked = { id, index: cards(id).indexOf(card) }
    },
    true,
  )

  let landed: (() => void) | null = null

  router.beforeResolve((to, from) => {
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const toId = productId(to)
    const fromId = productId(from)
    if (toId === fromId) return
    const source = toId ? cardImage(toId) : mainImage()
    if (!source) return

    return new Promise<void>((resolve) => {
      const root = document.documentElement
      const named: HTMLElement[] = []
      const name = (el: HTMLElement | null) => {
        if (!el) return
        el.style.setProperty('view-transition-name', NAME)
        named.push(el)
      }
      name(source)
      root.classList.add('figure-morph')
      const transition = document.startViewTransition(async () => {
        const done = new Promise<void>((r) => (landed = r))
        resolve()
        await done
        // 等新页面渲染，并等路由把滚动位置放好
        await nextTick()
        await new Promise((r) => setTimeout(r))
        source.style.removeProperty('view-transition-name')
        name(toId ? mainImage() : fromId ? cardImage(fromId) : null)
      })
      // 标签页切到后台等情况会跳过动画，页面照常切换
      transition.ready.catch(() => {})
      transition.finished
        .catch(() => {})
        .finally(() => {
          named.forEach((el) => el.style.removeProperty('view-transition-name'))
          root.classList.remove('figure-morph')
        })
    })
  })

  const release = () => {
    landed?.()
    landed = null
  }
  router.afterEach(release)
  router.onError(release)
}
