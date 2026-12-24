<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { isMac, isSearchKey, searchKeyLabel } from '@/searchKey'

/** 列表和链路页的搜索框：带清空；手机上查完收起键盘，露出结果 */
defineProps<{ modelValue: string; label: string; placeholder: string; /** 只会输数字：弹数字键盘 */ digits?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; clear: [] }>()
const field = ref<HTMLInputElement | null>(null)

function wipe() {
  emit('update:modelValue', '')
  field.value?.focus()
  emit('clear')
}
/** 提交时调用；电脑上焦点留着，方便接着改 */
function done() {
  if (window.matchMedia('(pointer: coarse)').matches) field.value?.blur()
}
defineExpose({ done })

/** 原来的内容选中，直接打字就换掉；弹窗开着时不抢焦点 */
function onKey(e: KeyboardEvent) {
  if (!isSearchKey(e) || document.querySelector('[role="dialog"]')) return
  e.preventDefault()
  field.value?.focus()
  field.value?.select()
}
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="search" :class="{ filled: modelValue }">
    <svg class="glass" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
    <input
      ref="field"
      class="input"
      type="text"
      :value="modelValue"
      :inputmode="digits ? 'numeric' : undefined"
      enterkeyhint="search"
      autocomplete="off"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
      :placeholder="placeholder"
      :aria-label="label"
      :aria-keyshortcuts="isMac() ? 'Meta+K' : 'Control+K'"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <kbd v-if="!modelValue" class="hint" aria-hidden="true">{{ searchKeyLabel() }}</kbd>
    <button v-if="modelValue" type="button" class="wipe" aria-label="清空搜索" @click="wipe">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
    </button>
  </div>
</template>

<style scoped>
.search {
  position: relative;
}
.input {
  width: 100%;
  padding-inline: 34px 10px;
  text-overflow: ellipsis;
}
/* 有字时给清空按钮让位 */
.filled .input {
  padding-right: 38px;
}
svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
}
.glass {
  position: absolute;
  top: 50%;
  left: 11px;
  width: 17px;
  height: 17px;
  color: var(--graphite);
  transform: translateY(-50%);
  pointer-events: none;
}
/* 快捷键提示：只给用鼠标的电脑看，点进去就收起 */
.hint {
  position: absolute;
  top: 50%;
  right: 9px;
  padding: 1px 6px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--graphite);
  font: 0.6875rem/1.5 var(--font-display);
  white-space: nowrap;
  transform: translateY(-50%);
  pointer-events: none;
}
.input:focus ~ .hint {
  display: none;
}
@media (max-width: 62.5em), (pointer: coarse) {
  .hint {
    display: none;
  }
}
.wipe {
  position: absolute;
  inset: 0 0 0 auto;
  display: grid;
  place-items: center;
  width: 38px;
  padding: 0;
  border: 0;
  border-radius: 9px;
  background: none;
  color: var(--graphite);
  cursor: pointer;
}
.wipe svg {
  width: 18px;
  height: 18px;
}
.wipe:focus-visible {
  outline-offset: -3px;
}
@media (hover: hover) {
  .wipe:hover {
    color: var(--ink);
  }
}
@media (max-width: 45em), (pointer: coarse) {
  .filled .input {
    padding-right: 44px;
  }
  .wipe {
    width: 44px;
  }
}
</style>
