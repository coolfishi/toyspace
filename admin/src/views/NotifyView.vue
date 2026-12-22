<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, fmtShortTime, type Page } from '@/api'
import { queryText, rememberList, useQueryChange } from '@/listQuery'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import Pager from '@/components/Pager.vue'
import { paramRows } from '@/notifyParams'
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
const loading = ref(true)
const error = ref('')
const retrying = ref<number | null>(null)
const shown = ref<number | null>(null)

async function load() {
  memo.save()
  loading.value = true
  error.value = ''
  try {
    const q = new URLSearchParams({ page: String(page.value), pageSize: '20', status: status.value })
    data.value = await api<Page<Task>>(`/notify-tasks?${q}`)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
    memo.restoreScroll()
  }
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
    <select v-model="status" class="input narrow" aria-label="通知状态" @change="((page = 1), load())">
      <option value="">全部状态</option>
      <option v-for="(s, k) in statusView" :key="k" :value="k">{{ s.label }}</option>
    </select>
    <span class="spacer" />
    <span class="muted">成团和退单结果会通知给商城（HTTP）或消息队列（MQ）</span>
  </div>

  <Loading v-if="loading && !data" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <StateNote v-else-if="data && !data.list.length" :title="status ? '没有符合条件的通知任务' : '还没有通知任务'" :detail="status ? undefined : '拼团成团或退单后，会在这里生成通知。'">
    <button v-if="status" type="button" class="btn btn-secondary" @click="reset">清除筛选</button>
  </StateNote>
  <template v-else-if="data">
    <div class="table-wrap" :aria-busy="loading">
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
            <tr>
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
              <td>
                <button type="button" class="btn btn-link" :aria-expanded="shown === t.id" @click="shown = shown === t.id ? null : t.id">参数</button>
                <button
                  v-if="t.notify_status !== 1"
                  type="button"
                  class="btn btn-link"
                  :disabled="retrying === t.id"
                  @click="retry(t)"
                >
                  {{ retrying === t.id ? '发送中' : '重新发送' }}
                </button>
              </td>
            </tr>
            <tr v-if="shown === t.id" class="detail">
              <td colspan="9">
                <dl v-if="paramRows(t.parameter_json)" class="params">
                  <div v-for="r in paramRows(t.parameter_json)" :key="r.label">
                    <dt>{{ r.label }}</dt>
                    <dd v-for="v in r.values" :key="v" class="num">
                      <RouterLink v-if="r.order && /^\d{12}$/.test(v)" :to="{ path: '/trace', query: { orderId: v } }">{{ v }}</RouterLink>
                      <template v-else>{{ v }}</template>
                    </dd>
                  </div>
                </dl>
                <pre v-else>{{ t.parameter_json }}</pre>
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
.narrow {
  width: 160px;
}
.detail > td {
  background: var(--row-hover);
}
.params {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
  margin: 0;
  white-space: normal;
}
.params > div {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
}
.params dt {
  color: var(--graphite);
}
.params dd {
  margin: 0;
  overflow-wrap: anywhere;
}
pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
  font-size: 0.75rem;
}
</style>
