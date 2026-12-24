// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import OfflineNote from '@/components/OfflineNote.vue'
import SlowNote from '@/components/SlowNote.vue'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('网络提示', () => {
  it('加载超过 4 秒才说网络慢', async () => {
    vi.useFakeTimers()
    const w = mount(SlowNote)
    vi.advanceTimersByTime(3900)
    await nextTick()
    expect(w.find('p').exists()).toBe(false)
    vi.advanceTimersByTime(200)
    await nextTick()
    expect(w.text()).toContain('还在加载')
    w.unmount()
  })

  it('断网时提示，恢复后收起', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const w = mount(OfflineNote, { global: { stubs: { transition: true } } })
    expect(w.find('p').exists()).toBe(false)
    online.mockReturnValue(false)
    window.dispatchEvent(new Event('offline'))
    await nextTick()
    expect(w.text()).toContain('网络断了')
    online.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    await nextTick()
    expect(w.find('p').exists()).toBe(false)
    w.unmount()
  })
})
