<script setup lang="ts">
import { nextTick, onBeforeUnmount, onUpdated, ref, useId, watch } from 'vue'
import { anyLayer, useBackClose } from '@/router/backClose'
import { shielded } from '@/router/doubleTap'
import { rememberFocus, type FocusBack } from '@/utils/focusBack'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    /** 处理中时禁止关闭 */
    locked?: boolean
    /** 可能在另一个弹窗里打开，要盖在它上面 */
    above?: boolean
  }>(),
  { locked: false },
)
const emit = defineEmits<{ close: [] }>()

const titleId = useId()
const panel = ref<HTMLElement | null>(null)
let focusBack: FocusBack | null = null

const focusableSelector =
  'a[href], summary, button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusables(): HTMLElement[] {
  return panel.value ? Array.from(panel.value.querySelectorAll<HTMLElement>(focusableSelector)) : []
}

function requestClose() {
  if (!props.locked) emit('close')
}
useBackClose(() => props.open, requestClose)

/** 手机底部抽屉：按住顶部往下拖可以关闭，和点 × 一样 */
const dragY = ref(0)
const dragging = ref(false)
let dragStart = 0
let trail: { y: number; at: number }[] = []

function onDragStart(e: PointerEvent) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
  if (!window.matchMedia('(max-width: 560px)').matches) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  dragging.value = true
  dragStart = e.clientY
  trail = [{ y: e.clientY, at: e.timeStamp }]
}

function onDragMove(e: PointerEvent) {
  if (!dragging.value) return
  trail.push({ y: e.clientY, at: e.timeStamp })
  const dy = Math.max(0, e.clientY - dragStart)
  dragY.value = props.locked ? Math.min(24, dy * 0.2) : dy
}

async function onDragEnd(e: PointerEvent) {
  if (!dragging.value) return
  dragging.value = false
  // 松手前 100 毫秒内的平均速度；停住再松手自然接近 0
  const recent = trail.filter((t) => e.timeStamp - t.at <= 100)
  const from = recent[0]
  const speed = from ? (e.clientY - from.y) / Math.max(16, e.timeStamp - from.at) : 0
  const height = panel.value?.offsetHeight ?? 0
  const far = dragY.value > Math.min(140, height * 0.35)
  const flick = speed > 0.4 && dragY.value > 24
  if (e.type === 'pointerup' && (far || flick)) {
    requestClose()
    await nextTick()
    // 关掉了就从手指松开的位置继续滑下去
    if (!props.open) return
  }
  dragY.value = 0
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    requestClose()
    return
  }
  // 按住回车不松手，不能把下一步的按钮也一起按了
  if (e.key === 'Enter' && e.repeat) e.preventDefault()
  if (e.key !== 'Tab') return
  const items = focusables()
  if (items.length === 0) {
    e.preventDefault()
    panel.value?.focus()
    return
  }
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === panel.value)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  async (open, was) => {
    if (open !== !!was) shielded()
    if (open) {
      dragY.value = 0
      dragging.value = false
      focusBack = rememberFocus()
      document.body.style.overflow = 'hidden'
      await nextTick()
      const preferred = panel.value?.querySelector<HTMLElement>('[data-autofocus]')
      ;(preferred ?? focusables()[0] ?? panel.value)?.focus()
      // 屏幕很矮（或放大到几倍）时，聚焦底部按钮会把标题滚出去；打开时总是从头看起
      if (panel.value) panel.value.scrollTop = 0
    } else {
      // 底下还有弹窗时，页面接着锁住
      if (!anyLayer()) document.body.style.overflow = ''
      focusBack?.restore()
      focusBack = null
    }
  },
  { immediate: true },
)

// 没办成时按钮恢复可点：焦点回到刚才那个按钮，按一下回车就能再试
let pressed: HTMLElement | null = null
watch(
  () => props.locked,
  async (working) => {
    if (working) {
      const active = document.activeElement
      pressed = active instanceof HTMLButtonElement && panel.value?.contains(active) ? active : null
      return
    }
    const button = pressed
    pressed = null
    await nextTick()
    if (!props.open || !button?.isConnected) return
    if (document.activeElement === document.body || document.activeElement === panel.value) button.focus({ preventScroll: true })
  },
)

// 提交时按钮被禁用、切换步骤时按钮被换掉，焦点会掉出弹窗，Esc 和 Tab 就失灵了；收回来
onUpdated(() => {
  requestAnimationFrame(() => {
    if (!props.open || !panel.value || panel.value.contains(document.activeElement)) return
    // 焦点在叠在上面的弹窗里，不去抢
    if (document.activeElement?.closest('[role="dialog"]')) return
    panel.value.focus({ preventScroll: true })
  })
})

// 换到下一步时从头看起，标题不留在滚动区外面
watch(
  () => props.title,
  async () => {
    if (props.open) shielded()
    await nextTick()
    if (panel.value) panel.value.scrollTop = 0
  },
)

