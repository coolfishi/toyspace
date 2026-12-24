/**
 * 生成扫码登录后公众号回复的图文封面 public/wechat/{welcome,login}.jpg（900×383，公众号大图比例）。
 * 改了文案或图片之后重跑：node scripts/build-wechat-covers.mjs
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

const covers = [
  { file: 'welcome', title: '欢迎来到玩集', size: 74, note: '登录成功', figures: ['NR-01', 'JJ-01', 'JJ-02'] },
  { file: 'login', title: '登录成功', size: 108, note: '欢迎回来', figures: ['JJ-01'] },
]

await mkdir(`${root}public/wechat`, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 900, height: 383 } })
for (const c of covers) {
  const many = c.figures.length > 1
  const figures = await Promise.all(
    c.figures.map(async (id, i) => {
      const bar = id.startsWith('NR') ? '#f06a1a' : '#2d2f8c'
      const place = many
        ? `right:${[262, 142, 22][i]}px;top:${[92, 66, 92][i]}px;width:138px;height:226px;transform:rotate(${[-5, 0, 5][i]}deg);z-index:${i === 1 ? 2 : 1}`
        : 'right:84px;top:34px;width:226px;height:316px;transform:rotate(4deg)'
      return `<div class="box" style="${place};--bar:${bar}"><img src="${await data(`public/art/${id}-1.webp`, 'image/webp')}"></div>`
    }),
  )
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    ${titleCss}
    @font-face { font-family: Anton; src: url(${anton}) }
    * { box-sizing: border-box; margin: 0 }
    body { position: relative; width: 900px; height: 383px; overflow: hidden; background: #ffd92e; color: #161a3a; font-family: 'ZCOOL QingKe HuangYou' }
    .dots { position: absolute; inset: 0; background: radial-gradient(#f5a623 2.6px, transparent 3px) 0 0 / 15px 15px; -webkit-mask-image: linear-gradient(100deg, transparent 45%, #000) }
    .text { position: absolute; left: 44px; top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: center; align-items: flex-start }
    .brand { display: flex; align-items: baseline; gap: 11px; padding: 8px 15px 10px; border-radius: 10px; background: #161a3a; color: #fff; font-size: 27px }
    .brand b { color: #ffd92e; font: 20px Anton }
    h1 { margin: 24px 0 20px; font-size: ${c.size}px; font-weight: 400; line-height: 1.08; white-space: nowrap }
    .note { display: flex; align-items: center; gap: 10px; font-size: 30px }
    .box { position: absolute; padding: 26px 8px 8px; border-radius: 13px; background: linear-gradient(var(--bar) 18px, #fff 18px); box-shadow: 0 18px 28px -10px rgb(22 26 58 / .45) }
    img { display: block; width: 100%; height: 100%; border-radius: 8px; object-fit: cover; object-position: center 30% }
  </style><div class="dots"></div>
  <div class="text"><p class="brand">玩集 <b>TOYSPACE</b></p><h1>${c.title}</h1>
  <p class="note"><svg width="34" height="34" viewBox="0 0 34 34"><circle cx="17" cy="17" r="17" fill="#17704b"/><path d="m9.5 17.5 5 5 10-11" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${c.note}</p></div>
  ${figures.join('')}`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${root}public/wechat/${c.file}.jpg`, type: 'jpeg', quality: 88 })
}
await browser.close()
console.log(`已生成 ${covers.length} 张`)
