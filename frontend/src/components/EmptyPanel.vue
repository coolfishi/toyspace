<script setup lang="ts">
import EmptyBox from './EmptyBox.vue'

/** 空状态：贴纸黄网点底上放一只空盒，操作按钮走插槽 */
defineProps<{ title: string; detail: string }>()
</script>

<template>
  <div class="none" role="status">
    <EmptyBox label="0" class="none-box" />
    <div class="none-copy">
      <h2>{{ title }}</h2>
      <p>{{ detail }}</p>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.none {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 32px clamp(24px, 6vw, 72px);
  padding: 36px 24px;
  border-radius: var(--r-plinth);
  background: radial-gradient(circle, var(--poster-dot, rgba(240, 106, 26, 0.4)) 22%, transparent 24%) 0 0 / 16px 16px, var(--poster);
}

.none-box {
  flex: none;
  width: clamp(104px, 28vw, 168px);
}

.none-box :deep(.box-top) {
  background: var(--violet-fill);
  color: #fff;
}

.none-copy {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 20px 24px;
  border-radius: 14px;
  background: var(--card);
}

.none h2 {
  font-size: 2rem;
  line-height: 1.1;
  overflow-wrap: anywhere;
}

.none-copy p {
  color: var(--graphite);
}

@media (max-width: 37.5em) {
  .none {
    gap: 16px;
    padding: 22px 14px;
  }
  .none-copy {
    padding: 16px;
  }
  .none h2 {
    font-size: 1.625rem;
  }
}
@media (max-width: 360px) {
  .none-box {
    width: 76px;
  }
  .none h2 {
    font-size: 1.375rem;
  }
}
</style>
