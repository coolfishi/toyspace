import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { setupDoubleTap, shielded } from '@/router/doubleTap'

const button = document.createElement('button')
const hit = vi.fn()
button.addEventListener('click', hit)
document.body.append(button)
const press = (x: number, y: number, detail = 1) =>
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, detail }))

const router = createRouter({
  history: createMemoryHistory(),
  routes: ['/', '/a', '/b'].map((path) => ({ path, component: {} })),
})
// 时钟只往前走，不能每条用例归零
let clock = 0
beforeAll(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  setupDoubleTap(router)
})
beforeEach(() => {
  clock += 10_000
  hit.mockClear()
})
afterAll(() => vi.restoreAllMocks())

describe('连点两下', () => {
  it('画面刚换，落在同一位置的第二下不算', () => {
    press(100, 100)
    shielded()
    clock += 200
    press(104, 98)
    expect(hit).toHaveBeenCalledTimes(1)
  })

  it('换个位置、用键盘、过了 0.4 秒都照常', () => {
    press(100, 100)
    shielded()
    press(100, 300)
    expect(hit).toHaveBeenCalledTimes(2)
    shielded()
    press(100, 300, 0)
    expect(hit).toHaveBeenCalledTimes(3)
    shielded()
    clock += 450
    press(100, 300)
    expect(hit).toHaveBeenCalledTimes(4)
  })

  it('画面没换时连点不拦', () => {
    press(100, 100)
    press(100, 100)
    expect(hit).toHaveBeenCalledTimes(2)
  })

  it('换页后也拦', async () => {
    await router.push('/a')
    press(100, 100)
    await router.push('/b')
    press(100, 100)
    expect(hit).toHaveBeenCalledTimes(1)
  })
})
