<script setup lang="ts">
import OfflineNote from '@/components/OfflineNote.vue'
import { useRouter } from 'vue-router'
import { appConfig, liveConfigIssues } from '@/config/env'
import { resetDemoData } from '@/services'
import { useOrderBadgeStore } from '@/stores/orderBadge'
import { useSessionStore } from '@/stores/session'
import { useToastStore } from '@/stores/toast'
import { setXray, xrayEnabled } from '@/xray/trace'

const session = useSessionStore()
const badge = useOrderBadgeStore()
const toast = useToastStore()
const router = useRouter()
const isDemo = appConfig.mode === 'demo'
const issues = liveConfigIssues(appConfig)

function logout() {
  const user = session.user
  const from = router.currentRoute.value.fullPath
  session.logout()
  // 误点了不用再扫一次码
  toast.show('已退出登录', 'info', {
    label: '撤销',
    run() {
      if (!user || session.isLoggedIn) return
      session.login(user)
      router.push(from)
    },
  })
  router.push('/')
}

function resetDemo() {
  resetDemoData()
  session.logout()
  toast.show('演示数据已重置', 'success')
  router.push('/').then(() => window.location.reload())
}
</script>

<template>
  <div v-if="isDemo || issues.length" role="region" aria-label="运行模式">
    <div v-if="isDemo" class="mode demo" role="note">
      <div class="container mode-inner">
        <p><strong>演示模式</strong>：<span class="wide">商品、拼团和订单都是</span>本机模拟数据，不会真实扣款</p>
        <button type="button" class="mode-btn" @click="resetDemo">重置<span class="wide">演示数据</span></button>
      </div>
    </div>
    <div v-else-if="issues.length" class="mode warn" role="alert">
      <div class="container mode-inner">
        <p><strong>真实模式配置不完整</strong>：缺少{{ issues.join('、') }}，相关商品暂不能购买。</p>
      </div>
    </div>
  </div>
  <!-- 提示条随页面滚走，只有导航吸顶 -->
  <header class="bar">
    <div class="container bar-inner">
      <RouterLink to="/" class="brand" aria-label="玩集 TOYSPACE 首页">
        <span class="brand-cn">玩集</span>
        <span class="brand-en">TOYSPACE</span>
      </RouterLink>
      <nav aria-label="主导航">
        <button
          type="button"
          class="nav-link xray-toggle"
          :aria-pressed="xrayEnabled"
          title="透视模式：边操作边看后端处理链"
          @click="setXray(!xrayEnabled)"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <circle cx="12" cy="12" r="3.2" fill="currentColor" />
            <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2" />
          </svg>
          透视
        </button>
        <RouterLink to="/" class="nav-link page-link" exact-active-class="current">首页</RouterLink>
        <RouterLink to="/orders" class="nav-link page-link" active-class="current">我的订单<span v-if="badge.count" class="dot num"><span aria-hidden="true">{{ badge.count }}</span><span class="visually-hidden">，{{ badge.count }} 笔有结果了</span></span></RouterLink>
        <button v-if="session.isLoggedIn" type="button" class="nav-link as-btn" @click="logout">退出</button>
        <RouterLink v-else to="/login" class="nav-link login" active-class="current">登录</RouterLink>
      </nav>
    </div>
    <OfflineNote v-if="!isDemo" />
  </header>
</template>

<style scoped>
.mode {
  font-size: var(--t-xs);
  line-height: 1.4;
}

.mode.demo {
  background: var(--violet-band);
  color: #fff;
}

.mode.warn {
  background: var(--warn-bg);
  color: var(--warn);
}

.mode-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 34px;
  padding-block: 6px;
}

.mode-btn {
  flex: none;
  border: 1px solid rgba(255, 255, 255, 0.7);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  padding: 3px 12px;
  font-size: var(--t-xs);
  cursor: pointer;
}

@media (hover: hover) {
  .mode-btn:hover {
    background: rgba(255, 255, 255, 0.16);
  }
}

/* 点击区域外扩，视觉大小不变 */
.mode-btn {
  position: relative;
}

.mode-btn::after {
  content: '';
  position: absolute;
  inset: -7px -6px;
}

.bar {
  position: sticky;
  top: 0;
  z-index: 50;
  background: var(--bar);
  color: #fff;
}

.bar-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--header-h);
  gap: 16px;
}

.brand {
  display: inline-flex;
  align-items: baseline;
  /* 字号调大、放不下时，英文名换到第二行并被裁掉，中文名和按钮保持完整 */
  flex-wrap: wrap;
  gap: 24px 8px;
  min-width: min(3.6rem, 78px);
  height: min(1.75rem, 38px);
  overflow: hidden;
  overflow: clip;
  overflow-clip-margin: 10px;
  text-decoration: none;
  line-height: 1;
  position: relative;
}

/* 点击区域外扩，视觉大小不变 */
.brand::after {
  content: '';
  position: absolute;
  inset: -10px -8px;
}

.brand-cn {
  font-family: var(--font-display);
  /* 顶栏高度固定，字最多放大到不出边 */
  font-size: min(1.75rem, 38px);
}

.brand-en {
  font-family: var(--font-num);
  font-size: min(1rem, 22px);
  letter-spacing: 0.04em;
  color: var(--sticker);
}

nav {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}

.nav-link {
  display: inline-flex;
  white-space: nowrap;
  align-items: center;
  min-height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  color: rgba(255, 255, 255, 0.78);
  text-decoration: none;
  font-size: var(--t-sm);
  font-weight: 500;
}

@media (hover: hover) {
  .nav-link:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
  }
}

.nav-link.current {
  color: #fff;
  font-weight: 700;
  box-shadow: inset 0 -3px 0 var(--sticker);
  border-radius: 0;
}

.dot {
  min-width: 18px;
  height: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-size: 0.75rem;
  line-height: 18px;
  text-align: center;
}

.as-btn {
  border: 0;
  background: transparent;
  cursor: pointer;
}

.xray-toggle {
  gap: 5px;
  margin-right: 6px;
  border: 1.5px solid rgba(255, 255, 255, 0.35);
  background: transparent;
  cursor: pointer;
}

.xray-toggle[aria-pressed='true'] {
  border-color: var(--sticker);
  background: var(--sticker);
  color: var(--on-sticker);
  font-weight: 900;
}

.login {
  margin-left: 6px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-weight: 900;
  padding: 0 18px;
}

.login:hover,
.login.current {
  background: #fff;
  color: var(--on-sticker);
  box-shadow: none;
  border-radius: 10px;
}

/* 手机上页面入口放到底部标签栏，顶栏只留品牌、透视和登录 */
@media (max-width: 45em) {
  .wide,
  .page-link {
    display: none;
  }
  .mode-inner {
    min-height: 30px;
    padding-block: 4px;
  }
  .mode-btn {
    padding: 1px 10px;
  }
}

/* 小屏手机：提示条保持一行；字号调大后放不下就折行，不把整页撑宽 */
@media (max-width: 350px) and (min-width: 19em) {
  .mode-inner {
    gap: 6px;
  }
  .mode.demo p {
    white-space: nowrap;
    font-size: 0.6875rem;
  }
}

/* 小手机又把字号调到两倍：透视只留图标 */
@media (max-width: 11em) {
  .xray-toggle {
    gap: 0;
    font-size: 0;
  }
}
</style>
