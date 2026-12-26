<script setup lang="ts">
import { nextTick, onBeforeUnmount, onUpdated, ref, useId, watch } from 'vue'
import { useBackClose } from '@/router/backClose'
import { shielded } from '@/router/doubleTap'
import { rememberFocus, type FocusBack } from '@/focusBack'

const props = defineProps<{ open: boolean; title: string; busy?: boolean; wide?: boolean; form?: boolean; /** 填过还没保存：误点外面、按 Esc 时先问一句 */ dirty?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const titleId = useId()
const panel = ref<HTMLElement | null>(null)
let focusBack: FocusBack | null = null

const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'

/** 手机键盘弹出时，弹窗只占键盘上方看得见的那一块，保存按钮和正在填的一格都露着 */
const visible = ref<{ top: string; height: string } | null>(null)
let shownHeight = 0
let settle: ReturnType<typeof setTimeout> | undefined
function fitKeyboard() {
  const v = window.visualViewport
  const field = document.activeElement
  if (!v || !(field instanceof HTMLElement) || !panel.value?.contains(field) || !field.matches('input, textarea') || v.scale > 1.05) {
    visible.value = null
    shownHeight = 0
    return
  }
  // 键盘只盖住画面、页面没跟着变矮的浏览器才需要改高度
  visible.value = window.innerHeight - v.height > 80 ? { top: `${v.offsetTop}px`, height: `${v.height}px` } : null
  if (Math.abs(v.height - shownHeight) < 1) return
  shownHeight = v.height
  // 等弹窗按新高度排好再滚，否则按旧高度算会以为已经看得见（开了“减少动态效果”时样式还会晚一帧）
  clearTimeout(settle)
  settle = setTimeout(() => field.scrollIntoView?.({ block: 'nearest' }), 60)
}
function unfit() {
  visible.value = null
  shownHeight = 0
  clearTimeout(settle)
  window.visualViewport?.removeEventListener('resize', fitKeyboard)
  window.visualViewport?.removeEventListener('scroll', fitKeyboard)
}
onBeforeUnmount(unfit)

const asking = ref(false)
const stay = ref<HTMLButtonElement | null>(null)
/** 问要不要放弃之前正在填的那一格 */
let field: HTMLElement | null = null
async function close() {
  if (props.busy) return
  if (!props.dirty) return emit('close')
  if (asking.value) return keepEditing()
  const active = document.activeElement
  field = active instanceof HTMLElement && active.matches('input, select, textarea') && panel.value?.contains(active) ? active : null
  asking.value = true
  await nextTick()
  stay.value?.focus({ preventScroll: true })
}
function keepEditing() {
  asking.value = false
  // 接着填刚才那一格；触屏上不替人弹键盘
  const back = field?.isConnected && !window.matchMedia('(pointer: coarse)').matches ? field : panel.value
  back?.focus({ preventScroll: true })
}
useBackClose(() => props.open, close)

/** 点进数字格就全选，直接打新的数，不用先删旧的；再点一下还能挪光标 */
function onFocusin(e: FocusEvent) {
  const field = e.target
  if (!(field instanceof HTMLInputElement) || field.type !== 'number') return
  // 浏览器放好光标之后再选，否则会被它取消
  setTimeout(() => document.activeElement === field && field.select())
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
    asking.value = false
    shielded()
    if (open) {
      focusBack = rememberFocus()
      await nextTick()
      window.visualViewport?.addEventListener('resize', fitKeyboard)
      window.visualViewport?.addEventListener('scroll', fitKeyboard)
      // 触屏上不替人点进第一格：键盘一弹就挡住半张表，还没看清要填什么
      const touch = window.matchMedia('(pointer: coarse)').matches
      const first = panel.value?.querySelector<HTMLElement>('input, select, textarea, button.btn-primary')
      if (touch && first?.matches('input, select, textarea')) panel.value?.focus()
      else first?.focus()
    } else {
      unfit()
      focusBack?.restore()
      focusBack = null
    }
  },
)

// 出错原因、别人刚改过的提醒写在表单末尾，表单长时可能在滚动区外；一出现就滚到看得见的地方
let shownError = ''
onUpdated(() => {
  const lines = [...(panel.value?.querySelectorAll<HTMLElement>('.error-line, .sync-line') ?? [])]
  const line = lines[lines.length - 1]
  const text = lines.map((l) => l.textContent).join('')
  if (text && text !== shownError) line?.scrollIntoView?.({ block: 'nearest' })
  shownError = text
})

