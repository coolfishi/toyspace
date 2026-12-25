<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/** 开着页面时断网：说清眼前的价格和名额不一定是最新的。网络恢复后各页自己会刷新，这条也收起 */
const offline = ref(navigator.onLine === false)
const sync = () => (offline.value = navigator.onLine === false)
onMounted(() => {
  window.addEventListener('online', sync)
  window.addEventListener('offline', sync)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', sync)
  window.removeEventListener('offline', sync)
})
</script>

<template>
  <div class="offline" role="status">
    <Transition name="offline">
      <p v-if="offline">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3 3l18 18M5 12.5a10 10 0 0 1 5-2.7M14.5 10a10 10 0 0 1 4.5 2.5M8.5 16a5 5 0 0 1 7 0M12 19.5v.1" /></svg>
        网络断了，价格和名额可能有变化
      </p>
    </Transition>
  </div>
</template>

<style scoped>
/* 挂在顶栏下沿，跟着顶栏走，不挤动页面 */
.offline {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  pointer-events: none;
}
p {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 12px 0;
  padding: 6px 16px 6px 12px;
  border-radius: 999px;
  background: var(--danger-fill);
  color: #fff;
  font-size: var(--t-sm);
  font-weight: 700;
  box-shadow: 0 6px 16px -6px rgba(22, 26, 58, 0.5);
}
svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
}
/* 手机上贴着顶栏成一条细边，不压住标题 */
@media (max-width: 45em) {
  p {
    width: 100%;
    justify-content: center;
    margin: 0;
    padding: 3px 12px;
    line-height: 1.4;
    border-radius: 0;
    font-size: var(--t-xs);
    box-shadow: none;
  }
}
.offline-enter-active,
.offline-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}
.offline-enter-from,
.offline-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
