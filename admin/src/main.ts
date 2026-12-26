import '@fontsource/anton/latin-400.css'
import './assets/fonts/title-subset.css'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import { followOtherTabs, handleUnauthorized, session } from './api'
import { setupKeepFocus } from './focusBack'
import App from './App.vue'
import { vCards, vFit } from './cards'
import { setupTabMemory, tabTop } from './listQuery'
import { setupBackClose } from './router/backClose'
import { setupDoubleTap } from './router/doubleTap'
import { setupFocusReturn } from './router/focusReturn'
import { setupLoadFailure } from './router/loadFailure'
import { preloadPages, setupRouteProgress } from './router/routeProgress'
import { setupTheme } from './theme'
import { toast } from './toast'
import './styles/base.css'
import './styles/boot.css'

const history = createWebHistory('/admin')
const router = createRouter({
  history,
  // 返回时回到原位（列表要等数据，由 listQuery 的 rememberList 补一次），手机切标签回来也是；其余换页从头看起
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: tabTop() }),
  routes: [
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { title: '登录', public: true } },
    { path: '/', name: 'overview', component: () => import('./views/OverviewView.vue'), meta: { title: '概览' } },
    { path: '/products', name: 'products', component: () => import('./views/ProductsView.vue'), meta: { title: '商品' } },
    { path: '/activities', name: 'activities', component: () => import('./views/ActivitiesView.vue'), meta: { title: '拼团活动' } },
    { path: '/teams', name: 'teams', component: () => import('./views/TeamsView.vue'), meta: { title: '拼团队伍', list: true } },
    { path: '/trace', name: 'trace', component: () => import('./views/TraceView.vue'), meta: { title: '链路追踪' } },
    { path: '/orders', name: 'orders', component: () => import('./views/OrdersView.vue'), meta: { title: '商城订单', list: true } },
    { path: '/switches', name: 'switches', component: () => import('./views/SwitchesView.vue'), meta: { title: '运行开关' } },
    { path: '/notify', name: 'notify', component: () => import('./views/NotifyView.vue'), meta: { title: '通知任务', list: true } },
    { path: '/:p(.*)*', redirect: '/' },
  ],
})

setupTheme()
setupBackClose(router, history)
setupFocusReturn(router)
setupKeepFocus()
setupDoubleTap(router)
router.beforeEach((to) => {
  if (!to.meta.public && !session.token) return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  if (to.name === 'login' && session.token) return '/'
})
setupTabMemory(router)
router.afterEach((to, _from, failure) => {
  if (failure) return
  // 首页地址统一为 /admin（不带结尾斜杠）
  if (window.location.pathname === '/admin/') {
    window.history.replaceState(window.history.state, '', '/admin' + window.location.search + window.location.hash)
  }
  document.title = `${String(to.meta.title ?? '')} | 玩集管理台`
})

handleUnauthorized(() => {
  const current = router.currentRoute.value
  if (current.name !== 'login') router.push({ name: 'login', query: { redirect: current.fullPath } })
})

followOtherTabs((signedIn) => {
  const { name, fullPath, query, meta } = router.currentRoute.value
  if (!signedIn && !meta.public) router.replace({ name: 'login', query: { redirect: fullPath } })
  // 几个页面一起失效时，登录一个就够了
  if (signedIn && name === 'login') {
    const to = query.redirect
    router.replace(typeof to === 'string' && to.startsWith('/') && !to.startsWith('//') ? to : '/')
  }
})

setupLoadFailure(router, (text) => toast(text, 'error'))
setupRouteProgress(router)

const app = createApp(App).directive('cards', vCards).directive('fit', vFit).use(router)
// iOS Safari 要有触摸监听才会应用 :active，按下的反馈靠它
document.addEventListener('touchstart', () => {}, { passive: true })
// 等首个页面的脚本到了再换掉启动画面；加载失败也照常挂载
const mount = () => app.mount('#app')
router.isReady().then(mount, mount)
preloadPages(router)
