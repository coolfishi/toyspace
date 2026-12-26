import { nextTick } from 'vue'
import { createRouter, createWebHistory, START_LOCATION, type RouterHistory } from 'vue-router'
import { findProduct, guessProduct } from '@/data/products'
import { useSessionStore } from '@/stores/session'
import { buriedTeamId } from '@/utils/invite'
import { setupBackClose } from './backClose'
import { setupDoubleTap } from './doubleTap'
import { setupFocusReturn } from './focusReturn'
import { holdScroll, takeReloadScroll } from './reloadScroll'
import { setupTabMemory, tabTop } from './tabMemory'

export function createAppRouter(history: RouterHistory = createWebHistory(import.meta.env.BASE_URL)) {
  const router = createRouter({
    history,
    routes: [
      { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
      {
        path: '/products/:goodsId',
        name: 'product',
        component: () => import('@/views/ProductDetailView.vue'),
        props: true,
        beforeEnter: (to) => {
          const id = String(to.params.goodsId)
          const meant = findProduct(id) ?? guessProduct(id)
          if (!meant) return
          const team = to.query.team ? null : buriedTeamId(id, to.query)
          if (meant.id === id && !team) return
          const query = team ? { ...Object.fromEntries(Object.entries(to.query).filter(([k]) => !/^team/i.test(k))), team } : to.query
          return { name: 'product', params: { goodsId: meant.id }, query, hash: to.hash, replace: true }
        },
      },
      // 链接只剩前半截：去货架上挑
      { path: '/products', redirect: { path: '/', hash: '#shelf' } },
      { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { title: '登录' } },
      {
        path: '/orders',
        name: 'orders',
        component: () => import('@/views/OrdersView.vue'),
        meta: { title: '我的订单', requiresAuth: true },
      },
      { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue'), meta: { title: '没有这个页面' } },
    ],
    async scrollBehavior(to, from, saved) {
      // 首次打开时页面要等路由就绪才挂载，先等它出来再量位置
      if (from === START_LOCATION) {
        await router.isReady()
        await nextTick()
        const reloaded = takeReloadScroll()
        if (reloaded) {
          holdScroll(reloaded.top)
          return reloaded
        }
      }
      if (saved) return saved
      // 首页筛选只是把条件写进地址，不是换页，留在原位
      if (to.path === from.path && window.history.state?.filtering) return false
      if (to.hash) {
        // 同页锚点平滑滚动；跨页直接到位
        const smooth = to.path === from.path && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        // 首页各区块自带上边距，贴着导航停；商品页留一点空
        const header = document.querySelector<HTMLElement>('header.bar')?.offsetHeight ?? 64
        // 电脑上商品页滚下去后，顶栏下面还有一条购买栏（条件和 ProductDetailView 的样式一致）
        const buyBar = to.name === 'product' && window.matchMedia?.('(min-width: 45.0625em) and (min-height: 561px)').matches ? 68 : 0
        const top = header + buyBar + (to.path === '/' ? 0 : 20)
        // 直接打开带锚点的地址：字体和队伍数据还没到，先对准，到了再跟着对准
        if (from === START_LOCATION) {
          holdScroll(() => {
            const el = document.getElementById(to.hash.slice(1))
            return el && router.currentRoute.value.fullPath === to.fullPath ? el.getBoundingClientRect().top + window.scrollY - top : null
          })
        }
        return { el: to.hash, top, behavior: smooth ? 'smooth' : 'auto' }
      }
      // 手机上切标签回来：停在离开时的位置，数据后到也跟着对准
      const top = from === START_LOCATION || to.path === from.path ? 0 : tabTop()
      if (top) holdScroll(top)
      return { top }
    },
  })

  setupBackClose(router, history)
  setupFocusReturn(router)
  setupDoubleTap(router)
  setupTabMemory(router)

  router.beforeEach((to) => {
    const session = useSessionStore()
    if (to.meta.requiresAuth && !session.isLoggedIn) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
    if (to.name === 'login' && session.isLoggedIn) {
      return typeof to.query.redirect === 'string' && to.query.redirect.startsWith('/') && !to.query.redirect.startsWith('//')
        ? to.query.redirect
        : '/'
    }
  })

  router.afterEach((to, from, failure) => {
    // 没走成，或只是同一页换了条件：标题不动（商品页的标题由它自己写）
    if (failure || to.path === from.path) return
    const title = typeof to.meta.title === 'string' ? to.meta.title : null
    document.title = title ? `${title} | 玩集 TOYSPACE` : '玩集 TOYSPACE'
  })

  return router
}
