/**
 * 生成每件商品的分享卡片 public/share/<编号>.jpg（1200×630）。
 * 商品名、图片或系列变了之后重跑：node scripts/build-share-cards.mjs
 */
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { loadProducts } from './product-pages.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const data = async (path, type) => `data:${type};base64,${(await readFile(root + path)).toString('base64')}`

const titleFont = await data('src/assets/fonts/title-subset.woff2', 'font/woff2')
const anton = await data('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2', 'font/woff2')
const products = await loadProducts()

await mkdir(`${root}public/share`, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
for (const p of products) {
  const parts = p.name.split(' ')
  const name = parts.pop()
  const [bar, ink] = p.category === 'naruto' ? ['#f06a1a', '#161a3a'] : ['#2d2f8c', '#fff']
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: Title; src: url(${titleFont}) }
    @font-face { font-family: Anton; src: url(${anton}) }
    * { box-sizing: border-box; margin: 0 }
    body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #ffd92e; color: #161a3a; font-family: 'Noto Sans CJK SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif }
    .dots { position: absolute; inset: 0; background: radial-gradient(#f5a623 3.2px, transparent 3.6px) 0 0 / 18px 18px; -webkit-mask-image: linear-gradient(100deg, transparent 45%, #000) }
    .text { position: absolute; left: 64px; top: 0; bottom: 0; width: 640px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start }
    .brand { display: flex; align-items: baseline; gap: 14px; margin-bottom: 40px; padding: 12px 20px 14px; border-radius: 12px; background: #161a3a; color: #fff; font: 34px Title }
    .brand b { color: #ffd92e; font: 24px Anton }
    .line { font: 34px Anton, Title; letter-spacing: .02em }
    h1 { margin: 6px 0 22px; font: ${name.length > 4 ? 118 : 138}px/1.08 Title; white-space: nowrap }
    .tag { font-size: 29px; line-height: 1.5 }
    .box { position: absolute; right: 92px; top: 50px; width: 356px; height: 530px; padding: 0 14px 14px; border-radius: 18px; background: #fff; box-shadow: 0 26px 40px -14px rgb(22 26 58 / .45); transform: rotate(4deg); overflow: hidden }
    .bar { margin: 0 -14px 14px; padding: 12px 18px; background: ${bar}; color: ${ink}; font: 25px/1.3 Anton, Title }
    img { display: block; width: 100%; height: 443px; border-radius: 12px; object-fit: cover; object-position: center 30% }
  </style><div class="dots"></div>
  <div class="text"><p class="brand">玩集 <b>TOYSPACE</b></p><p class="line">${parts.join(' ')}</p><h1>${name}</h1><p class="tag">${p.tagline}。<br>拉上朋友，按拼团价买。</p></div>
  <div class="box"><p class="bar">${parts.join(' ')}</p><img src="${await data(`public/art/${p.id}-1.webp`, 'image/webp')}"></div>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${root}public/share/${p.id}.jpg`, type: 'jpeg', quality: 84 })
}
await browser.close()
console.log(`已生成 ${products.length} 张`)
