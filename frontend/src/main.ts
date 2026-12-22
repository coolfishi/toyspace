import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { createAppRouter } from './router'
import { setupFigureTransition } from './router/figureTransition'
import { rememberScrollOnLeave } from './router/reloadScroll'
import './assets/fonts/title-subset.css'
import '@fontsource/zcool-qingke-huangyou/400.css'
import '@fontsource/anton/latin-400.css'
import './styles/base.css'

const app = createApp(App)
app.use(createPinia())
rememberScrollOnLeave()
const router = createAppRouter()
setupFigureTransition(router)
app.use(router)
// 等首个页面的脚本到了再换掉启动画面，中间不出现空白页；加载失败也照常挂载
const mount = () => app.mount('#app')
router.isReady().then(mount, mount)
