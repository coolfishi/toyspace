<script setup lang="ts">
import EmptyBox from '@/components/EmptyBox.vue'
</script>

<template>
  <section class="container nf">
    <EmptyBox label="404" />
    <div class="copy">
      <h1>这个展位是空的</h1>
      <p>链接可能写错了，或者商品已经下架。</p>
      <RouterLink to="/" class="btn btn-primary">回到首页</RouterLink>
    </div>
  </section>
</template>

<style scoped>
.nf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 40px clamp(40px, 7vw, 96px);
  padding-block: clamp(40px, 8vw, 96px) 0;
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
</style>
