<script setup lang="ts">
/** 首次加载占位：白色面板里几行灰条，和表格、列表的形状接近 */
withDefaults(defineProps<{ rows?: number }>(), { rows: 6 })
</script>

<template>
  <div class="loading" role="status">
    <span class="visually-hidden">正在加载…</span>
    <div v-for="i in rows" :key="i" class="line" aria-hidden="true"><i /><i /><i /><i /></div>
  </div>
</template>

<style scoped>
.loading {
  position: relative;
  padding: 0 16px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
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
@media (max-width: 720px) {
  .line {
    grid-template-columns: 1fr 1.4fr;
    gap: 14px 28px;
  }
}
</style>
