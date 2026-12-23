/**
 * 构建时在首页 HTML 里放一小段脚本：按当前地址提前下载这一页的代码和样式，
 * 不用等主脚本下载、执行完才知道要哪些文件。
 */
const VIEWS = {
  overview: 'OverviewView',
  login: 'LoginView',
  products: 'ProductsView',
  activities: 'ActivitiesView',
  teams: 'TeamsView',
  orders: 'OrdersView',
  trace: 'TraceView',
  switches: 'SwitchesView',
  notify: 'NotifyView',
}

/** 在浏览器里执行，会原样写进页面；只用老手机也认识的写法。没登录时任何地址都会转去登录 */
export function preloadForPath(files, path, signedIn) {
  const rest = path.replace(/^\/admin\/?/, '').replace(/\/$/, '')
  const known = rest !== 'login' && Object.prototype.hasOwnProperty.call(files, rest)
  return files[!signedIn ? 'login' : known ? rest : 'overview']
}

function insert(base, files, pick) {
  let signedIn = false
  try {
    signedIn = !!localStorage.getItem('toyspace.admin.token')
  } catch (e) {
    /* 存储不可用就当没登录 */
  }
  pick(files, location.pathname, signedIn).forEach(function (f) {
    const l = document.createElement('link')
    const js = /\.js$/.test(f)
    l.rel = js ? 'modulepreload' : 'preload'
    if (/\.css$/.test(f)) l.as = 'style'
    l.crossOrigin = ''
    l.href = base + f
    document.head.appendChild(l)
  })
}

export function routePreload() {
  let base = '/admin/'
  return {
    name: 'route-preload',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle, chunk: entry }) {
        if (!bundle || !entry) return
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
        /** 一个页面要的全部文件，入口已经带上的不重复 */
        const collect = (chunk, seen = new Set()) => {
          if (!chunk || seen.has(chunk.fileName) || chunk.fileName === entry.fileName) return seen
          seen.add(chunk.fileName)
          for (const css of chunk.viteMetadata?.importedCss ?? []) seen.add(css)
          for (const f of chunk.imports) collect(bundle[f], seen)
          return seen
        }
        const files = {}
        for (const [key, name] of Object.entries(VIEWS)) {
          const view = chunks.find((c) => c.facadeModuleId?.endsWith(`/views/${name}.vue`))
          if (!view) throw new Error(`找不到页面 ${name}`)
          files[key] = [...collect(view)]
        }
        return [{ tag: 'script', children: `(${insert})(${JSON.stringify(base)},${JSON.stringify(files)},${preloadForPath})`, injectTo: 'head' }]
      },
    },
  }
}
