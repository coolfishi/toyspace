<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { setNavTodo } from '@/todoCounts'
import { api, fmtCount, fmtMoney } from '@/api'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import OverviewRecent from '@/components/OverviewRecent.vue'
import { useLoader } from '@/loader'
import { activityAlerts, type ActivityLike } from '@/activityStatus'
import { buyerImpact } from '@/switches'
import { findStuck } from '@/stuckOrders'
import { usePhone } from '@/media'
import { orderStatuses, type Tone } from '@/orderStatus'

interface Overview {
  skuCount: number
  activeActivityCount: number
  teams: { ongoing: number; complete: number; failed: number }
  todayOrders: Record<string, { count: number; amount: number }>
  pendingRefunds: number
  failedNotifies: number
  dcc: { key: string; label: string; value: string | null; on?: string; kind: string }[]
  integrations: { alipay: boolean; wechat: boolean; payProvider: string }
}

const phone = usePhone()
const data = ref<Overview | null>(null)

/** 活动这边要提醒的；没查到就不提，不影响别的数字 */
const plan = ref<ReturnType<typeof activityAlerts> | null>(null)

/** 付了款却卡住的订单：另外查，不拖慢上面的数字；没查到就留着上次的 */
const stuck = ref<Awaited<ReturnType<typeof findStuck>> | null>(null)
const checkStuck = () => findStuck(api).then((r) => (stuck.value = r)).catch(() => undefined)
/** 只有一笔就直接看它的链路，多笔去列表里找标红的 */
const stuckTo = computed(() =>
  stuck.value?.ids.length === 1 ? { path: '/trace', query: { orderId: stuck.value.ids[0] } } : { path: '/orders', query: { status: 'PAY_SUCCESS' } },
)

const recent = ref<InstanceType<typeof OverviewRecent> | null>(null)
// 概览常开着看，每分钟更新一次
const { loading, error, load } = useLoader(
  () => Promise.all([api<Overview>('/overview'), api<(ActivityLike & { sku_count: number })[]>('/activities').catch(() => null)]),
  ([d, activities]) => {
    data.value = d
    plan.value = activities && activityAlerts(activities, d.skuCount, Date.now())
    recent.value?.refresh()
    void checkStuck()
  },
  { every: 60_000, cacheKey: () => 'overview' },
)

const paid = computed(() => {
  const t = data.value?.todayOrders ?? {}
  const keys = ['PAY_SUCCESS', 'DEAL_DONE']
  return {
    count: keys.reduce((s, k) => s + (t[k]?.count ?? 0), 0),
    amount: keys.reduce((s, k) => s + (t[k]?.amount ?? 0), 0),
  }
})
const created = computed(() => Object.values(data.value?.todayOrders ?? {}).reduce((s, v) => s + v.count, 0))
// 今日各状态的订单，条长是占今日全部订单的比例
const breakdown = computed(() => {
  const t = data.value?.todayOrders ?? {}
  const all = Math.max(1, created.value)
  const known = Object.keys(orderStatuses)
  const keys = [...known, ...Object.keys(t).filter((k) => !known.includes(k))]
  return keys
    .filter((k) => t[k]?.count)
    .map((k) => ({ key: k, label: orderStatuses[k]?.label ?? k, ...t[k], share: t[k].count / all }))
})

// 笔数、金额两列按最长的一行留宽，各行的条才对得齐
const columnWidths = computed(() => {
  const longest = (texts: string[]) => Math.max(0, ...texts.map((t) => t.length))
  return {
    '--qty': `${longest(breakdown.value.map((b) => fmtCount(b.count))) + 3}ch`,
    '--sum': `${longest(breakdown.value.map((b) => fmtMoney(b.amount)))}ch`,
  }
})

/** 配置中心存的是原始值，这里换成能直接看懂的说法 */
function dccView(d: Overview['dcc'][number]): { text: string; tone?: Tone } {
  if (d.value === null) return { text: '未设置' }
  if (d.kind === 'range') return { text: `${d.value}%` }
  if (d.kind !== 'switch') {
    // 名单长了只露前两个，全部的在“运行开关”里看
    const items = (d.value ?? '').split(',').filter(Boolean)
    if (items.length > 4) return { text: `${items.slice(0, 2).join('、')} 等 ${items.length} 个` }
    return { text: items.join('、') || '无' }
  }
  const on = d.value === d.on
  // 降级开着是异常状态，其余开关开着是正常
  const tone = d.key === 'downgradeSwitch' ? (on ? 'danger' : 'muted') : on ? 'ok' : 'muted'
  return { text: on ? '已开启' : '已关闭', tone }
}
/** 切量没放满，多半是灰度时忘了调回来 */
const cut = computed(() => data.value?.dcc.find((d) => d.key === 'cutRange' && buyerImpact(d, d.value)))
const downgraded = computed(() => data.value?.dcc.find((d) => d.key === 'downgradeSwitch')?.value === '1')

