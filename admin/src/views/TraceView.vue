<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, fmtMoney, fmtTime, type Page } from '@/api'
import Badge from '@/components/Badge.vue'
import GoodsThumb from '@/components/GoodsThumb.vue'
import OrderPicks from '@/components/OrderPicks.vue'
import CopyId from '@/components/CopyId.vue'
import { useLoader } from '@/loader'
import { cacheGeneration, recall, remember } from '@/pageCache'
import { ensureTitleFont } from '@/titleFont'
import Loading from '@/components/Loading.vue'
import SearchBox from '@/components/SearchBox.vue'
import StateNote from '@/components/StateNote.vue'
import TraceBones from '@/components/TraceBones.vue'
import TraceSteps from '@/components/TraceSteps.vue'
import { markViewed, readRun, traceRun } from '@/traceRun'
import { copyText } from '@/copy'
import { resendMode } from '@/notifyStatus'
import { resendOne } from '@/resend'
import { toast } from '@/toast'
import { refreshNavTodo } from '@/todoCounts'
import { usePhone } from '@/media'
import { adviceFor, pickOrderId, type Advice } from '@/trace/advice'
import { canGuess, missNote, nearOrders, type Miss } from '@/trace/miss'
import { gapText } from '@/trace/gap'
import {
  buildTimeline,
  focusStep,
  type Timeline,
  type Tone,
  type TraceMember,
  type TraceNotify,
  type TraceOrder,
  type TraceTeam,
} from '@/trace/timeline'

const route = useRoute()
const router = useRouter()

/** 从订单列表来的：带着这一批，能直接看下一笔 */
watch(
  () => route.query.orderId,
  (id) => {
    traceRun.value = readRun(window.history.state, String(id ?? ''))
    markViewed(traceRun.value ? String(id) : '')
  },
  { immediate: true },
)
onBeforeUnmount(() => (traceRun.value = null))

const input = ref(typeof route.query.orderId === 'string' ? route.query.orderId : '')
/** 网络或服务问题可以重试；订单号不对重试也没用 */
const canRetry = ref(false)
/** null 表示还没取到 */
const recent = ref<TraceOrder[] | null>(null)
const order = ref<TraceOrder | null>(null)
/** 订单最先查到，队伍和通知还在查时先显示它 */
const early = ref<TraceOrder | null>(null)
const head = computed(() => order.value ?? early.value)
const team = ref<TraceTeam | null>(null)
const timeline = ref<Timeline | null>(null)

const advice = ref<Advice | null>(null)

const NOTIFY_PAGES = 3

async function notifiesFor(teamId: string | null, orderId: string): Promise<TraceNotify[]> {
  // 通知任务接口只能按状态筛选，这里取最近几页后按队伍和交易单号过滤
  const found: TraceNotify[] = []
  for (let p = 1; p <= NOTIFY_PAGES; p++) {
    const page = await api<Page<TraceNotify>>(`/notify-tasks?page=${p}&pageSize=100`)
    found.push(...page.list.filter((t) => t.team_id === teamId || (t.parameter_json ?? '').includes(orderId)))
    if (p * page.pageSize >= page.total) break
  }
  return found
}

/** 用队伍号查到了好几笔，列出来挑 */
const matches = ref<{ teamId: string; orders: TraceOrder[] } | null>(null)
/** 同一位买家的别的订单：报错单号、一次买几件时用得上。查不到就不显示 */
const others = ref<TraceOrder[]>([])
const OTHERS = 5
async function loadOthers(o: TraceOrder) {
  if (!o.user_id) return
  try {
    const { list } = await api<Page<TraceOrder>>(`/orders?${new URLSearchParams({ keyword: o.user_id, pageSize: String(OTHERS + 1) })}`)
    if (order.value?.order_id === o.order_id) others.value = list.filter((x) => x.user_id === o.user_id && x.order_id !== o.order_id).slice(0, OTHERS)
  } catch {
    /* 不影响看这一笔 */
  }
}
const othersBox = ref<HTMLElement | null>(null)
function goOthers() {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  othersBox.value?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
  othersBox.value?.querySelector('a')?.focus({ preventScroll: true })
}

