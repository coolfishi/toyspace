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
