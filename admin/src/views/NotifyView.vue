<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, fmtShortTime, type Page } from '@/api'
import { useLoader } from '@/loader'
import { queryText, rememberList, useQueryChange } from '@/listQuery'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import Pager from '@/components/Pager.vue'
import NotifyOrders from '@/components/NotifyOrders.vue'
import NotifyParams from '@/components/NotifyParams.vue'
import FilterChips from '@/components/FilterChips.vue'
import { groupByDay } from '@/days'
import { focusChip, rememberFocus } from '@/focusBack'
import { shielded } from '@/router/doubleTap'
import { notifyNote, notifyStatus, resendMode, sentText, undelivered } from '@/notifyStatus'
import { usePhone, useTablet } from '@/media'
import { resendOne, sendNotify, settle } from '@/resend'
import { resendAll, tallyText } from '@/resendAll'
import { followOpen } from '@/revealRow'
import { toast } from '@/toast'
import { useTodoCounts } from '@/todoCounts'

interface Task {
  id: number
  activity_id: number
  team_id: string
  notify_category: string | null
  notify_type: string
  notify_mq: string | null
  notify_url: string | null
  notify_count: number
  notify_status: number
  parameter_json: string
  create_time: string
  update_time: string
}

const categories: Record<string, string> = {
  trade_settlement: '成团结算',
  trade_unpaid2refund: '未付款退单',
  trade_paid2refund: '已付款退单',
  trade_paid_team2refund: '已成团退单',
}

const route = useRoute()
const status = ref(queryText(route.query.status))
const page = ref(1)
const memo = rememberList({ status, page })
const data = ref<Page<Task> | null>(null)
const phone = usePhone()
const tablet = useTablet()
const days = computed(() => groupByDay(data.value?.list ?? [], (t) => t.create_time))
/** 要人处理的排在前面，手机上不用滑就看得到 */
const { counts: todo, refresh: countTodo } = useTodoCounts('/notify-tasks', ['3', '2'])
const options = computed(() => [
  { value: '', label: '全部' },
  { value: '3', label: '失败', count: todo.value['3'], tone: 'danger' as const },
  { value: '2', label: '待重试', count: todo.value['2'], tone: 'warn' as const },
  { value: '0', label: '待发送' },
  { value: '1', label: '已送达' },
])
/** 正在重发的几条：可以同时发，各记各的 */
const retrying = ref(new Set<number>())
const shown = ref<number | null>(null)
function toggle(id: number, e: Event) {
  shown.value = shown.value === id ? null : id
  if (shown.value) void followOpen(e)
}
const resendText = (t: Task) => {
  const queue = resendMode(t) === 'queue'
  if (retrying.value.has(t.id)) return queue ? '排队中' : '发送中'
  return queue ? '0 点重发' : '重新发送'
}

const { loading, error, load: fetchList } = useLoader(
  () => {
    countTodo()
    return api<Page<Task>>(`/notify-tasks?${new URLSearchParams({ page: String(page.value), pageSize: '20', status: status.value })}`)
  },
  (d) => {
    data.value = d
  },
  { cacheKey: () => JSON.stringify(['notify', ...[page.value, status.value]]) },
)

async function load() {
  memo.save()
  await fetchList()
  memo.restoreScroll()
}

/** 这一页里能重发的：只在看“失败”或“待重试”时给，免得在全部里误点 */
const resendable = computed(() => (status.value === '3' || status.value === '2' ? (data.value?.list ?? []).filter((t) => String(t.notify_status) === status.value && resendMode(t)) : []))
/** 全是发给消息队列的：点了也只是排到 0 点，按钮上就写明，和单条的一样 */
const allQueued = computed(() => resendable.value.every((t) => resendMode(t) === 'queue'))
/** 发送途中条数一直在变，说明停在开始时的样子 */
const held = ref<ReturnType<typeof undelivered>>(null)
const digest = computed(() => (batch.value ? held.value : undelivered(resendable.value)))
/** 全部重发走到哪了；null 是没在发 */
const batch = ref<{ done: number; total: number; stopping: boolean } | null>(null)
let left = false
onBeforeUnmount(() => (left = true))