// 没办成时按钮恢复可点：焦点回到刚才那个按钮，按一下回车就能再试
let pressed: HTMLElement | null = null
watch(
  () => props.busy,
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
    <div v-if="open" class="overlay" :class="{ typing: visible }" :style="visible ? { top: visible.top, height: visible.height, bottom: 'auto', '--seen': visible.height } : undefined" @mousedown.self="close">
      <div ref="panel"
        @focusin="onFocusin" class="panel" :class="{ wide, form }" role="dialog" aria-modal="true" tabindex="-1" :aria-labelledby="titleId" @keydown="onKeydown">
        <div class="head">
          <h2 :id="titleId">{{ title }}</h2>
          <button type="button" class="x" aria-label="关闭" :disabled="busy" @click="close">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
          </button>
        </div>
        <div class="body"><slot /></div>
        <div v-if="asking" class="foot ask" role="alert">
          <p>改动还没保存</p>
          <button ref="stay" type="button" class="btn btn-secondary" @click="keepEditing">继续编辑</button>
          <button type="button" class="btn btn-danger" @click="emit('close')">放弃改动</button>
        </div>
        <div v-else-if="$slots.actions" class="foot"><slot name="actions" :close="close" /></div>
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
  /* 跳到某一格时，上面留出它的标题，下面让开吸住的按钮 */
  scroll-padding: 44px 0 96px;
  /* 吸在底部的按钮栏多高：内容里要贴着它放的东西用 */
  --foot: 72px;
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
/* 按“转圈 + 正在保存”留好宽度：点下去时旁边的“取消”不跟着挪 */
.foot :deep(.btn-primary),
.foot :deep(.btn-danger:not(.aside)) {
  min-width: 6.75rem;
}
.ask {
  flex-wrap: wrap;
  align-items: center;
}
.ask p {
  flex: 1 1 7em;
  margin: 0;
  font-weight: 700;
}
.head h2 {
  font-size: 1.625rem;
}
.panel {
  /* 键盘弹出时高度要当场变：开了“减少动态效果”时全局有一段极短的过渡，会晚一拍，滚动就按旧高度算了 */
  transition-property: none;
  animation: rise 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
}
@media (pointer: coarse) {
  .panel {
    --foot: 80px;
  }
}
@media (max-width: 360px) {
  .ask p {
    flex-basis: 100%;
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
    --foot: calc(58px + max(14px, env(safe-area-inset-bottom)));
  }
  .foot {
    margin: 0 -18px;
    padding: 12px 18px max(14px, env(safe-area-inset-bottom));
  }
  .foot :deep(.btn) {
    flex: 1;
  }
  /* 删除放在平时“取消”的位置：做窄些，别和保存一样大 */
  .foot :deep(.btn.aside) {
    flex: 0 0 auto;
    min-width: 88px;
  }
}
/* 长内容往下滚时，标题和关闭按钮留在顶上；底下一小段渐隐，不划线 */
.form .head {
  position: sticky;
  /* 吸住的位置是从内边距以内算的，要减掉 */
  top: -22px;
  z-index: 2;
  margin: -22px -22px 6px;
  padding: 22px 22px 10px;
  background: var(--panel);
}
.form .head::after {
  content: '';
  position: absolute;
  inset: 100% 0 auto;
  height: 8px;
  background: linear-gradient(var(--panel), transparent);
  pointer-events: none;
}
.panel.form {
  scroll-padding-top: calc(60px + 3rem);
}
@media (max-width: 560px) {
  .form .head {
    top: -20px;
    margin: -20px -18px 6px;
    padding: 20px 18px 10px;
  }
}
/* 键盘弹出时地方小，标题跟着滚走 */
.overlay.typing .head {
  position: relative;
  top: 0;
}
.overlay.typing .panel {
  scroll-padding-top: 44px;
}
/* 键盘弹出后按看得见的高度收 */
.overlay.typing .panel {
  max-height: calc(var(--seen) - 12px);
}
.overlay.typing .foot {
  padding-block: 8px 10px;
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
    scroll-padding: 0;
    --foot: 0px;
  }
  .form .head {
    display: contents;
  }
  .form .head::after {
    display: none;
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
  .form .ask {
    flex-wrap: nowrap;
  }
  .form .ask p {
    flex: none;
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
    scroll-padding: 32px 0 12px;
    border-top: 1px solid var(--line);
  }
}
.x:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
</style>
