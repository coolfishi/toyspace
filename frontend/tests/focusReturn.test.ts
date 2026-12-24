import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createRouter, createWebHistory } from 'vue-router'
import { setupFocusReturn } from '@/router/focusReturn'

const page = { template: '<i />' }
const list = '<a href="/p/1">一</a><a href="/p/2">二</a><a href="/p/2">二</a>'
const main = () => document.querySelector('main')!
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let keyboard = true

async function setup() {
  document.body.innerHTML = `<main tabindex="-1">${list}</main>`
  const router = createRouter({ history: createWebHistory(), routes: [{ path: '/', component: page }, { path: '/p/:id', component: page }] })
  setupFocusReturn(router)
  await router.replace('/')
  return router
}
async function openAndBack(router: Awaited<ReturnType<typeof setup>>, nth: number, after = list) {
  main().querySelectorAll('a')[nth]!.focus()
  await router.push('/p/2')
  main().innerHTML = ''
  main().focus()
  const landed = new Promise((r) => router.afterEach(r))
  router.back()
  await landed
  main().innerHTML = after
  await wait(150)
}

beforeEach(() => {
  keyboard = true
  const real = Element.prototype.matches
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, s: string) {
    return s === ':focus-visible' ? keyboard && this === document.activeElement : real.call(this, s)
  })
})
afterEach(() => vi.restoreAllMocks())

test('键盘打开再后退：回到同一条链接，地址相同的认第几个', async () => {
  await openAndBack(await setup(), 2)
  expect(document.activeElement).toBe(main().querySelectorAll('a')[2])
})

test('鼠标打开的不动焦点', async () => {
  keyboard = false
  await openAndBack(await setup(), 1)
  expect(document.activeElement).toBe(main())
})

test('那条链接已经没有了，焦点留在正文', async () => {
  await openAndBack(await setup(), 1, '<a href="/p/9">九</a>')
  expect(document.activeElement).toBe(main())
})
