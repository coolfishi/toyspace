<script setup lang="ts">
import { nextTick, onUpdated, ref, useId, watch } from 'vue'

const props = defineProps<{ open: boolean; title: string; busy?: boolean; wide?: boolean; form?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const titleId = useId()
const panel = ref<HTMLElement | null>(null)
let restore: HTMLElement | null = null

const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'

function close() {
  if (!props.busy) emit('close')
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') return close()
  if (e.key !== 'Tab' || !panel.value) return
  const items = Array.from(panel.value.querySelectorAll<HTMLElement>(selector))
  if (!items.length) return
  const first = items[0]
  const last = items[items.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      restore = document.activeElement as HTMLElement | null
      await nextTick()
      panel.value?.querySelector<HTMLElement>('input, select, textarea, button.btn-primary')?.focus()
    } else if (restore && document.contains(restore)) {
      restore.focus()
    }
  },
)

// 出错原因写在表单末尾，表单长时可能在滚动区外；一出现就滚到看得见的地方
let shownError = ''
onUpdated(() => {
  const line = panel.value?.querySelector<HTMLElement>('.error-line')
  const text = line?.textContent ?? ''
  if (text && text !== shownError) line?.scrollIntoView?.({ block: 'nearest' })
  shownError = text
})

// 提交时按钮被禁用，焦点会掉出弹窗，Esc 和 Tab 就失灵了；收回来
onUpdated(() => {
  requestAnimationFrame(() => {
    if (!props.open || !panel.value || panel.value.contains(document.activeElement)) return
    panel.value.focus({ preventScroll: true })
  })
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="overlay" @mousedown.self="close">
      <div ref="panel" class="panel" :class="{ wide, form }" role="dialog" aria-modal="true" tabindex="-1" :aria-labelledby="titleId" @keydown="onKeydown">
        <div class="head">
          <h2 :id="titleId">{{ title }}</h2>
          <button type="button" class="x" aria-label="关闭" :disabled="busy" @click="close">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
          </button>
        </div>
        <div class="body"><slot /></div>
        <div v-if="$slots.actions" class="foot"><slot name="actions" /></div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.panel:focus {
  outline: none;
}

.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(5, 7, 28, 0.6);
}
.panel {
  width: min(520px, 100%);
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  overflow: auto;
  padding: 22px 22px 0;
  border-radius: 18px;
  background: var(--panel);
  box-shadow: 0 24px 60px rgba(5, 7, 28, 0.35);
}
.panel.wide {
  width: min(760px, 100%);
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.x {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: -6px -10px -6px 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}
@media (hover: hover) {
  .x:hover {
    background: var(--plinth);
  }
}
.body {
  padding-bottom: 20px;
}
/* 表单再长，保存按钮也一直看得到 */
.foot {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin: 0 -22px;
  padding: 14px 22px 20px;
  border-top: 1px solid var(--line);
  background: var(--panel);
}
.head h2 {
  font-size: 1.625rem;
}
.panel {
  animation: rise 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
}
@media (max-width: 560px) {
  .overlay {
    align-items: end;
    padding: 0;
  }
  .panel,
  .panel.wide {
    width: 100%;
    max-height: calc(100vh - 40px);
    max-height: calc(100dvh - 40px);
    padding: 20px 18px 0;
    border-radius: 18px 18px 0 0;
  }
  .foot {
    margin: 0 -18px;
    padding: 12px 18px max(14px, env(safe-area-inset-bottom));
  }
  .foot :deep(.btn) {
    flex: 1;
  }
}
/* 滚到出错原因时，让开底部吸住的按钮 */
.body :deep(.error-line) {
  scroll-margin-bottom: 100px;
}
/* 手机横屏填表：标题、按钮收成顶上一条，剩下的高度都给输入框，只滚动表单 */
@media (min-width: 540px) and (max-height: 500px) and (orientation: landscape) {
  .overlay {
    padding: 8px max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  }
  .panel.form {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    width: min(760px, 100%);
    max-height: calc(100vh - 16px);
    max-height: calc(100dvh - 16px);
    padding: 0;
    overflow: hidden;
  }
  .form .head {
    display: contents;
  }
  .form .head h2 {
    grid-area: 1 / 1;
    padding-left: 18px;
    font-size: 1.25rem;
  }
  .form .foot {
    position: static;
    grid-area: 1 / 2;
    margin: 0;
    padding: 5px 0;
    border: 0;
  }
  .form .x {
    grid-area: 1 / 3;
    margin: 0 6px;
  }
  .form .body {
    grid-area: 2 / 1 / auto / -1;
    align-self: stretch;
    padding: 12px 18px 14px;
    overflow: auto;
    border-top: 1px solid var(--line);
  }
}
</style>
