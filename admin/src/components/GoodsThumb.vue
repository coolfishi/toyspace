<script setup lang="ts">
import { ref, watch } from 'vue'

/** 商城里这件商品的正面图；商城和管理台在同一个站点下，按商品 ID 直接取 */
const props = defineProps<{ id: string }>()

const missing = ref(false)
watch(
  () => props.id,
  () => (missing.value = false),
)
</script>

<template>
  <!-- “缺图”用伪元素写，不混进单元格文字里 -->
  <span class="goods-thumb" :class="{ missing }" :title="missing ? '商城里没有这个商品 ID 的图片' : undefined">
    <img v-if="!missing" :src="`/art/${encodeURIComponent(id)}-1.webp`" alt="" width="36" height="44" loading="lazy" @error="missing = true" />
  </span>
</template>

<style scoped>
.goods-thumb {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 44px;
  border-radius: 6px;
  background: var(--paper);
  overflow: hidden;
  vertical-align: middle;
}

img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
}

.missing::after {
  content: '缺图';
  color: var(--graphite);
  font-size: 11px;
  font-weight: 400;
}
</style>