// 导航上的待办数和这里的“需要处理”是同一份
watch(data, (d) => d && setNavTodo(d.pendingRefunds, d.failedNotifies))

onMounted(load)
</script>

<template>
  <Loading v-if="loading && !data" kind="overview" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <div v-else-if="data" class="stack readable wide">
    <div v-if="downgraded" class="alert" role="alert">
      降级开关已开启，买家现在看不到价格，什么都买不了。
      <RouterLink to="/switches">去运行开关关闭</RouterLink>
    </div>
    <div v-else-if="cut" class="alert warn" role="note">
      切量比例是 {{ cut.value }}%，{{ buyerImpact(cut, cut.value) }}。
      <RouterLink to="/switches">去运行开关调整</RouterLink>
    </div>
    <div v-if="!data.integrations.alipay || !data.integrations.wechat" class="alert warn" role="note">
      <template v-if="!data.integrations.wechat">微信登录未配置，用户无法登录商城。</template>
      <template v-if="!data.integrations.alipay">支付宝未配置，用户无法下单付款。</template>
      在服务器的 <code>/opt/toyspace-backend/mall.env</code> 中填写后重启商城服务即可。
    </div>

    <div v-if="!data.skuCount" class="alert warn" role="note">
      还没有商品，商城里现在买不了东西。
      <RouterLink to="/products">去新增商品</RouterLink>
    </div>
    <div v-else-if="plan?.none" class="alert warn" role="note">
      现在没有生效中的活动，{{ plan.dead >= data.skuCount ? '商城里什么都买不了' : plan.dead ? `有 ${plan.dead} 件商品买不了，其余的只能单独买` : '买家只能单独购买' }}{{ plan.next ? `；最近的一个 ${plan.next}` : '' }}。
      <RouterLink to="/activities">去拼团活动看看</RouterLink>
    </div>

    <section class="figures" aria-label="今日经营">
      <div class="figure main">
        <p class="label">今日已付款</p>
        <p class="value num">{{ fmtMoney(paid.amount) }}</p>
        <p class="sub"><span class="num">{{ fmtCount(paid.count) }}</span> 笔付款，共下单 <span class="num">{{ fmtCount(created) }}</span> 笔</p>
      </div>
      <RouterLink :to="{ path: '/teams', query: { status: '0' } }" class="figure go">
        <p class="label">进行中的拼团</p>
        <p class="value num">{{ fmtCount(data.teams.ongoing) }}</p>
        <p class="sub"><span class="keep">累计成团 <span class="num">{{ fmtCount(data.teams.complete) }}</span>，</span><span class="keep">失败或超时 <span class="num">{{ fmtCount(data.teams.failed) }}</span></span></p>
      </RouterLink>
      <RouterLink to="/activities" class="figure go">
        <p class="label">生效中的活动</p>
        <p class="value num">{{ fmtCount(data.activeActivityCount) }}</p>
        <p class="sub">商品 <span class="num">{{ fmtCount(data.skuCount) }}</span> 件</p>
      </RouterLink>
    </section>

    <div class="columns">
      <div class="stack">
        <section class="attention today" aria-labelledby="today-title">
          <h2 id="today-title">今日订单</h2>
          <ul v-if="breakdown.length" :style="columnWidths">
            <li v-for="b in breakdown" :key="b.key">
              <RouterLink :to="{ path: '/orders', query: { status: b.key } }" class="row" :title="`查看${b.label}的订单`">
                <span>{{ b.label }}</span>
                <span class="track" aria-hidden="true"><span class="fill" :style="{ width: `${b.share * 100}%` }" /></span>
                <span class="qty"><span class="num">{{ fmtCount(b.count) }}</span> 笔</span>
                <span class="num sum">{{ fmtMoney(b.amount) }}</span>
              </RouterLink>
            </li>
          </ul>
          <p v-else class="none">今天还没有订单。</p>
        </section>

        <section class="attention todo" :class="{ urgent: data.pendingRefunds || data.failedNotifies || stuck?.ids.length || plan?.dead || plan?.singleOnly }" aria-labelledby="att-title">
          <h2 id="att-title">需要处理</h2>
          <ul>
            <li>
              <RouterLink :to="{ path: '/orders', query: { status: 'WAIT_REFUND' } }" class="row">
                <span>退款处理中的订单</span>
                <span class="num count" :class="{ zero: !data.pendingRefunds }">{{ fmtCount(data.pendingRefunds) }}</span>
              </RouterLink>
            </li>
            <li>
              <RouterLink :to="{ path: '/notify', query: { status: '3' } }" class="row">
                <span>发送失败的通知</span>
                <span class="num count" :class="{ zero: !data.failedNotifies }">{{ fmtCount(data.failedNotifies) }}</span>
              </RouterLink>
            </li>
            <li v-if="stuck?.ids.length">
              <RouterLink :to="stuckTo" class="row">
                <span>付了款却卡住的订单<template v-if="stuck.partial">，<span class="keep">只查了最近的</span></template></span>
                <span class="num count">{{ fmtCount(stuck.ids.length) }}</span>
              </RouterLink>
            </li>
            <li v-if="plan?.dead">
              <RouterLink to="/products" class="row">
                <span>买家买不了的商品，<span class="keep">没有开着的活动</span></span>
                <span class="num count">{{ fmtCount(plan.dead) }}</span>
              </RouterLink>
            </li>
            <li v-if="plan?.singleOnly">
              <RouterLink to="/products" class="row">
                <span>只能单独买的商品，<span class="keep">活动已结束</span></span>
                <span class="num count">{{ fmtCount(plan.singleOnly) }}</span>
              </RouterLink>
            </li>
            <li v-if="plan?.soon">
              <RouterLink to="/activities" class="row">
                <span>快到期的活动，<span class="keep">最早还剩 {{ plan.left }}</span></span>
                <span class="num count soon">{{ fmtCount(plan.soon) }}</span>
              </RouterLink>
            </li>
          </ul>
        </section>
      </div>

      <section class="attention setup" aria-labelledby="int-title">
        <h2 id="int-title">接入状态</h2>
        <ul>
          <li>
            <span>微信扫码登录</span>
            <Badge :tone="data.integrations.wechat ? 'ok' : 'warn'" :label="data.integrations.wechat ? '已配置' : '未配置'" />
          </li>
          <li>
            <span>支付宝支付</span>
            <Badge
              :tone="data.integrations.alipay ? 'ok' : 'warn'"
              :label="data.integrations.payProvider === 'mock' ? '测试模式' : data.integrations.alipay ? '已配置' : '未配置'"
            />
          </li>
          <li v-for="d in data.dcc" :key="d.key">
            <span>{{ d.label }}</span>
            <Badge v-if="dccView(d).tone" :tone="dccView(d).tone!" :label="dccView(d).text" />
            <span v-else class="num">{{ dccView(d).text }}</span>
          </li>
        </ul>
      </section>

      <!-- 手机上底部标签栏一点就到，不重复 -->
      <OverviewRecent ref="recent" v-if="!phone" />
    </div>
  </div>