/** 订单号没查到：再试一次也没用 */
class NotFound extends Error {
  constructor(
    readonly miss: Miss,
    readonly near: TraceOrder[],
  ) {
    super(miss.detail)
  }
}
const miss = ref<Miss | null>(null)
/** 号码只差一位，或后几位对得上的最近订单 */
const near = ref<TraceOrder[]>([])
const NEAR_POOL = 100
async function notFound(id: string) {
  const pool = canGuess(id) ? await api<Page<TraceOrder>>(`/orders?page=1&pageSize=${NEAR_POOL}`).catch(() => null) : null
  return new NotFound(missNote(id), nearOrders(id, pool?.list ?? []))
}
/** 正在看的订单；输入框里可能已经改成别的、还没点查询 */
let current = ''
const byTeamId = computed(() => /^\d{8}$/.test(String(route.query.orderId ?? '')))

const { loading, error, load, refresh, reset } = useLoader(
  async () => {
    const orderId = current
    const byTeam = /^\d{8}$/.test(orderId)
    if (!byTeam && !/^\d{12}$/.test(orderId)) throw await notFound(orderId)
    const { list } = await api<Page<TraceOrder>>(`/orders?keyword=${orderId}&pageSize=20`)
    // 只有队伍号时：队里就一笔直接看它，有几笔就列出来挑
    const several = byTeam ? list.filter((x) => x.team_id === orderId) : []
    if (several.length > 1) return { teamId: orderId, several }
    const o = byTeam ? several[0] : list.find((x) => x.order_id === orderId)
    if (!o) throw await notFound(orderId)
    if (orderId === current) early.value = o
    let t: TraceTeam | null = null
    let members: TraceMember[] = []
    if (o.team_id) {
      const [teams, mem] = await Promise.all([
        api<Page<TraceTeam>>(`/teams?keyword=${o.team_id}&pageSize=5`),
        api<TraceMember[]>(`/teams/${o.team_id}/members`),
      ])
      t = teams.list.find((x) => x.team_id === o.team_id) ?? null
      members = mem
    }
    const tasks = Number(o.market_type) === 1 ? await notifiesFor(o.team_id, o.order_id) : []
    return { o, t, line: buildTimeline(o, t, members, tasks), tip: adviceFor(o, t, tasks) }
  },
  (d) => {
    if ('several' in d) {
      matches.value = { teamId: d.teamId!, orders: d.several! }
      return
    }
    loadOthers(d.o)
    ensureTitleFont(d.o.product_name)
    order.value = d.o
    team.value = d.t
    timeline.value = d.line
    advice.value = d.tip
    copied.value = false
  },
  {
    cacheKey: () => `trace:${current}`,
    onError(e) {
      canRetry.value = !(e instanceof NotFound)
      if (!(e instanceof NotFound)) return
      miss.value = e.miss
      near.value = e.near
      if (!e.near.length && !recent.value) loadRecent()
    },
  },
)

function clear() {
  reset()
  canRetry.value = false
  miss.value = null
  near.value = []
  order.value = null
  early.value = null
  team.value = null
  timeline.value = null
  advice.value = null
  matches.value = null
  others.value = []
}

async function lookup(orderId: string) {
  clear()
  current = orderId
  await load()
}

const box = ref<InstanceType<typeof SearchBox> | null>(null)
function submit() {
  box.value?.done()
  const id = (input.value = pickOrderId(input.value))
  // 订单号没变时地址不会变，直接重新查
  if (id && id === route.query.orderId) return lookup(id)
  router.replace({ query: id ? { orderId: id } : {} })
}

watch(
  () => route.query.orderId,
  (id) => {
    if (typeof id === 'string' && id) {
      input.value = id
      lookup(id)
    } else {
      // 从导航再点一次“链路追踪”，回到起始页
      input.value = ''
      clear()
      loadRecent()
    }
  },
)

/** 起始页列出最近几笔订单，点一下就能查；取不到就不显示，不影响手动查询 */
async function loadRecent() {
  recent.value ??= recall<TraceOrder[]>('trace-recent')?.data ?? null
  const born = cacheGeneration()
  try {
    recent.value = (await api<Page<TraceOrder>>('/orders?page=1&pageSize=5')).list.slice(0, 5)
    remember('trace-recent', recent.value, born)
  } catch {
    recent.value ??= []
  }
}

onMounted(() => {
  if (input.value) lookup(input.value)
  else {
    reset()
    loadRecent()
  }
})

