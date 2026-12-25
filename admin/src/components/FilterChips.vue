<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { fmtCount } from '@/api'
import { shielded } from '@/router/doubleTap'

/** 状态筛选：所有选项直接排出来，点一下就切换；放不下时横着滑 */
const props = defineProps<{ modelValue: string; options: { value: string; label: string; /** 要处理的数量，有才显示 */ count?: number; tone?: 'warn' | 'danger' }[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; change: [] }>()

const row = ref<HTMLElement | null>(null)

function pick(value: string) {
  if (value === props.modelValue) return
  // 标签条会滑动，旁边那个可能滑到手指底下：连点不会选过去
  shielded()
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
      {{ o.label }}<span v-if="o.count" class="n num" :class="o.tone">{{ fmtCount(o.count) }}</span>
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
.n {
  display: inline-block;
  min-width: 20px;
  margin: 0 -4px 0 6px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--plinth);
  color: var(--ink);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: max(20px, 1.5em);
  text-align: center;
}
.n.warn {
  background: var(--warn-bg);
  color: var(--warn);
}
.n.danger {
  background: var(--danger-fill);
  color: #fff;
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
@media (max-width: 45em) {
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
    background: var(--solid);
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
