<script setup lang="ts">
import { serverNow } from '@/serverClock'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { setNavTodo } from '@/todoCounts'
import { api, fmtCount, fmtMoney } from '@/api'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import { runState } from '@/traceRun'
import OverviewTodo, { type Todo } from '@/components/OverviewTodo.vue'
import SetupGuide from '@/components/SetupGuide.vue'
import { setupSteps, type SetupStep } from '@/setupSteps'
import OverviewRecent from '@/components/OverviewRecent.vue'
import { useLoader } from '@/loader'
import { activityAlerts, type ActivityLike } from '@/activityStatus'
import { buyerImpact } from '@/switches'
import { findOwed, findStuck, type Owed, type Stuck } from '@/stuckOrders'
import { about } from '@/orderWait'
import { usePhone } from '@/media'
import { restoreTodoSpace, saveTodoSpace } from '@/todoSpace'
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

/** 新店开张前的几步；没查全就不出，还用原来那句提醒 */
const steps = ref<SetupStep[] | null>(null)
/** 还没卖过东西：数字和列表全是空的，先收起来，只留开张要做的 */
const fresh = computed(() => {
  const d = data.value
  return !!steps.value && !!d && !created.value && !d.teams.ongoing && !d.teams.complete && !d.teams.failed && !d.pendingRefunds && !d.failedNotifies
})

/** 付了款却卡住的订单：另外查，不拖慢上面的数字；没查到就留着上次的 */
const stuck = ref<Stuck | null>(null)
/** 查完之前，“需要处理”先留着上次的高度，晚到的一行不会把下面的往下推 */
const checked = ref(false)
const topTodo = ref<InstanceType<typeof OverviewTodo> | null>(null)
/** 退款处理中的一共多少钱、最久的等了多久 */
const owed = ref<Owed | null>(null)
const checkStuck = (refunds: number) =>
  Promise.all([
    findStuck(api).then((r) => (stuck.value = r), () => undefined),
    refunds ? findOwed(api).then((r) => (owed.value = r), () => undefined) : (owed.value = null),
  ]).then(() => (checked.value = true))
// 查完以后才记；字体晚到、转屏会改变折行，跟着实际高度更新
let sized: ResizeObserver | undefined
/** 平板上会被旁边的卡片撑高，只记内容自己要的高度：各行加起来（OverviewTodo 的行距和留白） */
function needs(el: HTMLElement) {
  if (phone.value) return el.getBoundingClientRect().height
  const rows = [...el.querySelectorAll('.row')].map((r) => Math.max(53, (r.firstElementChild?.getBoundingClientRect().height ?? 0) + 13))
  return 62 + rows.reduce((sum, h) => sum + h, 0)
}
restoreTodoSpace()
watch(
  [topTodo, checked],
  () => {
    sized?.disconnect()
    const el: unknown = topTodo.value?.$el
    if (!checked.value || !(el instanceof HTMLElement) || typeof ResizeObserver === 'undefined') return
    sized = new ResizeObserver(() => saveTodoSpace(needs(el), phone.value))
    sized.observe(el)
  },
  { flush: 'post' },
)
onBeforeUnmount(() => sized?.disconnect())
/** 只有一笔就直接看它的链路，多笔去列表里找标出来的 */
const oneOr = (ids: string[], path: string, status: string) => (ids.length === 1 ? { path: '/trace', query: { orderId: ids[0] } } : { path, query: { status } })

/** 卡住的混在“已付款”里，列表挑不出来：带着这几笔逐笔看 */
const oneByOne = (label: string, ids: string[]) => ({ path: '/trace', query: { orderId: ids[0] }, state: ids.length > 1 ? runState(label, ids, '概览') : undefined })

const owedNote = (n: number) => {
  const o = owed.value
  if (!n || !o) return undefined
  return [o.since && `${n > 1 ? '最久的' : ''}付款已 ${about(o.since, new Date(serverNow()))}`, `${n > 1 ? '共 ' : ''}${fmtMoney(o.amount)}`].filter(Boolean).join('，')
}

