<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import BaseModal from '@/components/BaseModal.vue'
import { inviteByHand } from '@/composables/useInvite'
import { api } from '@/services'

const demo = api.mode === 'demo'

/** 浏览器不让网页复制时：把邀请的话摆出来，自己选中复制 */
const box = ref<HTMLTextAreaElement | null>(null)
// 关掉时文字还要留到退场动画结束
const words = ref('')
watch(inviteByHand, (t) => t && (words.value = t), { immediate: true })

function fit() {
  const el = box.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}
watch(box, async (el) => {
  if (!el) return
  await nextTick()
  fit()
})

function selectAll() {
  const el = box.value
  if (!el) return
  el.focus()
  // 苹果手机上 select() 选不全，要指明起止
  el.setSelectionRange(0, el.value.length)
}
</script>

<template>
  <BaseModal :open="!!inviteByHand" title="邀请朋友" above @close="inviteByHand = ''">
    <p class="why">这个浏览器不让网页自动复制。点框里的文字就能全部选中，复制后发给朋友。{{ demo ? '演示的拼团只存在这个浏览器里，朋友打开看不到。' : '' }}</p>
    <textarea ref="box" class="words" readonly rows="2" aria-label="邀请的话和链接" :value="words" @click="selectAll" />
    <template #actions>
      <button type="button" class="btn btn-secondary" @click="inviteByHand = ''">关闭</button>
      <button type="button" class="btn btn-primary" data-autofocus @click="selectAll">选中文字</button>
    </template>
  </BaseModal>
</template>

<style scoped>
.why {
  color: var(--graphite);
  line-height: 1.6;
}

.words {
  display: block;
  width: 100%;
  margin-top: 14px;
  padding: 12px 14px;
  border: 2px solid var(--stroke);
  border-radius: 10px;
  background: var(--sunk);
  color: var(--ink);
  font: inherit;
  /* 小于 16px 时苹果手机点进去会放大页面 */
  font-size: max(16px, 1rem);
  line-height: 1.6;
  overflow-wrap: anywhere;
  resize: none;
  -webkit-user-select: text;
  user-select: text;
}
</style>
