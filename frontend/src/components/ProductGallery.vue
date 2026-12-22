<script setup lang="ts">
import { ref, watch } from 'vue'
import type { ProductImage } from '@/types'

const props = defineProps<{ images: ProductImage[] }>()
const current = ref(0)
const track = ref<HTMLElement | null>(null)

// 图片横向排成一条，手机直接左右滑，缩略图和方向键滚动到对应位置
function go(i: number) {
  current.value = i
  const el = track.value
  if (!el) return
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollTo?.({ left: i * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' })
}

let settle: ReturnType<typeof setTimeout> | undefined
function onScroll() {
  // 等滚动停下再更新，避免点缩略图时途经的图片闪一下选中
  clearTimeout(settle)
  settle = setTimeout(() => {
    const el = track.value
    if (el?.clientWidth) current.value = Math.round(el.scrollLeft / el.clientWidth)
  }, 80)
}

// 切换商品时回到第一张
watch(
  () => props.images,
  () => {
    current.value = 0
    track.value?.scrollTo?.({ left: 0 })
  },
)

function onKeydown(e: KeyboardEvent) {
  const n = props.images.length
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go((current.value + 1) % n)
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go((current.value - 1 + n) % n)
  else return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button')[current.value]?.focus()
}
</script>

<template>
  <div class="gallery">
    <div class="main">
      <div ref="track" class="track" @scroll.passive="onScroll">
        <img
          v-for="(img, i) in images"
          :key="img.src"
          :src="img.src"
          :alt="img.alt"
          :aria-hidden="i !== current"
          width="550"
          height="800"
          :fetchpriority="i === 0 ? 'high' : 'low'"
        />
      </div>
      <p class="counter num" aria-hidden="true">{{ current + 1 }}/{{ images.length }}</p>
    </div>
    <div class="thumbs" role="group" aria-label="切换商品图片" @keydown="onKeydown">
      <button
        v-for="(img, i) in images"
        :key="img.src"
        type="button"
        class="thumb"
        :aria-pressed="i === current"
        :aria-label="`查看${img.label}图`"
        @click="go(i)"
      >
        <img :src="img.src" alt="" width="84" height="122" loading="lazy" />
        <span>{{ img.label }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* 电脑上缩略图竖排在左，主图高度随窗口走，整盒一屏看全 */
.gallery {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  gap: 12px;
}

.main {
  position: relative;
  order: 1;
  height: clamp(260px, calc(100vh - 250px), 760px);
  /* 高度够时不低于 440，矮屏（手机横屏）才继续压缩 */
  min-height: min(440px, 78vh);
  border-radius: 14px;
  background: var(--ink);
  overflow: hidden;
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

.track img {
  flex: 0 0 100%;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 30%;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}

/* 吸塑窗反光 */
.main::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, rgba(255, 255, 255, 0.16) 0 10%, transparent 10% 13%, rgba(255, 255, 255, 0.08) 13% 16%, transparent 16%);
  pointer-events: none;
}

.counter {
  position: absolute;
  z-index: 1;
  right: 12px;
  bottom: 12px;
  padding: 3px 10px;
  border-radius: 8px;
  background: rgba(5, 7, 28, 0.7);
  color: #fff;
  font-size: var(--t-sm);
  line-height: 1.4;
}

.thumbs {
  display: grid;
  align-content: start;
  gap: 12px;
}

.thumb {
  display: grid;
  gap: 4px;
  justify-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: var(--t-xs);
  color: var(--graphite);
  cursor: pointer;
}

.thumb img {
  width: 76px;
  height: 100px;
  object-fit: cover;
  object-position: center 25%;
  border-radius: 10px;
  background: var(--plinth);
  opacity: 0.7;
  transition: opacity 0.15s, box-shadow 0.15s;
}

.thumb:hover img,
.thumb[aria-pressed='true'] img {
  opacity: 1;
}

.thumb[aria-pressed='true'] {
  color: var(--ink);
  font-weight: 700;
}

.thumb[aria-pressed='true'] img {
  box-shadow: 0 0 0 2px var(--card), 0 0 0 5px var(--series, var(--ink));
}

/* 手机横屏保持左右两栏，不走这里 */
@media (max-width: 860px) and (orientation: portrait), (max-width: 560px) {
  .gallery {
    grid-template-columns: 1fr;
  }
  .main {
    order: 0;
    height: clamp(280px, min(96vw, 47vh), 620px);
    min-height: 0;
  }
  .thumbs {
    grid-auto-flow: column;
    justify-content: start;
    padding: 3px 5px 5px;
  }
  .thumb img {
    width: 60px;
    height: 60px;
  }
  .thumb span {
    display: none;
  }
}
</style>
