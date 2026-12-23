<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, fmtMoney, fmtShortTime, fmtTime, type Page } from '@/api'
import Badge from '@/components/Badge.vue'
import GoodsThumb from '@/components/GoodsThumb.vue'
import CopyId from '@/components/CopyId.vue'
import { useLoader } from '@/loader'
import { cacheGeneration, recall, remember } from '@/pageCache'
import { ensureTitleFont } from '@/titleFont'
import Loading from '@/components/Loading.vue'
import SearchBox from '@/components/SearchBox.vue'
import StateNote from '@/components/StateNote.vue'
import { orderView } from '@/orderStatus'
import { copyText } from '@/copy'
import { toast } from '@/toast'
import { usePhone } from '@/media'
import { adviceFor, pickOrderId, type Advice } from '@/trace/advice'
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

const input = ref(typeof route.query.orderId === 'string' ? route.query.orderId : '')
/** 网络或服务问题可以重试；订单号不对重试也没用 */
const canRetry = ref(false)
/** null 表示还没取到 */
const recent = ref<TraceOrder[] | null>(null)
const order = ref<TraceOrder | null>(null)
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

/** 订单号没查到：再试一次也没用 */
class NotFound extends Error {}
/** 正在看的订单；输入框里可能已经改成别的、还没点查询 */
let current = ''

const { loading, error, load, reset } = useLoader(
  async () => {
    const orderId = current
    if (!/^\d{12}$/.test(orderId)) throw new NotFound('订单号是 12 位数字。')
    const orders = await api<Page<TraceOrder>>(`/orders?keyword=${orderId}&pageSize=5`)
    const o = orders.list.find((x) => x.order_id === orderId)
    if (!o) throw new NotFound(`没有找到订单 ${orderId}。`)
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
    const tasks = Number(o.market_type) === 1 ? await notifiesFor(o.team_id, orderId) : []
    return { o, t, line: buildTimeline(o, t, members, tasks), tip: adviceFor(o, t, tasks) }
  },
  (d) => {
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
      if (!canRetry.value && !recent.value) loadRecent()
    },
  },
)

