import { ref } from 'vue'
import type { Router } from 'vue-router'

const KEY = 'toyspace.reload-for'

/** 第一个页面就没加载出来，屏幕上没有别的内容可看 */
export const firstPageFailed = ref(false)

/** 同一地址 15 秒内只自动刷新一次；记不下来（存储被禁用）就不刷新，免得反复刷 */
function mayReload(url: string): boolean {
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { url: string; at: number } | null
    if (last?.url === url && Date.now() - last.at < 15_000) return false
    sessionStorage.setItem(KEY, JSON.stringify({ url, at: Date.now() }))
    return true
  } catch {
    return false
  }
}

async function siteReachable(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { method: 'HEAD', cache: 'no-store' })).ok
  } catch {
    return false
  }
}

/**
 * 页面脚本没加载出来时的处理。
 * 网站更新后，旧标签页要的脚本已经不在服务器上：整页打开目标地址，拿到新版本；
 * 断网时整页刷新只会变成浏览器的报错页，所以先确认连得上，连不上就留在原页提示。
 */
export function setupLoadFailure(
  router: Router,
  notify: (text: string) => void,
  open: (url: string) => void = (url) => window.location.assign(url),
) {
  router.onError(async (error, to) => {
    if (!/import|module|preload|chunk/i.test(String(error?.message ?? error))) return
    const url = router.resolve(to.fullPath).href
    if ((await siteReachable(url)) && mayReload(url)) {
      open(url)
      // 只差锚点的地址不会真的重新加载
      if (url.split('#')[0] === window.location.pathname + window.location.search) window.location.reload()
      return
    }
    if (router.currentRoute.value.matched.length === 0) firstPageFailed.value = true
    else notify('页面没有加载出来，请检查网络后再试')
  })
  router.afterEach((_to, _from, failure) => {
    if (!failure) firstPageFailed.value = false
  })
}
