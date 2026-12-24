<script setup lang="ts">
/** 订单页顶上的结果提示：付款结果、成团、退款共用一种排法 */
withDefaults(defineProps<{ tone: 'success' | 'closed'; icon?: boolean }>(), { icon: true })
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="result" :class="[tone, { iconless: !icon }]" role="status">
    <svg v-if="icon" class="mark" viewBox="0 0 48 48" width="36" height="36" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="currentColor" />
      <path :d="tone === 'success' ? 'M14 25l7 7 13-15' : 'M16 24h16'" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    <div class="text"><slot /></div>
    <div v-if="$slots.action" class="act"><slot name="action" /></div>
    <button type="button" class="close" aria-label="知道了，收起这条提示" @click="$emit('close')">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.result {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 20px;
  padding: 14px 12px 14px 18px;
  border-radius: var(--r-plinth);
  background: var(--card);
  color: var(--graphite);
}

.result.success {
  background: var(--ok-bg);
  color: var(--ok);
}

.mark,
.act,
.close {
  flex: none;
}

.text {
  flex: 1;
  min-width: 0;
  color: var(--ink);
  text-wrap: pretty;
}

.text :deep(strong) {
  font-size: 1.125rem;
  font-weight: 900;
}

.close {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}

@media (hover: hover) {
  .close:hover {
    background: rgba(24, 24, 60, 0.08);
  }
}

@media (max-width: 40em) {
  /* 手机上收起按钮固定在右上角，操作按钮在下面占满一行好点 */
  .result {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 32px;
    align-items: start;
    gap: 12px;
    padding: 14px 6px 14px 16px;
  }
  .result.iconless {
    grid-template-columns: minmax(0, 1fr) 32px;
  }
  .close {
    order: 1;
    margin: -10px 0 0 -12px;
  }
  .act {
    order: 2;
    grid-column: 1 / -1;
    margin-right: 10px;
  }
  .act :deep(.btn) {
    width: 100%;
    min-height: 44px;
  }
}

@media (max-width: 17.4em) {
  /* 字号调得很大：图标让出位置给字 */
  .result,
  .result.iconless {
    grid-template-columns: minmax(0, 1fr) 32px;
  }
  .mark {
    display: none;
  }
}
</style>
