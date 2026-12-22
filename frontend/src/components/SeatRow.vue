<script setup lang="ts">
/** 成团名额：实心是已占的位置，虚线是还差的人 */
defineProps<{ total: number; filled: number }>()
</script>

<template>
  <span class="seats" aria-hidden="true">
    <svg v-for="i in total" :key="i" viewBox="0 0 32 36" class="seat" :class="{ on: i <= filled }" :style="{ '--i': i }">
      <circle cx="16" cy="10" r="7" />
      <path d="M3 33c0-8 5.5-13 13-13s13 5 13 13z" />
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

@keyframes sit {
  from {
    opacity: 0;
    transform: translateY(-12px);
  }
}
</style>
