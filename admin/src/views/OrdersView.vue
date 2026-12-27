<script setup lang="ts">
import { useServerNow } from '@/serverClock'
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, fmtMoney, fmtShortTime, type Page } from '@/api'
import GoodsThumb from '@/components/GoodsThumb.vue'
import { useLoader } from '@/loader'
import { focusChip } from '@/focusBack'
import { queryText, rememberList, useQueryChange } from '@/listQuery'
import CopyId from '@/components/CopyId.vue'
import Loading from '@/components/Loading.vue'
import SearchBox from '@/components/SearchBox.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import Pager from '@/components/Pager.vue'
import { emptyDetail } from '@/emptyText'
import FilterChips from '@/components/FilterChips.vue'
import { groupByDay } from '@/days'
import { usePhone, useTablet } from '@/media'
import { copyText } from '@/copy'
import { refundSheet } from '@/refundSheet'
import { onRow } from '@/rowClick'
import { toast } from '@/toast'
import { pickKeyword } from '@/trace/advice'
import { longestWaitFirst, orderStatuses, orderView } from '@/orderStatus'
import { MAX_PAGE } from '@/teamStatus'
import { useTodoCounts } from '@/todoCounts'
import { cacheGeneration, recall, remember } from '@/pageCache'
import { returnTo } from '@/revealRow'
import { STUCK_MS } from '@/trace/timeline'
import { runState, takeViewed } from '@/traceRun'
import { about, needsTeam, orderWait, type WaitTeam } from '@/orderWait'

interface Order {
  order_id: string
  user_id: string
  product_id: string
  product_name: string
  order_time: string
  total_amount: number
  pay_amount: number
  market_type: number
  team_id: string | null
  status: string
  pay_time: string | null
  trade_no: string | null
  settle_status: number
  close_reason: string | null
  refund_time: string | null
}

const route = useRoute()
const router = useRouter()
const status = ref(queryText(route.query.status))
const keyword = ref(queryText(route.query.keyword))
const page = ref(1)
const memo = rememberList({ status, keyword, page })
/** 看完链路返回：刚看的那一笔标出来 */
const viewed = takeViewed()
const seen = ref(memo.returned ? viewed : '')
let settle = !!seen.value
const data = ref<Page<Order> | null>(null)
/** 列表里现在是哪一类：切换筛选、还没加载完时，说明先不变 */
const shownStatus = ref('')
/** 这份结果搜的是什么；正在改输入框时，说明先不变 */
const shownKeyword = ref('')
/** 还没退出去的钱一共多少 */
const owed = computed(() => (data.value?.list ?? []).reduce((sum, o) => sum + Number(o.pay_amount), 0))
/** 只看退款时每行状态都一样：把位置让给原因和付款多久了 */
const refunding = computed(() => shownStatus.value === 'WAIT_REFUND')
/** 去支付宝逐笔核对：整张清单一次复制，贴到表格里 */
async function copySheet(e: MouseEvent) {
  const list = data.value?.list ?? []
  if (await copyText(refundSheet(list), e.currentTarget as HTMLElement)) toast(`已复制 ${list.length} 笔，可以直接贴到表格里核对`)
  else toast('没能复制，请再试一次', 'error')
}
const phone = usePhone()
const tablet = useTablet()
const days = computed(() => groupByDay(data.value?.list ?? [], (o) => o.order_time))
/** 要人处理的排在前面，手机上不用滑就看得到 */
const { counts: todo, refresh: countTodo } = useTodoCounts('/orders', ['WAIT_REFUND'])
const options = computed(() => [
  { value: '', label: '全部' },
  ...['WAIT_REFUND', 'PAY_WAIT', 'PAY_SUCCESS', 'DEAL_DONE', 'CLOSE', 'CREATE'].map((value) => ({
    value,
    // 退完款的订单也归在“已关闭”里
    label: value === 'CLOSE' ? '已关闭、已退款' : orderStatuses[value].label,
    count: todo.value[value],
    tone: 'danger' as const,
  })),
])

