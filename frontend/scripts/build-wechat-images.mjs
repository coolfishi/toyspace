/**
 * 生成扫码登录后公众号回复的图片 mall/assets/login-{welcome,back}.jpg（800×1000）。
 * 聊天里显示得比较小，字要大。改了文案或图片之后重跑：node scripts/build-wechat-images.mjs
 */
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('..', import.meta.url))
const data = async (path, type) => `data:${type};base64,${(await readFile(root + path)).toString('base64')}`

const anton = await data('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2', 'font/woff2')
// 封面上的字不在站内标题子集里，用完整字体；它按字符范围拆成了很多份，逐份内嵌
const zcool = 'node_modules/@fontsource/zcool-qingke-huangyou/'
let titleCss = await readFile(`${root}${zcool}index.css`, 'utf8')
for (const [src, file] of [...titleCss.matchAll(/url\(\.\/(files\/[^)]+\.woff2)\)/g)]) {
  titleCss = titleCss.replace(src, `url(${await data(zcool + file, 'font/woff2')})`)
}

const images = [
  { file: 'login-welcome', title: ['欢迎来到', '玩集'], size: 168, figures: ['NR-01', 'JJ-01', 'JJ-02'] },
  { file: 'login-back', title: ['登录成功'], size: 184, figures: ['JJ-01'] },
]

const out = fileURLToPath(new URL('../../mall/assets/', import.meta.url))
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 800, height: 1000 } })
for (const c of images) {
  const many = c.figures.length > 1
  const figures = await Promise.all(
    c.figures.map(async (id, i) => {
      const bar = id.startsWith('NR') ? '#f06a1a' : '#2d2f8c'
      const place = many
        ? `left:${[44, 270, 496][i]}px;top:${[490, 456, 490][i]}px;width:260px;height:350px;transform:rotate(${[-5, 0, 5][i]}deg);z-index:${i === 1 ? 2 : 1}`
        : 'left:200px;top:352px;width:400px;height:480px;transform:rotate(3deg)'
      return `<div class="box" style="${place};--bar:${bar}"><img src="${await data(`public/art/${id}-1.webp`, 'image/webp')}"></div>`
    }),
  )
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    ${titleCss}
    @font-face { font-family: Anton; src: url(${anton}) }
    * { box-sizing: border-box; margin: 0 }
    body { position: relative; width: 800px; height: 1000px; overflow: hidden; background: #ffd92e; color: #161a3a; font-family: 'ZCOOL QingKe HuangYou' }
    .dots { position: absolute; inset: 0; background: radial-gradient(#f5a623 4px, transparent 4.5px) 0 0 / 24px 24px; -webkit-mask-image: linear-gradient(transparent 30%, #000) }
    .brand { position: absolute; left: 44px; top: 40px; display: flex; align-items: baseline; gap: 14px; padding: 10px 20px 13px; border-radius: 13px; background: #161a3a; color: #fff; font-size: 40px }
    .brand b { color: #ffd92e; font: 30px Anton }
    h1 { position: absolute; left: 40px; top: ${many ? 122 : 136}px; font-size: ${c.size}px; font-weight: 400; line-height: 1; white-space: nowrap }
    .box { position: absolute; padding: 40px 12px 12px; border-radius: 20px; background: linear-gradient(var(--bar) 28px, #fff 28px); box-shadow: 0 26px 40px -14px rgb(22 26 58 / .5) }
    img { display: block; width: 100%; height: 100%; border-radius: 12px; object-fit: cover; object-position: center 30% }
    .foot { position: absolute; inset: auto 0 0; z-index: 3; display: flex; align-items: center; justify-content: center; gap: 20px; height: 138px; background: #161a3a; color: #fff; font-size: 62px }
  </style><div class="dots"></div>
  <p class="brand">玩集 <b>TOYSPACE</b></p><h1>${c.title.join('<br>')}</h1>${figures.join('')}
  <p class="foot"><svg width="62" height="62" viewBox="0 0 34 34"><circle cx="17" cy="17" r="17" fill="#ffd92e"/><path d="m9.5 17.5 5 5 10-11" fill="none" stroke="#161a3a" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/></svg>${many ? '已登录，回到网页继续' : '回到网页继续逛'}</p>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${out}${c.file}.jpg`, type: 'jpeg', quality: 88 })
}
await browser.close()
console.log(`已生成 ${images.length} 张`)
