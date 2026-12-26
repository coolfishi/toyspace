import { expect, test } from '@playwright/test'

test('透视模式：?xray=1 打开，下单链路逐步出现在面板里，可关闭', async ({ page }) => {
  await page.goto('login')
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.goto('login?xray=1')
  const panel = page.getByRole('complementary', { name: '透视' })
  await expect(panel).toBeVisible()
  await expect(panel.getByText('演示站：请求在本地模拟')).toBeVisible()

  await page.getByRole('button', { name: '用体验账号登录' }).click()
  await expect(page).not.toHaveURL(/\/login/)

  // 刷新 / 跳转后开关保持
  await page.goto('products/NR-02')
  await expect(panel.getByRole('button', { name: /拼团价试算/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '规则树试算' })).toBeVisible()

  await page.locator('.buy').getByRole('button', { name: /发起拼团/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /确认开团/ }).click()

  // 锁单条目自动展开，能看到责任链里的 Redis 名额过滤器
  const lock = panel.getByRole('listitem').filter({ has: page.getByRole('button', { name: /拼团锁单/ }) })
  await expect(lock.getByText('TeamStockOccupyRuleFilter', { exact: true })).toBeVisible()

  // 换到收银台后的 400 毫秒内点击会被防连点挡掉，脚本点得比人快，等过这一下
  await expect(dialog.getByRole('button', { name: /确认支付/ })).toBeVisible()
  await page.waitForTimeout(500)
  await dialog.getByRole('button', { name: /确认支付/ }).click()
  await expect(panel.getByRole('button', { name: /付款到账/ })).toBeVisible()
  await expect(panel.locator('[aria-current="step"]')).toHaveText(/结算/)

  // 弹窗打开时面板在遮罩之上，仍可操作；关掉弹窗后用页头开关重新打开
  // 刚开的团还缺人：主按钮是邀请朋友，弹窗用右上角关闭
  await expect(dialog.getByRole('button', { name: '邀请朋友' })).toBeVisible()
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(dialog).toBeHidden()
  // 已经在等人的团：页面主推邀请朋友，开团退到次要位置
  await expect(page.locator('.buy .btn-primary')).toHaveText(/邀请朋友，还差 \d+ 人/)
  await expect(page.locator('.buy').getByRole('button', { name: /再开一团/ })).toBeVisible()
  await page.getByRole('button', { name: '关闭透视模式' }).click()
  await expect(panel).toBeHidden()
  await expect(page.getByRole('button', { name: '规则树试算' })).toBeHidden()
  await page.getByRole('button', { name: /透视/ }).first().click()
  await expect(panel).toBeVisible()
})

test('手机上点“透视”直接展开面板，收起后留一个小按钮', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('')
  await page.getByRole('button', { name: /透视/ }).first().click()
  const panel = page.getByRole('complementary', { name: '透视' })
  await expect(panel).toContainText('打开一件商品看拼团价')
  await panel.getByRole('button', { name: '收起' }).click()
  await expect(panel).toBeHidden()
  const eye = page.getByRole('button', { name: '展开透视面板' })
  await expect(eye).toBeFocused()
  await eye.click()
  await expect(panel.getByRole('button', { name: '收起' })).toBeFocused()
})

test('手机横屏：面板压着页面右边，点一下页面就收起，那一下照常生效', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 })
  await page.goto('')
  await page.getByRole('button', { name: /透视/ }).first().click()
  const panel = page.getByRole('complementary', { name: '透视' })
  await expect(panel).toBeVisible()
  await page.getByRole('link', { name: '看全部手办' }).or(page.getByRole('button', { name: '看全部手办' })).click()
  await expect(panel).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
})
