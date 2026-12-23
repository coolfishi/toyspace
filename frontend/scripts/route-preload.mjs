/**
 * 构建时在首页 HTML 里放一小段脚本：按当前地址提前下载这一页的代码、样式和主图，
 * 不用等主脚本下载、执行完才知道要哪些文件。
 */
const VIEWS = { home: 'HomeView', product: 'ProductDetailView', login: 'LoginView', orders: 'OrdersView' }

/** 在浏览器里执行，会原样写进页面；只用老手机也认识的写法 */
export function preloadForPath(base, files, path) {
  if (path.indexOf(base) !== 0) return []
  const rest = path.slice(base.length).replace(/\/$/, '')
  const product = /^products\/([A-Z]{2}-\d{2})$/.exec(rest)
  const view = product ? 'product' : rest === '' ? 'home' : rest
  const list = Object.prototype.hasOwnProperty.call(files, view) ? files[view].slice() : []
  if (product) list.push('art/' + product[1] + '-1.webp')
  // 首屏的三件，和 HomeView 里的 heroProducts 一致。登录页的配图不提前，会拖慢表单出来
  if (view === 'home') list.push('art/JJ-01-1.webp', 'art/NR-01-1.webp', 'art/JJ-02-1.webp')
  return list
}

function insert(base, files, pick) {
  pick(base, files, location.pathname).forEach(function (f) {
    const l = document.createElement('link')
    const js = /\.js$/.test(f)
    l.rel = js ? 'modulepreload' : 'preload'
    if (/\.css$/.test(f)) l.as = 'style'
    if (/\.webp$/.test(f)) {
      l.as = 'image'
      // 商品页的主图最要紧；其他页的配图排在脚本后面
      if (/products\//.test(location.pathname)) l.setAttribute('fetchpriority', 'high')
    } else l.crossOrigin = ''
    l.href = base + f
    document.head.appendChild(l)
  })
}

export function routePreload() {
  let base = '/'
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
