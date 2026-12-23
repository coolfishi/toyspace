import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { setupBackClose, useBackClose } from '../src/router/backClose'

vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), onBeforeUnmount: () => {} }))

const page = { template: '<i />' }
async function setup() {
  const history = createMemoryHistory()
  const router = createRouter({ history, routes: [{ path: '/', component: page }, { path: '/a', component: page }, { path: '/b', component: page }] })
  setupBackClose(router, history)
  history.listen(() => {})
  await router.push('/')
  await router.push('/a')
  return router
}
const settle = async () => {
  await new Promise((r) => setTimeout(r, 20))
  await nextTick()
}

describe('弹窗开着时按返回', () => {
  it('先关弹窗、留在原页，再按才离开', async () => {
    const router = await setup()
    const open = ref(false)
    effectScope().run(() => useBackClose(() => open.value, () => (open.value = false)))
    open.value = true
    router.back()
    await settle()
    expect(open.value).toBe(false)
    expect(router.currentRoute.value.path).toBe('/a')
    router.back()
    await settle()
    expect(router.currentRoute.value.path).toBe('/')
  })
  it('叠着两层时先关上面那层', async () => {
    const router = await setup()
    const [low, high] = [ref(true), ref(true)]
    effectScope().run(() => {
      useBackClose(() => low.value, () => (low.value = false))
      useBackClose(() => high.value, () => (high.value = false))
    })
    router.back()
    await settle()
    expect([low.value, high.value]).toEqual([true, false])
    router.back()
    await settle()
    expect([low.value, high.value]).toEqual([false, false])
  })
  it('正在处理、关不掉时也不离开；点链接不受影响', async () => {
    const router = await setup()
    const open = ref(true)
    effectScope().run(() => useBackClose(() => open.value, () => {}))
    router.back()
    await settle()
    expect(router.currentRoute.value.path).toBe('/a')
    await router.push('/b')
    expect(router.currentRoute.value.path).toBe('/b')
    open.value = false
  })
})