/** 商品买不了的，页面顶上已经整条提醒时，这里不再重复 */
const todos = computed<Todo[]>(() => {
  const d = data.value
  if (!d) return []
  const list: Todo[] = [
    { key: 'refund', label: '退款处理中的订单', note: owedNote(d.pendingRefunds), count: d.pendingRefunds, to: { path: '/orders', query: { status: 'WAIT_REFUND' } } },
    { key: 'notify', label: '发送失败的通知', count: d.failedNotifies, to: { path: '/notify', query: { status: '3' } } },
  ]
  const s = stuck.value
  // 队伍列表的“已超时”把还没退完的排在最前
  if (s?.overdue.ids.length)
    list.unshift({ key: 'overdue', label: '到期没退款的订单', note: `${s.overdue.ids.length > 1 ? '最久' : ''}过了 ${about(s.overdue.since, new Date(serverNow()))}，${s.overdue.ids.length > 1 ? '共 ' : ''}${fmtMoney(s.overdue.amount)}`, count: s.overdue.ids.length, to: oneOr(s.overdue.ids, '/teams', 'timeout') })
  if (s?.other.length) list.push({ key: 'stuck', label: '付了款却卡住的订单', note: s.partial ? '只查了最近的' : undefined, count: s.other.length, to: oneByOne('卡住的订单', s.other) })
  const p = plan.value
  if (p?.dead && !p.none) list.push({ key: 'dead', label: '买家买不了的商品', note: '没有开着的活动', count: p.dead, to: '/products' })
  if (p?.singleOnly && !p.none) list.push({ key: 'single', label: '只能单独买的商品', note: '活动已结束', count: p.singleOnly, to: '/products' })
  if (p?.soon) list.push({ key: 'soon', label: '快到期的活动', note: `最早还剩 ${p.left}`, count: p.soon, soon: true, to: '/activities' })
  // 有事的排前面，0 的沉到底
  return [...list.filter((x) => x.count), ...list.filter((x) => !x.count)]
})

