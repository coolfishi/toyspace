<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, fmtShortTime, type Page } from '@/api'
import { useLoader } from '@/loader'
import { queryText, rememberList, useQueryChange } from '@/listQuery'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import Pager from '@/components/Pager.vue'
import NotifyParams from '@/components/NotifyParams.vue'
import FilterChips from '@/components/FilterChips.vue'
import { groupByDay } from '@/days'
import { usePhone, useTablet } from '@/media'
import { toast } from '@/toast'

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

const statusView: Record<number, { label: string; tone: 'muted' | 'ok' | 'warn' | 'danger' }> = {
  0: { label: '待发送', tone: 'muted' },
  1: { label: '已送达', tone: 'ok' },
  2: { label: '待重试', tone: 'warn' },
  3: { label: '失败', tone: 'danger' },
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
const todo = ref<Record<string, number>>({})
const options = computed(() => [
  { value: '', label: '全部' },
  { value: '3', label: '失败', count: todo.value['3'], tone: 'danger' as const },
  { value: '2', label: '待重试', count: todo.value['2'], tone: 'warn' as const },
  { value: '0', label: '待发送' },
  { value: '1', label: '已送达' },
])
const retrying = ref<number | null>(null)
const shown = ref<number | null>(null)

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

/** 失败和待重试各有几条；读不到就不显示数字，不影响列表 */
async function countTodo() {
  await Promise.all(
    ['3', '2'].map(async (s) => {
      try {
        todo.value[s] = (await api<Page<Task>>(`/notify-tasks?${new URLSearchParams({ page: '1', pageSize: '1', status: s })}`)).total
      } catch {
        delete todo.value[s]
      }
    }),
  )
}

async function load() {
  memo.save()
  await fetchList()
  memo.restoreScroll()
}

async function retry(t: Task) {
  retrying.value = t.id
  try {
    const res = await api<{ result: 'success' | 'failed' | 'queued' }>(`/notify-tasks/${t.id}/retry`, { method: 'POST' })
    if (res.result === 'success') toast('已重新发送，对方已确认收到')
    else if (res.result === 'queued') toast('已改为待重试，拼团服务的通知任务会重新投递')
    else toast('重新发送没有成功，已改为待重试', 'error')
    await load()
  } catch (e) {
    toast(e instanceof Error ? e.message : '重试失败', 'error')
  } finally {
    retrying.value = null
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
    <span v-if="!phone" class="muted">成团和退单结果会通知给商城（HTTP）或消息队列（MQ）</span>
  </div>

  <Loading v-if="loading && !data" />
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
            <button type="button" class="feed-row foldable" :aria-expanded="shown === t.id" @click="shown = shown === t.id ? null : t.id">
              <strong class="feed-title">{{ categories[t.notify_category ?? ''] ?? t.notify_category ?? '通知' }}</strong>
              <Badge class="feed-end" :tone="statusView[t.notify_status]?.tone ?? 'muted'" :label="statusView[t.notify_status]?.label ?? String(t.notify_status)" />
              <span class="feed-sub">{{ t.notify_type === 'MQ' && t.notify_mq ? `MQ ${t.notify_mq}` : t.notify_type }}，发送 {{ t.notify_count }} 次</span>
              <span class="feed-meta num"><time>{{ time }}</time>队伍 {{ t.team_id }}</span>
            </button>
            <div v-if="shown === t.id || t.notify_status > 1" class="feed-detail" :class="{ slim: shown !== t.id }">
              <template v-if="shown === t.id">
                <NotifyParams :json="t.parameter_json" />
                <p class="muted">最近更新 {{ fmtShortTime(t.update_time) }}</p>
              </template>
              <div class="feed-actions">
                <RouterLink v-if="shown === t.id" :to="{ path: '/teams', query: { keyword: t.team_id } }" class="btn btn-soft">查看队伍</RouterLink>
                <button v-if="t.notify_status !== 1" type="button" class="btn btn-soft" :disabled="retrying === t.id" @click="retry(t)">
                  {{ retrying === t.id ? '发送中' : '重新发送' }}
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
            <th>方式</th>
            <th>状态</th>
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
              <td class="name">
                {{ t.notify_type }}
                <small v-if="t.notify_type === 'MQ' && t.notify_mq">{{ t.notify_mq }}</small>
              </td>
              <td>
                <Badge :tone="statusView[t.notify_status]?.tone ?? 'muted'" :label="statusView[t.notify_status]?.label ?? String(t.notify_status)" />
                <small>发送 {{ t.notify_count }} 次</small>
              </td>
              <td>
                {{ fmtShortTime(t.create_time) }}
                <small>{{ fmtShortTime(t.update_time) }} 更新</small>
              </td>
              <td>
                <button v-if="t.notify_status !== 1" type="button" class="btn btn-link" :disabled="retrying === t.id" @click="retry(t)">
                  {{ retrying === t.id ? '发送中' : '重新发送' }}
                </button>
                <button type="button" class="btn btn-link" :aria-expanded="shown === t.id" @click="shown = shown === t.id ? null : t.id">
                  {{ shown === t.id ? '收起' : '参数' }}
                </button>
              </td>
            </tr>
            <tr v-if="shown === t.id" class="detail">
              <td colspan="5">
                <NotifyParams :json="t.parameter_json" />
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
            <th class="num">发送次数</th>
            <th>创建</th>
            <th>最近更新</th>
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
              <td><Badge :tone="statusView[t.notify_status]?.tone ?? 'muted'" :label="statusView[t.notify_status]?.label ?? String(t.notify_status)" /></td>
              <td class="num">{{ t.notify_count }}</td>
              <td class="muted">{{ fmtShortTime(t.create_time) }}</td>
              <td class="muted">{{ fmtShortTime(t.update_time) }}</td>
              <td class="ops">
                <button
                  v-if="t.notify_status !== 1"
                  type="button"
                  class="btn btn-link"
                  :disabled="retrying === t.id"
                  @click="retry(t)"
                >
                  {{ retrying === t.id ? '发送中' : '重新发送' }}
                </button>
                <button type="button" class="btn btn-link" :aria-expanded="shown === t.id" @click="shown = shown === t.id ? null : t.id">参数</button>
              </td>
            </tr>
            <tr v-if="shown === t.id" class="detail">
              <td colspan="9">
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