onBeforeUnmount(() => {
  if (!anyLayer()) document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="overlay" :class="{ above }" @mousedown.self="requestClose">
        <div
          ref="panel"
          class="panel"
          :class="{ dragged: dragY > 0, dragging, locked }"
          :style="{ '--drag': `${dragY}px` }"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
          @keydown="onKeydown"
        >
          <div
            class="head"
            @pointerdown="onDragStart"
            @pointermove="onDragMove"
            @pointerup="onDragEnd"
            @pointercancel="onDragEnd"
          >
            <h2 :id="titleId">{{ title }}</h2>
            <button class="close" type="button" :disabled="locked" aria-label="关闭" @click="requestClose">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </div>
          <div class="body">
            <slot />
          </div>
          <div v-if="$slots.actions" class="actions">
            <slot name="actions" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(5, 7, 28, 0.62);
}

.overlay.above {
  z-index: 101;
}

.panel {
  position: relative;
  /* 460px，跟着字号放宽 */
  width: min(28.75rem, 100%);
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  overflow: auto;
  background: var(--card);
  border-radius: var(--r-dialog);
  box-shadow: 0 24px 60px rgba(22, 26, 58, 0.35);
  padding: 24px;
}

.panel:focus {
  outline: none;
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

/* 小屏上字号调得很大时，标题仍写在一行 */
.head h2 {
  font-size: min(2rem, 11.5vw);
}

.close {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin: -8px -8px 0 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  transition: opacity 0.15s;
}

/* 不能关的时候收起来，不留一个点不动的叉；位置留着，标题不挪 */
.close:disabled {
  visibility: hidden;
}

@media (hover: hover) {
  .close:not(:disabled):hover {
    background: var(--plinth);
  }
}

/* 主按钮写在最后：并排时在右边；字长、字大放不下时往上折，折到最上面一行 */
.actions {
  display: flex;
  flex-wrap: wrap-reverse;
  gap: 12px;
  margin-top: 24px;
}

.actions :deep(.btn) {
  flex: 1 1 160px;
}

@media (max-width: 560px) {
  .overlay {
    align-items: end;
    padding: 0;
  }
  .panel {
    width: 100%;
    border-radius: var(--r-dialog) var(--r-dialog) 0 0;
    padding: 0 20px max(20px, env(safe-area-inset-bottom));
    transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  /* 整条标题区都能拖 */
  .head {
    margin: 0 -20px;
    padding: 28px 20px 16px;
    touch-action: none;
    user-select: none;
  }
  .panel.dragged {
    transform: translateY(var(--drag));
  }
  .panel.dragging {
    transition: none;
  }
  /* 底部抽屉的提手 */
  .panel::before {
    content: '';
    position: absolute;
    top: 10px;
    left: 50%;
    width: 40px;
    height: 4px;
    margin-left: -20px;
    border-radius: 2px;
    background: var(--plinth-deep);
    transition: opacity 0.15s;
  }
  /* 不能关的时候不显示提手 */
  .panel.locked::before {
    opacity: 0;
  }
}

/* 字号调得很大、一屏放不下时，按钮也吸在底部 */
@media (max-width: 17.4em) and (max-height: 900px) {
  .panel {
    padding-bottom: 0;
  }
  .actions {
    gap: 8px;
    position: sticky;
    bottom: 0;
    z-index: 1;
    margin: 12px -20px 0;
    padding: 12px 20px max(14px, env(safe-area-inset-bottom));
    background: var(--card);
    box-shadow: 0 -1px 0 var(--line);
  }
  /* 最长的“我已付款，查询结果”也写在一行 */
  .actions :deep(.btn) {
    padding-inline: 8px;
    font-size: min(1rem, 8vw);
  }
}

/* 手机横屏放不下整个弹窗时，按钮吸在底部，不用先往下翻 */
@media (min-width: 561px) and (max-height: 500px) {
  .panel {
    max-width: max(600px, 37.5rem);
    width: 100%;
    padding-bottom: 0;
  }
  .head h2 {
    font-size: min(2rem, 38px);
  }
  .actions :deep(.btn) {
    flex: 1 1 auto;
    min-height: 44px;
    padding-inline: 14px;
    /* 三个按钮并排也放得下 */
    font-size: min(var(--t-sm), 3.5vw);
  }
  .actions {
    flex-wrap: nowrap;
    position: sticky;
    bottom: 0;
    z-index: 1;
    margin: 12px -24px 0;
    padding: 12px 24px 16px;
    background: var(--card);
    box-shadow: 0 -1px 0 var(--line);
  }
}

/* 最矮的横屏：标题和上下边距再收一收，规则那两行不被按钮盖住 */
@media (min-width: 561px) and (max-height: 350px) {
  .overlay {
    padding-block: 8px;
  }
  .panel {
    max-height: calc(100vh - 16px);
    max-height: calc(100dvh - 16px);
    padding-top: 14px;
  }
  .head {
    margin-bottom: 8px;
  }
  .head h2 {
    font-size: 1.625rem;
  }
  .close {
    margin-top: -4px;
  }
  .actions {
    padding-block: 8px 10px;
  }
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.24s ease;
}
.modal-enter-active .panel,
.modal-leave-active .panel {
  transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .panel,
.modal-leave-to .panel {
  transform: translateY(16px);
}

@media (max-width: 560px) {
  .modal-enter-from .panel,
  .modal-leave-to .panel {
    transform: translateY(100%);
  }
}
</style>
