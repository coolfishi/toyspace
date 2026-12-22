<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const current = computed(() => {
  if (route.name === 'orders') return 'orders'
  if (route.path !== '/') return ''
  return route.hash === '#teams' ? 'teams' : 'home'
})
</script>

<template>
  <!-- 手机底部标签栏；商品页底部是购买栏，不显示这里 -->
  <nav v-if="!route.path.startsWith('/products/')" class="tabbar" aria-label="底部导航">
    <RouterLink to="/" class="tab" :class="{ on: current === 'home' }">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.5 12 4l8 6.5V20H4z" /><path d="M9.5 20v-5.5h5V20" /></svg>
      首页
    </RouterLink>
    <RouterLink :to="{ path: '/', hash: '#teams' }" class="tab" :class="{ on: current === 'teams' }">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M18.5 7.5v6M15.5 10.5h6" /></svg>
      拼团
    </RouterLink>
    <RouterLink to="/orders" class="tab" :class="{ on: current === 'orders' }">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8.5l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8.5" /></svg>
      订单
    </RouterLink>
  </nav>
</template>

<style scoped>
.tabbar {
  display: none;
}

@media (max-width: 720px) {
  .tabbar {
    position: fixed;
    z-index: 40;
    left: 0;
    right: 0;
    bottom: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    height: var(--tabbar-h);
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--card);
    box-shadow: 0 -1px 0 var(--line), 0 -10px 24px -16px rgba(22, 26, 58, 0.45);
  }
}

.tab {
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
  transition: background-color 0.2s;
}

.tab.on {
  color: var(--ink);
}

.tab.on svg {
  background: var(--sticker);
}

.tab:focus-visible {
  outline-offset: -4px;
}
</style>
