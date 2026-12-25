<script setup lang="ts">
import EmptyBox from '@/components/EmptyBox.vue'
import ProductShelf from '@/components/ProductShelf.vue'
import { products } from '@/data/products'

/** 地址不存在和商品不存在共用这一页；invited：从朋友的拼团邀请进来的 */
defineProps<{ missing?: 'product'; invited?: boolean }>()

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
        <h1><template v-if="missing"><span>没有找到</span><span>这件商品</span></template><template v-else>这个展位是空的</template></h1>
        <p v-if="invited"><span>朋友分享的这件可能已经下架，</span><span>或者链接没复制全。</span><span>让朋友重发一次吧。</span></p>
        <p v-else-if="missing"><span>可能已经下架，</span><span>或者链接没复制全。</span></p>
        <p v-else><span>没有这个页面，</span><span>链接可能写错了。</span></p>
        <div class="go">
          <RouterLink :to="{ path: '/', hash: '#shelf' }" class="btn btn-primary">看全部手办</RouterLink>
          <RouterLink v-if="!missing" to="/orders" class="btn btn-secondary">我的订单</RouterLink>
        </div>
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

/* 放不下时在标点处换行，不把词拆开 */
h1 span,
.copy p span {
  display: inline-block;
}

.copy p {
  max-width: 22em;
  text-wrap: balance;
  color: var(--graphite);
  font-size: var(--t-lg);
}

.go {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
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
@media (min-width: 37.5625em) and (max-width: 56.25em) {
  .nf :deep(.box) {
    flex: none;
    width: 180px;
  }
}

/* 底部有标签栏时，订单从那里进 */
@media (max-width: 45em) {
  .go .btn-secondary {
    display: none;
  }
}

/* 横屏：收矮，货架能露进第一屏 */
@media (max-height: 500px) and (orientation: landscape) {
  .nf {
    gap: 40px;
    padding-top: 20px;
  }
  .nf :deep(.box) {
    flex: none;
    width: 108px;
  }
  .copy {
    gap: 10px;
  }
  h1 {
    font-size: 2rem;
  }
  .copy p {
    font-size: var(--t-md);
  }
  .shelf {
    margin-top: 24px;
  }
}

/* 手机上盒子和文字并排，货架能露进第一屏 */
@media (max-width: 37.5em) {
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
