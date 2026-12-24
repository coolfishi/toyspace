/**
 * 生成扫码登录后公众号回复的图片 mall/assets/login-*.jpg（900×720）：
 * welcome / back 是通用的；<商品编号> 给从商品页来的人，<商品编号>-join 给受朋友邀请参团的人。
 * 整张卡片画在一张图里：上面封面，下面标题和说明。微信的链接卡片只有小方图，做不出这种样式。
 * 聊天里显示得比较小，字要大。改了文案或图片之后重跑：node scripts/build-wechat-images.mjs
 */
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { loadProducts } from './product-pages.mjs'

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
  { file: 'login-welcome', cover: '欢迎来到玩集', size: 82, title: '你已登录成功', note: '回到刚才的网页，接着开团、参团', figures: ['NR-01', 'JJ-01', 'JJ-02'] },
  { file: 'login-back', cover: '登录成功', size: 126, title: '欢迎回来', note: '回到刚才的网页，接着开团、参团', figures: ['JJ-01'] },
]
// 特写里脸的高低不同，裁成方的要对准脸
const face = { 'NR-01': '18%', 'NR-02': '4%', 'NR-03': '30%', 'JJ-01': '3%', 'JJ-02': '4%', 'JJ-03': '6%' }
for (const p of await loadProducts()) {
  const name = p.name.split(' ').pop()
  const card = { cover: '登录成功', size: 104, hero: p.id }
  const file = `login-${p.id.replace('-', '')}`
  images.push(
    { ...card, file, title: `${name}在等你`, note: '回到刚才的网页，接着看这件手办' },
    { ...card, file: `${file}-join`, title: '朋友在等你参团', note: `回到网页，加入${name}的拼团` },
  )
}

const out = fileURLToPath(new URL('../../mall/assets/', import.meta.url))
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 900, height: 720 } })
for (const c of images) {
  const list = c.figures ?? []
  const many = list.length > 1
  const hero = c.hero && `<img class="hero" style="object-position:center ${face[c.hero] ?? '10%'}" src="${await data(`public/art/${c.hero}-3.webp`, 'image/webp')}">`
  const figures = await Promise.all(
    list.map(async (id, i) => {
      const bar = id.startsWith('NR') ? '#f06a1a' : '#2d2f8c'
      const place = many
        ? `right:${[252, 136, 20][i]}px;top:${[122, 88, 122][i]}px;width:138px;height:236px;transform:rotate(${[-5, 0, 5][i]}deg);z-index:${i === 1 ? 2 : 1}`
        : 'right:64px;top:40px;width:250px;height:350px;transform:rotate(4deg)'
      return `<div class="box" style="${place};--bar:${bar}"><img src="${await data(`public/art/${id}-1.webp`, 'image/webp')}"></div>`
    }),
  )
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    ${titleCss}
    @font-face { font-family: Anton; src: url(${anton}) }
    * { box-sizing: border-box; margin: 0 }
    body { width: 900px; height: 720px; overflow: hidden; background: #fff; color: #161a3a }
    .cover { position: relative; height: 430px; overflow: hidden; background: #ffd92e; font-family: 'ZCOOL QingKe HuangYou' }
    .dots { position: absolute; inset: 0; background: radial-gradient(#f5a623 3px, transparent 3.5px) 0 0 / 18px 18px; -webkit-mask-image: linear-gradient(100deg, transparent 45%, #000) }
    .text { position: absolute; left: 44px; top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 28px }
    .brand { display: flex; align-items: baseline; gap: 13px; padding: 9px 18px 12px; border-radius: 12px; background: #161a3a; color: #fff; font-size: 36px }
    .brand b { color: #ffd92e; font: 27px Anton }
    h1 { font-size: ${c.size}px; font-weight: 400; line-height: 1.08; white-space: nowrap }
    .box { position: absolute; padding: 26px 8px 8px; border-radius: 13px; background: linear-gradient(var(--bar) 18px, #fff 18px); box-shadow: 0 18px 28px -10px rgb(22 26 58 / .45) }
    .box img { display: block; width: 100%; height: 100%; border-radius: 8px; object-fit: cover; object-position: center 30% }
    .hero { position: absolute; right: 0; top: 0; width: 440px; height: 430px; object-fit: cover; clip-path: polygon(64px 0, 100% 0, 100% 100%, 0 100%) }
    .info { display: flex; flex-direction: column; justify-content: center; gap: 18px; height: 290px; padding: 0 44px; font-family: 'Noto Sans CJK SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif }
    h2 { display: flex; align-items: center; gap: 20px; font-size: 72px; line-height: 1.2 }
    .info p { color: #565b76; font-size: 48px; line-height: 1.3; white-space: nowrap }
  </style>
  <div class="cover"><div class="dots"></div>${hero ?? ''}<div class="text"><p class="brand">玩集 <b>TOYSPACE</b></p><h1>${c.cover}</h1></div>${figures.join('')}</div>
  <div class="info"><h2><svg width="68" height="68" viewBox="0 0 34 34"><circle cx="17" cy="17" r="17" fill="#17704b"/><path d="m9.5 17.5 5 5 10-11" fill="none" stroke="#fff" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/></svg>${c.title}</h2><p>${c.note}</p></div>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${out}${c.file}.jpg`, type: 'jpeg', quality: 88 })
}
await browser.close()
console.log(`已生成 ${images.length} 张`)
