<script setup lang="ts">
/** 列表加载占位：形状与拼团票、订单卡片一致，加载完页面不跳动 */
defineProps<{ kind: 'ticket' | 'order'; count: number; label: string }>()
</script>

<template>
  <div class="skeletons" :class="`as-${kind}`" role="status">
    <span class="visually-hidden">{{ label }}</span>
    <div v-for="i in count" :key="i" class="card" aria-hidden="true">
      <span class="art" />
      <span class="lines"><i /><i /><i /></span>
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

.as-order .card {
  height: 152px;
  padding: 16px;
  box-shadow: var(--shadow-box);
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

@media (max-width: 480px) {
  .as-ticket .card {
    grid-template-columns: 78px minmax(0, 1fr);
    height: 104px;
  }
}
</style>
