<script setup lang="ts">
import PriceTag from '@/components/PriceTag.vue'
import type { ProductImage } from '@/types'

/** 弹窗里的商品条：图、系列、名字和金额 */
defineProps<{ image?: ProductImage; line?: string; name: string; sub?: string; price: number; tone?: 'ink' | 'violet' }>()
</script>

<template>
  <div class="strip">
    <img v-if="image" :src="image.src" :style="{ backgroundImage: image.preview }" alt="" width="76" height="96" />
    <div class="about">
      <p v-if="line" class="line num">{{ line }}</p>
      <p class="name">{{ name }}</p>
      <p v-if="sub" class="sub">{{ sub }}</p>
    </div>
    <PriceTag :value="price" :tone="tone" />
  </div>
</template>

<style scoped>
.strip {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 96px;
  padding: 0 18px 0 0;
  border-radius: 14px;
  background: var(--paper);
  overflow: hidden;
}

img {
  flex: none;
  align-self: stretch;
  width: 76px;
  height: auto;
  min-height: 96px;
  background: var(--card) center 25% / cover;
  object-fit: cover;
  object-position: center 25%;
}

.about {
  flex: 1;
  min-width: 0;
}

.about:first-child {
  padding-left: 18px;
}

.line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-line);
  font-size: var(--t-xs);
  letter-spacing: 0.04em;
  color: var(--graphite);
}

.name {
  font-family: var(--font-display);
  font-size: 1.5rem;
  line-height: 1.2;
}

.sub {
  font-size: var(--t-xs);
  color: var(--graphite);
}

/* 最窄的手机：金额再长也给名字留出一行 */
@media (max-width: 350px) {
  .strip {
    gap: 10px;
    padding-right: 12px;
  }
  img {
    width: 60px;
  }
  .name {
    font-size: 1.25rem;
  }
  .strip :deep(.price) {
    font-size: 1.25rem;
  }
}
</style>
