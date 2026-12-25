import { computed, ref } from 'vue'

/** 外观：默认跟随系统，也可以固定成浅色或深色。index.html 里有一段同样的判断，首屏不会先闪一下白 */
export type Theme = 'auto' | 'light' | 'dark'
export const THEME_KEY = 'toyspace.theme'
const NAMES: Record<Theme, string> = { auto: '跟随系统', light: '浅色', dark: '深色' }

const system = () => window.matchMedia?.('(prefers-color-scheme: dark)')

export const toTheme = (v: unknown): Theme => (v === 'light' || v === 'dark' ? v : 'auto')
/** 点一下换下一种：先换成和系统相反的，画面当场就变，不会像没点上 */
export function nextTheme(t: Theme, systemDark = !!system()?.matches): Theme {
  const order: Theme[] = systemDark ? ['auto', 'light', 'dark'] : ['auto', 'dark', 'light']
  return order[(order.indexOf(t) + 1) % order.length]!
}

function read(): Theme {
  try {
    return toTheme(localStorage.getItem(THEME_KEY))
  } catch {
    return 'auto'
  }
}

export const theme = ref<Theme>(read())
export const themeName = computed(() => NAMES[theme.value])

function paint() {
  const dark = theme.value === 'dark' || (theme.value === 'auto' && !!system()?.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  // 手机浏览器地址栏的颜色，跟着顶栏走
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#080a1c' : '#161a3a')
}

export function setTheme(t: Theme) {
  theme.value = t
  try {
    if (t === 'auto') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, t)
  } catch {
    /* 存不下就只管这一次 */
  }
  paint()
}

/** 系统到晚上自动变深、别的标签页里改了，这里都跟着变 */
export function setupTheme() {
  paint()
  system()?.addEventListener?.('change', paint)
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY && e.key !== null) return
    theme.value = read()
    paint()
  })
}