const batchBox = ref<HTMLElement | null>(null)
async function retryAll() {
  const tasks = resendable.value.filter((t) => !retrying.value.has(t.id))
  if (batch.value || !tasks.length) return
  held.value = undelivered(resendable.value)
  batch.value = { done: 0, total: tasks.length, stopping: false }
  // “停下”换到了同一个位置：连点不会马上停掉，键盘焦点也跟过去
  shielded()
  void nextTick(() => document.activeElement === document.body && batchBox.value?.querySelector('button')?.focus({ preventScroll: true }))
  const tally = await resendAll(
    tasks,
    async (t) => {
      retrying.value.add(t.id)
      try {
        const result = await sendNotify(t.id)
        // 发一条变一条，看得出发到哪了；全部发完再刷新列表
        settle(t, result)
        return result
      } finally {
        retrying.value.delete(t.id)
      }
    },
    { cancelled: () => left || !!batch.value?.stopping, onProgress: (n) => batch.value && (batch.value.done = n.done) },
  )
  const back = rememberFocus()
  batch.value = null
  if (left) return
  toast(tallyText(tally, tasks.length), tally.failed || tally.stopped === 'error' ? 'error' : undefined)
  await load()
  if (document.activeElement === document.body) back.restore()
}

async function retry(t: Task) {
  if (retrying.value.has(t.id)) return
  const back = rememberFocus()
  retrying.value.add(t.id)
  try {
    // 留在原处换成新状态：重新查的话这条会从“失败”里消失，下一条的按钮正好滑到手指底下
    settle(t, await resendOne(t.id))
    shielded()
    void countTodo()
  } catch (e) {
    toast(e instanceof Error ? e.message : '重试失败', 'error', undefined, `notify${t.id}`)
  } finally {
    retrying.value.delete(t.id)
    await nextTick()
    if (document.activeElement === document.body) back.restore()
  }
}

const empty = computed(() => {
  if (status.value === '3') return { title: '没有失败的通知', detail: '现在没有需要手动重新发送的。' }
  if (status.value === '2') return { title: '没有待重试的通知', detail: undefined }
  if (status.value) return { title: '没有符合条件的通知任务', detail: undefined }
  return { title: '还没有通知任务', detail: '拼团成团或退单后，会在这里生成通知。' }
})

/** 清掉筛选条件，回到全部 */
function reset() {
  status.value = ''
  page.value = 1
  load()
  void focusChip()
}

onMounted(load)
useQueryChange(() => {
  status.value = queryText(route.query.status)
  page.value = 1
  load()
})
</script>

