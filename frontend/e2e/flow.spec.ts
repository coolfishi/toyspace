import { expect, test, type Page } from '@playwright/test'

async function fresh(page: Page, path = './') {
  await page.goto(path)
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.goto(path)
}

test('浏览筛选 → 登录 → 参团 → 模拟支付 → 订单 → 退单，刷新后保持', async ({ page }) => {
  await fresh(page)
  await expect(page.getByText('演示模式')).toBeVisible()

  // 搜索与筛选
  const search = page.getByRole('searchbox', { name: '搜索手办' })
  await search.fill('不存在的款式')
  await expect(page.getByText('没有和“不存在的款式”对得上的')).toBeVisible()
  await page.getByRole('button', { name: '看全部手办' }).click()
  await page.getByRole('button', { name: '咒术回战' }).click()
  await expect(page.locator('#shelf .grid .slot')).toHaveCount(3)
  await expect(page.locator('#shelf .grid .box.jjk')).toHaveCount(3)
  await page.getByRole('link', { name: /五条悟/ }).first().click()

  // 未登录点击参团 → 登录 → 回到商品页并恢复购买意图
  await expect(page.getByRole('heading', { level: 1, name: 'POP UP PARADE 五条悟' })).toBeVisible()
  await page.locator('#teams').getByRole('button', { name: '加入拼团' }).first().click()
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await page.getByRole('button', { name: '用体验账号登录' }).click()
  await expect(page).toHaveURL(/\/products\/JJ-01/)

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: '确认加入拼团' })).toBeVisible()
  const confirm = dialog.getByRole('button', { name: /确认参团/ })
  await confirm.click()
  await expect(dialog.getByRole('heading', { name: '模拟收银台' })).toBeVisible()
  // 收银台处理中 Esc 不能关闭
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: /确认支付/ }).click()
  await expect(dialog.getByRole('heading', { name: '拼团成功' })).toBeVisible()
  await dialog.getByRole('link', { name: '查看订单' }).click()

  await expect(page).toHaveURL(/\/orders/)
  const row = page.locator('li.order').first()
  await expect(row.getByText('拼团成功')).toBeVisible()

  await page.reload()
  await expect(page.locator('li.order').first().getByText('拼团成功')).toBeVisible()

  // 退单 → 退款处理中 → 已退款
  await page.locator('li.order').first().getByRole('button', { name: '申请退单' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '确认退单' }).click()
  await expect(page.locator('li.order').first().getByText('退款处理中')).toBeVisible()
  await expect(page.locator('li.order').first().getByText('已退款')).toBeVisible({ timeout: 20_000 })
})

test('首页点“去参团”：主按钮就是参加那个团，付完款才换回发起拼团', async ({ page }) => {
  await fresh(page)
  await page.locator('#teams').getByRole('link', { name: /去参团/ }).first().click()
  await expect(page).toHaveURL(/pick=/)
  const main = page.locator('.buy').getByRole('button', { name: /加入你选的团/ })
  await expect(main).toHaveClass(/btn-primary/)
  await expect(page.locator('.buy').getByRole('button', { name: /发起拼团/ })).toHaveClass(/btn-secondary/)
  await main.click()
  await page.getByRole('button', { name: '用体验账号登录' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: '确认加入拼团' })).toBeVisible()
  await dialog.getByRole('button', { name: /确认参团/ }).click()
  await expect(dialog.getByRole('heading', { name: '模拟收银台' })).toBeVisible()
  // 收银台刚打开的一小会儿不接受点击，防止连点
  await page.waitForTimeout(900)
  await dialog.getByRole('button', { name: /确认支付/ }).click()
  await expect(dialog.getByRole('heading', { name: '拼团成功' })).toBeVisible()
  await dialog.getByRole('link', { name: '继续逛逛' }).click()
  // 这件买好了，去货架看别的；退回来不再叫人参加同一个团
  await expect(page).toHaveURL(/#shelf$/)
  await expect(page.locator('#shelf .grid .slot').first()).toBeInViewport()
  await page.goBack()
  await expect(page.locator('.buy').getByRole('button', { name: /发起拼团/ })).toBeVisible()
  await expect(main).toHaveCount(0)
})

test('开团后取消支付，订单关闭', async ({ page }) => {
  await fresh(page, 'login')
  await page.getByRole('button', { name: '用体验账号登录' }).click()
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto('products/JJ-03')
  await page.locator('.buy').getByRole('button', { name: /发起拼团/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /确认开团/ }).click()
  await dialog.getByRole('button', { name: '取消支付' }).click()
  await expect(dialog.getByRole('heading', { name: '已取消支付' })).toBeVisible()
  await page.goto('orders')
  await expect(page.locator('li.order').first().getByText('已关闭')).toBeVisible()
  await expect(page.locator('li.order').first().getByText('已取消支付')).toBeVisible()
})

