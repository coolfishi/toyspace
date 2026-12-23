<script setup lang="ts">
import { computed } from 'vue'
import type { Product } from '@/types'

/** 手办和易拉罐、银行卡按同一比例画在一起，1 个 SVG 单位 = 1 毫米 */
const props = defineProps<{ product: Product }>()

const FLOOR = 206
const height = computed(() => Number(/(\d+)\s*mm/.exec(props.product.size)?.[1] ?? 0))
const chibi = computed(() => props.product.line.includes('粘土人'))

const CAN = 115
const CARD = 86
function versus(name: string, other: number) {
  const diff = height.value - other
  return diff === 0 ? { text: `和${name}一样高` } : { text: `比${name}${diff > 0 ? '高' : '矮'}`, mm: Math.abs(diff) }
}
const facts = computed(() => [versus('易拉罐', CAN), versus('银行卡', CARD)])
/** 刻度画到刚好高过最高的那个，矮的手办上面不留一大截空白 */
const top = computed(() => Math.ceil(Math.max(height.value, CAN) / 50) * 50)
const ticks = computed(() => Array.from({ length: top.value / 50 + 1 }, (_, i) => i * 50))
const box = computed(() => `0 ${FLOOR - top.value - 6} 300 ${top.value + 30}`)
</script>

<template>
  <figure v-if="height" class="size" :class="product.category">
    <div class="body">
    <svg :viewBox="box" role="img" :aria-label="`大小对照：手办高 ${height} 毫米，易拉罐高 ${CAN} 毫米，银行卡高 ${CARD} 毫米`">
      <g class="ruler">
        <g v-for="t in ticks" :key="t">
          <line x1="30" x2="296" :y1="FLOOR - t" :y2="FLOOR - t" :class="{ floor: t === 0 }" />
          <text x="24" :y="FLOOR - t + 3.5" text-anchor="end">{{ t }}</text>
        </g>
      </g>
      <!-- 剪影按 100 高画，再缩放到实际高度 -->
      <g class="toy" :transform="`translate(96 ${FLOOR - height}) scale(${height / 100})`">
        <template v-if="chibi">
          <circle cy="30" r="23" />
          <path d="M-24 34L-30 24L-23 22L-27 10L-16 12L-14 1L-5 7L2 0L8 7L18 3L18 13L28 12L23 22L30 27L24 34Z" />
          <rect x="-10" y="48" width="20" height="26" rx="7" />
          <path d="M-11 55l-8 14M11 55l8 14" class="limb" stroke-width="8" />
          <path d="M-5 72l-3 20M5 72l3 20" class="limb" stroke-width="9" />
          <rect x="-26" y="95" width="52" height="5" rx="2.5" />
        </template>
        <template v-else>
          <circle cy="10" r="6.5" />
          <path d="M-7 12L-10 8L-7.5 7L-8.5 2.5L-4.5 3.5L-3 0L0 2.5L4 0L5 3.5L9 3L7.5 7L10 9L7 12Z" />
          <path d="M-2.5 15h5v3l5 2l2 4l-2.5 24h-14l-2.5-24l2-4l5-2z" />
          <path d="M-8 22l-5 13l3 11M8 22l5 13l-3 11" class="limb" stroke-width="4.5" />
          <path d="M-3.5 48l-4 45M3.5 48l5 45" class="limb" stroke-width="6.5" />
          <rect x="-22" y="96" width="44" height="4" rx="2" />
        </template>
      </g>
      <g class="thing">
        <path :d="`M154 ${FLOOR - 105}l6-10h54l6 10v97l-6 8h-54l-6-8z`" />
        <path class="mark" :d="`M154 ${FLOOR - 105}h66M154 ${FLOOR - 8}h66`" />
        <rect x="236" :y="FLOOR - 86" width="54" height="86" rx="4" />
        <rect class="stripe" x="245" :y="FLOOR - 86" width="11" height="86" />
      </g>
      <g class="label" text-anchor="middle">
        <text x="96" y="223" class="mine">手办 {{ height }} mm</text>
        <text x="187" y="223">易拉罐</text>
        <text x="263" y="223">银行卡</text>
      </g>
    </svg>
    <div class="caption">
      <p v-for="f in facts" :key="f.text" class="fact">{{ f.text }} <span v-if="f.mm" class="gap"><b class="num">{{ f.mm }}</b> mm</span></p>
      <p class="note">按同一比例画，剪影只表示高度。</p>
    </div>
    </div>
  </figure>
</template>

<style scoped>
.size {
  --line: var(--jjk);
  container-type: inline-size;
  margin: 8px 0;
  padding: 16px 16px 14px;
  border-radius: 14px;
  background: var(--card);
}

.size.naruto {
  --line: var(--naruto);
}

svg {
  display: block;
  width: 100%;
  height: auto;
}

.ruler line {
  stroke: var(--plinth-deep);
  stroke-width: 0.8;
  stroke-dasharray: 2 4;
}

.ruler .floor {
  stroke: var(--ink);
  stroke-width: 1.6;
  stroke-dasharray: none;
}

text {
  fill: var(--graphite);
  font-family: var(--font-body);
  font-size: 10.5px;
}

.mine {
  fill: var(--ink);
  font-weight: 700;
}

.toy {
  fill: var(--line);
  stroke: var(--line);
  stroke-width: 0;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.toy .limb {
  fill: none;
}

.thing {
  fill: var(--paper);
  stroke: var(--graphite);
  stroke-width: 1.4;
  stroke-linejoin: round;
}

.thing .stripe {
  fill: var(--plinth-deep);
  stroke: none;
}

.thing .mark {
  fill: none;
}

svg {
  max-width: 420px;
}

.caption {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 20px;
  margin-top: 10px;
}

.fact {
  font-size: var(--t-sm);
}

.gap {
  margin-left: 2px;
  white-space: nowrap;
}

.fact b {
  font-size: 1.25em;
}

.note {
  flex-basis: 100%;
  color: var(--graphite);
  font-size: var(--t-xs);
}

/* 够宽时文字放到图右边，把整栏撑满 */
@container (min-width: 500px) {
  .body {
    display: grid;
    grid-template-columns: minmax(0, 390px) minmax(0, 1fr);
    align-items: end;
    gap: 24px;
  }
  .caption {
    display: grid;
    gap: 10px;
    margin: 0 0 6px;
  }
  .gap {
    display: block;
    margin: 0;
  }
  .fact b {
    font-size: 2rem;
    line-height: 1.1;
  }
}

@media (max-width: 360px) {
  text {
    font-size: 12.5px;
  }
}
</style>
