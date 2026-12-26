<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { findProduct } from '@/data/products'
import { inTeamsArea, tabTo } from '@/router/tabMemory'
import { useOrderBadgeStore } from '@/stores/orderBadge'

const route = useRoute()
const badge = useOrderBadgeStore()

// 商品页底部是购买栏，不显示标签栏；商品不存在时没有购买栏，照常显示
const hidden = computed(() => route.path.startsWith('/products/') && !!findProduct(String(route.params.goodsId)))

// 首页里“拼团”区滚到屏幕中间时高亮拼团，跟着滚动走，而不是只看地址
const inTeams = ref(false)
function onScroll() {
  inTeams.value = route.path === '/' && inTeamsArea()
}
onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))

// 打字时收起来：有的浏览器会把它顶到键盘上面，占掉看结果的地方。收键盘时晚一点再出来，免得抢走正要点的那一下
const typing = ref(false)
let back: ReturnType<typeof setTimeout> | undefined
function onFocus(e: FocusEvent) {
  clearTimeout(back)
  const isField = e.target instanceof HTMLElement && e.target.matches('input, textarea')
  if (e.type === 'focusin' && isField) typing.value = !!window.matchMedia?.('(pointer: coarse)').matches
  else back = setTimeout(() => (typing.value = false), 250)
}
onMounted(() => {
  document.addEventListener('focusin', onFocus)
  document.addEventListener('focusout', onFocus)
})
onBeforeUnmount(() => {
  clearTimeout(back)
  document.removeEventListener('focusin', onFocus)
  document.removeEventListener('focusout', onFocus)
})

const current = computed(() => {
  if (route.name === 'orders') return 'orders'
  if (route.path !== '/') return ''
  return inTeams.value ? 'teams' : 'home'
})

// 有新结果时从头看：新结果排在最上面
const ordersTo = computed(() => (badge.count ? '/orders' : tabTo('/orders', route.path)))

// 地址没变时路由不会再滚动，这里补上：再点一次首页回顶部，再点一次拼团回到拼团区
function again(hash: string) {
  if (route.path !== '/' || route.hash !== hash) return
  const el = hash ? document.querySelector(hash) : null
  const header = document.querySelector<HTMLElement>('header.bar')?.offsetHeight ?? 0
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: el ? el.getBoundingClientRect().top + window.scrollY - header : 0, behavior: smooth ? 'smooth' : 'auto' })
}
</script>

<template>
  <!-- 手机底部标签栏 -->
  <nav v-if="!hidden" class="tabbar" :class="{ typing }" aria-label="底部导航">
    <RouterLink :to="tabTo('/', route.path)" class="tab" :class="{ on: current === 'home' }" @click="again('')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.5 12 4l8 6.5V20H4z" /><path d="M9.5 20v-5.5h5V20" /></svg>
      首页
    </RouterLink>
    <!-- 货架上的筛选留着：清掉会让页面忽高忽低，滚过头 -->
    <RouterLink :to="{ path: '/', query: route.path === '/' ? route.query : {}, hash: '#teams' }" class="tab" :class="{ on: current === 'teams' }" @click="again('#teams')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M18.5 7.5v6M15.5 10.5h6" /></svg>
      拼团
    </RouterLink>
    <RouterLink :to="ordersTo" class="tab" :class="{ on: current === 'orders' }">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8.5l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8.5" /></svg>
      订单
      <span v-if="badge.count" class="dot num"><span aria-hidden="true">{{ badge.count }}</span><span class="visually-hidden">，{{ badge.count }} 笔有结果了</span></span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.tabbar {
  display: none;
}

@media (max-width: 45em) {
  .tabbar {
    position: fixed;
    z-index: 40;
    left: 0;
    right: 0;
    bottom: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    height: var(--tabbar-h);
    padding: 0 var(--edge) env(safe-area-inset-bottom);
    background: var(--card);
    box-shadow: 0 -1px 0 var(--line), 0 -10px 24px -16px rgba(22, 26, 58, 0.45);
  }
}

.tabbar.typing {
  visibility: hidden;
}

.tab {
  position: relative;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 1px;
  color: var(--graphite);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
  text-decoration: none;
}

.tab svg {
  width: 44px;
  height: 26px;
  padding: 2px 0;
  border-radius: 8px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
  transition: background-color 0.2s, transform 0.12s;
}

.dot {
  position: absolute;
  top: 5px;
  left: calc(50% + 8px);
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--danger-fill);
  color: #fff;
  font-size: 0.75rem;
  line-height: 18px;
  text-align: center;
  box-shadow: 0 0 0 2px var(--card);
}

.tab.on {
  color: var(--ink);
}

.tab.on svg {
  background: var(--sticker);
  color: var(--on-sticker);
}

.tab:active svg {
  background: color-mix(in srgb, var(--sticker) 55%, transparent);
  transform: scale(0.92);
}

.tab.on:active svg {
  background: var(--sticker);
}

.tab:focus-visible {
  outline-offset: -4px;
}

/* 横屏：图标和文字并排 */
@media (max-height: 500px) and (orientation: landscape) {
  .tab {
    grid-auto-flow: column;
    align-items: center;
    gap: 6px;
    font-size: var(--t-sm);
  }
  .dot {
    left: calc(50% - 12px);
  }
}
</style>
