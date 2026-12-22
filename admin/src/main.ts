import '@fontsource/anton/latin-400.css'
import './assets/fonts/title-subset.css'
import '@fontsource-variable/bricolage-grotesque/wdth.css'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import { handleUnauthorized, session } from './api'
import App from './App.vue'
import { vCards } from './cards'
import { setupLoadFailure } from './router/loadFailure'
import { preloadPages, setupRouteProgress } from './router/routeProgress'
import { toast } from './toast'
import './styles/base.css'

const router = createRouter({
  history: createWebHistory('/admin'),
  // 返回时回到原位（列表要等数据，由 listQuery 的 rememberList 补一次），换页从头看起
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: 0 }),
  routes: [
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { title: '登录', public: true } },
    { path: '/', name: 'overview', component: () => import('./views/OverviewView.vue'), meta: { title: '概览' } },
    { path: '/products', name: 'products', component: () => import('./views/ProductsView.vue'), meta: { title: '商品' } },
    { path: '/activities', name: 'activities', component: () => import('./views/ActivitiesView.vue'), meta: { title: '拼团活动' } },
    { path: '/teams', name: 'teams', component: () => import('./views/TeamsView.vue'), meta: { title: '拼团队伍' } },
    { path: '/trace', name: 'trace', component: () => import('./views/TraceView.vue'), meta: { title: '链路追踪' } },
    { path: '/orders', name: 'orders', component: () => import('./views/OrdersView.vue'), meta: { title: '商城订单' } },
    { path: '/switches', name: 'switches', component: () => import('./views/SwitchesView.vue'), meta: { title: '运行开关' } },
    { path: '/notify', name: 'notify', component: () => import('./views/NotifyView.vue'), meta: { title: '通知任务' } },
    { path: '/:p(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to) => {
  if (!to.meta.public && !session.token) return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  if (to.name === 'login' && session.token) return '/'
})
router.afterEach((to) => {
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

setupLoadFailure(router, (text) => toast(text, 'error'))
setupRouteProgress(router)

const app = createApp(App).directive('cards', vCards).use(router)
// iOS Safari 要有触摸监听才会应用 :active，按下的反馈靠它
document.addEventListener('touchstart', () => {}, { passive: true })
// 等首个页面的脚本到了再换掉启动画面；加载失败也照常挂载
const mount = () => app.mount('#app')
router.isReady().then(mount, mount)
preloadPages(router)

// 标题用到的字都在 title-subset 里；整套字体只给以后新出现的字兜底，
// 光声明就有六十多 KB，等页面显示后再加载，不拖慢首屏
const loadFallbackFont = () => void import('@fontsource/zcool-qingke-huangyou/400.css').catch(() => {})
if (document.readyState === 'complete') loadFallbackFont()
else window.addEventListener('load', loadFallbackFont, { once: true })
