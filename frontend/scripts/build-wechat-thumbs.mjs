/**
 * 生成扫码登录后公众号卡片右侧的方形小图 mall/assets/login-{welcome,back}.jpg（300×300）。
 * 聊天里只有指甲盖大，所以只放人物和对勾，不放字。换图后重跑：node scripts/build-wechat-thumbs.mjs
 */
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = fileURLToPath(new URL('../../mall/assets/', import.meta.url))
const thumbs = [
  { file: 'login-welcome', art: 'NR-01-3', position: 'center 12%' },
  { file: 'login-back', art: 'JJ-01-3', position: 'center 8%' },
]

await mkdir(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 300, height: 300 } })
for (const t of thumbs) {
  const art = (await readFile(`${root}public/art/${t.art}.webp`)).toString('base64')
  await page.setContent(`<!doctype html><style>
    * { box-sizing: border-box; margin: 0 }
    body { width: 300px; height: 300px; overflow: hidden; border: 14px solid #ffd92e; background: #ffd92e }
    img { display: block; width: 272px; height: 272px; border-radius: 18px; object-fit: cover; object-position: ${t.position} }
    svg { position: absolute; right: 8px; bottom: 8px }
  </style><img src="data:image/webp;base64,${art}">
  <svg width="104" height="104" viewBox="0 0 34 34"><circle cx="17" cy="17" r="17" fill="#ffd92e"/><circle cx="17" cy="17" r="14" fill="#17704b"/><path d="m10.5 17.4 4.4 4.4 8.6-9.4" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`)
  await page.locator('img').evaluate((img) => img.decode())
  await page.screenshot({ path: `${out}${t.file}.jpg`, type: 'jpeg', quality: 82 })
}
await browser.close()
console.log(`已生成 ${thumbs.length} 张`)
