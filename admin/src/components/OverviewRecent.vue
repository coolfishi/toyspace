<script setup lang="ts">
import { useServerNow } from '@/serverClock'
import { onMounted, reactive } from 'vue'
import { api, fmtMoney, fmtShortTime, type Page } from '@/api'
import Badge from '@/components/Badge.vue'
import GoodsThumb from '@/components/GoodsThumb.vue'
import { orderView } from '@/orderStatus'
import { MAX_PAGE, soonestFirst, teamView } from '@/teamStatus'
import { cacheGeneration, recall, remember } from '@/pageCache'

/** 概览下半屏：最近的订单和还在拼的队伍。各自加载，一边失败不影响另一边 */
interface Order {
  order_id: string
  product_id: string
  product_name: string
  order_time: string
  pay_amount: number
  market_type: number
  status: string
  close_reason?: string | null
  refund_time?: string | null
}
interface Team {
  team_id: string
  activity_id: number
  activity_name: string | null
  target_count: number
  lock_count: number
  complete_count: number
  valid_end_time: string
}
interface Block<T> {
  rows: T[] | null
  error: string
}

const orders = reactive<Block<Order>>({ rows: null, error: '' }) as Block<Order>
const teams = reactive<Block<Team>>({ rows: null, error: '' }) as Block<Team>

async function load<T>(block: Block<T>, path: string, size: number, quiet = false, sort?: (list: T[]) => T[]) {
  if (!quiet) block.error = ''
  const born = cacheGeneration()
  try {
    const { list } = await api<Page<T>>(path)
    block.rows = (sort ? sort(list) : list).slice(0, size)
    remember(path, block.rows, born)
    block.error = ''
  } catch (e) {
    // 悄悄更新没成功：有旧数据就留着
    if (!quiet || !block.rows) block.error = e instanceof Error ? e.message : '请稍后再试。'
  }
}
const ordersPath = '/orders?page=1&pageSize=6'
const teamsPath = `/teams?page=1&pageSize=${MAX_PAGE}&status=0`
const loadOrders = (quiet = false) => load(orders, ordersPath, 6, quiet)
const loadTeams = (quiet = false) => load(teams, teamsPath, 3, quiet, soonestFirst)

onMounted(() => {
  // 刚看过：先显示上次的；上面的数字更新完会接着叫这里更新
  orders.rows = recall<Order[]>(ordersPath)?.data ?? null
  teams.rows = recall<Team[]>(teamsPath)?.data ?? null
  if (!orders.rows) loadOrders()
  if (!teams.rows) loadTeams()
})
const now = useServerNow()
const ends = (t: Team) => teamView({ ...t, status: 0 }, now.value)

defineExpose({
  refresh() {
    loadOrders(true)
    loadTeams(true)
  },
})
</script>