/** 就在这里重发，不用去通知任务里找这一条 */
const resending = ref(false)
const resendLabel = (t: TraceNotify) => {
  const queue = resendMode(t) === 'queue'
  if (resending.value) return queue ? '正在排队' : '正在发送'
  return queue ? '0 点重发通知' : '重新发送通知'
}
async function resend(t: TraceNotify) {
  if (resending.value) return
  resending.value = true
  const id = current
  try {
    await resendOne(t.id)
  } catch (e) {
    toast(e instanceof Error ? e.message : '重发失败', 'error', undefined, `notify${t.id}`)
  }
  // 发没发成都重新查一次，订单和步骤跟着变；这期间换了别的订单就不用了
  if (id === current && order.value) await refresh()
  resending.value = false
  void refreshNavTodo(0)
}

/** 步骤多时要滑两屏才看到出错的那步，摘要里给一个直达 */
const focus = computed(() => {
  const t = timeline.value
  if (!t) return -1
  // 正在退款的，进行到的就是退款这一步
  const i = order.value?.status === 'WAIT_REFUND' ? t.steps.findIndex((s) => s.key === 'refund') : focusStep(t.steps)
  // 已经了结的、用户没付款自动关闭的，摘要一句话就说完了
  if (i < 0 || t.steps[i].key === 'pay' || (t.summaryTone === 'ok' && t.steps[i].tone !== 'fail')) return -1
  return i
})
function goFocus() {
  const el = document.getElementById(`step-${focus.value}`)
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
  el?.focus({ preventScroll: true })
}

/** 粘贴买家发来的一整句话时，只留订单号 */
function onPaste(e: ClipboardEvent) {
  const id = pickOrderId(e.clipboardData?.getData('text') ?? '')
  if (!/^\d{12}$/.test(id)) return
  e.preventDefault()
  input.value = id
}

const copied = ref(false)
let copyTimer = 0
async function copyReply(e: MouseEvent) {
  if (!advice.value) return
  if (!(await copyText(advice.value.reply, e.currentTarget as HTMLElement))) return toast('没能复制，请手动选中这段话', 'error')
  copied.value = true
  clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => (copied.value = false), 1600)
}
onBeforeUnmount(() => clearTimeout(copyTimer))

/** 手机上默认收起系统细节，步骤能少滑一屏；电脑上地方够，一直显示 */
const phone = usePhone()
const showTech = ref(false)

/** 距离上一个有时间的步骤过了多久 */
function gapOf(i: number) {
  const steps = timeline.value?.steps ?? []
  const prev = steps.slice(0, i).reverse().find((s) => s.at)
  return gapText(prev?.at ?? null, steps[i].at)
}

/** “截止 01-01 00:00” 这样的时间不从中间断行 */
function keepDates(text: string) {
  return text.replace(/截止 /g, '截\u2060止\u00a0').replace(/(\d{2})-(\d{2}) (\d{2}:\d{2})/g, '$1\u2060-\u2060$2\u00a0$3')
}

const toneBadge: Record<Tone, 'ok' | 'violet' | 'warn' | 'danger' | 'muted'> = { ok: 'ok', wait: 'violet', warn: 'warn', fail: 'danger', off: 'muted' }
const toneLabel: Record<Tone, string> = { ok: '完成', wait: '进行中', warn: '注意', fail: '失败', off: '已关闭' }
</script>

