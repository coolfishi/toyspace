<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, fmtMoney, fmtShortTime, type Page } from '@/api'
import { queryText, rememberList, useQueryChange } from '@/listQuery'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import Pager from '@/components/Pager.vue'

interface Team {
  team_id: string
  activity_id: number
  activity_name: string | null
  target_count: number
  lock_count: number
  complete_count: number
  status: number
  pay_price: number
  valid_start_time: string
  valid_end_time: string
}
interface Member {
  user_id: string
  order_id: string
  goods_id: string
  pay_price: number
  status: number
  out_trade_no: string
  out_trade_time: string | null
  create_time: string
}

const teamStatus: Record<string, { label: string; tone: 'violet' | 'ok' | 'danger' | 'muted' }> = {
  0: { label: '拼团中', tone: 'violet' },
  timeout: { label: '已超时', tone: 'muted' },
  1: { label: '已成团', tone: 'ok' },
  2: { label: '已失败', tone: 'danger' },
  3: { label: '已成团（含退单）', tone: 'ok' },
}
const memberStatus: Record<number, string> = { 0: '已锁单，待付款', 1: '已付款', 2: '已退单' }

const route = useRoute()
const status = ref(queryText(route.query.status))
const keyword = ref(queryText(route.query.keyword))
const page = ref(1)
const memo = rememberList({ status, keyword, page })
const data = ref<Page<Team> | null>(null)
const loading = ref(true)
const error = ref('')
const expanded = ref<string | null>(null)
const members = ref<Record<string, Member[]>>({})
const memberError = ref<Record<string, string>>({})

async function load() {
  memo.save()
  loading.value = true
  error.value = ''
  try {
    const q = new URLSearchParams({ page: String(page.value), pageSize: '20', status: status.value, keyword: keyword.value.trim() })
    data.value = await api<Page<Team>>(`/teams?${q}`)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
    memo.restoreScroll()
  }
}

function search() {
  page.value = 1
  load()
}

async function toggle(teamId: string) {
  if (expanded.value === teamId) {
    expanded.value = null
    return
  }
  expanded.value = teamId
  if (!members.value[teamId]) await loadMembers(teamId)
}

async function loadMembers(teamId: string) {
  delete memberError.value[teamId]
  try {
    members.value[teamId] = await api<Member[]>(`/teams/${teamId}/members`)
  } catch (e) {
    memberError.value[teamId] = e instanceof Error ? e.message : '请稍后再试'
  }
}

/** 状态 0 且已过截止时间：显示为已超时 */
function statusKey(t: Team): string {
  return t.status === 0 && new Date(t.valid_end_time).getTime() <= Date.now() ? 'timeout' : String(t.status)
}

function mask(id: string) {
  return id.length <= 6 ? id : `${id.slice(0, 3)}***${id.slice(-3)}`
}

/** 清掉筛选条件，回到全部 */
function reset() {
  status.value = ''
  keyword.value = ''
  page.value = 1
  load()
}

/** 从订单或通知点队伍号过来：只有一个队伍时直接展开成员 */
async function loadFromQuery() {
  await load()
  const only = data.value?.list.length === 1 ? data.value.list[0].team_id : null
  if (only && only === queryText(route.query.keyword) && expanded.value !== only) toggle(only)
}

onMounted(loadFromQuery)
useQueryChange(() => {
  status.value = queryText(route.query.status)
  keyword.value = queryText(route.query.keyword)
  page.value = 1
  expanded.value = null
  loadFromQuery()
})
</script>

