<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useBackOnline } from '@/composables/useBackOnline'
import { useBackClose } from '@/router/backClose'
import { shielded } from '@/router/doubleTap'
import { usePhotoZoom } from '@/composables/usePhotoZoom'
import type { ProductImage } from '@/types'

/** 全屏看完整照片：左右滑、方向键、按钮都能翻；双指、双击或点一下放大；点空白处或 Esc 关闭 */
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
const loaded = reactive(new Set<string>())
function reload() {
  failed.clear()
  round.value++
}
useBackOnline(() => failed.size && reload())

const photo = usePhotoZoom(
  () => track.value?.children[current.value]?.querySelector<HTMLElement>('img'),
  () => track.value,
)
const { zoom, zoomed } = photo
watch(current, photo.reset)
onMounted(() => window.addEventListener('resize', photo.reset))
onBeforeUnmount(() => window.removeEventListener('resize', photo.reset))

/** 双指时不让浏览器当成横滑，否则捏合会被打断 */
function onTouchMove(e: TouchEvent) {
  if (e.touches.length > 1 && e.cancelable) e.preventDefault()
}

/** 点空白处：放大着就先还原，拖动松手不算点 */
function onBlank() {
  if (photo.dragged()) return
  if (zoomed.value) photo.reset()
  else close()
}

async function open(i: number) {
  // 上次没出来的，这次打开再试
  if (failed.size) reload()
  shielded()
  shown.value = true
  closing.value = false
  dragY.value = 0
  photo.reset()
  current.value = i
  await nextTick()
  dialog.value?.showModal()
  openedAt = performance.now()
  document.body.style.overflow = 'hidden'
  const el = track.value
  el?.scrollTo({ left: i * el.clientWidth, behavior: 'instant' })
}
defineExpose({ open })