<template>
  <div class="readable" :class="{ running: traceRun }">
    <form class="toolbar" @submit.prevent="submit">
      <SearchBox ref="box" v-model="input" placeholder="订单号或队伍号" label="订单号或队伍号" digits @paste="onPaste" />
      <button type="submit" class="btn btn-primary" :disabled="loading" :aria-busy="loading">{{ loading ? '正在查询' : '查询链路' }}</button>
      <span class="spacer" />
      <span v-if="!loading && !order && !matches && !error" class="muted">把商城库、拼团库和通知任务里的记录串成一条时间线</span>
      <TraceSteps v-if="traceRun && !phone" :run="traceRun" :id="String(route.query.orderId)" />
    </form>
    <TraceSteps v-if="traceRun && phone" :run="traceRun" :id="String(route.query.orderId)" />

    <StateNote v-if="error && miss" title="没有查到" :detail="near.length ? `${miss.detail}下面这${near.length > 1 ? '几' : ''}笔号码对得上，看看是不是。` : miss.detail">
      <RouterLink v-if="miss.team && !near.length" :to="{ path: '/teams', query: { keyword: miss.team } }" class="btn btn-secondary">去拼团队伍里找</RouterLink>
      <RouterLink v-else-if="!near.length" :to="{ path: '/orders', query: miss.keyword ? { keyword: miss.keyword } : {} }" class="btn btn-secondary">去商城订单里{{ miss.keyword ? '搜' : '找' }}</RouterLink>
    </StateNote>
    <StateNote v-else-if="error" kind="error" title="没有查出来" :detail="error">
      <button v-if="canRetry" type="button" class="btn btn-primary" @click="submit">重新查询</button>
    </StateNote>
    <Loading v-else-if="loading && byTeamId && !head" />
    <Loading v-else-if="!loading && !order && !matches && !recent" bare pic :rows="5" />
    <StateNote
      v-else-if="!loading && !order && !matches && !recent?.length"
      title="查一笔订单的全过程"
      detail="输入订单号，或在“商城订单”列表里点某一行的“链路”。"
    />
    <div v-else-if="loading || (order && timeline)" class="result">
      <section class="summary" aria-label="订单摘要">
        <TraceBones v-if="!head" part="about" />
        <GoodsThumb v-if="head?.product_id" :id="head.product_id" />
        <div v-if="head" class="about">
          <p class="muted">订单 <CopyId :value="head.order_id" name="订单号" /></p>
          <h2>{{ head.product_name }}</h2>
          <p class="facts">
            <span>{{ Number(head.market_type) === 1 ? '拼团' : '单独购买' }}</span>
            <span>实付 {{ fmtMoney(head.pay_amount) }}</span>
            <span v-if="team">
              队伍
              <RouterLink :to="{ path: '/teams', query: { keyword: team.team_id } }" class="num team-link" title="查看这个队伍">{{ team.team_id }}</RouterLink>：{{ team.complete_count }}/{{ team.target_count }} 人付款，<span class="until">截止 {{ fmtTime(team.valid_end_time) }}</span>
            </span>
            <!-- 队伍信息后到，先按同样长短占住 -->
            <span v-else-if="!timeline && head.team_id">
              队伍 <span class="num">{{ head.team_id }}</span><span class="later" aria-hidden="true">：0/0 人付款，<span class="until">截止 2026-01-01 00:00</span></span>
            </span>
            <button v-if="others.length" type="button" class="also" @click="goOthers">买家另有 {{ others.length === OTHERS ? '几' : others.length }} 笔</button>
          </p>
        </div>
        <TraceBones v-if="!timeline" part="advice" />
        <p v-else class="now" :class="timeline.summaryTone">{{ keepDates(timeline.summary) }}</p>
        <div v-if="advice" class="advice">
          <p class="act" :class="{ todo: advice.todo }">{{ advice.act }}</p>
          <div v-if="focus >= 0 || advice.resend" class="moves">
            <button v-if="advice.resend" type="button" class="btn" :class="advice.todo ? 'btn-primary' : 'btn-soft'" :disabled="resending" :aria-busy="resending" @click="resend(advice.resend)">{{ resendLabel(advice.resend) }}</button>
            <button v-if="focus >= 0" type="button" class="btn" :class="advice.resend ? 'btn-soft' : 'btn-link see'" @click="goFocus">看第 {{ focus + 1 }} 步</button>
          </div>
          <div class="reply">
            <b>可以这样回复买家</b>
            <p>{{ advice.reply }}</p>
            <button type="button" class="btn btn-secondary" @click="copyReply">{{ copied ? '已复制' : '复制回复' }}</button>
            <span class="visually-hidden" role="status">{{ copied ? '已复制回复' : '' }}</span>
          </div>
        </div>
      </section>

      <!-- 编号表示事件的先后顺序 -->
      <TraceBones v-if="!timeline" part="steps" />
      <ol v-else class="timeline">
        <li v-for="(s, i) in timeline.steps" :id="`step-${i}`" :key="s.key" :class="s.tone" tabindex="-1">
          <div class="head">
            <h3>{{ s.title }}</h3>
            <Badge :tone="toneBadge[s.tone]" :label="toneLabel[s.tone]" />
            <span class="source">{{ s.source }}</span>
          </div>
          <p v-if="s.key === 'pay' && head?.trade_no" class="detail">支付宝交易号 <CopyId class="long" :value="head?.trade_no" name="交易号" /></p>
          <p v-else class="detail">{{ keepDates(s.detail) }}</p>
          <p v-if="s.tech && (!phone || showTech)" class="tech">{{ s.tech }}</p>
          <p v-if="s.at" class="at num">
            {{ fmtTime(s.at) }}
            <span v-if="gapOf(i)" class="gap">{{ gapOf(i) }}</span>
          </p>
          <p v-if="s.waited" class="waited">已经等了 {{ s.waited }}</p>
          <button v-if="s.resend" type="button" class="btn btn-soft resend" :disabled="resending" :aria-busy="resending" @click="resend(s.resend)">{{ resendLabel(s.resend) }}</button>
        </li>
      </ol>
      <button v-if="phone && timeline?.steps.some((s) => s.tech)" type="button" class="btn btn-link more" :aria-expanded="showTech" @click="showTech = !showTech">{{ showTech ? '收起系统细节' : '显示系统细节' }}</button>
      <div v-if="others.length" ref="othersBox" class="others">
        <OrderPicks title="这位买家的其他订单" :orders="others" />
      </div>
    </div>

    <!-- 起始页直接列出来；没查到时也给出能点的下一步 -->
    <OrderPicks v-if="matches && !loading" :title="`队伍 ${matches.teamId} 里的订单`" :orders="matches.orders" />
    <OrderPicks v-else-if="near.length && !loading" class="after" title="号码相近的订单" :orders="near" />
    <OrderPicks v-else-if="!order && !loading && !canRetry && recent?.length" :class="{ after: error }" title="最近的订单" :orders="recent" />
  </div>