const recent = ref<InstanceType<typeof OverviewRecent> | null>(null)
// 概览常开着看，每分钟更新一次
const { loading, error, load } = useLoader(
  async () => {
    const [d, activities] = await Promise.all([api<Overview>('/overview'), api<(ActivityLike & { sku_count: number })[]>('/activities').catch(() => null)])
    // 只有新店才多查一次优惠
    const discounts = activities && !(d.skuCount && activities.length) ? await api<unknown[]>('/discounts').catch(() => null) : null
    return { d, activities, discounts }
  },
  ({ d, activities, discounts }) => {
    data.value = d
    steps.value = activities && discounts && setupSteps({ skus: d.skuCount, activities: activities.length, discounts: discounts.length })
    plan.value = activities && activityAlerts(activities, d.skuCount, serverNow())
    recent.value?.refresh()
    void checkStuck(d.pendingRefunds)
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
const mainStatuses = ['PAY_WAIT', 'PAY_SUCCESS', 'DEAL_DONE', 'WAIT_REFUND', 'CLOSE']
// 今日各状态的订单，条长是占今日全部订单的比例
const breakdown = computed(() => {
  const t = data.value?.todayOrders ?? {}
  const all = Math.max(1, created.value)
  const known = Object.keys(orderStatuses)
  const keys = [...known, ...Object.keys(t).filter((k) => !known.includes(k))]
  // 平板和电脑上这块很高：主要状态一直列着，没有的写 0，不留大片空白，也看得出今天没有退款
  const always = phone.value || !created.value ? [] : mainStatuses
  return keys
    .filter((k) => t[k]?.count || always.includes(k))
    .map((k) => {
      const { count, amount } = t[k] ?? { count: 0, amount: 0 }
      return { key: k, label: orderStatuses[k]?.label ?? k, count, amount, share: count / all }
    })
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
  // 降级开着是异常状态；其余开关开着是正常，关着要留意
  const tone = d.key === 'downgradeSwitch' ? (on ? 'danger' : 'muted') : on ? 'ok' : 'warn'
  return { text: on ? '已开启' : '已关闭', tone }
}
/** 切量没放满，多半是灰度时忘了调回来 */
const cut = computed(() => data.value?.dcc.find((d) => d.key === 'cutRange' && buyerImpact(d, d.value)))
/** 顶上有提醒时，手机上就不再说“没有要处理的事” */
const alerted = computed(() => {
  const d = data.value
  return !!d && (downgraded.value || !!cut.value || !d.integrations.alipay || !d.integrations.wechat || !d.skuCount || !!plan.value?.none)
})
/** 接入和开关里不对劲的有几项。都正常时手机上收成一行，不占大半屏 */
const odd = computed(() => {
  const d = data.value
  if (!d) return 0
  const off = d.dcc.filter((x) => (x.kind === 'switch' ? (x.key === 'downgradeSwitch') === (x.value === x.on) : !!buyerImpact(x, x.value)))
  return off.length + Number(!d.integrations.wechat) + Number(!d.integrations.alipay)
})
const setupToggled = ref(false)
const setupOpen = computed(() => !phone.value || !!odd.value !== setupToggled.value)
const downgraded = computed(() => data.value?.dcc.find((d) => d.key === 'downgradeSwitch')?.value === '1')

// 导航上的待办数和这里的“需要处理”是同一份
watch(data, (d) => d && setNavTodo(d.pendingRefunds, d.failedNotifies, d.dcc))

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

    <SetupGuide v-if="steps && !fresh" :steps="steps" reopen />
    <div v-else-if="!steps && !data.skuCount" class="alert warn" role="note">
      还没有商品，商城里现在买不了东西。
      <RouterLink to="/products">去新增商品</RouterLink>
    </div>
    <div v-else-if="!steps && plan?.none" class="alert warn" role="note">
      现在没有生效中的活动，{{ plan.dead >= data.skuCount ? '商城里什么都买不了' : plan.dead ? `有 ${fmtCount(plan.dead)} 件商品买不了，其余的只能单独买` : '买家只能单独购买' }}{{ plan.next ? `；最近的一个 ${plan.next}` : '' }}。
      <RouterLink to="/activities">去拼团活动看看</RouterLink>
    </div>

    <!-- 手机上先看有没有事，再看数字 -->
    <OverviewTodo v-if="phone && !fresh && !(alerted && todos.every((x) => !x.count))" :items="todos" brief ref="topTodo" :class="{ checking: !checked }" />

    <section v-if="!fresh" class="figures" aria-label="今日经营">
      <div class="figure main">
        <p class="label">今日已付款</p>
        <p class="value num">{{ fmtMoney(paid.amount) }}</p>
        <p class="sub"><span class="num">{{ fmtCount(paid.count) }}</span> 笔付款，共下单 <span class="num">{{ fmtCount(created) }}</span> 笔</p>
      </div>
      <RouterLink :to="{ path: '/teams', query: { status: '0' } }" class="figure go">
        <p class="label">进行中的拼团</p>
        <p class="value num">{{ fmtCount(data.teams.ongoing) }}</p>
        <p class="sub"><span class="keep">累计成团 <span class="num">{{ fmtCount(data.teams.complete) }}</span>，</span><span class="keep">没凑齐或全退单 <span class="num">{{ fmtCount(data.teams.failed) }}</span></span></p>
      </RouterLink>
      <RouterLink to="/activities" class="figure go">
        <p class="label">生效中的活动</p>
        <p class="value num">{{ fmtCount(data.activeActivityCount) }}</p>
        <p class="sub">商品 <span class="num">{{ fmtCount(data.skuCount) }}</span> 件</p>
      </RouterLink>
    </section>

    <div class="columns" :class="{ fresh }">
      <SetupGuide v-if="fresh && steps" :steps="steps" />
      <div v-else class="stack">
        <section class="attention today" aria-labelledby="today-title">
          <h2 id="today-title">今日订单</h2>
          <ul v-if="breakdown.length" :style="{ ...columnWidths, '--rows': breakdown.length }">
            <li v-for="b in breakdown" :key="b.key">
              <RouterLink :to="{ path: '/orders', query: { status: b.key } }" class="row" :class="{ zero: !b.count }" :title="`查看${b.label}的订单`">
                <span>{{ b.label }}</span>
                <span class="track" aria-hidden="true"><span v-if="b.count" class="fill" :style="{ width: `${b.share * 100}%` }" /></span>
                <span class="qty"><span class="num">{{ fmtCount(b.count) }}</span> 笔</span>
                <span class="num sum">{{ b.count ? fmtMoney(b.amount) : '' }}</span>
              </RouterLink>
            </li>
          </ul>
          <p v-else class="none">今天还没有订单。</p>
        </section>

        <OverviewTodo v-if="!phone" ref="topTodo" class="todo" :class="{ checking: !checked }" :items="todos" />
      </div>

      <section class="attention setup" aria-labelledby="int-title">
        <div v-if="!phone" class="top">
          <h2 id="int-title">接入状态</h2>
          <RouterLink v-if="data.dcc.length" to="/switches">改开关</RouterLink>
        </div>
        <h2 v-else id="int-title" class="fold">
          <button type="button" :aria-expanded="setupOpen" aria-controls="int-list" @click="setupToggled = !setupToggled">
            接入状态
            <span class="sum-up" :class="{ odd }">{{ odd ? `${odd} 项要留意` : '都正常' }}</span>
          </button>
        </h2>
        <ul v-show="setupOpen" id="int-list" :style="{ '--rows': 2 + data.dcc.length }">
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
          <li v-if="phone && data.dcc.length" class="more"><RouterLink to="/switches" class="row">改开关</RouterLink></li>
        </ul>
      </section>

      <!-- 手机上底部标签栏一点就到，不重复 -->
      <OverviewRecent ref="recent" v-if="!phone && !fresh" />
    </div>
  </div>
</template>

<style scoped>
/* 还在查有没有卡住的订单：先占着上次的高度 */
.checking {
  min-height: var(--todo-h, 48px);
}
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
  background: var(--bar);
  color: #fff;
}
.label {
  font-size: 0.8125rem;
  font-weight: 700;
}
.figure.go .label {
  padding-right: 16px;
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
@media (max-width: 50em) {
  .keep {
    display: block;
    white-space: normal;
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
/* 标题右边的入口，和“最近订单”那几块一样 */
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
@media (hover: hover) {
  .top a:hover {
    text-decoration: underline;
  }
}
/* 手机上展开后，入口排在最后一行 */
.setup .more {
  display: block;
  padding: 0;
}
.setup .more .row {
  grid-template-columns: 1fr 8px;
  color: var(--violet);
  font-weight: 700;
}
/* 整行都能点，左右撑到卡片边 */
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
  background: var(--violet-mist);
}
.row:focus-visible {
  outline-offset: -3px;
}
@media (hover: hover) {
  .row:hover {
    background: var(--row-hover);
  }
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
  background: var(--violet-fill);
}
.today .zero > :not(.track) {
  color: var(--graphite);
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
@media (min-width: 93.75em) {
  .stack.readable.wide {
    max-width: 1640px;
  }
}
/* 平板和电脑：数字下面先放每天要看的，不常变的接入状态靠后；同一行的卡片上下对齐 */
@media (min-width: 45.0625em) {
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
  .setup {
    display: flex;
    flex-direction: column;
  }
  .today ul,
  .setup ul {
    flex: 1;
    display: grid;
    grid-auto-rows: 1fr;
    min-height: min-content;
    max-height: calc(var(--rows) * 80px);
  }
  .setup ul {
    max-height: calc(var(--rows) * 56px);
  }
  /* 今天还没有订单：旁边的卡片高，这句话放中间 */
  .today .none {
    margin: auto;
  }
  .attention.today li {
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
  .todo.checking {
    min-height: var(--todo-h-wide, 0);
  }
  .setup {
    grid-area: setup;
  }
}
@media (min-width: 78.8125em) {
  .columns {
    /* 左右各排各的：右边待办有几条都不会把左边撑出空白，高低差由中间那行吸收 */
    grid-template-areas:
      'orders orders todo'
      'orders orders setup'
      'today teams setup';
    grid-template-rows: auto 1fr auto;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
  }
}
/* 新店：左边开张步骤，右边接入状态 */
@media (min-width: 45.0625em) {
  .columns.fresh {
    grid-template-areas: none;
    grid-template-rows: none;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  }
  .fresh .setup {
    grid-area: auto;
  }
}
@media (max-width: 45em) {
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
  /* 和上面的“需要处理”、数字卡片左右对齐 */
  .attention {
    padding: 14px 16px 4px;
  }
  .attention .row {
    margin-inline: -16px;
    padding-inline: 16px 18px;
  }
  .fold {
    margin: -14px -16px -4px;
  }
  .fold button {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 12px;
    width: 100%;
    min-height: 56px;
    padding: 6px 18px 6px 16px;
    border: 0;
    border-radius: 14px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .fold button::after {
    content: '';
    width: 7px;
    height: 7px;
    border: solid var(--graphite);
    border-width: 0 2px 2px 0;
    transform: translateY(-2px) rotate(45deg);
  }
  .fold [aria-expanded='true']::after {
    transform: translateY(2px) rotate(225deg);
  }
  .sum-up {
    margin-left: auto;
    color: var(--ok);
    font-family: var(--font-body, sans-serif);
    font-size: 0.8125rem;
    font-weight: 700;
  }
  .sum-up.odd {
    color: var(--warn);
  }
  .columns > .stack {
    grid-template-rows: auto;
  }
}
/* 展开的折叠屏、横屏手机：三个数字排一行，今日订单早点露出来 */
@media (min-width: 40em) and (max-width: 45em) {
  .figures {
    grid-template-columns: 1.4fr 1fr 1fr;
  }
  .figure.main {
    grid-column: auto;
  }
  .value {
    font-size: 2.25rem;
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
/* 字号调得很大：放不下就把状态换到下一行，不折成竖条 */
@media (max-width: 17.4em) {
  /* 名称一行，笔数和金额一行 */
  .today .row {
    grid-template-columns: minmax(0, 1fr) auto 8px;
  }
  .today .row > :first-child {
    grid-column: 1 / -1;
  }
  .today .qty {
    text-align: left;
  }
  .track {
    grid-row: 3;
  }
  .setup li {
    flex-wrap: wrap;
    gap: 4px 16px;
  }
  .setup li > :last-child {
    flex: none;
    max-width: 100%;
    margin-left: auto;
  }
}
</style>
