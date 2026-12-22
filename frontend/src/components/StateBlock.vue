<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

const props = defineProps<{
  kind: 'loading' | 'empty' | 'error'
  title: string
  detail?: string
  actionLabel?: string
}>()
const emit = defineEmits<{ action: [] }>()

// 断网后恢复连接，自动再试一次，不用等人来点
function onOnline() {
  if (props.kind === 'error' && props.actionLabel) emit('action')
}
onMounted(() => window.addEventListener('online', onOnline))
onBeforeUnmount(() => window.removeEventListener('online', onOnline))
</script>

<template>
  <div class="state" :class="kind" :role="kind === 'error' ? 'alert' : 'status'">
    <span v-if="kind === 'loading'" class="spinner" aria-hidden="true" />
    <!-- 没插上的插头 -->
    <span v-if="kind === 'error'" class="icon" aria-hidden="true">
      <svg viewBox="0 0 48 48" width="42" height="42" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M1 24h6" />
        <path d="M7 17h4a7 7 0 0 1 0 14H7z" fill="currentColor" />
        <path d="M18 20.5h4.5M18 27.5h4.5" />
        <path d="M41 16h-2a8 8 0 0 0 0 16h2z" />
        <path d="M41 24h6" />
      </svg>
    </span>
    <!-- 空着的座位 -->
    <span v-if="kind === 'empty'" class="icon" aria-hidden="true">
      <svg viewBox="0 0 32 36" width="32" height="36" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round">
        <circle cx="16" cy="10" r="7" />
        <path d="M3 33c0-8 5.5-13 13-13s13 5 13 13z" />
      </svg>
    </span>
    <div class="text">
      <p class="title">{{ title }}</p>
      <p v-if="detail" class="detail">{{ detail }}</p>
    </div>
    <button v-if="actionLabel" type="button" class="btn btn-secondary btn-small" @click="emit('action')">
      {{ actionLabel }}
    </button>
    <slot />
  </div>
</template>

<style scoped>
.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 48px 20px;
  text-align: center;
  border-radius: var(--r-plinth);
  background: var(--card);
  border: 2px dashed var(--line);
}

.title {
  font-family: var(--font-display);
  font-size: 1.375rem;
}

.detail {
  max-width: 36em;
  color: var(--graphite);
  font-size: var(--t-sm);
}

.text {
  display: grid;
  justify-items: center;
  gap: 6px;
}

/* 没加载出来、没有内容：图标、说明、按钮排一行，窄了按钮换到下面 */
.error,
.empty {
  flex-flow: row wrap;
  gap: 14px 18px;
  padding: 20px;
  border: 0;
  text-align: left;
}

.icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 60px;
  height: 60px;
  border-radius: 14px;
  background: var(--danger-bg);
  color: var(--danger);
}

.empty .icon {
  background: var(--violet-mist);
  color: var(--violet);
}

.error .text,
.empty .text {
  flex: 1 1 180px;
  justify-items: start;
  gap: 2px;
}

@media (max-width: 480px) {
  .state .btn,
  .state :slotted(.btn) {
    flex: 1 0 100%;
  }
}

.loading .spinner {
  width: 26px;
  height: 26px;
  color: var(--violet);
}
</style>