<template>
  <form class="toolbar" @submit.prevent="search">
    <select v-model="status" class="input narrow" aria-label="队伍状态" @change="search">
      <option value="">全部状态</option>
      <option v-for="(s, k) in teamStatus" :key="k" :value="k">{{ s.label }}</option>
    </select>
    <input v-model="keyword" class="input search" placeholder="队伍 ID 或活动 ID" aria-label="搜索队伍" />
    <button type="submit" class="btn btn-secondary">查询</button>
  </form>

  <Loading v-if="loading && !data" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <StateNote v-else-if="data && !data.list.length" :title="status || keyword ? '没有符合条件的拼团队伍' : '还没有拼团队伍'" :detail="status || keyword ? undefined : '有人发起拼团后，会出现在这里。'">
    <button v-if="status || keyword" type="button" class="btn btn-secondary" @click="reset">清除筛选</button>
  </StateNote>
  <template v-else-if="data">
    <div class="table-wrap" :aria-busy="loading">
      <table v-cards>
        <thead>
          <tr>
            <th>队伍</th>
            <th>活动</th>
            <th class="state">状态</th>
            <th class="num">进度（付款 / 锁单 / 目标）</th>
            <th class="num">拼团价</th>
            <th>开始</th>
            <th>截止</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="t in data.list" :key="t.team_id">
            <tr>
              <td class="num">{{ t.team_id }}</td>
              <td class="long">{{ t.activity_name ?? '—' }} <span class="muted num">#{{ t.activity_id }}</span></td>
              <td><Badge :tone="teamStatus[statusKey(t)]?.tone ?? 'muted'" :label="teamStatus[statusKey(t)]?.label ?? String(t.status)" /></td>
              <td class="num">
                <span class="progress" role="img" :aria-label="`已付款 ${t.complete_count}，已锁单 ${t.lock_count}，目标 ${t.target_count}`">
                  <span class="bar lock" :style="{ width: `${(t.lock_count / t.target_count) * 100}%` }" />
                  <span class="bar paid" :style="{ width: `${(t.complete_count / t.target_count) * 100}%` }" />
                </span>
                {{ t.complete_count }} / {{ t.lock_count }} / {{ t.target_count }}
              </td>
              <td class="num">{{ fmtMoney(t.pay_price) }}</td>
              <td class="muted">{{ fmtShortTime(t.valid_start_time) }}</td>
              <td class="muted">{{ fmtShortTime(t.valid_end_time) }}</td>
              <td>
                <button type="button" class="btn btn-link" :aria-expanded="expanded === t.team_id" @click="toggle(t.team_id)">
                  {{ expanded === t.team_id ? '收起' : '成员' }}
                </button>
              </td>
            </tr>
            <tr v-if="expanded === t.team_id" class="detail">
              <td colspan="8">
                <p v-if="memberError[t.team_id]" class="hint" role="alert">
                  成员没有加载出来：{{ memberError[t.team_id] }}
                  <button type="button" class="btn btn-link" @click="loadMembers(t.team_id)">重试</button>
                </p>
                <p v-else-if="!members[t.team_id]" class="hint muted">正在加载成员…</p>
                <p v-else-if="!members[t.team_id].length" class="hint muted">这个队伍没有成员记录。</p>
                <table v-else v-cards class="inner">
                  <thead>
                    <tr>
                      <th>用户</th>
                      <th>订单号</th>
                      <th>商品</th>
                      <th class="num">金额</th>
                      <th>状态</th>
                      <th>付款时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="m in members[t.team_id]" :key="m.order_id">
                      <td class="num">{{ mask(m.user_id) }}</td>
                      <td class="num">
                        <RouterLink v-if="/^\d{12}$/.test(m.out_trade_no)" :to="{ path: '/trace', query: { orderId: m.out_trade_no } }">{{
                          m.out_trade_no
                        }}</RouterLink>
                        <template v-else>{{ m.out_trade_no }}</template>
                      </td>
                      <td>{{ m.goods_id }}</td>
                      <td class="num">{{ fmtMoney(m.pay_price) }}</td>
                      <td>{{ memberStatus[m.status] ?? m.status }}</td>
                      <td class="muted">{{ fmtShortTime(m.out_trade_time) }}</td>
                    </tr>
                  </tbody>
                </table>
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
.search {
  width: 220px;
}
.progress {
  position: relative;
  display: inline-block;
  width: 64px;
  height: 6px;
  margin-right: 8px;
  vertical-align: middle;
  border-radius: 999px;
  background: var(--plinth);
  overflow: hidden;
}
.bar {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: inherit;
}
.bar.lock {
  background: #a9ace0;
}
.bar.paid {
  background: var(--violet);
}
.detail > td {
  background: var(--row-hover);
  padding: 8px 14px 14px 36px;
}
.hint {
  padding: 6px 0;
}
.inner th,
.inner td {
  padding: 6px 10px;
}
</style>