<template>
  <div class="toolbar">
    <FilterChips v-model="status" :options="options" label="通知状态" @change="((page = 1), load())" />
    <span class="spacer" />
    <span v-if="!phone" class="muted about">成团和退单结果会通知给商城（HTTP）或消息队列（MQ）</span>
  </div>

  <!-- 攒了一串没送达的：一次发完，不用一条条点 -->
  <div v-if="batch || (!error && resendable.length > 1)" ref="batchBox" class="batch" :class="{ sending: batch }">
    <p role="status">
      <template v-if="batch">{{ batch.stopping ? '发完手上这条就停' : '正在重发' }} <b class="num">{{ batch.done }}/{{ batch.total }}</b></template>
      <template v-else>{{ data && data.total > data.list.length ? '这一页' : '' }}有 <b class="num">{{ resendable.length }}</b> 条可以重发</template>
    </p>
    <button v-if="batch" type="button" class="btn btn-secondary" :disabled="batch.stopping" @click="batch.stopping = true">停下</button>
    <button v-else type="button" class="btn btn-secondary" @click="retryAll">{{ allQueued ? '全部 0 点重发' : '全部重发' }}</button>
    <p v-if="digest" class="digest"><b v-if="digest.stuck">有 {{ digest.stuck }} 笔订单因此还停在“已付款”。</b><span>{{ digest.where }}。</span><span v-if="digest.when">{{ digest.when }}。</span><span>{{ digest.check }}。</span></p>
    <span v-if="batch" class="track" aria-hidden="true"><i :style="{ transform: `scaleX(${batch.done / batch.total})` }" /></span>
  </div>

  <Loading v-if="loading && !data" day :height="[75, 65]" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <StateNote v-else-if="data && !data.list.length" :title="empty.title" :detail="empty.detail">
    <button v-if="status" type="button" class="btn btn-secondary" @click="reset">看全部通知</button>
  </StateNote>
  <template v-else-if="data">
    <!-- 手机：一条一行，点开看参数；没送达的把“重新发送”露在外面 -->
    <div v-if="phone" class="feed" :aria-busy="loading">
      <section v-for="g in days" :key="g.day" :aria-label="g.day">
        <h2 class="feed-day">{{ g.day }}</h2>
        <ul>
          <li v-for="{ row: t, time } in g.items" :key="t.id" :class="{ bad: t.notify_status === 3 }">
            <button type="button" class="feed-row foldable" :aria-expanded="shown === t.id" @click="toggle(t.id, $event)">
              <strong class="feed-title">{{ categories[t.notify_category ?? ''] ?? t.notify_category ?? '通知' }}</strong>
              <Badge class="feed-end" :tone="notifyStatus[t.notify_status]?.tone ?? 'muted'" :label="notifyStatus[t.notify_status]?.label ?? String(t.notify_status)" />
              <!-- 送达了的不用再看怎么发的，收成两行；点开还有 -->
              <span v-if="t.notify_status !== 1" class="feed-sub">{{ t.notify_type === 'MQ' && t.notify_mq ? `MQ ${t.notify_mq}` : t.notify_type }}，{{ sentText(t.notify_count) }}</span>
              <span class="feed-meta num"><time>{{ time }}</time>队伍 {{ t.team_id }}</span>
            </button>
            <div v-if="shown === t.id || t.notify_status > 1" class="feed-detail" :class="{ slim: shown !== t.id }">
              <p v-if="notifyNote(t)" class="note"><b v-if="notifyNote(t)!.effect"><span v-for="part in notifyNote(t)!.effect.match(/[^，]+，?/g)" :key="part">{{ part }}</span></b>{{ notifyNote(t)!.next }}<NotifyOrders v-if="shown !== t.id" :task="t" :max="1" /></p>
              <template v-if="shown === t.id">
                <NotifyParams :json="t.parameter_json" />
                <p class="muted">最近更新 {{ fmtShortTime(t.update_time) }}<template v-if="t.notify_status === 1">，{{ t.notify_type }} 发送 {{ t.notify_count }} 次</template></p>
              </template>
              <div v-if="shown === t.id || resendMode(t)" class="feed-actions">
                <RouterLink v-if="shown === t.id" :to="{ path: '/teams', query: { keyword: t.team_id } }" class="btn btn-soft">查看队伍</RouterLink>
                <button v-if="resendMode(t)" type="button" class="btn btn-soft" :disabled="!!batch || retrying.has(t.id)" :aria-busy="retrying.has(t.id)" @click="retry(t)">
                  {{ resendText(t) }}
                </button>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </div>
    <!-- 平板：相关的两项叠成一格，一屏能看到更多任务 -->
    <div v-else-if="tablet" class="table-wrap mid" :aria-busy="loading">
      <table v-fit>
        <thead>
          <tr>
            <th>类型和队伍</th>
            <th>状态</th>
            <th>影响和处理</th>
            <th>创建和更新</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="t in data.list" :key="t.id">
            <tr :class="{ bad: t.notify_status === 3 }">
              <td class="name">
                <b>{{ categories[t.notify_category ?? ''] ?? t.notify_category ?? '—' }}</b> <span class="muted num">#{{ t.id }}</span>
                <small>队伍 <RouterLink :to="{ path: '/teams', query: { keyword: t.team_id } }" title="查看这个队伍" class="num">{{ t.team_id }}</RouterLink></small>
              </td>
              <td>
                <Badge :tone="notifyStatus[t.notify_status]?.tone ?? 'muted'" :label="notifyStatus[t.notify_status]?.label ?? String(t.notify_status)" />
                <small>{{ t.notify_type }}，{{ sentText(t.notify_count) }}</small>
              </td>
              <td class="note">
                <template v-if="notifyNote(t)"><b v-if="notifyNote(t)!.effect">{{ notifyNote(t)!.effect }}</b>{{ notifyNote(t)!.next }}<NotifyOrders :task="t" :max="1" /></template>
              </td>
              <td>
                {{ fmtShortTime(t.create_time) }}
                <small>{{ fmtShortTime(t.update_time) }} 更新</small>
              </td>
              <td>
                <button v-if="resendMode(t)" type="button" class="btn btn-link" :disabled="!!batch || retrying.has(t.id)" :aria-busy="retrying.has(t.id)" @click="retry(t)">
                  {{ resendText(t) }}
                </button>
                <button type="button" class="btn btn-link" :aria-expanded="shown === t.id" @click="toggle(t.id, $event)">
                  {{ shown === t.id ? '收起' : '参数' }}
                </button>
              </td>
            </tr>
            <tr v-if="shown === t.id" class="detail">
              <td colspan="5">
                <NotifyParams :json="t.parameter_json" />
                <p v-if="t.notify_type === 'MQ' && t.notify_mq" class="note">消息主题 {{ t.notify_mq }}</p>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <div v-else class="table-wrap" :aria-busy="loading">
      <table v-cards>
        <thead>
          <tr>
            <th class="num">#</th>
            <th>类型</th>
            <th>队伍</th>
            <th>方式</th>
            <th class="state">状态</th>
            <th>影响和处理</th>
            <th>创建和更新</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="t in data.list" :key="t.id">
            <tr :class="{ bad: t.notify_status === 3 }">
              <td class="num">{{ t.id }}</td>
              <td>{{ categories[t.notify_category ?? ''] ?? t.notify_category ?? '—' }}</td>
              <td class="num">
                <RouterLink :to="{ path: '/teams', query: { keyword: t.team_id } }" title="查看这个队伍">{{ t.team_id }}</RouterLink>
              </td>
              <td>{{ t.notify_type }} <span class="muted">{{ t.notify_type === 'MQ' ? t.notify_mq : '' }}</span></td>
              <td><Badge :tone="notifyStatus[t.notify_status]?.tone ?? 'muted'" :label="notifyStatus[t.notify_status]?.label ?? String(t.notify_status)" /><span class="sub muted">{{ sentText(t.notify_count) }}</span></td>
              <td class="note">
                <template v-if="notifyNote(t)"><b v-if="notifyNote(t)!.effect">{{ notifyNote(t)!.effect }}</b>{{ notifyNote(t)!.next }}<NotifyOrders :task="t" /></template>
              </td>
              <td class="muted">
                {{ fmtShortTime(t.create_time) }}
                <span class="sub">{{ fmtShortTime(t.update_time) }} 更新</span>
              </td>
              <td class="ops">
                <button
                  v-if="resendMode(t)"
                  type="button"
                  class="btn btn-link"
                  :disabled="!!batch || retrying.has(t.id)"
                  :aria-busy="retrying.has(t.id)"
                  @click="retry(t)"
                >
                  {{ resendText(t) }}
                </button>
                <button type="button" class="btn btn-link" :aria-expanded="shown === t.id" @click="toggle(t.id, $event)">{{ shown === t.id ? '收起' : '参数' }}</button>
              </td>
            </tr>
            <tr v-if="shown === t.id" class="detail">
              <td colspan="8">
                <NotifyParams :json="t.parameter_json" />
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <Pager :page="data.page" :page-size="data.pageSize" :total="data.total" :busy="loading" @change="(p) => ((page = p), load())" />
  </template>
