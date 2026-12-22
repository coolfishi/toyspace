<script setup lang="ts">
import { nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import { useBackOnline } from '@/composables/useBackOnline'
import type { ProductImage } from '@/types'

/** 全屏看完整照片：左右滑、方向键、按钮都能翻，点空白处或 Esc 关闭 */
const props = defineProps<{ images: ProductImage[] }>()
const emit = defineEmits<{ close: [index: number] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const track = ref<HTMLElement | null>(null)
const current = ref(0)
const shown = ref(false)
/** 正在淡出 */
const closing = ref(false)
const dragY = ref(0)
const dragging = ref(false)

/** 没加载出来的图，和重新加载的次数（换一个 key 就会重新请求） */
const failed = reactive(new Set<string>())
const round = ref(0)
function reload() {
  failed.clear()
  round.value++
}
useBackOnline(() => failed.size && reload())

async function open(i: number) {
  // 上次没出来的，这次打开再试
  if (failed.size) reload()
  shown.value = true
  closing.value = false
  dragY.value = 0
  current.value = i
  await nextTick()
  dialog.value?.showModal()
  document.body.style.overflow = 'hidden'
  const el = track.value
  el?.scrollTo({ left: i * el.clientWidth, behavior: 'instant' })
}
defineExpose({ open })

function onClosed() {
  document.body.style.overflow = ''
  shown.value = false
  emit('close', current.value)
}
onBeforeUnmount(() => {
  if (shown.value) document.body.style.overflow = ''
})

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 淡出后再真正关掉 */
function close() {
  if (closing.value) return
  if (reducedMotion()) {
    dialog.value?.close()
    return
  }
  closing.value = true
  setTimeout(() => dialog.value?.close(), 180)
}

/** 手机上往下划关闭；左右滑仍由浏览器翻页（touch-action: pan-x） */
let start: { x: number; y: number; at: number } | null = null
function onDown(e: PointerEvent) {
  start = e.pointerType === 'touch' && e.isPrimary ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : null
}
function onMove(e: PointerEvent) {
  if (!start || !e.isPrimary) return
  const dy = e.clientY - start.y
  if (!dragging.value) {
    if (dy < 10 || dy < Math.abs(e.clientX - start.x)) return
    dragging.value = true
  }
  dragY.value = Math.max(0, dy)
}
function onUp(e: PointerEvent) {
  if (!start) return
  const speed = dragY.value / Math.max(16, e.timeStamp - start.at)
  start = null
  if (!dragging.value) return
  dragging.value = false
  if (e.type === 'pointerup' && (dragY.value > 110 || (dragY.value > 30 && speed > 0.5))) close()
  else dragY.value = 0
}

function go(step: number) {
  const el = track.value
  const next = current.value + step
  if (!el || next < 0 || next >= props.images.length) return
  const smooth = !reducedMotion()
  current.value = next
  el.scrollTo({ left: next * el.clientWidth, behavior: smooth ? 'smooth' : 'instant' })
}

let settle: ReturnType<typeof setTimeout> | undefined
function onScroll() {
  clearTimeout(settle)
  settle = setTimeout(() => {
    const el = track.value
    if (el?.clientWidth) current.value = Math.round(el.scrollLeft / el.clientWidth)
  }, 80)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowRight') go(1)
  else if (e.key === 'ArrowLeft') go(-1)
  else return
  e.preventDefault()
}
</script>

<template>
  <Teleport to="body">
    <dialog
      v-if="shown"
      ref="dialog"
      class="viewer"
      :class="{ closing, dragging }"
      :style="{ '--drag': `${dragY}px`, '--away': Math.min(1, dragY / 320) }"
      aria-label="商品大图"
      @cancel.prevent="close"
      @close="onClosed"
      @keydown="onKeydown"
    >
      <div
        ref="track"
        class="track"
        tabindex="-1"
        @scroll.passive="onScroll"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      >
        <div v-for="(img, i) in images" :key="img.src" class="slide" :aria-hidden="i !== current" @click.self="close">
          <div v-if="failed.has(img.src)" class="failed" role="status">
            <p>这张照片没有加载出来</p>
            <button type="button" class="btn btn-secondary" @click="reload">重新加载</button>
          </div>
          <img
            v-else
            :key="round"
            :src="img.src"
            :alt="img.alt"
            :style="{ backgroundImage: img.preview }"
            width="550"
            height="800"
            data-own-error
            @error="failed.add(img.src)"
          />
        </div>
      </div>
      <p class="cap" aria-live="polite">
        {{ images[current]?.label }} <span class="num">{{ current + 1 }}/{{ images.length }}</span>
      </p>
      <button type="button" class="ctl close" autofocus aria-label="关闭大图" @click="close">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <button type="button" class="ctl prev" aria-label="上一张" :disabled="current === 0" @click="go(-1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <button type="button" class="ctl next" aria-label="下一张" :disabled="current === images.length - 1" @click="go(1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </button>
    </dialog>
  </Teleport>
</template>

<style scoped>
.viewer {
  width: 100vw;
  max-width: none;
  height: 100vh;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  /* 往下划时背景变淡，露出后面的商品页 */
  background: rgb(5 7 28 / calc(1 - var(--away, 0) * 0.6));
  color: #fff;
  overflow: hidden;
  transition: opacity 0.18s ease-in, background-color 0.2s;
}

.viewer::backdrop {
  background: transparent;
}

.viewer.closing {
  opacity: 0;
}

.viewer.dragging,
.viewer.dragging .track {
  transition: none;
}

.viewer.dragging .ctl,
.viewer.dragging .cap {
  opacity: 0;
}

.viewer[open] {
  animation: viewer-in 0.2s ease-out;
}

@keyframes viewer-in {
  from {
    opacity: 0;
  }
}

.track {
  display: flex;
  height: 100%;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  touch-action: pan-x pinch-zoom;
  transform: translateY(var(--drag, 0)) scale(calc(1 - var(--away, 0) * 0.12));
  transition: transform 0.2s ease-out;
  scrollbar-width: none;
}

.track::-webkit-scrollbar {
  display: none;
}

.slide {
  flex: 0 0 100%;
  display: grid;
  place-items: center;
  padding: 60px 0 calc(60px + env(safe-area-inset-bottom));
  scroll-snap-align: start;
  scroll-snap-stop: always;
}

.failed {
  display: grid;
  justify-items: center;
  gap: 16px;
  color: rgba(255, 255, 255, 0.85);
}

/* 照片原高 800，不放大到发糊；没到之前先显示模糊小样 */
.slide img {
  --room: calc(100vh - 120px - env(safe-area-inset-bottom));
  width: min(100%, 580px, calc(var(--room) * 0.6875));
  height: auto;
  aspect-ratio: auto 550 / 800;
  background: center / cover;
  border-radius: 10px;
}

@supports (height: 100dvh) {
  .slide img {
    --room: calc(100dvh - 120px - env(safe-area-inset-bottom));
  }
}

.cap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(18px + env(safe-area-inset-bottom));
  text-align: center;
  pointer-events: none;
}

.cap .num {
  margin-left: 6px;
  color: var(--sticker);
}

.ctl {
  position: absolute;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  cursor: pointer;
}

.ctl svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ctl:focus-visible {
  outline: 3px solid var(--sticker);
  outline-offset: 2px;
}

.ctl:disabled {
  opacity: 0.3;
  cursor: default;
}

.close {
  top: calc(8px + env(safe-area-inset-top));
  right: max(12px, var(--edge));
}

.prev,
.next {
  top: calc(50% - 22px);
}

.prev {
  left: max(12px, var(--edge), calc(50% - 400px));
}

.next {
  right: max(12px, var(--edge), calc(50% - 400px));
}

/* 触屏直接滑，不放箭头挡照片 */
@media (hover: none) and (pointer: coarse) {
  .prev,
  .next {
    display: none;
  }
}

@media (max-height: 500px) {
  .slide {
    padding: 8px 0;
  }
  .slide img {
    --room: calc(100vh - 16px);
  }
  @supports (height: 100dvh) {
    .slide img {
      --room: calc(100dvh - 16px);
    }
  }
  .cap {
    left: auto;
    right: max(20px, var(--edge));
  }
}
</style>
