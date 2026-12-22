<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'
import type { ProductImage } from '@/types'

/** 全屏看完整照片：左右滑、方向键、按钮都能翻，点空白处或 Esc 关闭 */
const props = defineProps<{ images: ProductImage[] }>()
const emit = defineEmits<{ close: [index: number] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const track = ref<HTMLElement | null>(null)
const current = ref(0)
const shown = ref(false)

async function open(i: number) {
  shown.value = true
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

function go(step: number) {
  const el = track.value
  const next = current.value + step
  if (!el || next < 0 || next >= props.images.length) return
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
    <dialog v-if="shown" ref="dialog" class="viewer" aria-label="商品大图" @close="onClosed" @keydown="onKeydown">
      <div ref="track" class="track" @scroll.passive="onScroll">
        <div v-for="(img, i) in images" :key="img.src" class="slide" :aria-hidden="i !== current" @click.self="dialog?.close()">
          <img :src="img.src" :alt="img.alt" />
        </div>
      </div>
      <p class="cap" aria-live="polite">
        {{ images[current]?.label }} <span class="num">{{ current + 1 }}/{{ images.length }}</span>
      </p>
      <button type="button" class="ctl close" aria-label="关闭大图" @click="dialog?.close()">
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
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: var(--ink-deep, #05071c);
  color: #fff;
  overflow: hidden;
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

/* 照片原高 800，不放大到发糊 */
.slide img {
  max-width: 100%;
  max-height: min(calc(100dvh - 120px - env(safe-area-inset-bottom)), 880px);
  border-radius: 10px;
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
  right: 12px;
}

.prev,
.next {
  top: calc(50% - 22px);
}

.prev {
  left: max(12px, calc(50% - 400px));
}

.next {
  right: max(12px, calc(50% - 400px));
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
    max-height: calc(100dvh - 16px);
  }
  .cap {
    left: auto;
    right: 20px;
  }
}
</style>
