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
import Badge from '@/components/Badge.vue'
import type { Tone } from '@/orderStatus'
import { usePhone, useTablet } from '@/media'

/** 一个队伍的成员和各自的订单 */
const props = defineProps<{
  rows?: Member[]
  error?: string
  /** 队伍超时了：付过的在等退款，没付的已经付不了 */
  over?: boolean
  /** 按订单号查过来的：标出是哪一笔 */
  order?: string
}>()
defineEmits<{ retry: [] }>()

const phone = usePhone()
const tablet = useTablet()
const memberStatus: Record<number, { label: string; tone: Tone }> = {
  0: { label: '待付款', tone: 'warn' },
  1: { label: '已付款', tone: 'ok' },
  2: { label: '已退单', tone: 'muted' },
}
const overStatus: typeof memberStatus = {
  0: { label: '没付款', tone: 'muted' },
  1: { label: '等退款', tone: 'warn' },
}
const look = (m: Member) => (props.over && overStatus[m.status]) || memberStatus[m.status] || { label: String(m.status), tone: 'muted' as Tone }
/** 没付款的写什么时候占的名额，付过的写付款时间 */
const when = (m: Member) => (m.out_trade_time ? `${fmtShortTime(m.out_trade_time)} 付款` : `${fmtShortTime(m.create_time)} 锁单`)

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
    <li v-for="m in rows" :key="m.order_id" :class="{ mine: m.out_trade_no === order }">
      <span class="num who">{{ mask(m.user_id) }} <b>{{ fmtMoney(m.pay_price) }}</b></span>
      <Badge :tone="look(m).tone" :label="look(m).label" />
      <RouterLink v-if="/^\d{12}$/.test(m.out_trade_no)" :to="{ path: '/trace', query: { orderId: m.out_trade_no } }" class="num">{{ m.out_trade_no }}</RouterLink>
      <span v-else class="muted num">{{ m.out_trade_no }}</span>
      <span class="muted">{{ when(m) }}</span>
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
        <th>时间</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="m in rows" :key="m.order_id" :class="{ mine: m.out_trade_no === order }">
        <td class="num">{{ mask(m.user_id) }}</td>
        <td class="num">
          <RouterLink v-if="/^\d{12}$/.test(m.out_trade_no)" :to="{ path: '/trace', query: { orderId: m.out_trade_no } }">{{ m.out_trade_no }}</RouterLink>
          <template v-else>{{ m.out_trade_no }}</template>
        </td>
        <td>{{ m.goods_id }}</td>
        <td class="num">{{ fmtMoney(m.pay_price) }}</td>
        <td><Badge :tone="look(m).tone" :label="look(m).label" /></td>
        <td class="muted">{{ when(m) }}</td>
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
  align-items: center;
  gap: 4px 12px;
  padding: 10px 12px;
  font-size: 0.8125rem;
}
.members .who {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
}
.members li > :nth-child(even) {
  justify-self: end;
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
/* 正在查的那一笔 */
.members .mine {
  border-radius: 8px;
  background: var(--violet-mist);
}
.inner .mine > td {
  background: var(--violet-mist);
}
.inner th,
.inner td {
  padding: 6px 10px;
}
</style>
