import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { guessProduct } from '@/data/products'
import { createAppRouter } from '@/router'
import { invitedTeamId } from '@/utils/invite'

beforeEach(() => setActivePinia(createPinia()))

it('认得出大小写不对、后面粘了话的商品编号，不乱猜别的', () => {
  expect(guessProduct('nr-02')?.id).toBe('NR-02')
  expect(guessProduct('NR-02，快来')?.id).toBe('NR-02')
  expect(guessProduct('NR-02 一起拼')?.id).toBe('NR-02')
  for (const bad of ['NR-021', 'NR-02-X', 'NR-0', 'XX-99', '']) expect(guessProduct(bad)).toBeUndefined()
})

it('队伍号后面粘了话，只取号；其他格式不认', () => {
  expect(invitedTeamId('82345678，快来')).toBe('82345678')
  expect(invitedTeamId('82345678 一起拼')).toBe('82345678')
  for (const bad of ['', '，快来', '8234<b>', 'a'.repeat(33)]) expect(invitedTeamId(bad)).toBeNull()
})

it('打开写错大小写的商品链接：换成正确地址，队伍号和位置都带着', async () => {
  const router = createAppRouter(createMemoryHistory())
  await router.push('/products/nr-02?team=82345678#teams')
  expect(router.currentRoute.value.fullPath).toBe('/products/NR-02?team=82345678#teams')
  await router.push('/products')
  expect(router.currentRoute.value.fullPath).toBe('/#shelf')
})
