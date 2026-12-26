import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import BaseModal from '@/components/BaseModal.vue'

const Host = defineComponent({
  components: { BaseModal },
  setup() {
    const open = ref(false)
    return { open }
  },
  template: `
    <button id="trigger" @click="open = true">打开</button>
    <BaseModal :open="open" title="测试弹窗" @close="open = false">
      <p>内容</p>
      <template #actions>
        <button id="first">取消</button>
        <button id="last" data-autofocus>确认</button>
      </template>
    </BaseModal>`,
})

const flush = async () => {
  await nextTick()
  await nextTick()
}

describe('BaseModal', () => {
  it('打开时聚焦、Tab 循环、Esc 关闭并恢复焦点', async () => {
    const wrapper = mount(Host, { attachTo: document.body })
    const trigger = document.getElementById('trigger') as HTMLButtonElement
    trigger.focus()
    await wrapper.find('#trigger').trigger('click')
    await flush()

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(document.activeElement?.id).toBe('last')

    // Tab 从最后一个回到第一个（关闭按钮）
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement?.getAttribute('aria-label')).toBe('关闭')
    // Shift+Tab 从第一个回到最后一个
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(document.activeElement?.id).toBe('last')

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flush()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    wrapper.unmount()
  })

  it('locked 时 Esc 不关闭', async () => {
    const wrapper = mount(BaseModal, { props: { open: true, title: 'x', locked: true }, attachTo: document.body })
    await flush()
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(wrapper.emitted('close')).toBeUndefined()
    wrapper.unmount()
  })

  it('没办成时焦点回到刚才那个按钮，回车就能再试', async () => {
    const Busy = defineComponent({
      components: { BaseModal },
      setup: () => ({ open: ref(false), busy: ref(false) }),
      template: `<BaseModal :open="open" :locked="busy" title="提交"><button>取消</button><button id="go" :disabled="busy">确认</button></BaseModal>`,
    })
    const wrapper = mount(Busy, { attachTo: document.body })
    wrapper.vm.open = true
    await flush()
    const go = document.getElementById('go') as HTMLButtonElement
    go.focus()
    wrapper.vm.busy = true
    await flush()
    go.blur() // 浏览器里按钮一禁用焦点就掉了
    wrapper.vm.busy = false
    await flush()
    expect(document.activeElement).toBe(go)
    wrapper.unmount()
  })

  it('弹窗叠着开：底下的更新不抢焦点，上面的关掉后页面仍锁住', async () => {
    const lower = mount(BaseModal, { props: { open: true, title: '下' }, slots: { default: '<p>1</p>' }, attachTo: document.body })
    const upper = mount(BaseModal, { props: { open: true, title: '上', above: true }, slots: { default: '<button id="up" data-autofocus>选中</button>' }, attachTo: document.body })
    await flush()
    expect(document.activeElement?.id).toBe('up')
    await lower.setProps({ title: '下，倒计时变了' })
    await new Promise((r) => setTimeout(r, 40))
    expect(document.activeElement?.id).toBe('up')
    await upper.setProps({ open: false })
    expect(document.body.style.overflow).toBe('hidden')
    await lower.setProps({ open: false })
    expect(document.body.style.overflow).toBe('')
    upper.unmount()
    lower.unmount()
  })
})
