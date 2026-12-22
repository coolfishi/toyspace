<script setup lang="ts">
import EmptyBox from '@/components/EmptyBox.vue'
import ProductShelf from '@/components/ProductShelf.vue'
import { products } from '@/data/products'

/** 地址不存在和商品不存在共用这一页 */
withDefaults(defineProps<{ title?: string }>(), { title: '这个展位是空的' })

// 两部作品交替着放，不只露出同一部
const picks = products
  .filter((p) => p.category === products[0]?.category)
  .slice(0, 2)
  .flatMap((p, i) => [p, ...products.filter((q) => q.category !== p.category).slice(i, i + 1)])
</script>

<template>
  <div>
    <section class="container nf">
      <EmptyBox label="404" />
      <div class="copy">
        <h1>{{ title }}</h1>
        <p>链接可能写错了，或者商品已经下架。</p>
        <RouterLink to="/" class="btn btn-primary">回到首页</RouterLink>
      </div>
    </section>
    <section class="container shelf" aria-labelledby="nf-shelf">
      <h2 id="nf-shelf">货架上还有</h2>
      <ProductShelf :products="picks" />
    </section>
  </div>
</template>

<style scoped>
.nf {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 40px clamp(40px, 7vw, 96px);
  padding-block: clamp(32px, 5vw, 64px) 0;
}

.copy {
  display: grid;
  justify-items: start;
  gap: 16px;
}

h1 {
  font-size: clamp(2.75rem, 6vw, 4.5rem);
}

.copy p {
  color: var(--graphite);
  font-size: var(--t-lg);
}
.shelf {
  margin-top: clamp(40px, 6vw, 72px);
}

.shelf h2 {
  margin-bottom: 18px;
  font-size: clamp(1.75rem, 3vw, 2.25rem);
  line-height: 1;
}

/* 平板：仍然左右并排，盒子小一号 */
@media (min-width: 601px) and (max-width: 900px) {
  .nf :deep(.box) {
    flex: none;
    width: 180px;
  }
}

/* 手机上盒子和文字并排，货架能露进第一屏 */
@media (max-width: 600px) {
  .nf {
    gap: 20px;
  }
  .nf :deep(.box) {
    flex: none;
    width: 112px;
  }
  h1 {
    font-size: clamp(1.625rem, 8.2vw, 2rem);
    line-height: 1.1;
  }
  .copy {
    gap: 12px;
  }
  .copy p {
    font-size: var(--t-md);
  }
}
</style>
