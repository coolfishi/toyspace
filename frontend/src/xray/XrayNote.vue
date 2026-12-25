<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { xrayEnabled } from './trace'

/** 透视模式下贴在页面元素旁的小标签，点开是一句话说明后端怎么处理这里 */
defineProps<{ label: string; text: string }>()
const open = ref(false)
const id = useId()

const root = ref<HTMLElement | null>(null)
const bubble = ref<HTMLElement | null>(null)
const shift = ref(0)
const above = ref(false)

/** 右边不超出页面可用宽度（透视面板占掉的也算），下面被底栏或面板挡住时改到上方 */
async function place() {
  shift.value = 0
  above.value = false
  await nextTick()
  if (!bubble.value || !root.value) return
  const box = bubble.value.getBoundingClientRect()
  const right = document.body.getBoundingClientRect().right - parseFloat(getComputedStyle(document.body).paddingRight) - 12
  shift.value = Math.min(0, Math.max(12 - box.left, right - box.right))
  const bars = [...document.querySelectorAll('.xray, .buy-bar, .tabbar')]
    .filter((el) => getComputedStyle(el).position === 'fixed')
    .map((el) => el.getBoundingClientRect())
    // 只算底部的；电脑上的购买栏在顶部
    .filter((r) => r.height > 0 && r.top > window.innerHeight / 3)
  const bottom = Math.min(window.innerHeight, ...bars.map((r) => r.top))
  const header = document.querySelector('header.bar')?.getBoundingClientRect().bottom ?? 0
  above.value = box.bottom > bottom && root.value.getBoundingClientRect().top - box.height - 6 > header
}

function onOutside(e: Event) {
  if (!root.value?.contains(e.target as Node)) open.value = false
}

watch(open, (on) => {
  if (on) {
    place()
    document.addEventListener('pointerdown', onOutside)
  } else {
    document.removeEventListener('pointerdown', onOutside)
  }
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<template>
  <span v-if="xrayEnabled" ref="root" class="note" :class="{ open }">
    <button
      type="button"
      class="pin"
      :aria-expanded="open"
      :aria-controls="id"
      @click.stop.prevent="open = !open"
      @keydown.esc="open = false"
    >
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
        <circle cx="12" cy="12" r="3.2" fill="currentColor" />
        <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
      {{ label }}
    </button>
    <span v-show="open" :id="id" ref="bubble" class="bubble" :class="{ above }" :style="{ left: `${shift}px` }" role="note">{{ text }}</span>
  </span>
</template>

<style scoped>
.note {
  position: relative;
  display: inline-flex;
  vertical-align: middle;
  margin-left: 8px;
  font-family: var(--font-body);
  line-height: 1.4;
}

.pin {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 0;
  border-radius: 999px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-size: 0.75rem;
  font-weight: 900;
  letter-spacing: 0;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 0 0 0 rgba(255, 217, 46, 0.7);
  animation: ping 2.4s ease-out 2;
}

/* 点击区域外扩，视觉大小不变 */
.pin::after {
  content: '';
  position: absolute;
  inset: -9px -4px;
}

.open .pin {
  background: var(--pop);
  color: var(--sticker);
}

.bubble {
  position: absolute;
  z-index: 30;
  top: calc(100% + 6px);
  left: 0;
  width: min(300px, 80vw);
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--pop);
  color: #fff;
  font-size: var(--t-xs);
  font-weight: 400;
  box-shadow: 0 12px 24px -12px rgba(0, 0, 0, 0.5);
}

.bubble.above {
  top: auto;
  bottom: calc(100% + 6px);
}

@keyframes ping {
  to {
    box-shadow: 0 0 0 8px rgba(255, 217, 46, 0);
  }
}
</style>
