import { expect, test } from '@playwright/test'

test('首页筛选留在原位，点导航的首页会清掉筛选', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('heading', { name: '货架上的全部' }).scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollTo(0, 600))
  const top = () => page.evaluate(() => Math.round(window.scrollY))

  const shelf = page.locator('#shelf')
  await shelf.getByRole('button', { name: /咒术回战/ }).click()
  await expect(page).toHaveURL(/c=jjk/)
  await expect(shelf.locator('.slot')).toHaveCount(3)
  expect(await top()).toBeGreaterThan(300)

  await page.getByRole('searchbox').fill('五条')
  await expect(page).toHaveURL(/q=/)
  await expect(shelf.locator('.slot')).toHaveCount(1)
  expect(await top()).toBeGreaterThan(300)

  // 这个分类没有、别的分类有：一点就过去
  await shelf.getByRole('button', { name: /火影忍者/ }).click()
  await shelf.getByRole('button', { name: '看这 1 件' }).click()
  await expect(shelf.locator('.slot')).toHaveCount(1)
  // 打字时搜索框留在顶栏下面，结果就在眼前
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('searchbox').focus()
  await page.keyboard.type('悟')
  await expect(shelf.locator('.slot').first()).toBeInViewport()
  await page.getByRole('button', { name: '清空搜索' }).click()
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.getByRole('searchbox').fill('五条')
  await expect(page).toHaveURL(/q=/)

  // 刷新后筛选还在，“看全部”清掉
  await page.reload()
  await expect(shelf.locator('.slot')).toHaveCount(1)
  await shelf.getByRole('button', { name: /看全部/ }).click()
  await expect(shelf.locator('.slot')).toHaveCount(6)

  await shelf.getByRole('button', { name: /火影忍者/ }).click()
  await expect(page).toHaveURL(/c=naruto/)
  await page.getByRole('link', { name: /玩集/ }).first().click()
  await expect(page).not.toHaveURL(/c=/)
  await expect(shelf.locator('.slot')).toHaveCount(6)
  await expect.poll(top).toBe(0)
})

test('点首页清掉筛选后再返回，条件和位置都回来', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('searchbox', { name: '搜索手办' }).fill('鸣人')
  await page.locator('#shelf .chip.naruto').click()
  await expect(page.locator('#shelf .grid .slot')).toHaveCount(1)
  await page.evaluate(() => window.scrollTo(0, 400))
  const home = (await page.locator('header.bar .brand').boundingBox())!
  await page.mouse.click(home.x + 20, home.y + 10)
  await expect(page.locator('#shelf .grid .slot')).toHaveCount(6)
  await page.goBack()
  await expect(page.locator('#shelf .grid .slot')).toHaveCount(1)
  await expect(page.getByRole('searchbox', { name: '搜索手办' })).toHaveValue('鸣人')
  await expect(page.locator('#shelf .chip.naruto')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(400)
})

test('筛选还没写进地址就点了首页：货架和地址一致', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('#shelf .slot')).toHaveCount(6)
  await page.evaluate(async () => {
    document.querySelector<HTMLElement>('#shelf .chip.naruto')!.click()
    await Promise.resolve()
    document.querySelector<HTMLElement>('header.bar .brand')!.click()
  })
  await expect(page.locator('#shelf .chip').first()).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#shelf .slot')).toHaveCount(6)
  await expect(page).not.toHaveURL(/c=/)
})