</template>

<style scoped>
/* 手机底部多了一条“下一笔”，给它让出地方；在搜索框里打字时收起来 */
@media (max-width: 45em) and (min-height: 501px) {
  .running {
    padding-bottom: 60px;
  }
  .running .toolbar:has(input:focus) + .run {
    visibility: hidden;
  }
}
.toolbar .search {
  width: min(100%, 280px);
}
@media (max-width: 45em) {
  .toolbar .search {
    flex: 1 1 150px;
    width: auto;
  }
}

.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  padding: 18px 20px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}

.summary .goods-thumb {
  width: 56px;
  height: 72px;
  border-radius: 8px;
}

.summary .about {
  flex: 1 1 200px;
}

.summary h2 {
  word-break: keep-all;
  overflow-wrap: anywhere;
  margin: 2px 0 6px;
  font-size: 1.75rem;
}

.others {
  margin-top: 14px;
}
.picks.after {
  margin-top: 14px;
}
.also {
  position: relative;
  padding: 0;
  border: 0;
  background: none;
  color: var(--violet);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.also::after {
  content: '';
  position: absolute;
  inset: -10px -6px;
}

.team-link {
  position: relative;
  color: var(--violet);
}

/* 点击范围外扩，视觉大小不变 */
.team-link::after {
  content: '';
  position: absolute;
  inset: -8px -6px;
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: 0.875rem;
  color: var(--graphite);
}

.later {
  visibility: hidden;
}

.until {
  display: inline-block;
}

.now {
  padding: 8px 14px;
  border-radius: 10px;
  font-weight: 700;
}

.now.ok {
  background: var(--ok-bg);
  color: var(--ok);
}
.now.wait {
  background: var(--violet-mist);
  color: var(--violet);
}
.now.warn {
  background: var(--warn-bg);
  color: var(--warn);
}
.now.fail {
  background: var(--danger-bg);
  color: var(--danger);
}
.now.off {
  background: var(--plinth);
  color: var(--graphite);
}

.advice {
  display: grid;
  flex: 1 0 100%;
  gap: 12px;
}
.act {
  font-size: 0.9375rem;
}
.act.todo {
  font-weight: 700;
}
.moves {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.reply {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 16px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.reply b {
  margin: 0;
  color: var(--graphite);
  font-size: 0.8125rem;
  font-weight: 700;
}
.reply p {
  grid-column: 1;
  max-width: 44em;
  font-size: 0.9375rem;
  line-height: 1.6;
}
.reply .btn {
  grid-row: 1 / 3;
  grid-column: 2;
}
.see {
  min-height: 44px;
  margin-block: -10px;
  padding-inline: 0;
}
.tech {
  max-width: 60em;
  margin-top: 2px;
  color: var(--graphite);
  font-size: 0.8125rem;
}
.more {
  min-height: 44px;
  display: block;
  margin: 4px auto 0;
}
.resend {
  justify-self: start;
  margin-top: 8px;
}
/* 28 位交易号在窄屏上可以折行，不撑宽页面 */
.long {
  display: inline;
  white-space: normal;
  overflow-wrap: anywhere;
}
.long :deep(.copy) {
  display: inline-grid;
  vertical-align: middle;
}
.timeline li:focus {
  outline: none;
}
.timeline li:focus::before {
  box-shadow: 0 0 0 4px var(--sticker);
}

.timeline {
  /* 时间那一列跟着字号变宽，字调大了不会压到序号上 */
  --when: max(108px, 6.75rem);
  position: relative;
  display: grid;
  gap: 4px;
  margin: 14px 0 0;
  padding: 16px 20px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
  list-style: none;
  counter-reset: step;
}

.timeline li {
  position: relative;
  display: grid;
  /* 时间在左、节点居中、内容在右，不用横跨整屏去对 */
  padding: 10px 0 14px calc(var(--when) + 56px);
  counter-increment: step;
}

.timeline li::before {
  content: counter(step);
  position: absolute;
  left: calc(var(--when) + 12px);
  top: 8px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--ok-fill);
  color: #fff;
  font-weight: 700;
  font-size: min(0.8125rem, 18px);
  line-height: 1;
}

.timeline li:not(:last-child)::after {
  content: '';
  position: absolute;
  left: calc(var(--when) + 25px);
  top: 38px;
  bottom: -6px;
  width: 2px;
  background: var(--line);
}

.timeline li.wait::before {
  background: var(--panel);
  color: var(--violet);
  border: 2px dashed var(--violet);
}
.timeline li.warn::before {
  background: var(--warn-fill);
}
.timeline li.fail::before {
  background: var(--danger-fill);
}
.timeline li.off::before {
  background: var(--plinth);
  color: var(--graphite);
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.head h3 {
  margin: 0;
  font-size: 1rem;
}

.source {
  font-size: 0.75rem;
  color: var(--graphite);
}

.detail {
  max-width: 60em;
  margin-top: 4px;
  color: var(--ink);
  font-size: 0.875rem;
}

.at {
  position: absolute;
  top: 12px;
  left: 0;
  width: var(--when);
  color: var(--graphite);
  font-size: 0.8125rem;
  text-align: right;
  white-space: nowrap;
}

.waited {
  margin-top: 4px;
  color: var(--violet);
  font-size: 0.8125rem;
  font-weight: 600;
}
.warn .waited {
  color: var(--warn);
}

.gap {
  display: block;
  color: var(--ink);
}

/* 窗口矮时摘要放不下，跟着页面一起滚 */
@media (min-width: 78.8125em) and (max-height: 719px) {
  .summary.summary {
    position: static;
  }
}
/* 宽屏：订单摘要放左边跟着走，时间线在右边 */
@media (min-width: 78.8125em) {
  .readable {
    max-width: 1240px;
  }
  .result {
    display: grid;
    grid-template-columns: 340px minmax(0, 1fr);
    grid-template-rows: auto 1fr;
    gap: 14px;
    align-items: start;
  }
  .result .others {
    grid-column: 2;
    margin-top: 0;
  }
  .summary {
    grid-row: 1 / span 2;
    position: sticky;
    top: 20px;
    align-items: start;
  }
  .summary .about {
    flex-basis: 180px;
  }
  .summary h2 {
    font-size: 1.375rem;
  }
  .now {
    flex: 1 0 100%;
  }
  /* 窄栏里按钮和小标题同一行，话占满整行 */
  .reply p {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .reply .btn {
    grid-row: 1;
  }
  .timeline {
    margin-top: 0;
  }
}

@media (max-width: 600px) {
  /* 窄栏里按钮和小标题同一行，话占满整行 */
  .reply p {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .reply .btn {
    grid-row: 1;
  }
  .moves .btn:not(.see) {
    flex: 1;
  }
  .summary {
    align-items: start;
    padding: 16px;
  }
  .summary .about {
    flex-basis: 0;
    min-width: 0;
  }
  .summary h2 {
    font-size: 1.375rem;
  }
  .now {
    flex: 1 0 100%;
  }
  .timeline li {
    padding-left: 44px;
  }
  .timeline li::before {
    left: 0;
  }
  .timeline li:not(:last-child)::after {
    left: 13px;
  }
  .at {
    position: static;
    width: auto;
    text-align: left;
  }
  /* 放不下时整段折到下一行，不把页面撑宽 */
  .at {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
  }
}

/* 小手机又把字号调到两倍：小图让开，订单号放得下 */
@media (max-width: 11em) {
  .summary .goods-thumb {
    display: none;
  }
}
</style>