</template>

<style scoped>
.alert {
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--danger-bg);
  color: var(--danger);
  font-weight: 500;
}
.alert.warn {
  background: var(--warn-bg);
  color: var(--warn);
}
.alert a {
  color: inherit;
}
.figures {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr;
  gap: 14px;
}
.figure {
  padding: 18px 20px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
/* 能点进去的卡片：右上角一个箭头 */
.figure.go {
  position: relative;
  color: inherit;
  text-decoration: none;
}
.figure.go::after {
  content: '';
  position: absolute;
  top: 24px;
  right: 20px;
  width: 7px;
  height: 7px;
  border: solid var(--violet);
  border-width: 2px 2px 0 0;
  transform: rotate(45deg);
  transition: translate 0.15s;
}
@media (hover: hover) {
  .figure.go:hover::after {
    translate: 3px 0;
  }
}
.figure.main {
  background: var(--ink);
  color: #fff;
}
.label {
  font-size: 0.8125rem;
  font-weight: 700;
}
.value {
  margin-top: 4px;
  font-family: var(--font-figure);
  font-size: min(2.75rem, 12.5vw);
  line-height: 1.15;
  letter-spacing: 0.01em;
}
.figure.main .value {
  color: var(--sticker);
}
.keep {
  white-space: nowrap;
}
/* 卡片窄时固定分两行，不等数字字体到了才折 */
@media (max-width: 800px) {
  .keep {
    display: block;
  }
}
.sub {
  margin-top: 6px;
  font-size: 0.8125rem;
  opacity: 0.8;
}
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 14px;
}
/* 内容再长也不把栏撑宽 */
.columns > *,
.columns > .stack > * {
  min-width: 0;
}
/* 左右两栏底边对齐，多出来的高度给左边最后一块 */
.columns > .stack {
  grid-template-rows: auto 1fr;
}
.attention {
  padding: 20px 20px 8px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.attention ul {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}
.attention li:last-child {
  border-bottom: 0;
}
.attention .count {
  min-width: 36px;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--danger-bg);
  color: var(--danger);
  font-weight: 700;
  text-align: center;
}
/* 整行都能点，左右撑到卡片边 */
.attention.todo li,
.attention.today li {
  display: block;
  padding: 0;
}
.attention .row {
  display: grid;
  grid-template-columns: 1fr auto 8px;
  gap: 14px;
  align-items: center;
  min-height: 52px;
  margin: 0 -20px;
  padding: 6px 22px 6px 20px;
  color: inherit;
  font-weight: inherit;
  text-decoration: none;
}
.row::after {
  content: '';
  width: 7px;
  height: 7px;
  border: solid var(--graphite);
  border-width: 2px 2px 0 0;
  transform: rotate(45deg);
}
.row:active {
  background: var(--row-hover);
}
.row:focus-visible {
  outline-offset: -3px;
}
@media (hover: hover) {
  .row:hover {
    background: var(--row-hover);
  }
}
.attention .count.soon {
  background: var(--warn-bg);
  color: var(--warn);
}
.attention .count.zero {
  background: var(--ok-bg);
  color: var(--ok);
}
.attention li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.attention li > :first-child {
  flex: none;
}
.attention li > .num:last-child {
  min-width: 0;
  overflow-wrap: anywhere;
  text-align: right;
}
.today .row {
  grid-template-columns: 5em minmax(16px, 1fr) max(4em, var(--qty)) max(6.5em, var(--sum)) 8px;
  gap: 12px;
  min-height: 44px;
}
/* 底槽是今日全部订单，短条也看得出占多少 */
.track {
  height: 10px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--plinth);
}
.fill {
  display: block;
  height: 100%;
  min-width: 4px;
  border-radius: 4px;
  background: var(--violet);
}
.qty,
.sum {
  white-space: nowrap;
  text-align: right;
}
.sum {
  color: var(--graphite);
}
.none {
  padding: 10px 0 14px;
  color: var(--graphite);
}
.attention a {
  color: var(--violet);
  font-weight: 700;
}
code {
  font-size: 0.75rem;
}
/* 大屏：三块并排，和上面三个数字同一条分栏线 */
@media (min-width: 1500px) {
  .stack.readable.wide {
    max-width: 1640px;
  }
}
/* 平板和电脑：数字下面先放每天要看的，不常变的接入状态靠后；同一行的卡片上下对齐 */
@media (min-width: 721px) {
  .columns {
    grid-template-areas:
      'today todo'
      'teams setup'
      'orders orders';
  }
  .columns > .stack {
    display: contents;
  }
  /* 两块并排，行数少的一边把行距放宽，不在底下空一块 */
  .today,
  .todo {
    display: flex;
    flex-direction: column;
  }
  .today ul,
  .todo ul {
    flex: 1;
    display: grid;
    grid-auto-rows: minmax(auto, 80px);
  }
  .attention.today li,
  .attention.todo li {
    display: grid;
    align-items: stretch;
    justify-content: stretch;
  }
  .today {
    grid-area: today;
  }
  .todo {
    grid-area: todo;
  }
  .setup {
    grid-area: setup;
  }
}
@media (min-width: 1261px) {
  .columns {
    grid-template-areas:
      'today todo teams'
      'orders orders setup';
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
  }
}
/* 手机：有待办就排到今日订单前面 */
@media (max-width: 720px) {
  .todo.urgent {
    order: -1;
  }
}
@media (max-width: 720px) {
  .figures {
    grid-template-columns: 1fr 1fr;
  }
  .figure.main {
    grid-column: 1 / -1;
  }
  .figure {
    padding: 14px 16px;
  }
  .columns {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 480px) {
  .today .row {
    grid-template-columns: auto minmax(0, 1fr) auto 8px;
    gap: 6px 10px;
    padding-block: 10px;
  }
  .track {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
</style>