test('过期与满员的拼团不能加入', async ({ page }) => {
  await fresh(page, 'products/NR-01')
  await expect(page.locator('#teams').getByRole('button', { name: '已满员' })).toBeDisabled()
  await page.goto('products/JJ-02')
  await expect(page.locator('#teams').getByRole('button', { name: '已结束' })).toBeDisabled()
})

test('提交期间按钮禁用，防止重复下单', async ({ page }) => {
  await fresh(page, 'login')
  await page.getByRole('button', { name: '用体验账号登录' }).click()
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto('products/NR-03')
  await page.locator('.buy').getByRole('button', { name: /单独购买/ }).click()
  const btn = page.getByRole('dialog').getByRole('button', { name: /确认购买/ })
  await btn.click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /正在提交|确认支付/ }).last()).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: /确认支付/ }).click()
  await page.goto('orders')
  await expect(page.locator('li.order')).toHaveCount(1)
})

test('弹窗键盘操作与焦点恢复', async ({ page }) => {
  await fresh(page, 'login')
  await page.getByRole('button', { name: '用体验账号登录' }).click()
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto('products/NR-02')
  const trigger = page.locator('.buy').getByRole('button', { name: /单独购买/ })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('订单页需要登录', async ({ page }) => {
  await fresh(page, 'orders')
  await expect(page).toHaveURL(/\/login\?redirect=(%2F|\/)orders/)
})

test('商品大图：翻页后关闭，停在刚看的那张', async ({ page }) => {
  await page.goto('products/NR-01')
  await page.getByRole('button', { name: '看全图' }).click()
  const viewer = page.getByRole('dialog', { name: '商品大图' })
  await expect(viewer).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(viewer).toContainText('2/3')
  await viewer.getByRole('button', { name: '放大照片' }).click()
  await expect(viewer.getByRole('button', { name: '还原照片' })).toBeVisible()
  // 翻到别的照片就还原
  await page.keyboard.press('ArrowLeft')
  await expect(viewer.getByRole('button', { name: '放大照片' })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(viewer).toContainText('2/3')
  // 用按钮翻到头，方向键还管用；放大着按 Esc 先还原，不关闭
  await viewer.getByRole('button', { name: '下一张' }).click()
  await expect(viewer).toContainText('3/3')
  await page.keyboard.press('ArrowLeft')
  await expect(viewer).toContainText('2/3')
  await page.keyboard.press('+')
  await expect(viewer.getByRole('button', { name: '还原照片' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(viewer.getByRole('button', { name: '放大照片' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(page.getByRole('button', { name: '查看侧面图' })).toHaveAttribute('aria-pressed', 'true')
})

test('从链接直接打开商品页：弹窗开着按返回只关弹窗，再按才离开', async ({ page }) => {
  await fresh(page, 'login')
  await page.getByRole('button', { name: '用体验账号登录' }).click()
  await expect(page).not.toHaveURL(/login/)
  await page.goto('about:blank')
  await page.goto('products/JJ-01')
  const dialog = page.getByRole('dialog')
  const start = page.locator('.buy').getByRole('button', { name: /发起拼团/ })
  await start.click()
  await expect(dialog).toBeVisible()
  await page.goBack()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/products\/JJ-01/)
  // 用叉关掉以后，按一次返回就离开，不会空按
  // 弹窗刚开、刚关的一小会儿不接受点击，防止连点
  await page.waitForTimeout(900)
  await start.click()
  await expect(dialog).toBeVisible()
  await page.waitForTimeout(900)
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(dialog).toHaveCount(0)
  await page.goBack().catch(() => {})
  await expect(page).toHaveURL('about:blank')
})

test('手机底部抽屉：拖一点弹回，拖远了关闭', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fresh(page, 'login')
  await page.getByRole('button', { name: '用体验账号登录' }).click()
  await expect(page).not.toHaveURL(/login/)
  await page.goto('products/NR-01')
  await page.getByRole('button', { name: /发起拼团/ }).last().click()
  const sheet = page.getByRole('dialog')
  const title = sheet.getByRole('heading')

  const drag = async (distance: number) => {
    // 等入场动画停下再取位置
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    const box = (await title.boundingBox())!
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.mouse.down()
    await page.mouse.move(box.x + 20, box.y + 20 + distance, { steps: 8 })
    // 停一下再松手，不算甩
    await page.waitForTimeout(150)
    await page.mouse.up()
  }

  await drag(40)
  await expect(sheet).not.toHaveClass(/dragged/)
  await expect(sheet).toBeVisible()
  await drag(220)
  await expect(sheet).toBeHidden()
})
