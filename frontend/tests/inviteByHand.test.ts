import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { inviteByHand, useInvite } from '@/composables/useInvite'
import { useToastStore } from '@/stores/toast'

describe('邀请朋友', () => {
  it('复制不了时把带队伍号的链接摆出来，不叫人去地址栏找', async () => {
    setActivePinia(createPinia())
    // 测试环境没有剪贴板，也没有 execCommand
    await useInvite()('JJ-01', '82345671')
    expect(inviteByHand.value).toContain('/products/JJ-01?team=82345671')
    expect(useToastStore().items).toHaveLength(0)
    inviteByHand.value = ''
  })
})
