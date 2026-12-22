<script setup lang="ts">
import { ref } from 'vue'
import { toast } from '@/toast'

/** 编号：点一下就复制。电脑上鼠标移到这一行才露出图标，触屏上一直显示 */
const props = defineProps<{ value: string; name: string }>()
const done = ref(false)
let timer = 0

/** 非 https 地址下没有剪贴板接口，退回老办法 */
function legacyCopy(text: string) {
  const box = document.createElement('textarea')
  box.value = text
  box.style.cssText = 'position:fixed;opacity:0'
  document.body.append(box)
  box.select()
  const ok = document.execCommand('copy')
  box.remove()
  return ok
}

async function copy(e: MouseEvent) {
  const button = e.currentTarget as HTMLElement
  let ok = false
  try {
    await navigator.clipboard.writeText(props.value)
    ok = true
  } catch {
    ok = legacyCopy(props.value)
    button.focus({ preventScroll: true })
  }
  if (!ok) return toast('没能复制，请手动选中编号', 'error')
  toast(`已复制${props.name} ${props.value}`)
  done.value = true
  clearTimeout(timer)
  timer = window.setTimeout(() => (done.value = false), 1600)
}
</script>

<template>
  <span class="copy-id num">
    {{ value }}
    <button type="button" class="copy" :class="{ done }" :aria-label="`复制${name} ${value}`" :title="`复制${name}`" @click.stop="copy">
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path v-if="done" d="M5 12.5l4.5 4.5L19 7.5" />
        <path v-else d="M9 9h10v11H9zM15 9V4H5v11h4" />
      </svg>
    </button>
  </span>
</template>

<style scoped>
.copy-id {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  white-space: nowrap;
  overflow-wrap: normal;
}
.copy {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  /* 不撑高所在的行 */
  margin-block: -4px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--violet);
  cursor: pointer;
}
/* 图标小，可点的范围放大 */
.copy::after {
  position: absolute;
  inset: -8px;
  content: '';
}
.copy svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.copy.done {
  color: var(--ok);
}
@media (hover: hover) {
  .copy:hover {
    background: var(--violet-mist);
  }
  tr .copy:not(.done):not(:focus-visible) {
    opacity: 0;
  }
  tr:hover .copy:not(.done) {
    opacity: 1;
  }
}
</style>
