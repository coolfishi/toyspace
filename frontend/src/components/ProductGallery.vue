<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import type { ProductImage } from '@/types'
import ImageViewer from './ImageViewer.vue'

const props = defineProps<{ images: ProductImage[] }>()
const current = ref(0)
const track = ref<HTMLElement | null>(null)
const viewer = ref<InstanceType<typeof ImageViewer> | null>(null)

/** 每张照片到了没有。没出来的由 utils/brokenImage 自动再试两次，这里只负责说明和让人手动重试 */
const states = reactive(new Map<string, 'ok' | 'failed'>())
function onLoad(e: Event, src: string) {
  // 出错后会先换成一张透明小图，那次不算
  if (!(e.target as HTMLImageElement).src.startsWith('data:')) states.set(src, 'ok')
}
function retry() {
  const src = props.images[current.value].src
  const img = track.value?.children[current.value] as HTMLImageElement | undefined
  states.delete(src)
  if (img) img.src = src
}

// 图片横向排成一条，手机直接左右滑，缩略图和方向键滚动到对应位置
function go(i: number) {
  current.value = i
  const el = track.value
  if (!el) return
  clearTimeout(settle)
  jumping = true
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollTo?.({ left: i * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' })
}

let settle: ReturnType<typeof setTimeout> | undefined
let jumping = false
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
  // 手指滑时过半就跟着变；点缩略图时等停下，途经的图片不闪选中
  if (!jumping) sync()
  clearTimeout(settle)
  settle = setTimeout(land, 80)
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
  // Alt + 方向键是浏览器的前进后退
  if (e.altKey || e.ctrlKey || e.metaKey) return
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
      <!-- 可滚动区域默认会成为 Tab 停留点；键盘切图用下面的缩略图，这里跳过 -->
      <div ref="track" class="track" tabindex="-1" @scroll.passive="onScroll" @pointerdown="takeOver" @wheel.passive="takeOver" @click="viewer?.open(current)">
        <img
          v-for="(img, i) in images"
          :key="img.src"
          :src="img.src"
          :alt="img.alt"
          :style="{ backgroundImage: img.preview }"
          :aria-hidden="i !== current"
          :width="img.width"
          :height="img.height"
          :fetchpriority="i === 0 ? 'high' : 'low'"
          @load="onLoad($event, img.src)"
          @error="states.set(img.src, 'failed')"
        />
      </div>
      <button v-if="states.get(images[current]?.src) === 'failed'" type="button" class="img-wait" @click="retry">照片没有加载出来<b>重试</b></button>
      <p v-else-if="!states.has(images[current]?.src)" :key="current" class="img-wait" role="status"><span class="spinner" aria-hidden="true" />正在加载照片</p>
      <button type="button" class="full" @click="viewer?.open(current)">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" /></svg>
        看全图
      </button>
      <!-- 鼠标移上来才出现；键盘和读屏用缩略图。到头了留在原处变淡：突然没了，连点的下一下会误开大图 -->
      <template v-if="images.length > 1">
        <button type="button" class="turn prev" :class="{ end: current === 0 }" tabindex="-1" aria-hidden="true" title="上一张" @click="current > 0 && go(current - 1)">
          <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <button type="button" class="turn next" :class="{ end: current === images.length - 1 }" tabindex="-1" aria-hidden="true" title="下一张" @click="current < images.length - 1 && go(current + 1)">
          <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </template>
      <p class="counter num" aria-hidden="true">{{ current + 1 }}/{{ images.length }}</p>
    </div>
    <div class="thumbs" role="group" aria-label="切换商品图片" @keydown="onKeydown">
      <!-- 手机上缩略图收成了小横条，写明现在看的是哪一面 -->
      <span class="face" aria-hidden="true">{{ images[current]?.label }}</span>
      <button
        v-for="(img, i) in images"
        :key="img.src"
        type="button"
        class="thumb"
        :aria-pressed="i === current"
        :aria-label="`查看${img.label}图`"
        @click="go(i)"
      >
        <img :src="img.src" :style="{ backgroundImage: img.preview }" alt="" width="84" height="122" loading="lazy" />
        <span>{{ img.label }}</span>
      </button>
    </div>
    <ImageViewer ref="viewer" :images="images" @close="go" />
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
  background: var(--bar);
  overflow: hidden;
}

.track {
  display: flex;
  height: 100%;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.track {
  cursor: zoom-in;
}

.track::-webkit-scrollbar {
  display: none;
}

.track img {
  flex: 0 0 100%;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background-size: cover;
  object-position: center 30%;
  background-position: center 30%;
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

.full {
  position: absolute;
  z-index: 1;
  left: 12px;
  bottom: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: rgba(5, 7, 28, 0.7);
  color: #fff;
  font-size: var(--t-sm);
  cursor: pointer;
}

.full svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.full:focus-visible {
  outline: 3px solid var(--sticker);
  outline-offset: 2px;
}

.turn {
  position: absolute;
  z-index: 1;
  top: calc(50% - 22px);
  display: none;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.88);
  color: var(--on-sticker);
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s, background-color 0.15s;
}
.turn.prev {
  left: 12px;
}
.turn.next {
  right: 12px;
}
.turn svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@media (hover: hover) and (pointer: fine) {
  .turn {
    display: grid;
  }
  .main:hover .turn {
    opacity: 1;
  }
  .turn:hover {
    background: #fff;
  }
  .main:hover .turn.end {
    opacity: 0.35;
    cursor: default;
  }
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

.face {
  display: none;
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
  background-size: cover;
  object-position: center 25%;
  background-position: center 25%;
  border-radius: 10px;
  background-color: var(--plinth);
  opacity: 0.7;
  transition: opacity 0.15s, box-shadow 0.15s, transform 0.12s;
}

.thumb:active img {
  transform: scale(0.95);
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

/* 平板竖屏：左右两栏里图比较窄，按竖幅定高，头顶不被裁掉 */
@media (min-width: 45.0625em) and (orientation: portrait) {
  .main {
    height: auto;
    min-height: 0;
    max-height: 760px;
    aspect-ratio: 3 / 4.6;
  }
}

/* 手机竖屏和横屏；平板保持缩略图竖排 */
@media (max-width: 45em) and (orientation: portrait), (max-width: 560px), (max-height: 500px) {
  .gallery {
    grid-template-columns: 1fr;
  }
  .main {
    order: 0;
    /* svh 是浏览器地址栏露着时的高度；用 vh 的话 iPhone 上图会偏高，把名称顶到购买栏后面 */
    height: clamp(240px, min(92vw, 45vh), 620px);
    height: clamp(240px, min(92vw, 45svh), 620px);
    min-height: 0;
  }
  /* 手机直接左右滑：缩略图收成图上的小横条，省下的高度让名称和价格进第一屏 */
  .gallery {
    position: relative;
  }
  /* 图框比照片宽，取景上移，保住头顶 */
  .track img {
    object-position: center 8%;
    background-position: center 8%;
  }
  .counter,
  .thumb img,
  .thumb span {
    display: none;
  }
  .thumbs {
    position: absolute;
    z-index: 2;
    /* 盒子内边距 10px，加上图内的 12px，和“看全图”同一条线 */
    right: 22px;
    bottom: 22px;
    grid-auto-flow: column;
    align-items: center;
    align-content: center;
    gap: 0;
    height: 36px;
    padding: 0 8px;
    border-radius: 8px;
    background: rgba(5, 7, 28, 0.7);
  }
  .face {
    display: block;
    padding: 0 6px 0 4px;
    color: #fff;
    font-size: var(--t-sm);
  }
  .thumb {
    place-content: center;
    gap: 0;
    height: 44px;
    padding: 0 4px;
  }
  .thumb::before {
    content: '';
    width: 16px;
    height: 4px;
    border-radius: 2px;
    background: #fff;
    opacity: 0.5;
    transition: width 0.2s, opacity 0.2s;
  }
  .thumb[aria-pressed='true']::before {
    width: 28px;
    background: var(--sticker);
    opacity: 1;
  }
  .thumb:focus-visible {
    outline: 2px solid var(--sticker);
    outline-offset: -4px;
  }
}

/* 展开的折叠屏、小平板竖着拿：和平板一样分两栏，图按竖幅定高，看得到全身 */
@media (min-width: 40em) and (max-width: 45em) and (orientation: portrait) {
  .main {
    height: auto;
    aspect-ratio: 3 / 4.6;
  }
}

/* 小屏手机：主图矮一点，名字不被底部购买栏盖住 */
@media (max-width: 30em) and (max-height: 640px) and (orientation: portrait) {
  .main {
    height: clamp(190px, 35vh, 230px);
    height: clamp(190px, 35svh, 230px);
  }
}

/* 横屏：主图占满顶栏以下的高度 */
@media (max-height: 500px) and (min-width: 561px) {
  .main {
    height: clamp(220px, calc(100vh - 150px), 340px);
    height: clamp(220px, calc(100svh - 150px), 340px);
  }
}

@media (forced-colors: active) {
  .thumb::before {
    background: CanvasText !important;
  }
  .thumb[aria-pressed='true']::before {
    background: Highlight !important;
  }
}

/* 小手机又把字号调大：角度名让开，不压住“看全图” */
@media (max-width: 11em), (max-width: 14em) and (max-width: 350px) {
  .face {
    display: none;
  }
}
</style>