</template>

<style scoped>
/* “重新发送”变成转圈加“发送中”会宽 6px，往两边各让 3px，旁边的不跟着挪 */
.btn-soft[aria-busy='true'],
.btn-link[aria-busy='true'] {
  margin-inline: -3px;
}
/* 平板上单独一行：待办数出来后标签会变宽，不让它临时掉下去 */
@media (max-width: 62.5em) {
  .about {
    flex-basis: 100%;
  }
}
.batch {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  margin-bottom: 14px;
  padding: 10px 14px 10px 16px;
  border-radius: 12px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
  overflow: hidden;
}
/* 发送时停在顶上：滑下去看发到哪条了，进度和“停下”一直够得着 */
.batch.sending {
  position: sticky;
  z-index: 5;
  top: 0;
  box-shadow: var(--shadow-panel), 0 10px 18px -8px rgba(8, 10, 28, 0.28);
}
@media (max-width: 62.5em) {
  .batch.sending {
    top: 56px;
  }
}
@media (max-width: 62.5em) and (max-height: 500px) and (orientation: landscape) {
  .batch.sending {
    top: 48px;
  }
}
/* 矮屏上只留进度那一行，不挡住列表 */
@media (max-height: 700px) {
  .batch.sending .digest {
    display: none;
  }
}
.batch p {
  margin: 0;
}
.batch .digest {
  flex: 1 0 100%;
  padding: 0 0 2px;
  color: var(--graphite);
  font-size: 0.8125rem;
  line-height: 1.6;
}
/* 放不下时整句换行 */
.digest span {
  display: inline-block;
}
.batch .track {
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  background: var(--plinth);
}
.batch .track i {
  display: block;
  height: 100%;
  background: var(--violet-fill);
  transform-origin: left;
  transition: transform 0.2s ease-out;
}
/* 没送达的影响和接下来会怎样 */
.note {
  margin: 0;
  color: var(--graphite);
  line-height: 1.5;
}
/* 手机没展开时：说明在左、重发在右，一屏多看到几条；放不下就换到下一行 */
.feed-detail.slim {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px 12px;
}
.feed-detail.slim .note {
  flex: 1 1 12.5em;
}
/* 放不下时在逗号处换行，不拆开词 */
.feed-detail .note b span {
  display: inline-block;
}
.feed-detail.slim .feed-actions {
  flex: none;
  margin-left: auto;
}
/* 队伍号不从中间断开，窄的时候让说明那一列去换行 */
.mid > table > tbody > tr:not(.detail) > td.note {
  white-space: normal;
}
.mid td.name,
.mid td.name small {
  white-space: nowrap;
  overflow-wrap: normal;
}
td.note {
  min-width: 150px;
  white-space: normal;
}
.note b {
  display: block;
  color: var(--ink);
}
/* 失败的一条左边加红线，扫一眼就能找到 */
.feed li.bad,
tr.bad > td:first-child {
  box-shadow: inset 4px 0 0 var(--danger);
}
.ops {
  text-align: right;
  white-space: nowrap;
}
.detail > td {
  background: var(--row-hover);
}
</style>
