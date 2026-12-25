<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/** 放在加载占位里：几秒还没加载完就说一声还在等。浮在占位上面，出现时页面不跳 */
const slow = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
onMounted(() => (timer = setTimeout(() => (slow.value = true), 4000)))
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <p v-if="slow" class="slow-note">网络有点慢，还在加载</p>
</template>

<style scoped>
.slow-note {
  position: absolute;
  z-index: 1;
  top: 16px;
  left: 50%;
  margin: 0;
  padding: 6px 16px;
  border-radius: 999px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-size: var(--t-sm);
  font-weight: 700;
  white-space: nowrap;
  transform: translateX(-50%);
  animation: slow-in 0.25s ease-out;
}
@keyframes slow-in {
  from {
    opacity: 0;
  }
}
</style>
