import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { createAppRouter } from './router'
import { setupFigureTransition } from './router/figureTransition'
import { setupLoadFailure } from './router/loadFailure'
import { preloadPages, setupRouteProgress } from './router/routeProgress'
import { rememberScrollOnLeave } from './router/reloadScroll'
import { skipDropAfterBoot } from './router/bootHandoff'
import { setupBrokenImages } from './utils/brokenImage'
import { setupKeepFocus } from './utils/focusBack'
import { useToastStore } from './stores/toast'
import { setupTheme } from './theme'
import './assets/fonts/title-subset.css'
import '@fontsource/anton/latin-400.css'
import './styles/base.css'
import './styles/boot.css'

setupTheme()
const app = createApp(App)
app.use(createPinia())
rememberScrollOnLeave()
const router = createAppRouter()
setupFigureTransition(router)
setupLoadFailure(router, (text) => useToastStore().show(text, 'error'))
setupRouteProgress(router)
setupBrokenImages()
setupKeepFocus()
app.use(router)
// iOS Safari 要有触摸监听才会应用 :active，按下的反馈靠它
document.addEventListener('touchstart', () => {}, { passive: true })
// 等首个页面的脚本到了再换掉启动画面，中间不出现空白页；加载失败也照常挂载
const mount = () => {
  skipDropAfterBoot(router)
  app.mount('#app')
}
router.isReady().then(mount, mount)
preloadPages(router)
