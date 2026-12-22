<script lang="ts">
export interface Member {
  user_id: string
  order_id: string
  goods_id: string
  pay_price: number
  status: number
  out_trade_no: string
  out_trade_time: string | null
  create_time: string
}
</script>

<script setup lang="ts">
import { fmtMoney, fmtShortTime } from '@/api'
import { usePhone, useTablet } from '@/media'

/** 一个队伍的成员和各自的订单 */
defineProps<{ rows?: Member[]; error?: string }>()
defineEmits<{ retry: [] }>()

const phone = usePhone()
const tablet = useTablet()
const memberStatus: Record<number, string> = { 0: '已锁单，待付款', 1: '已付款', 2: '已退单' }

function mask(id: string) {
  return id.length <= 6 ? id : `${id.slice(0, 3)}***${id.slice(-3)}`
}
</script>

<template>
  <p v-if="error" class="hint" role="alert">
    成员没有加载出来：{{ error }}
    <button type="button" class="btn btn-link" @click="$emit('retry')">重试</button>
  </p>
  <p v-else-if="!rows" class="hint muted">正在加载成员…</p>
  <p v-else-if="!rows.length" class="hint muted">这个队伍没有成员记录。</p>
  <ul v-else-if="phone" class="members">
    <li v-for="m in rows" :key="m.order_id">
      <span class="num">{{ mask(m.user_id) }}</span>
      <b class="num">{{ fmtMoney(m.pay_price) }}</b>
      <RouterLink v-if="/^\d{12}$/.test(m.out_trade_no)" :to="{ path: '/trace', query: { orderId: m.out_trade_no } }" class="num">{{ m.out_trade_no }}</RouterLink>
      <span v-else class="muted num">{{ m.out_trade_no }}</span>
      <span class="muted">{{ [memberStatus[m.status] ?? m.status, m.out_trade_time && fmtShortTime(m.out_trade_time)].filter(Boolean).join('，') }}</span>
    </li>
  </ul>
  <table v-else :key="String(tablet)" v-cards="!tablet" class="inner">
    <thead>
      <tr>
        <th>用户</th>
        <th>订单号</th>
        <th>商品</th>
        <th class="num">金额</th>
        <th>状态</th>
        <th>付款时间</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="m in rows" :key="m.order_id">
        <td class="num">{{ mask(m.user_id) }}</td>
        <td class="num">
          <RouterLink v-if="/^\d{12}$/.test(m.out_trade_no)" :to="{ path: '/trace', query: { orderId: m.out_trade_no } }">{{ m.out_trade_no }}</RouterLink>
          <template v-else>{{ m.out_trade_no }}</template>
        </td>
        <td>{{ m.goods_id }}</td>
        <td class="num">{{ fmtMoney(m.pay_price) }}</td>
        <td>{{ memberStatus[m.status] ?? m.status }}</td>
        <td class="muted">{{ fmtShortTime(m.out_trade_time) }}</td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.hint {
  padding: 6px 0;
}
.members li {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 12px;
  padding: 10px 12px;
  font-size: 0.8125rem;
}
.members li > :nth-child(even) {
  text-align: right;
}
.members a {
  /* 点击范围外扩，视觉大小不变 */
  position: relative;
  justify-self: start;
}
.members a::after {
  content: '';
  position: absolute;
  inset: -12px -10px;
}
.inner th,
.inner td {
  padding: 6px 10px;
}
</style>
