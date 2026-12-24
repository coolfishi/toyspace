<script setup lang="ts">
import { computed } from 'vue'
import { notifyOrders } from '@/notifyParams'

/** 没送达的通知影响到哪几笔订单：点一下就能看链路，不用先展开参数。多了只列前几笔 */
const props = withDefaults(defineProps<{ task: { notify_status: number; parameter_json: string }; max?: number }>(), { max: 2 })
const orders = computed(() => (props.task.notify_status > 1 ? notifyOrders(props.task.parameter_json) : []))
</script>

<template>
  <span v-if="orders.length" class="orders">
    <span class="muted">订单 </span>
    <template v-for="(id, i) in orders.slice(0, max)" :key="id"
      ><RouterLink :to="{ path: '/trace', query: { orderId: id } }" class="num" title="查看这笔订单的链路">{{ id }}</RouterLink
      ><span v-if="i < Math.min(orders.length, max) - 1">、</span></template
    ><span v-if="orders.length > max" class="muted"> 等 {{ orders.length }} 笔</span>
  </span>
</template>

<style scoped>
.orders {
  display: block;
}
/* 手机上点得准：行高撑开 */
@media (max-width: 720px) {
  .orders a {
    display: inline-block;
    padding-block: 10px;
    margin-block: -4px;
  }
}
</style>
