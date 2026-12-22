<script setup lang="ts">
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/invite'

const toast = useToastStore()

async function copy() {
  // 用点击当下的地址：邀请链接里的队伍号要一起带过去
  if (await copyText(window.location.href)) toast.show('网址已复制，到浏览器里粘贴打开。', 'success')
  else toast.show('没能复制，请用右上角的菜单打开。', 'error')
}
</script>

<template>
  <aside class="wechat-tip" aria-label="浏览器提示">
    <div class="container row">
      <p>
        <strong>微信里可能打不开支付宝</strong>
        <span>点右上角“···”，选“在浏览器打开”，再登录下单。</span>
      </p>
      <button type="button" class="btn btn-secondary btn-small" @click="copy">复制网址</button>
    </div>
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
  gap: 12px 20px;
  padding-block: 10px;
}

.row p {
  flex: 1 1 11em;
  min-width: 0;
  font-size: var(--t-sm);
  line-height: 1.5;
}

.row strong {
  display: block;
  font-weight: 900;
}

.row .btn {
  flex: none;
}

/* 横屏手机很矮：收成一行，把位置让给内容 */
@media (max-height: 480px) {
  .row {
    padding-block: 4px;
  }
  .row strong {
    display: inline;
    margin-right: 8px;
  }
  .row .btn {
    min-height: 34px;
  }
}
</style>
