<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

/** 状态筛选：所有选项直接排出来，点一下就切换；放不下时横着滑 */
const props = defineProps<{ modelValue: string; options: { value: string; label: string }[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; change: [] }>()

const row = ref<HTMLElement | null>(null)

function pick(value: string) {
  if (value === props.modelValue) return
  emit('update:modelValue', value)
  emit('change')
}

/** 选中的那个滑进来，两边留出一点，看得出还能滑 */
function reveal(smooth: boolean) {
  const el = row.value
  const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (!el || !on) return
  const left = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollTo?.({ left, behavior: smooth && !calm ? 'smooth' : 'auto' })
}
onMounted(() => reveal(false))
watch(() => props.modelValue, () => reveal(true), { flush: 'post' })
</script>

<template>
  <div ref="row" class="chips" role="group" :aria-label="label">
    <button v-for="o in options" :key="o.value" type="button" class="chip" :aria-pressed="o.value === modelValue" @click="pick(o.value)">
      {{ o.label }}
    </button>
  </div>
</template>

<style scoped>
.chips {
  position: relative;
  display: flex;
  gap: 4px;
  max-width: 100%;
  padding: 3px;
  border-radius: 12px;
  background: var(--plinth);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}
.chips::-webkit-scrollbar {
  display: none;
}
.chip {
  flex: none;
  min-height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--graphite);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.chip[aria-pressed='true'] {
  background: var(--panel);
  color: var(--ink);
  font-weight: 700;
  box-shadow: 0 1px 3px rgba(22, 26, 58, 0.18);
}
.chip:focus-visible {
  outline-offset: -2px;
}
@media (hover: hover) {
  .chip:hover {
    color: var(--ink);
  }
}
/* 平板也是用手点的 */
@media (pointer: coarse) {
  .chip {
    min-height: 40px;
    padding-inline: 14px;
  }
}
@media (max-width: 720px) {
  /* 左右顶到屏幕边，滑动时不被切断 */
  .chips {
    flex: 1 0 calc(100% + 2 * var(--page-x));
    max-width: none;
    margin-inline: calc(var(--page-x) * -1);
    padding: 0 var(--page-x);
    gap: 8px;
    border-radius: 0;
    background: none;
  }
  .chip {
    min-height: 40px;
    padding-inline: 16px;
    border-radius: 20px;
    background: var(--panel);
    font-size: 0.9375rem;
  }
  .chip[aria-pressed='true'] {
    background: var(--ink);
    color: #fff;
    box-shadow: none;
  }
}
@media (forced-colors: active) {
  .chip[aria-pressed='true'] {
    outline: 2px solid Highlight;
    outline-offset: -2px;
  }
}
</style>