const { loading, error, load: fetchList } = useLoader(
  () => {
    countTodo()
    return api<Page<Order>>(`/orders?${new URLSearchParams({ page: String(page.value), pageSize: String(status.value === 'WAIT_REFUND' ? MAX_PAGE : 20), status: status.value, keyword: keyword.value.trim() })}`)
  },
  (d) => {
    shownStatus.value = status.value
    shownKeyword.value = keyword.value.trim()
    data.value = status.value === 'WAIT_REFUND' ? { ...d, list: longestWaitFirst(d.list) } : d
    loadTeams(d.list)
  },
  { cacheKey: () => JSON.stringify(['orders', ...[page.value, status.value, keyword.value.trim()]]) },
)

/** 付了款的拼团单，另查各自的队伍：在凑人还是卡住了。查不到就不写，不影响列表 */
// 看完链路返回先用上次查到的，状态说明不会晚一步冒出来把列撑开
const teams = ref<Record<string, WaitTeam>>({ ...recall<Record<string, WaitTeam>>('orderTeams')?.data })
const asking = reactive(new Set<string>())
function loadTeams(list: Order[]) {
  for (const id of new Set(list.filter(needsTeam).map((o) => o.team_id!))) {
    if (asking.has(id)) continue
    asking.add(id)
    const born = cacheGeneration()
    api<Page<WaitTeam>>(`/teams?${new URLSearchParams({ page: '1', pageSize: '5', keyword: id })}`)
      .then(({ list }) => {
        const team = list.find((t) => String(t.team_id) === id)
        if (!team) return
        teams.value[id] = team
        remember('orderTeams', { ...teams.value }, born)
      })
      .catch(() => undefined)
      .finally(() => asking.delete(id))
  }
}
const clock = useServerNow()
const now = computed(() => new Date(clock.value))
const wait = (o: Order) => orderWait(o, teams.value[o.team_id ?? ''], now.value)

async function load() {
  memo.save()
  await fetchList()
  await memo.restoreScroll()
  if (!settle) return
  settle = false
  await nextTick()
  // 等浏览器自己恢复完位置
  requestAnimationFrame(() => returnTo(document.querySelector<HTMLElement>('.seen')))
}

const box = ref<InstanceType<typeof SearchBox> | null>(null)
/** 点“查询”或键盘上的搜索：收起手机键盘，露出结果 */
function submit() {
  box.value?.done()
  keyword.value = pickKeyword(keyword.value)
  search()
}
function search() {
  page.value = 1
  load()
}

/** 队伍还在查：先占住那行字的位置，查到了后面的行不会往下跳 */
const awaited = (o: Order) => needsTeam(o) && asking.has(o.team_id!) && !teams.value[o.team_id!]
const FILLER = '还差 1 人'
/** 还没退出去的：付款多久了，一眼看出谁等得最久 */
const owedFor = (o: Order) => (o.status === 'WAIT_REFUND' ? about(o.pay_time, now.value) : '')
/** 刚付款的，退款也才开始，不算慢 */
const owedLong = (o: Order) => !!o.pay_time && now.value.getTime() - new Date(o.pay_time).getTime() > STUCK_MS
/** 手机上一行写全：在等什么、为什么关闭，退款的带上付款多久了 */
function whyNote(o: Order) {
  const note = wait(o)?.text || orderView(o).note
  return owedFor(o) ? [note, `付款已 ${owedFor(o)}`].filter(Boolean).join('，') : note
}
/** 状态下面那行小字：在等什么、为什么关闭；退款没有别的原因就写什么时候退的 */
function stateNote(o: Order) {
  const note = wait(o)?.text || orderView(o).note
  return note || (o.status === 'CLOSE' && o.refund_time ? `${fmtShortTime(o.refund_time)} 退回` : '')
}

function mask(id: string) {
  return id.length <= 6 ? id : `${id.slice(0, 3)}***${id.slice(-3)}`
}

