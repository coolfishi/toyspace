<script setup lang="ts">
import ProductCard from './ProductCard.vue'
import type { Product } from '@/types'

/** 一排货架：电脑四列，手机横滑 */
defineProps<{ products: Product[] }>()
</script>

<template>
  <ul class="shelf-row">
    <li v-for="p in products" :key="p.id"><ProductCard :product="p" /></li>
  </ul>
</template>

<style scoped>
.shelf-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 24px;
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (max-width: 53.75em) and (orientation: portrait), (max-width: 35em) {
  /* 横滑一排，露出半盒提示后面还有 */
  .shelf-row {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: min(42%, 220px);
    gap: 12px;
    margin-inline: calc(var(--gutter) * -1);
    padding: 4px var(--gutter) 28px;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scroll-padding-inline: var(--gutter);
    scrollbar-width: none;
  }
  .shelf-row > li {
    scroll-snap-align: start;
  }
}
</style>
