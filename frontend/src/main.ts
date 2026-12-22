import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { createAppRouter } from './router'
import { setupFigureTransition } from './router/figureTransition'
import { setupLoadFailure } from './router/loadFailure'
import { preloadPages, setupRouteProgress } from './router/routeProgress'
import { rememberScrollOnLeave } from './router/reloadScroll'
import { useToastStore } from './stores/toast'
import './assets/fonts/title-subset.css'
import '@fontsource/anton/latin-400.css'
import './styles/base.css'

const app = createApp(App)
app.use(createPinia())
rememberScrollOnLeave()
const router = createAppRouter()
setupFigureTransition(router)
setupLoadFailure(router, (text) => useToastStore().show(text, 'error'))
setupRouteProgress(router)
app.use(router)
// iOS Safari 要有触摸监听才会应用 :active，按下的反馈靠它
document.addEventListener('touchstart', () => {}, { passive: true })
// 等首个页面的脚本到了再换掉启动画面，中间不出现空白页；加载失败也照常挂载
const mount = () => app.mount('#app')
router.isReady().then(mount, mount)
preloadPages(router)

// 标题用到的字都在 title-subset 里；整套字体只给以后新出现的字兜底，
// 光声明就有六十多 KB，等页面显示后再加载，不拖慢首屏
const loadFallbackFont = () => void import('@fontsource/zcool-qingke-huangyou/400.css').catch(() => {})
if (document.readyState === 'complete') loadFallbackFont()
else window.addEventListener('load', loadFallbackFont, { once: true })