function clear() {
  reset()
  canRetry.value = false
  order.value = null
  team.value = null
  timeline.value = null
  advice.value = null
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

const toneBadge: Record<Tone, 'ok' | 'violet' | 'warn' | 'danger'> = { ok: 'ok', wait: 'violet', warn: 'warn', fail: 'danger' }
const toneLabel: Record<Tone, string> = { ok: '完成', wait: '进行中', warn: '注意', fail: '失败' }
</script>

<template>
  <div class="readable">
    <form class="toolbar" @submit.prevent="submit">
      <SearchBox ref="box" v-model="input" placeholder="输入 12 位商城订单号" label="订单号" digits @paste="onPaste" />
      <button type="submit" class="btn btn-primary" :disabled="loading" :aria-busy="loading">{{ loading ? '正在查询' : '查询链路' }}</button>
      <span class="spacer" />
      <span v-if="!order" class="muted">把商城库、拼团库和通知任务里的记录串成一条时间线</span>
    </form>

    <StateNote v-if="error" kind="error" title="没有查出来" :detail="error">
      <button v-if="canRetry" type="button" class="btn btn-primary" @click="submit">重新查询</button>
    </StateNote>
    <Loading v-else-if="loading" />
    <Loading v-else-if="!order && !recent" bare pic :rows="5" />
    <StateNote
      v-else-if="!order && !recent?.length"
      title="查一笔订单的全过程"
      detail="输入订单号，或在“商城订单”列表里点某一行的“链路”。"
    />
    <div v-else-if="order && timeline" class="result">
      <section class="summary" aria-label="订单摘要">
        <GoodsThumb v-if="order.product_id" :id="order.product_id" />
        <div class="about">
          <p class="muted">订单 <CopyId :value="order.order_id" name="订单号" /></p>
          <h2>{{ order.product_name }}</h2>
          <p class="facts">
            <span>{{ Number(order.market_type) === 1 ? '拼团' : '单独购买' }}</span>
            <span>实付 {{ fmtMoney(order.pay_amount) }}</span>
            <span v-if="team">
              队伍
              <RouterLink :to="{ path: '/teams', query: { keyword: team.team_id } }" class="num team-link" title="查看这个队伍">{{ team.team_id }}</RouterLink>：{{ team.complete_count }}/{{ team.target_count }} 人付款，<span class="until">截止 {{ fmtTime(team.valid_end_time) }}</span>
            </span>
          </p>
        </div>
        <p class="now" :class="timeline.summaryTone">{{ keepDates(timeline.summary) }}</p>
        <div v-if="advice" class="advice">
          <p class="act" :class="{ todo: advice.todo }">{{ advice.act }}</p>
          <div v-if="focus >= 0 || advice.notifyStatus" class="moves">
            <RouterLink v-if="advice.notifyStatus" :to="{ path: '/notify', query: { status: String(advice.notifyStatus) } }" class="btn" :class="advice.todo ? 'btn-primary' : 'btn-soft'">去通知任务重发</RouterLink>
            <button v-if="focus >= 0" type="button" class="btn" :class="advice.notifyStatus ? 'btn-soft' : 'btn-link see'" @click="goFocus">看第 {{ focus + 1 }} 步</button>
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
      <ol class="timeline">
        <li v-for="(s, i) in timeline.steps" :id="`step-${i}`" :key="s.key" :class="s.tone" tabindex="-1">
          <div class="head">
            <h3>{{ s.title }}</h3>
            <Badge :tone="toneBadge[s.tone]" :label="toneLabel[s.tone]" />
            <span class="source">{{ s.source }}</span>
          </div>
          <p v-if="s.key === 'pay' && order.trade_no" class="detail">支付宝交易号 <CopyId class="long" :value="order.trade_no" name="交易号" /></p>
          <p v-else class="detail">{{ keepDates(s.detail) }}</p>
          <p v-if="s.tech && (!phone || showTech)" class="tech">{{ s.tech }}</p>
          <p v-if="s.at" class="at num">
            {{ fmtTime(s.at) }}
            <span v-if="gapOf(i)" class="gap">{{ gapOf(i) }}</span>
          </p>
          <p v-if="s.waited" class="waited">已经等了 {{ s.waited }}</p>
          <RouterLink v-if="s.notifyStatus" :to="{ path: '/notify', query: { status: String(s.notifyStatus) } }" class="btn btn-soft resend">去通知任务重新发送</RouterLink>
        </li>
      </ol>
      <button v-if="phone && timeline.steps.some((s) => s.tech)" type="button" class="btn btn-link more" :aria-expanded="showTech" @click="showTech = !showTech">{{ showTech ? '收起系统细节' : '显示系统细节' }}</button>
    </div>

    <!-- 起始页直接列出来；没查到时也给出能点的下一步 -->
    <section v-if="!order && !loading && !canRetry && recent?.length" class="recent" :class="{ after: error }" aria-labelledby="recent-title">
      <h2 id="recent-title">最近的订单</h2>
      <ul>
        <li v-for="o in recent" :key="o.order_id">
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
  </div>
</template>

<style scoped>
.toolbar .search {
  width: min(100%, 280px);
}
@media (max-width: 720px) {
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

.recent.after {
  margin-top: 14px;
}
.recent {
  padding: 16px 20px 8px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.recent h2 {
  font-size: 1.25rem;
}
.recent ul {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}
.recent li + li {
  border-top: 1px solid var(--line);
}
.recent a {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-inline: -10px;
  padding: 10px;
  border-radius: 8px;
  color: var(--ink);
  text-decoration: none;
}
.recent .what {
  display: grid;
  flex: 1;
  min-width: 0;
}
.recent .what .muted {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  font-size: 0.8125rem;
}
@media (hover: hover) {
  .recent a:hover {
    background: var(--row-hover);
  }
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

.until {
  white-space: nowrap;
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
  padding: 10px 0 14px 164px;
  counter-increment: step;
}

.timeline li::before {
  content: counter(step);
  position: absolute;
  left: 120px;
  top: 8px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--ok);
  color: #fff;
  font-weight: 700;
  font-size: 0.8125rem;
}

.timeline li:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 133px;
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
  background: var(--warn);
}
.timeline li.fail::before {
  background: var(--danger);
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
  width: 108px;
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
@media (min-width: 1261px) and (max-height: 719px) {
  .summary.summary {
    position: static;
  }
}
/* 宽屏：订单摘要放左边跟着走，时间线在右边 */
@media (min-width: 1261px) {
  .readable {
    max-width: 1240px;
  }
  .result {
    display: grid;
    grid-template-columns: 340px minmax(0, 1fr);
    gap: 14px;
    align-items: start;
  }
  .summary {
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
  .reply {
    grid-template-columns: minmax(0, 1fr);
  }
  .reply .btn {
    grid-row: auto;
    grid-column: 1;
    margin-top: 8px;
  }
  .timeline {
    margin-top: 0;
  }
}

@media (max-width: 600px) {
  .reply {
    grid-template-columns: minmax(0, 1fr);
  }
  .reply .btn {
    grid-row: auto;
    grid-column: 1;
    margin-top: 8px;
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
  .gap {
    display: inline;
    margin-left: 8px;
  }
}
</style>
