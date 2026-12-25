<script setup lang="ts">
/** 成团名额：实心是已占的位置，虚线是还差的人；you 是自己将坐的位置（从 1 数） */
defineProps<{ total: number; filled: number; you?: number }>()
</script>

<template>
  <span class="seats" :class="{ crowd: total > 5 }" aria-hidden="true">
    <svg v-for="i in total" :key="i" viewBox="0 0 32 36" class="seat" :class="{ on: i <= filled, you: i === you }" :style="{ '--i': i }">
      <circle cx="16" cy="10" r="7" />
      <path d="M3 33c0-8 5.5-13 13-13s13 5 13 13z" />
      <text v-if="i === you" x="16" y="30.5" text-anchor="middle">你</text>
    </svg>
  </span>
</template>

<style scoped>
.seats {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

/* 大团每行 5 个，排整齐 */
.crowd {
  display: inline-grid;
  grid-template-columns: repeat(5, minmax(0, 28px));
}

.crowd .seat {
  width: 100%;
  height: auto;
}

.seat {
  width: 32px;
  height: 36px;
  overflow: visible;
  fill: none;
  stroke: var(--graphite);
  stroke-width: 2;
  stroke-dasharray: 4 3;
  stroke-linejoin: round;
}

.seat.on {
  fill: var(--violet);
  stroke: var(--violet);
  stroke-dasharray: none;
  animation: sit 0.4s cubic-bezier(0.3, 1.6, 0.5, 1) both;
  animation-delay: calc(var(--i) * 90ms);
}

.seat.you {
  fill: var(--sticker);
  stroke: var(--ink);
  stroke-dasharray: none;
}

.seat text {
  fill: var(--on-sticker);
  stroke: none;
  font-size: 10px;
  font-weight: 700;
}

@keyframes sit {
  from {
    opacity: 0;
    transform: translateY(-12px);
  }
}
</style>
