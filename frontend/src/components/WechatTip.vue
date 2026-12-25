<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import BaseModal from '@/components/BaseModal.vue'
import { useSessionStore } from '@/stores/session'
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/invite'

const toast = useToastStore()
const session = useSessionStore()
const route = useRoute()

const open = ref(false)
// 每一页都有，只占一行；登录页要赶在扫码前说，免得换了浏览器又登录一次
const line = computed(() => (route.name === 'login' ? '要付款，先换到浏览器再登录' : '微信里可能打不开支付宝'))

async function copy() {
  // 用点击当下的地址：邀请链接里的队伍号要一起带过去
  if (await copyText(window.location.href)) {
    toast.show('网址已复制，到浏览器里粘贴打开。', 'success')
    open.value = false
  } else toast.show('没能复制，请用右上角的菜单打开。', 'error')
}
</script>

<template>
  <aside class="wechat-tip" aria-label="浏览器提示">
    <div class="container row">
      <strong>{{ line }}</strong>
      <button type="button" aria-haspopup="dialog" @click="open = true">怎么打开</button>
    </div>
    <BaseModal :open="open" title="用浏览器打开" @close="open = false">
      <p class="why">微信里可能打不开支付宝，付款要到浏览器里。{{ session.isLoggedIn ? '换过去后要再登录一次，订单都在。' : '先换过去再登录，免得登录两次。' }}</p>
      <ol class="steps">
        <li>点右上角的“···”</li>
        <li>选“在浏览器打开”</li>
      </ol>
      <p class="why">没找到这一项，就复制网址，到浏览器里粘贴。</p>
      <template #actions>
        <button type="button" class="btn btn-secondary" @click="open = false">知道了</button>
        <button type="button" class="btn btn-primary" data-autofocus @click="copy">复制网址</button>
      </template>
    </BaseModal>
    <!-- 指给人看菜单在哪儿 -->
    <Teleport to="body">
      <svg v-if="open" class="wechat-arrow" viewBox="0 0 96 96" width="96" height="96" aria-hidden="true">
        <path d="M10 88C14 48 40 24 82 14M58 8l25 6-15 21" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </Teleport>
  </aside>
</template>

<style scoped>
.wechat-tip {
  background: var(--card);
  border-bottom: 1px solid var(--line);
}

.row {
  display: flex;
  /* 字号调大时按钮换到下一行，不把文字挤成一条 */
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0 16px;
  font-size: var(--t-sm);
}

.row strong {
  font-weight: 900;
}

.row button {
  min-height: 44px;
  margin-right: -8px;
  padding: 0 8px;
  border: 0;
  background: none;
  color: var(--violet);
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.why {
  color: var(--graphite);
  line-height: 1.6;
}

.steps {
  display: grid;
  gap: 10px;
  margin: 16px 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
}

.steps li {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
  counter-increment: step;
}

.steps li::before {
  content: counter(step);
  flex: none;
  display: grid;
  place-items: center;
  width: min(1.5rem, 36px);
  height: min(1.5rem, 36px);
  border-radius: 50%;
  background: var(--sticker);
  color: var(--on-sticker);
  font-family: var(--font-num);
  font-size: min(var(--t-sm), 21px);
  font-weight: 400;
}

.wechat-arrow {
  position: fixed;
  top: 10px;
  right: 14px;
  z-index: 101;
  color: var(--sticker);
  pointer-events: none;
}

/* 横屏手机很矮，弹窗占满了高度，箭头会压住它 */
@media (max-height: 480px) {
  .row button {
    min-height: 36px;
  }
  .wechat-arrow {
    display: none;
  }
}
</style>
