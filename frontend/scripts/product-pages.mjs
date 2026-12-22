import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 读取商品资料（products.ts 用到了路径别名和 import.meta.env，交给 vite 处理） */
export async function loadProducts() {
  const { createServer } = await import('vite')
  const src = fileURLToPath(new URL('../src', import.meta.url))
  const server = await createServer({
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    resolve: { alias: { '@': src } },
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    return (await server.ssrLoadModule(join(src, 'data/products.ts'))).products
  } finally {
    await server.close()
  }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** 把首页 HTML 的标题、简介和分享卡片换成这件商品的 */
export function productHtml(html, product) {
  const swap = (from, to) => {
    if (!from.test(html)) throw new Error(`index.html 里找不到 ${from}`)
    html = html.replace(from, () => to)
  }
  const meta = (attr, name, value) => swap(new RegExp(`<meta ${attr}="${name}" content="[^"]*" ?/?>`), `<meta ${attr}="${name}" content="${esc(value)}" />`)
  const detail = `${product.tagline}。拉上朋友，按拼团价买。`
  swap(/<title>[^<]*<\/title>/, `<title>${esc(product.name)} | 玩集 TOYSPACE</title>`)
  meta('name', 'description', detail)
  meta('property', 'og:type', 'product')
  meta('property', 'og:title', product.name)
  meta('property', 'og:description', detail)
  // 不写 og:url：有的应用会拿它替换原链接，邀请链接里的队伍号就丢了
  swap(/\s*<meta property="og:url"[^>]*>/, '')
  swap(/(?<=property="og:image" content="[^"]*\/)og\.jpg/, `share/${product.id}.jpg`)
  return html
}

/** 构建时给每件商品多出一份 products/<编号>.html；抓取分享卡片的程序不执行脚本，只看这份 */
export function productPages() {
  return {
    name: 'product-pages',
    apply: 'build',
    enforce: 'post',
    async writeBundle(options, bundle) {
      const html = String(bundle['index.html']?.source ?? '')
      if (!html) return
      const dir = join(options.dir, 'products')
      await mkdir(dir, { recursive: true })
      // 有了 products 目录，直接访问 /products 会被 Nginx 当成目录拒绝；放一份首页，仍由前端处理
      await writeFile(join(dir, 'index.html'), html)
      for (const p of await loadProducts()) await writeFile(join(dir, `${p.id}.html`), productHtml(html, p))
    },
  }
}
