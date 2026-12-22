<script setup lang="ts">
/** 首次加载占位，形状跟着页面走：列表（手机上是一张张卡片）、概览、运行开关 */
withDefaults(defineProps<{ kind?: 'list' | 'overview' | 'settings'; rows?: number }>(), { kind: 'list', rows: 6 })
</script>

<template>
  <div class="loading" :class="kind" role="status">
    <span class="visually-hidden">正在加载…</span>
    <template v-if="kind === 'overview'">
      <div v-for="i in 3" :key="i" class="panel figure" aria-hidden="true"><i /><i class="big" /><i /></div>
      <div v-for="i in 3" :key="`b${i}`" class="panel block" aria-hidden="true"><i class="title" /><i v-for="j in 4" :key="j" /></div>
    </template>
    <template v-else>
      <div v-for="i in rows" :key="i" class="line" aria-hidden="true"><i /><i /><i /><i /></div>
    </template>
  </div>
</template>

<style scoped>
.loading {
  position: relative;
}
.list,
.settings,
.panel {
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.list {
  padding: 0 16px;
}
.line {
  display: grid;
  grid-template-columns: 1fr 1.8fr 1fr 0.7fr;
  gap: 28px;
  padding: 18px 0;
}
.line + .line {
  border-top: 1px solid var(--line);
}
i {
  display: block;
  height: 12px;
  border-radius: 6px;
  background: var(--plinth);
  animation: breathe 1.2s ease-in-out infinite alternate;
}
@keyframes breathe {
  to {
    opacity: 0.45;
  }
}

/* 平板的列表是两行一格，占位也一样高 */
@media (min-width: 721px) and (max-width: 1260px) {
  .list .line {
    align-items: center;
    min-height: 64px;
  }
}

/* 运行开关：左边名称和说明，右边控件 */
.settings {
  max-width: 820px;
  padding: 0 20px;
}
.settings .line {
  grid-template-columns: minmax(0, 1fr) 88px;
  gap: 12px 24px;
  padding: 22px 0;
}
.settings i:nth-child(1) {
  width: 120px;
}
.settings i:nth-child(2) {
  grid-area: 1 / 2 / 3 / 3;
  align-self: center;
  height: 24px;
  border-radius: 12px;
}
.settings i:nth-child(3) {
  max-width: 260px;
}
.settings i:nth-child(4) {
  display: none;
}

/* 概览：三个数字，下面两块明细 */
.overview {
  display: grid;
  grid-template-columns: repeat(17, minmax(0, 1fr));
  gap: 14px;
  max-width: 1640px;
}
.figure {
  grid-column: span 5;
  padding: 24px 20px;
}
.figure:nth-of-type(1) {
  grid-column: span 7;
  background: var(--ink);
}
.figure:nth-of-type(1) i {
  background: rgba(255, 255, 255, 0.18);
}
.figure i {
  width: 70%;
  max-width: 180px;
}
.figure .big {
  height: 38px;
  margin: 14px 0;
  max-width: 220px;
}
.block {
  grid-column: span 7;
  padding: 22px 20px;
}
.figure + .block {
  grid-column: span 10;
}
.block:last-child {
  display: none;
}
.block i + i {
  margin-top: 24px;
}
.block .title {
  width: 110px;
  height: 22px;
}

/* 宽屏下面是三块，和上面三个数字对齐 */
@media (min-width: 1261px) {
  .figure + .block {
    grid-column: span 7;
  }
  .block {
    grid-column: span 5;
  }
  .block:last-child {
    display: block;
  }
}

@media (max-width: 720px) {
  .overview {
    grid-template-columns: 1fr 1fr;
  }
  .figure,
  .figure:nth-of-type(1),
  .block,
  .figure + .block {
    grid-column: 1 / -1;
  }
  .figure:not(:nth-of-type(1)) {
    grid-column: auto;
  }
}

/* 手机上是一条一行的列表 */
@media (max-width: 720px) {
  .list {
    padding: 0 14px;
  }
  .list .line {
    grid-template-columns: 1.6fr 0.6fr;
    gap: 14px 40px;
    padding: 18px 0;
  }
}
</style>
