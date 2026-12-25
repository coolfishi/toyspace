import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { guessProduct } from '@/data/products'
import { createAppRouter } from '@/router'
import { buriedTeamId, invitedTeamId, isCutTeamId } from '@/utils/invite'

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

it('转发时把问号、等号编了码：队伍号照样找回来', async () => {
  const router = createAppRouter(createMemoryHistory())
  for (const link of ['JJ-01%3Fteam=82345678', 'JJ-01%3Fteam%3D82345678', 'JJ-01%253Fteam%253D82345678', 'JJ-01?team%3D82345678', 'jj-01%3Fteam=82345678，快来']) {
    await router.push('/')
    await router.push(`/products/${link}`)
    expect(router.currentRoute.value.fullPath).toBe('/products/JJ-01?team=82345678')
  }
  await router.push('/')
  await router.push('/products/JJ-01?from=qq&team%3D82345678')
  expect(router.currentRoute.value.query).toEqual({ from: 'qq', team: '82345678' })
  await router.push('/')
  await router.push('/products/JJ-02?from=team')
  expect(router.currentRoute.value.fullPath).toBe('/products/JJ-02?from=team')
  expect(buriedTeamId('JJ-01%', { a: '1' })).toBeNull()
})

it('只剩前几位的队伍号认得出是没复制全', () => {
  expect(isCutTeamId('823456')).toBe(true)
  for (const ok of ['82345678', 'TJJ-01-A', '', null]) expect(isCutTeamId(ok)).toBe(false)
})