function onClosed() {
  document.body.style.overflow = ''
  shown.value = false
  shielded()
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
useBackClose(() => shown.value, close)

/** 手机上往下划关闭；左右滑仍由浏览器翻页（touch-action: pan-x） */
let start: { x: number; y: number; at: number } | null = null
/** 双击照片打开的，第二下落在大图上：不算，先让人看到整张 */
let openedAt = -Infinity
function onDown(e: PointerEvent) {
  takeOver()
  if (e.pointerType === 'mouse' && e.timeStamp - openedAt < 400) return
  photo.down(e)
  start = e.pointerType === 'touch' && e.isPrimary && !zoomed.value ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : null
}
function onMove(e: PointerEvent) {
  if (!dragging.value && photo.move(e)) {
    start = null
    return
  }
  if (!start || !e.isPrimary) return
  const dy = e.clientY - start.y
  if (!dragging.value) {
    if (dy < 10 || dy < Math.abs(e.clientX - start.x)) return
    dragging.value = true
  }
  dragY.value = Math.max(0, dy)
}
function onUp(e: PointerEvent) {
  photo.up(e)
  if (!start) return
  const speed = dragY.value / Math.max(16, e.timeStamp - start.at)
  start = null
  if (!dragging.value) return
  dragging.value = false
  if (e.type === 'pointerup' && (dragY.value > 110 || (dragY.value > 30 && speed > 0.5))) close()
  else dragY.value = 0
}

const go = (step: number) => goTo(current.value + step)
function goTo(next: number) {
  const el = track.value
  if (!el || next < 0 || next >= props.images.length || next === current.value) return
  const smooth = !reducedMotion()
  clearTimeout(settle)
  jumping = true
  current.value = next
  el.scrollTo({ left: next * el.clientWidth, behavior: smooth ? 'smooth' : 'instant' })
}

/** 用按钮或方向键翻的，途中不改张数 */
let jumping = false
let settle: ReturnType<typeof setTimeout> | undefined
function sync() {
  const el = track.value
  if (el?.clientWidth) current.value = Math.round(el.scrollLeft / el.clientWidth)
}
/** 停稳了：点着翻的就对齐到要看的那张（动画可能被卡在半路）；手滑的按停下的位置算 */
function land() {
  const el = track.value
  if (jumping && el && Math.abs(el.scrollLeft - current.value * el.clientWidth) > 1) el.scrollTo?.({ left: current.value * el.clientWidth, behavior: 'instant' })
  else if (!jumping) sync()
  jumping = false
}
/** 翻到一半手指或滚轮接手了：以手为准 */
const takeOver = () => {
  jumping = false
}
function onScroll() {
  if (!jumping) sync()
  clearTimeout(settle)
  settle = setTimeout(land, 80)
}

/** 放大后方向键先用来挪照片，挪到边了、或没放大时左右翻页 */
const ARROWS: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
function onKeydown(e: KeyboardEvent) {
  // Alt + 方向键是浏览器的前进后退，Ctrl 加减是缩放网页
  if (!shown.value || e.altKey || e.ctrlKey || e.metaKey) return
  const arrow = ARROWS[e.key]
  if (arrow) {
    const moved = zoomed.value && photo.pan(...arrow)
    if (!moved && arrow[0]) go(arrow[0])
    else if (!zoomed.value) return
  } else if (e.key === 'Home') goTo(0)
  else if (e.key === 'End') goTo(props.images.length - 1)
  else if (e.key === '+' || e.key === '=') photo.step(1.5)
  else if (e.key === '-') photo.step(1 / 1.5)
  else return
  e.preventDefault()
}
// 点过的按钮没了（重新加载）焦点会掉到页面上，按键也要管用：在整个窗口上听
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

/** Esc：放大着就先还原，和点空白处一样 */
function onEsc() {
  if (zoomed.value) photo.reset()
  else close()
}
</script>

<template>
  <Teleport to="body">
    <dialog
      v-if="shown"
      ref="dialog"
      class="viewer"
      :class="{ closing, dragging, zoomed }"
      :style="{ '--drag': `${dragY}px`, '--away': Math.min(1, dragY / 320) }"
      aria-label="商品大图"
      @cancel.prevent="onEsc"
      @close="onClosed"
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
        @touchmove="onTouchMove"
        @wheel="(takeOver(), photo.wheel($event))"
      >
        <div v-for="(img, i) in images" :key="img.src" class="slide" :aria-hidden="i !== current" @click.self="onBlank">
          <div v-if="failed.has(img.src)" class="failed" role="status">
            <p>这张照片没有加载出来</p>
            <button type="button" class="btn btn-secondary" @click="reload">重新加载</button>
          </div>
          <span v-else-if="!loaded.has(img.src)" :key="`wait-${round}`" class="img-wait" role="status"><span class="spinner" aria-hidden="true" />正在加载照片</span>
          <img
            v-if="!failed.has(img.src)"
            :key="round"
            :src="img.src"
            :alt="img.alt"
            :style="{
              backgroundImage: img.preview,
              '--ratio': img.width / img.height,
              aspectRatio: `${img.width} / ${img.height}`,
              transform: i === current && zoomed ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : undefined,
            }"
            :width="img.width"
            :height="img.height"
            draggable="false"
            data-own-error
            @load="loaded.add(img.src)"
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
      <button type="button" class="ctl zoom" :aria-label="zoomed ? '还原照片' : '放大照片'" :aria-disabled="failed.has(images[current]?.src)" @click="failed.has(images[current]?.src) || photo.toggle()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 16l5 5M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15M7.5 10.5h6" /><path v-if="!zoomed" d="M10.5 7.5v6" /></svg>
      </button>
      <!-- 到头了只标成不可用、不真的禁用：禁用会丢焦点，方向键跟着失灵 -->
      <button type="button" class="ctl prev" aria-label="上一张" :aria-disabled="current === 0" @click="go(-1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <button type="button" class="ctl next" aria-label="下一张" :aria-disabled="current === images.length - 1" @click="go(1)">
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
  touch-action: pan-x;
  transform: translateY(var(--drag, 0)) scale(calc(1 - var(--away, 0) * 0.12));
  transition: transform 0.2s ease-out;
  scrollbar-width: none;
}

/* 放大后手指用来拖照片，不翻页 */
.zoomed .track {
  overflow-x: hidden;
  touch-action: none;
}

.track::-webkit-scrollbar {
  display: none;
}

.slide {
  flex: 0 0 100%;
  display: grid;
  place-items: center;
  position: relative;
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
  width: min(100%, 580px, calc(var(--room) * var(--ratio, 0.6875)));
  height: auto;
  background: center / cover;
  border-radius: 10px;
  cursor: zoom-in;
  user-select: none;
  -webkit-user-drag: none;
  transition: transform 0.2s ease-out;
}

.zoomed .slide img {
  position: relative;
  cursor: grab;
}

/* 跟手的时候不要过渡 */
.zoomed .slide img:active,
.zoomed .track:active .slide img {
  cursor: grabbing;
  transition: none;
}

/* 说明压在放大的照片上也看得清 */
.zoomed .cap {
  opacity: 0;
}

.zoomed .ctl {
  background: rgba(5, 7, 28, 0.7);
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

.ctl[aria-disabled='true'] {
  opacity: 0.3;
  cursor: default;
}

.close {
  top: calc(8px + env(safe-area-inset-top));
  right: max(12px, var(--edge));
}

.zoom {
  top: calc(8px + env(safe-area-inset-top));
  right: calc(max(12px, var(--edge)) + 54px);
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
