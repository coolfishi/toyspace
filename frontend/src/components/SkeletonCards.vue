<script setup lang="ts">
/** 列表加载占位：形状与拼团票、订单卡片、商品页的拼团一致，加载完页面不跳动 */
defineProps<{ kind: 'ticket' | 'order' | 'team'; count: number; label: string }>()
</script>

<template>
  <div class="skeletons" :class="`as-${kind}`" role="status">
    <span class="visually-hidden">{{ label }}</span>
    <div v-for="i in count" :key="i" class="card" aria-hidden="true">
      <span v-if="kind !== 'team'" class="art" />
      <span class="lines"><i /><i /><i /></span>
      <span v-if="kind === 'order'" class="side"><i /><i /></span>
    </div>
  </div>
</template>

<style scoped>
.skeletons {
  display: grid;
  gap: 16px;
}

.as-ticket {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.card {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  height: 112px;
  border-radius: 14px;
  background: var(--card);
  overflow: hidden;
  animation: breathe 1.4s ease-in-out infinite alternate;
}

.card:nth-child(odd) {
  animation-delay: 0.2s;
}

/* 加载时页脚留在屏幕外，订单出来后不会忽然跳走 */
.as-order {
  align-content: start;
  min-height: 100vh;
}

/* 价格和按钮 */
.side {
  display: grid;
  align-content: space-between;
  justify-items: end;
  padding-block: 6px;
}

.side i {
  width: 56px;
  height: 22px;
  border-radius: 6px;
  background: var(--plinth);
}

.side i:last-child {
  width: 88px;
  height: 36px;
  border-radius: 10px;
}

.as-order .card {
  grid-template-columns: 96px minmax(0, 1fr) auto;
  height: 152px;
  padding: 16px;
  box-shadow: var(--shadow-box);
}

.as-team {
  gap: 12px;
}

.as-team .card {
  grid-template-columns: minmax(0, 1fr);
  height: 80px;
}

.as-team .lines i:first-of-type {
  height: 16px;
}

.as-team .lines i:nth-of-type(2) {
  display: none;
}

.art {
  background: var(--plinth);
}

.as-order .art {
  border-radius: 10px;
}

.lines {
  display: grid;
  align-content: center;
  gap: 10px;
  padding-inline: 16px;
}

.lines i {
  height: 12px;
  width: 58%;
  border-radius: 6px;
  background: var(--plinth);
}

.lines i:first-of-type {
  height: 20px;
  width: 40%;
}

.lines i:last-of-type {
  width: 30%;
}

@keyframes breathe {
  to {
    opacity: 0.6;
  }
}

@media (max-width: 720px) {
  .as-ticket {
    grid-template-columns: 1fr;
    gap: 12px;
  }
}

/* 手机上订单卡片下面还有一行价格和按钮 */
@media (max-width: 720px) {
  .as-order .card {
    grid-template-columns: 76px minmax(0, 1fr);
    grid-template-rows: 96px 1fr;
    height: 209px;
  }
  .side {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    justify-content: space-between;
    margin-top: 16px;
    padding-block: 10px 0;
    border-top: 2px dashed var(--line);
  }
}

@media (max-width: 480px) {
  .as-ticket .card {
    grid-template-columns: 78px minmax(0, 1fr);
    height: 104px;
  }
}

/* 和 TeamItem 窄栏时的上下排一样高 */
@media (max-width: 420px), (min-width: 721px) and (max-width: 860px) {
  .as-team .card {
    height: 97px;
  }
}
</style>