/** 去看链路时带上这一页的单子：那边可以直接看下一笔 */
const traceState = computed(() => {
  const label = shownStatus.value ? options.value.find((x) => x.value === shownStatus.value)?.label : shownKeyword.value ? '搜到的' : '全部订单'
  return runState(label ?? '订单', (data.value?.list ?? []).map((o) => o.order_id))
})
const traceOf = (o: Order) => ({ path: '/trace', query: { orderId: o.order_id }, state: traceState.value })

/** 点整行看链路；按住 Ctrl 或 ⌘ 点和链接一样，在新标签页打开 */
function openTrace(o: Order, e: MouseEvent) {
  const to = traceOf(o)
  if (e.ctrlKey || e.metaKey) window.open(router.resolve(to).href, '_blank', 'noopener')
  else router.push(to)
}

/** 搜的东西可能在别的状态里 */
function searchAll() {
  status.value = ''
  search()
}

/** 清掉筛选条件，回到全部 */
function reset() {
  status.value = ''
  keyword.value = ''
  page.value = 1
  load()
  void focusChip()
}

onMounted(load)
useQueryChange(() => {
  status.value = queryText(route.query.status)
  keyword.value = queryText(route.query.keyword)
  search()
})
</script>

<template>
  <form class="toolbar" @submit.prevent="submit">
    <FilterChips v-model="status" :options="options" label="订单状态" @change="search" />
    <span class="spacer" />
    <div class="find">
      <SearchBox ref="box" v-model="keyword" placeholder="订单、用户、商品、队伍" label="搜索订单" @clear="search" />
      <button type="submit" class="btn btn-secondary">查询</button>
    </div>
  </form>

  <Loading v-if="loading && !data" pic day />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <StateNote v-else-if="data && !data.list.length" :title="shownStatus || shownKeyword ? '没有符合条件的订单' : '还没有订单'" :detail="shownStatus || shownKeyword ? emptyDetail('orders', shownKeyword, (shownStatus && options.find((x) => x.value === shownStatus)?.label) || '') : '有人在商城下单后，会出现在这里。'">
    <button v-if="shownStatus && shownKeyword" type="button" class="btn btn-primary" @click="searchAll">在全部状态里搜</button>
    <button v-if="shownStatus || shownKeyword" type="button" class="btn btn-secondary" @click="reset">清除筛选</button>
  </StateNote>
  <template v-else-if="data">
    <div v-if="refunding" class="order-note">
      <p>
        {{ data.total > data.list.length ? `这一页 ${data.list.length} 笔` : `${data.list.length} 笔` }}还没退出去，共 <b class="num">{{ fmtMoney(owed) }}</b><template v-if="data.list.length > 1">，<span class="keep">付款早的排前面</span></template>
      </p>
      <button type="button" class="btn btn-secondary sheet" title="订单号、金额、付款时间和原因，可以直接贴到表格里" @click="copySheet">复制清单</button>
    </div>
    <!-- 手机：一单一行，整行点进链路 -->
    <div v-if="phone" class="feed" :aria-busy="loading">
      <section v-for="g in days" :key="g.day" :aria-label="g.day">
        <h2 class="feed-day">{{ g.day }}</h2>
        <ul>
          <li v-for="{ row: o, time } in g.items" :key="o.order_id">
            <RouterLink :to="traceOf(o)" class="feed-row with-thumb" :class="{ seen: seen === o.order_id }">
              <span v-if="seen === o.order_id" class="visually-hidden">刚看过</span>
              <GoodsThumb :id="o.product_id" />
              <strong class="feed-title clip2">{{ o.product_name }}</strong>
              <b class="feed-end num">{{ fmtMoney(o.pay_amount) }}</b>
              <span class="feed-sub">{{ refunding ? stateNote(o) : `${o.market_type === 1 ? '拼团' : '单独购买'}，${mask(o.user_id)}` }}</span>
              <span v-if="refunding" class="feed-state for" :class="{ late: owedLong(o) }">{{ owedFor(o) ? `付款已 ${owedFor(o)}` : '' }}</span>
              <Badge v-else class="feed-state" :tone="wait(o)?.tone ?? orderView(o).tone" :label="wait(o)?.label ?? orderView(o).label" />
              <!-- 在等什么、为什么关闭，单独一行写全 -->
              <span v-if="!refunding && whyNote(o)" class="feed-sub why" :class="{ alert: wait(o)?.alert }">{{ whyNote(o) }}</span>
              <span v-else-if="awaited(o)" class="feed-sub why hold" aria-hidden="true">{{ FILLER }}</span>
              <span class="feed-meta num"><time>{{ time }}</time>{{ o.order_id }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
    <!-- 平板：相关的两项叠成一格，一屏能看到更多单 -->
    <div v-else-if="tablet" class="table-wrap mid" :aria-busy="loading">
      <table v-fit>
        <thead>
          <tr>
            <th>商品和订单号</th>
            <th>方式和用户</th>
            <th class="num">实付</th>
            <th>{{ refunding ? '退款原因' : '状态' }}</th>
            <th>{{ refunding ? '付款多久了' : '下单和付款' }}</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="o in data.list" :key="o.order_id" class="go" :class="{ seen: seen === o.order_id }" @click="onRow($event, () => openTrace(o, $event))">
            <td class="with-pic">
              <GoodsThumb :id="o.product_id" />
              <b class="clip2" :title="o.product_name">{{ o.product_name }}</b>
              <small class="num"><CopyId :value="o.order_id" name="订单号" /></small>
            </td>
            <td>
              <template v-if="o.market_type === 1"
                >拼团 <RouterLink v-if="o.team_id" :to="{ path: '/teams', query: { keyword: o.team_id } }" title="查看这个队伍" class="num">{{ o.team_id }}</RouterLink></template
              >
              <template v-else>单独购买</template>
              <small class="num">{{ mask(o.user_id) }}</small>
            </td>
            <td class="num">
              <b>{{ fmtMoney(o.pay_amount) }}</b>
              <small v-if="Number(o.total_amount) !== Number(o.pay_amount)">原价 {{ fmtMoney(o.total_amount) }}</small>
            </td>
            <td v-if="refunding" class="reason">{{ stateNote(o) }}</td>
            <td v-else>
              <Badge :tone="wait(o)?.tone ?? orderView(o).tone" :label="wait(o)?.label ?? orderView(o).label" />
              <small v-if="stateNote(o)" class="note" :class="{ alert: wait(o)?.alert }">{{ stateNote(o) }}</small>
              <small v-else-if="awaited(o)" class="note hold" aria-hidden="true">{{ FILLER }}</small>
            </td>
            <td v-if="refunding">
              <b :class="{ late: owedLong(o) }">{{ owedFor(o) }}</b>
              <small>{{ fmtShortTime(o.pay_time) }}</small>
            </td>
            <td v-else>
              {{ fmtShortTime(o.order_time) }}
              <small>{{ o.pay_time ? `${fmtShortTime(o.pay_time)} 付款` : '未付款' }}</small>
            </td>
            <td>
              <RouterLink :to="traceOf(o)" class="btn btn-link">链路<span v-if="seen === o.order_id" class="visually-hidden">，刚看过</span></RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else class="table-wrap" :aria-busy="loading">
      <table v-cards>
        <thead>
          <tr>
            <th>订单号</th>
            <th>商品</th>
            <th>用户</th>
            <th>方式</th>
            <th class="num">实付</th>
            <th class="state">{{ refunding ? '退款原因' : '状态' }}</th>
            <th>下单时间</th>
            <th>{{ refunding ? '付款多久了' : '付款时间' }}</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="o in data.list" :key="o.order_id" class="go" :class="{ seen: seen === o.order_id }" @click="onRow($event, () => openTrace(o, $event))">
            <td class="num"><CopyId :value="o.order_id" name="订单号" /></td>
            <td class="goods"><GoodsThumb :id="o.product_id" /><span class="goods-name"><span class="clip2" :title="o.product_name">{{ o.product_name }}</span> <span class="muted sub">{{ o.product_id }}</span></span></td>
            <td class="num">{{ mask(o.user_id) }}</td>
            <td>
              <template v-if="o.market_type === 1">拼团
                <span class="muted num sub"
                  ><RouterLink v-if="o.team_id" :to="{ path: '/teams', query: { keyword: o.team_id } }" title="查看这个队伍">{{ o.team_id }}</RouterLink></span
                ></template>
              <template v-else>单独购买</template>
            </td>
            <td class="num">
              {{ fmtMoney(o.pay_amount) }}
              <span v-if="Number(o.total_amount) !== Number(o.pay_amount)" class="muted sub">原价 {{ fmtMoney(o.total_amount) }}</span>
              <!-- 手机卡片里状态移到了标题行，补充说明跟在金额后面 -->
              <span v-if="stateNote(o)" class="sub on-card" :class="wait(o)?.alert ? 'alert' : 'muted'">{{ stateNote(o) }}</span>
              <span v-else-if="awaited(o)" class="sub on-card hold" aria-hidden="true">{{ FILLER }}</span>
            </td>
            <td v-if="refunding" class="reason">{{ stateNote(o) }}</td>
            <td v-else>
              <Badge :tone="wait(o)?.tone ?? orderView(o).tone" :label="wait(o)?.label ?? orderView(o).label" />
              <span v-if="stateNote(o)" class="sub off-card note" :class="wait(o)?.alert ? 'alert' : 'muted'">{{ stateNote(o) }}</span>
              <span v-else-if="awaited(o)" class="sub off-card note hold" aria-hidden="true">{{ FILLER }}</span>
            </td>
            <td class="muted">{{ fmtShortTime(o.order_time) }}</td>
            <td v-if="refunding"><b :class="{ late: owedLong(o) }">{{ owedFor(o) }}</b><span class="muted sub">{{ fmtShortTime(o.pay_time) }}</span></td>
            <td v-else class="muted">{{ fmtShortTime(o.pay_time) }}</td>
            <td>
              <RouterLink :to="traceOf(o)" class="btn btn-link">链路<span v-if="seen === o.order_id" class="visually-hidden">，刚看过</span></RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pager :page="data.page" :page-size="data.pageSize" :total="data.total" :busy="loading" @change="(p) => ((page = p), load())" />
  </template>
</template>

<style scoped>
.order-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 14px;
  margin: 0 0 10px;
  color: var(--graphite);
  font-size: 0.8125rem;
}
.order-note p {
  /* 手机上和按钮并排，说明折两行正好一样高 */
  flex: 1 1 11em;
  margin: 0;
}
.sheet {
  min-height: 36px;
  padding: 0 14px;
  font-size: 0.8125rem;
}
@media (pointer: coarse) {
  .sheet {
    min-height: 44px;
  }
}
.reason {
  max-width: 15em;
  white-space: normal;
}
.keep {
  display: inline-block;
}
/* 放在 .late 前面：等久了的盖过它 */
.for {
  color: var(--graphite);
  font-size: 0.8125rem;
  font-weight: 700;
}
.late {
  color: var(--danger);
}
.order-note b {
  color: var(--danger);
}
/* 关闭原因可能是一整句话：折行，不把别的列挤出去 */
.note {
  max-width: 13em;
  white-space: normal;
}
/* 横屏手机上“还差 2 人付款”放得进一行，不折成两行把下面的订单推开 */
.mid .note {
  min-width: 7em;
}
/* 队伍查回来后，说明可能是“还差 1 人”，也可能是“已成团，订单还没更新”：列宽按长的留，不跟着变 */
@media (min-width: 45.0625em) {
  .note,
  .mid .note {
    display: block;
    min-width: 11em;
  }
}
/* 跟商品名对齐，用到右边沿 */
.why {
  grid-column: 2 / -1;
  margin-top: -2px;
}
.hold {
  visibility: hidden;
}
/* 触屏平板上筛选按钮大，加上待办数就放不下搜索框：一开始就分两行，不等数字到了再挤下去 */
@media (pointer: coarse) and (min-width: 45.0625em) and (max-width: 78.75em) {
  .find {
    flex: 1 1 100%;
  }
}
/* 卡住了，要人去看 */
.alert,
.mid small.alert {
  color: var(--danger);
  font-weight: 600;
}
</style>
