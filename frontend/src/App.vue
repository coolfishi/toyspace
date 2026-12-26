<script setup lang="ts">
import WechatTip from '@/components/WechatTip.vue'
import { useOtherTabs } from '@/composables/useOtherTabs'
import { isWechat } from '@/utils/wechat'
import { nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import InviteSheet from '@/components/InviteSheet.vue'
import AppHeader from '@/components/AppHeader.vue'
import StateBlock from '@/components/StateBlock.vue'
import TabBar from '@/components/TabBar.vue'
import ToastHost from '@/components/ToastHost.vue'
import { appConfig } from '@/config/env'
import { copyrightNotice } from '@/data/products'
import { firstPageFailed } from '@/router/loadFailure'
import { nextTheme, setTheme, theme, themeName } from '@/theme'
import { asset } from '@/utils/asset'
import XrayPanel from '@/xray/XrayPanel.vue'

// 换页时淡入；只动透明度，不影响吸顶导航和底部购买栏的定位
const main = ref<HTMLElement | null>(null)
const route = useRoute()
watch(
  () => route.path,
  () => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    // 手办图正在两页之间过渡，不再叠一层淡入
    if (document.documentElement.classList.contains('figure-morph')) return
    main.value?.animate?.({ opacity: [0, 1] }, { duration: 260, easing: 'ease-out' })
  },
  { flush: 'post' },
)

// 登录成功等跳转后，原来的按钮没了、焦点掉到页面开头；接到正文上，再按 Tab 就从内容开始
watch(
  () => route.path,
  async () => {
    await nextTick()
    if (document.activeElement && document.activeElement !== document.body) return
    main.value?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)

const accountRound = useOtherTabs()

const reload = () => window.location.reload()

const isLive = appConfig.mode === 'live'

// 邀请链接多半在微信里打开：一进来就提醒换浏览器，别等到付款才发现
const showWechatTip = isLive && isWechat()
</script>

<template>
  <a class="skip" href="#main">跳到主要内容</a>
  <AppHeader />
  <main id="main" ref="main" tabindex="-1">
    <WechatTip v-if="showWechatTip" />
    <div v-if="firstPageFailed" class="container failed">
      <StateBlock kind="error" title="页面没有加载出来" detail="请检查网络后重新加载。" action-label="重新加载" @action="reload" />
    </div>
    <RouterView :key="accountRound" />
  </main>
  <footer class="site-footer">
    <div class="container foot">
      <p class="brand"><span>玩集</span> <span class="en">TOYSPACE</span></p>
      <div class="foot-text">
        <p>{{ copyrightNotice }}页面不展示销量与评价。</p>
        <p v-if="isLive">
          <a :href="asset('demo/')">打开演示站</a>：不用登录和付款，先体验完整拼团流程；
          <a :href="asset('demo/?xray=1')">带透视模式打开</a>，边操作边看后端处理链。
        </p>
        <button type="button" class="look" @click="setTheme(nextTheme(theme))">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" /></svg>
          外观：<span aria-live="polite">{{ themeName }}</span>
        </button>
      </div>
    </div>
  </footer>
  <TabBar />
  <InviteSheet />
  <ToastHost />
  <XrayPanel />
</template>

<style scoped>
.skip {
  position: absolute;
  left: 16px;
  top: 8px;
  transform: translateY(calc(-100% - 8px));
  z-index: 300;
  padding: 10px 16px;
  border-radius: 999px;
  background: var(--bar);
  color: #fff;
}

.failed {
  padding-block: 48px;
}

.skip:focus {
  top: 12px;
  transform: none;
}

main {
  flex: 1 0 auto;
  width: 100%;
  min-height: 60vh;
}

main:focus {
  outline: none;
}

.site-footer {
  margin-top: 96px;
  background: var(--bar);
  color: rgba(255, 255, 255, 0.72);
  font-size: var(--t-xs);
}

.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px 48px;
  padding-block: 44px;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 12px;
  font-family: var(--font-display);
  font-size: 3rem;
  line-height: 1;
  color: #fff;
}

.brand .en {
  font-family: var(--font-num);
  font-size: 0.72em;
  letter-spacing: 0.03em;
  color: var(--sticker);
}

.foot-text {
  display: grid;
  gap: 6px;
  max-width: 44em;
}

.foot-text a {
  color: #fff;
}

.look {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  min-height: 44px;
  margin: 4px 0 -8px;
  padding: 0;
  border: 0;
  background: none;
  color: #fff;
  font: inherit;
  cursor: pointer;
}

.look svg {
  flex: none;
  width: 18px;
  height: 18px;
  margin-right: 8px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
}

.look path {
  fill: currentColor;
  stroke: none;
}

.look span {
  text-decoration: underline;
  text-underline-offset: 3px;
}

@media print {
  .look {
    display: none;
  }
}

@media (max-width: 45em) {
  .site-footer {
    margin-top: 64px;
  }
  .foot {
    padding-block: 32px calc(28px + var(--tabbar-h) + 16px);
  }
  .brand {
    font-size: 2.5rem;
  }
}
</style>
