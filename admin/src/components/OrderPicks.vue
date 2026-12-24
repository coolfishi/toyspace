<script setup lang="ts">
import { fmtShortTime } from '@/api'
import Badge from '@/components/Badge.vue'
import GoodsThumb from '@/components/GoodsThumb.vue'
import { orderView } from '@/orderStatus'
import type { TraceOrder } from '@/trace/timeline'

/** 几笔订单，点一笔就看它的链路 */
defineProps<{ title: string; orders: TraceOrder[] }>()
</script>

<template>
  <section class="picks" :aria-label="title">
    <h2>{{ title }}</h2>
    <ul>
      <li v-for="o in orders" :key="o.order_id">
        <RouterLink :to="{ path: '/trace', query: { orderId: o.order_id } }">
          <GoodsThumb v-if="o.product_id" :id="o.product_id" />
          <span class="what">
            <strong>{{ o.product_name }}</strong>
            <span class="muted"><span class="num">{{ o.order_id }}</span> <time>{{ fmtShortTime(o.order_time) }}</time></span>
          </span>
          <Badge :tone="orderView(o).tone" :label="orderView(o).label" />
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.picks {
  padding: 16px 20px 8px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.picks h2 {
  font-size: 1.25rem;
}
.picks ul {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}
.picks li + li {
  border-top: 1px solid var(--line);
}
.picks a {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-inline: -10px;
  padding: 10px;
  border-radius: 8px;
  color: var(--ink);
  text-decoration: none;
}
.picks .what {
  display: grid;
  flex: 1;
  min-width: 0;
}
/* 在系列和角色之间换行，不把角色名拆开 */
.picks .what strong {
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.picks .what .muted {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  font-size: 0.8125rem;
}
/* 字号调得很大时状态换到下一行，不压住名字 */
@media (max-width: 14em) {
  .picks a {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .picks .what {
    flex: 1 1 calc(100% - 60px);
  }
  .picks a > .badge {
    margin-left: 48px;
  }
}
@media (hover: hover) {
  .picks a:hover {
    background: var(--row-hover);
  }
}
</style>
