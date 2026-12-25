<script setup lang="ts">
/** 一只空盒：色条、开窗都在，里面没有手办 */
defineProps<{ label: string }>()
</script>

<template>
  <div class="box" aria-hidden="true">
    <p class="box-top num">{{ label }}</p>
    <div class="window"><span class="stand" /></div>
  </div>
</template>

<style scoped>
.box {
  width: min(56vw, 260px);
  border-radius: 12px;
  background: var(--card);
  box-shadow: var(--shadow-box);
  transform: rotate(-4deg);
}

.box-top {
  padding: 8px 16px;
  border-radius: 12px 12px 0 0;
  background: var(--sticker);
  color: var(--on-sticker);
  font-size: 1.5rem;
  line-height: 1.3;
}

.window {
  position: relative;
  margin: 12px;
  aspect-ratio: 11 / 13;
  border-radius: 14px;
  background: linear-gradient(115deg, transparent 22%, rgba(255, 255, 255, 0.55) 22% 34%, transparent 34% 38%, rgba(255, 255, 255, 0.35) 38% 42%, transparent 42%), var(--plinth);
}

/* 只剩一块底座 */
.stand {
  position: absolute;
  left: 18%;
  right: 18%;
  bottom: 9%;
  height: 11%;
  border-radius: 50%;
  border: 2px solid var(--card);
  background: var(--plinth-deep);
}

.box::after {
  content: '';
  display: block;
  height: 40px;
}
</style>