<template>
  <section class="recent teams" :class="{ blank: !teams.rows }" aria-labelledby="recent-teams">
    <div class="top">
      <h2 id="recent-teams">进行中的队伍</h2>
      <RouterLink :to="{ path: '/teams', query: { status: '0' } }">全部队伍</RouterLink>
    </div>
    <p v-if="teams.error" class="none" role="alert">没有加载出来：{{ teams.error }} <button type="button" class="btn btn-link" @click="loadTeams()">重试</button></p>
    <div v-else-if="!teams.rows" class="ghost" role="status">
      <span class="visually-hidden">正在加载进行中的队伍</span>
      <i v-for="i in 3" :key="i" aria-hidden="true" />
    </div>
    <p v-else-if="!teams.rows.length" class="none">现在没有正在拼的队伍。</p>
    <ul v-else :style="{ '--most': `${teams.rows.length * 104}px` }">
      <li v-for="t in teams.rows" :key="t.team_id">
        <RouterLink :to="{ path: '/teams', query: { keyword: t.team_id } }" class="line">
          <span class="name" :title="t.activity_name ?? undefined">{{ t.activity_name ?? `活动 #${t.activity_id}` }}</span>
          <span class="num end"><b>{{ t.complete_count }}/{{ t.target_count }}</b> 人付款</span>
          <span class="bar" aria-hidden="true">
            <i class="lock" :style="{ width: `${(t.lock_count / t.target_count) * 100}%` }" />
            <i class="done" :style="{ width: `${(t.complete_count / t.target_count) * 100}%` }" />
          </span>
          <span class="muted num">{{ t.team_id }}</span>
          <span class="num end remain" :class="{ soon: ends(t).soon }" :title="`${fmtShortTime(t.valid_end_time)} 截止`">{{ ends(t).remain ? `剩 ${ends(t).remain}` : '刚刚到期' }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>

  <section class="recent orders" :class="{ blank: !orders.rows }" aria-labelledby="recent-orders">
    <div class="top">
      <h2 id="recent-orders">最近订单</h2>
      <RouterLink to="/orders">全部订单</RouterLink>
    </div>
    <p v-if="orders.error" class="none" role="alert">没有加载出来：{{ orders.error }} <button type="button" class="btn btn-link" @click="loadOrders()">重试</button></p>
    <div v-else-if="!orders.rows" class="ghost" role="status">
      <span class="visually-hidden">正在加载最近订单</span>
      <i v-for="i in 6" :key="i" aria-hidden="true" />
    </div>
    <p v-else-if="!orders.rows.length" class="none">还没有订单。</p>
    <ul v-else :style="{ '--most': `${orders.rows.length * 80}px` }">
      <li v-for="o in orders.rows" :key="o.order_id">
        <RouterLink :to="{ path: '/trace', query: { orderId: o.order_id } }" class="line">
          <GoodsThumb :id="o.product_id" />
          <span class="name" :title="o.product_name">{{ o.product_name }}</span>
          <span class="muted kind">{{ o.market_type === 1 ? '拼团' : '单独购买' }}</span>
          <span class="state"><Badge :tone="orderView(o).tone" :label="orderView(o).label" /></span>
          <span class="num sum">{{ fmtMoney(o.pay_amount) }}</span>
          <time class="muted num">{{ fmtShortTime(o.order_time) }}</time>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* 手机上不显示这两块，打印时才临时加载：来不及就不印，不留灰条 */
@media print {
  .blank {
    display: none !important;
  }
}
.recent {
  grid-column: 1 / -1;
  padding: 20px 20px 8px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.top a {
  position: relative;
  color: var(--violet);
  font-weight: 700;
  text-decoration: none;
}
/* 点击区域外扩，视觉大小不变 */
.top a::after {
  content: '';
  position: absolute;
  inset: -12px -10px;
}
ul {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}
li + li {
  border-top: 1px solid var(--line);
}
.line {
  display: grid;
  align-items: center;
  margin: 0 -20px;
  padding: 8px 20px;
  color: inherit;
  text-decoration: none;
}
.line:focus-visible {
  outline-offset: -3px;
}
@media (hover: hover) {
  .top a:hover {
    text-decoration: underline;
  }
  .line:hover {
    background: var(--row-hover);
  }
}
.orders .line {
  grid-template-columns: auto minmax(0, 1fr) 4.5em 6.5em 6.5em 7em;
  gap: 14px;
}
.name {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sum,
time {
  text-align: right;
  white-space: nowrap;
}
.teams .line {
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px 12px;
  padding-block: 11px;
  font-size: 0.8125rem;
}
.teams .name {
  font-size: 0.875rem;
}
/* 字号调大时队伍号让位，不和截止时间叠在一起 */
.teams .line > .muted:not(.end) {
  overflow: hidden;
  text-overflow: ellipsis;
}
.bar {
  position: relative;
  grid-column: 1 / -1;
  height: 6px;
  border-radius: 3px;
  background: var(--plinth);
  overflow: hidden;
}
.bar i {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 3px;
}
.lock {
  background: var(--violet-fill);
  opacity: 0.35;
}
.done {
  background: var(--violet-fill);
}
.end {
  text-align: right;
}
.none {
  padding: 10px 0 14px;
  color: var(--graphite);
}
.ghost {
  margin-top: 8px;
}
.ghost i {
  display: block;
  height: 14px;
  /* 和真实的一行一样高 */
  margin: 27px 0 40px;
  border-radius: 7px;
  background: var(--plinth);
  animation: breathe 1.2s ease-in-out infinite alternate;
}
.teams .ghost i {
  margin: 21px 0 63px;
}
@keyframes breathe {
  to {
    opacity: 0.45;
  }
}
@media (min-width: 45.0625em) {
  .recent {
    display: flex;
    flex-direction: column;
  }
  /* 旁边的卡片更高时把行距放宽，不在底下空一块；每行有上限，只有一两行时不会撑得太开 */
  .recent ul {
    flex: 1;
    display: grid;
    grid-auto-rows: 1fr;
    min-height: min-content;
    max-height: var(--most);
  }
  .recent li {
    display: grid;
  }
  .teams .line {
    align-content: center;
  }
  .teams .none {
    margin: auto;
  }
  .orders {
    grid-area: orders;
  }
  .teams {
    grid-area: teams;
  }
}
.remain.soon {
  color: var(--danger);
  font-weight: 700;
}
</style>
