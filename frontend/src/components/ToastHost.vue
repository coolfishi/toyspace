<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useToastStore, type Toast } from '@/stores/toast'

const toast = useToastStore()

// 手机上提示条正好盖住顶栏；演示模式的顶栏上面还有一条，滚动后才贴顶，所以要量
const top = ref(0)
function place() {
  top.value = Math.max(0, document.querySelector('header.bar')?.getBoundingClientRect().top ?? 0)
}
watch(
  () => toast.items.length > 0,
  (on) => {
    if (on) {
      place()
      window.addEventListener('scroll', place, { passive: true })
    } else window.removeEventListener('scroll', place)
  },
  { immediate: true, flush: 'sync' },
)
// 手机上往上划一下就收起来，不用去够那个小叉
let from: { id: number; y: number } | null = null
function onDown(e: PointerEvent, id: number) {
  if (e.pointerType !== 'touch') return
  toast.hold()
  from = { id, y: e.clientY }
}
function onUp(e: PointerEvent, id: number) {
  if (e.pointerType !== 'touch') return
  if (from?.id === id && e.type === 'pointerup' && from.y - e.clientY > 20) close(id)
  toast.release()
  from = null
}

// 从哪里进到提示里的，点完就把焦点还回去，不掉到页面开头
let before: HTMLElement | null = null
function onFocus(e: FocusEvent) {
  toast.hold()
  const el = e.relatedTarget
  if (el instanceof HTMLElement && !el.closest('.toasts')) before = el
}
function close(id: number) {
  const inside = document.activeElement?.closest('.toasts')
  toast.dismiss(id)
  // 输入框就不还了：触屏上会弹键盘
  if (inside && before?.isConnected && !before.matches('input, textarea, select')) before.focus({ preventScroll: true })
}

function act(t: Toast) {
  close(t.id)
  t.action?.run()
}

onBeforeUnmount(() => window.removeEventListener('scroll', place))
</script>

<template>
  <div
    class="toasts"
    aria-live="polite"
    :style="{ '--bar-top': `${top}px` }"
    @pointerenter="toast.hold()"
    @pointerleave="toast.release()"
    @focusin="onFocus"
    @focusout="toast.release()"
  >
    <TransitionGroup name="toast">
      <div
        v-for="t in toast.items"
        :key="t.id"
        class="toast"
        :class="t.tone"
        @pointerdown="onDown($event, t.id)"
        @pointerup="onUp($event, t.id)"
        @pointercancel="onUp($event, t.id)"
      >
        <svg class="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#fff" />
          <path v-if="t.tone === 'success'" d="M7 12.5l3.4 3.4L17 9" />
          <path v-else-if="t.tone === 'error'" d="M12 6.5v6.5M12 17v.1" />
          <path v-else d="M12 11v6.5M12 7v.1" />
        </svg>
        <span>{{ t.text }}</span>
        <button v-if="t.action" type="button" class="act" @click="act(t)">{{ t.action.label }}</button>
        <button type="button" class="x" aria-label="关闭提示" @click="close(t.id)">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  z-index: 200;
  top: var(--bar-top);
  left: 0;
  right: 0;
  display: grid;
  pointer-events: none;
}

/* 手机上几条叠在同一处，只露最新的一条；它收起后还没到时间的旧提示再露出来 */
.toasts > * {
  grid-area: 1 / 1;
}

.toast {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: var(--header-h);
  padding: 8px var(--gutter);
  background: var(--pop);
  color: #fff;
  box-shadow: 0 10px 24px -10px rgba(22, 26, 58, 0.6);
  touch-action: none;
  font-size: var(--t-sm);
  pointer-events: auto;
}

.toast.success {
  background: var(--ok-fill);
}

.toast.error {
  background: var(--danger-fill);
}

.icon {
  flex: none;
  fill: none;
  stroke: var(--on-sticker);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.success .icon {
  stroke: var(--ok-fill);
}
.error .icon {
  stroke: var(--danger-fill);
}

.toast .x {
  position: relative;
  flex: none;
  margin-left: auto;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.toast .act {
  position: relative;
  flex: none;
  margin: 0 0 0 auto;
  padding: 4px 12px;
  border: 1.5px solid currentColor;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.toast .act + .x {
  margin-left: 0;
}

.toast .act::after {
  content: '';
  position: absolute;
  inset: -8px -4px;
}

.toast .x::after {
  content: '';
  position: absolute;
  inset: -8px;
}

@media (min-width: 47.5625em) {
  .toasts {
    top: calc(var(--header-h) + 44px);
    left: auto;
    right: max(var(--gutter), calc((100vw - var(--maxw)) / 2 + var(--gutter)));
    gap: 8px;
    width: 360px;
  }
  .toasts > * {
    grid-area: auto;
  }
  .toast {
    min-height: 52px;
    padding: 12px 12px 12px 16px;
    border-radius: 12px;
  }
}

/* 透视面板占掉右侧时让开 */
@media (min-width: 68.75em) {
  :global(html.xray-open .toasts) {
    right: max(calc(var(--xray-w) + var(--gutter)), calc((100vw + var(--xray-w) - var(--maxw)) / 2 + var(--gutter)));
  }
}
/* 手机横屏时面板在右侧，提示只占左边 */
@media (min-width: 35.0625em) and (max-width: 68.6875em) and (max-height: 500px) {
  :global(html.xray-open .toasts) {
    right: var(--xray-side);
  }
}
@media (min-width: 47.5625em) and (max-width: 68.6875em) and (max-height: 500px) {
  :global(html.xray-open .toasts) {
    right: calc(var(--xray-side) + 12px);
  }
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
