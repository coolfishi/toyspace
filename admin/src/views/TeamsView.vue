<script setup lang="ts">
import { serverNow, useServerNow } from '@/serverClock'
import { followOpen } from '@/revealRow'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, fmtMoney, fmtShortTime, type Page } from '@/api'
import { useLoader } from '@/loader'
import { focusChip } from '@/focusBack'
import { queryText, rememberList, useQueryChange } from '@/listQuery'
import CopyId from '@/components/CopyId.vue'
import Loading from '@/components/Loading.vue'
import SearchBox from '@/components/SearchBox.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import Pager from '@/components/Pager.vue'
import TeamDetail from '@/components/TeamDetail.vue'
import { type Member } from '@/components/TeamMembers.vue'
import { emptyDetail } from '@/emptyText'
import FilterChips from '@/components/FilterChips.vue'
import { onRow } from '@/rowClick'
import { usePhone, useTablet } from '@/media'
import { isRefundLeft, MAX_PAGE, refundLeftFirst, soonestFirst, teamStatus, teamView } from '@/teamStatus'
import { pickTeamKeyword } from '@/trace/advice'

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

const route = useRoute()
const status = ref(queryText(route.query.status))
const keyword = ref(queryText(route.query.keyword))
const page = ref(1)
const memo = rememberList({ status, keyword, page })
/** 按订单号查的：是哪笔订单；没有对应的队伍时 why 写明原因 */
interface Via {
  orderId: string
  why?: string
  /** 订单在，只是没有队伍：可以去看它的链路 */
  found?: boolean
}
type Teams = Page<Team> & { via?: Via }
const data = ref<Teams | null>(null)
const phone = usePhone()
const tablet = useTablet()
// 要留意的靠前：手机上只露得出前几个
const STATUS_ORDER = ['0', 'timeout', '1', '3', '2']
const options = [{ value: '', label: '全部' }, ...STATUS_ORDER.map((value) => ({ value, label: teamStatus[value].label }))]
const expanded = ref<string | null>(null)
/** 列表里现在是哪一类：切换筛选、还没加载完时，说明先不变 */
const shownStatus = ref('')
/** 这份结果搜的是什么；正在改输入框时，说明先不变 */
const shownKeyword = ref('')
const members = ref<Record<string, Member[]>>({})
const memberError = ref<Record<string, string>>({})

const isOrderId = (k: string) => /^\d{12}$/.test(k)
/** 买家报来的多半是订单号：先查订单，再查它在哪个队伍 */
async function byOrder(orderId: string): Promise<Teams> {
  const { list } = await api<Page<{ order_id: string; market_type: number; team_id: string | null }>>(`/orders?keyword=${orderId}&pageSize=1`)
  const none = { page: 1, pageSize: 20, total: 0, list: [] }
  const o = list.find((x) => x.order_id === orderId)
  if (!o) return { ...none, via: { orderId, why: '没有这笔订单，核对一下号码。' } }
  if (!o.team_id) return { ...none, via: { orderId, found: true, why: Number(o.market_type) === 1 ? '这笔拼团单还没有进到队伍里。' : '这笔是单独买的，没有拼团队伍。' } }
  const teams = await api<Page<Team>>(`/teams?keyword=${encodeURIComponent(o.team_id)}&pageSize=5`)
  return { ...teams, via: { orderId, found: true, why: teams.list.length ? undefined : `没有查到它的队伍 ${o.team_id}。` } }
}

const { loading, error, load: fetchList } = useLoader(
  (): Promise<Teams> => isOrderId(keyword.value.trim()) ? byOrder(keyword.value.trim()) : api<Page<Team>>(`/teams?${new URLSearchParams({ page: String(page.value), pageSize: String(['0', 'timeout'].includes(status.value) ? MAX_PAGE : 20), status: status.value, keyword: keyword.value.trim() })}`),
  (d) => {
    const list = status.value === '0' ? soonestFirst(d.list) : status.value === 'timeout' ? refundLeftFirst(d.list, serverNow()) : d.list
    data.value = { ...d, list }
    shownStatus.value = status.value
    shownKeyword.value = keyword.value.trim()
    // 成员是按队伍单独查的，列表换新了也重新查展开的那一个
    const open = expanded.value
    members.value = open && members.value[open] ? { [open]: members.value[open] } : {}
    if (open && members.value[open]) loadMembers(open)
  },
  { cacheKey: () => JSON.stringify(['teams', ...[page.value, status.value, keyword.value.trim()]]) },
)

async function load() {
  memo.save()
  await fetchList()
  memo.restoreScroll()
}

const box = ref<InstanceType<typeof SearchBox> | null>(null)
/** 点“查询”或键盘上的搜索：收起手机键盘，露出结果 */
function submit() {
  box.value?.done()
  keyword.value = pickTeamKeyword(keyword.value)
  // 查的是某一笔订单，不管队伍现在是哪种状态都要找得到
  if (isOrderId(keyword.value)) status.value = ''
  page.value = 1
  loadFromQuery()
}
function search() {
  page.value = 1
  load()
}

async function toggle(teamId: string, e?: Event) {
  if (expanded.value === teamId) {
    expanded.value = null
    return
  }
  expanded.value = teamId
  const loaded = members.value[teamId] ? undefined : loadMembers(teamId)
  if (e) void followOpen(e, loaded)
  await loaded
}

async function loadMembers(teamId: string) {
  delete memberError.value[teamId]
  try {
    members.value[teamId] = await api<Member[]>(`/teams/${teamId}/members`)
  } catch (e) {
    memberError.value[teamId] = e instanceof Error ? e.message : '请稍后再试'
  }
}

// 剩余时间半分钟走一次，不用刷新页面
const now = useServerNow()
const view = (t: Team) => teamView(t, now.value)
/** 不用再管的：成团了、退完了 */
const settled = (t: Team) => !view(t).remain && !view(t).alert
/** 占了名额没付款的，只在还能付的时候才算数 */
const progressText = (t: Team) => `${t.complete_count} 人付款，${view(t).remain ? `${t.lock_count} 人占了名额，` : ''}要 ${t.target_count} 人`

const soonCount = computed(() => data.value?.list.filter((t) => view(t).soon).length ?? 0)
const refundLeft = computed(() => data.value?.list.filter((t) => isRefundLeft(t, now.value)).length ?? 0)
const partial = computed(() => !!data.value && data.value.total > data.value.list.length)

/** 在“全部”里点提醒，直接看那一类 */
function only(value: string) {
  status.value = value
  search()
  void focusChip()
}

/** 搜的东西可能在别的状态里 */
function searchAll() {
  status.value = ''
  submit()
}

/** 清掉筛选条件，回到全部 */
function reset() {
  status.value = ''
  keyword.value = ''
  page.value = 1
  load()
  void focusChip()
}

/** 按队伍号、订单号查，或从订单、通知点队伍号过来：直接展开成员 */
async function loadFromQuery() {
  await load()
  const only = data.value?.list.length === 1 ? data.value.list[0].team_id : null
  if (only && (only === keyword.value.trim() || data.value?.via) && expanded.value !== only) toggle(only)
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
  <form class="toolbar" @submit.prevent="submit">
    <FilterChips v-model="status" :options="options" label="队伍状态" @change="search" />
    <span class="spacer" />
    <div class="find">
      <SearchBox ref="box" v-model="keyword" placeholder="订单、队伍、活动" label="搜索队伍" digits @clear="search" />
      <button type="submit" class="btn btn-secondary">查询</button>
    </div>
  </form>

  <Loading v-if="loading && !data" :rows="7" :height="[75, 53]" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <StateNote v-else-if="data?.via?.why" title="没有对应的队伍" :detail="data.via.why">
    <RouterLink v-if="data.via.found" :to="{ path: '/trace', query: { orderId: data.via.orderId } }" class="btn btn-primary">看这笔订单</RouterLink>
    <button type="button" class="btn btn-secondary" @click="reset">清除筛选</button>
  </StateNote>
  <StateNote v-else-if="data && !data.list.length" :title="shownStatus || shownKeyword ? '没有符合条件的拼团队伍' : '还没有拼团队伍'" :detail="shownStatus || shownKeyword ? emptyDetail('teams', shownKeyword, (shownStatus && options.find((x) => x.value === shownStatus)?.label) || '') : '有人发起拼团后，会出现在这里。'">
    <button v-if="shownStatus && shownKeyword" type="button" class="btn btn-primary" @click="searchAll">在全部状态里搜</button>
    <button v-if="shownStatus || shownKeyword" type="button" class="btn btn-secondary" @click="reset">清除筛选</button>
  </StateNote>
  <template v-else-if="data">
    <p v-if="shownStatus === '0' && data.list.length > 1" class="order-note">
      {{ partial ? '这一页里先到期的排前面' : '先到期的排前面' }}<template v-if="soonCount">，<b>{{ soonCount }} 个队伍 30 分钟内到期</b></template>
    </p>
    <p v-else-if="shownStatus === 'timeout'" class="order-note">
      <template v-if="refundLeft"><b class="wait">{{ partial ? '这一页里有 ' : '' }}{{ refundLeft }} 个队伍的钱还没退完</b>{{ data.list.length > refundLeft ? '，排在最前面' : '' }}</template>
      <template v-else>{{ partial ? '这一页里的' : '' }}付过的钱都退完了</template>
    </p>
    <!-- “全部”按最新的排，要留意的散在里面：先说有几个，点了直接看 -->
    <p v-else-if="!shownStatus && !shownKeyword && (soonCount || refundLeft)" class="order-note look">
      <span>{{ partial ? '这一页里' : '要留意' }}</span>
      <button v-if="soonCount" type="button" class="soon" @click="only('0')">{{ soonCount }} 个队伍 30 分钟内到期</button>
      <button v-if="refundLeft" type="button" class="wait" @click="only('timeout')">{{ refundLeft }} 个队伍等退款</button>
    </p>
    <p v-if="data.via" class="order-note">订单 <span class="num">{{ data.via.orderId }}</span> 在这个队伍里</p>
    <!-- 手机：一队一行，点开看成员 -->
    <div v-if="phone" class="feed" :aria-busy="loading">
      <ul>
        <li v-for="t in data.list" :key="t.team_id">
          <button type="button" class="feed-row foldable" :aria-expanded="expanded === t.team_id" @click="toggle(t.team_id, $event)">
            <strong class="feed-title">{{ t.activity_name ?? `活动 #${t.activity_id}` }}</strong>
            <Badge class="feed-end" :tone="view(t).tone" :label="view(t).label" />
            <!-- 还在拼的、钱没退完的才画进度；了结的收成两行，要处理的更显眼 -->
            <span v-if="!settled(t)" class="feed-line">
              <span class="progress" role="img" :aria-label="progressText(t)">
                <span v-if="view(t).remain" class="bar lock" :style="{ width: `${(t.lock_count / t.target_count) * 100}%` }" />
                <span class="bar paid" :style="{ width: `${(t.complete_count / t.target_count) * 100}%` }" />
              </span>
              <span aria-hidden="true"><b class="num">{{ t.complete_count }}/{{ t.target_count }}</b> 人付款</span>
              <span v-if="view(t).note" class="note" :class="{ alert: view(t).alert }">{{ view(t).note }}</span>
            </span>
            <span v-if="settled(t)" class="feed-meta num">{{ t.team_id }}<span>{{ view(t).note || `${t.complete_count}/${t.target_count} 人付款` }}</span><span>{{ fmtShortTime(t.valid_end_time).split(' ')[0] }} 截止</span></span>
            <span v-else class="feed-meta num">{{ t.team_id }}<span v-if="view(t).remain" class="remain" :class="{ soon: view(t).soon }">剩 {{ view(t).remain }}</span><span v-else>{{ fmtShortTime(t.valid_end_time) }} 截止</span></span>
          </button>
          <div v-if="expanded === t.team_id" class="feed-detail">
            <TeamDetail :team="t" :now="now" :rows="members[t.team_id]" :order="data.via?.orderId" :error="memberError[t.team_id]" @retry="loadMembers(t.team_id)" />
          </div>
        </li>
      </ul>
    </div>
    <!-- 平板：相关的两项叠成一格，一屏能看到更多队伍 -->
    <div v-else-if="tablet" class="table-wrap mid" :aria-busy="loading">
      <table v-fit>
        <thead>
          <tr>
            <th>活动和队伍</th>
            <th>状态</th>
            <th>进度</th>
            <th class="num">拼团价</th>
            <th>时间</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="t in data.list" :key="t.team_id">
            <tr class="go" @click="onRow($event, () => toggle(t.team_id, $event))">
              <td class="name">
                <b>{{ t.activity_name ?? '—' }}</b> <span class="muted num">#{{ t.activity_id }}</span>
                <small class="num"><CopyId :value="t.team_id" name="队伍号" /></small>
              </td>
              <td><Badge :tone="view(t).tone" :label="view(t).label" /></td>
              <td>
                <span class="progress" role="img" :aria-label="progressText(t)">
                  <span v-if="view(t).remain" class="bar lock" :style="{ width: `${(t.lock_count / t.target_count) * 100}%` }" />
                  <span class="bar paid" :style="{ width: `${(t.complete_count / t.target_count) * 100}%` }" />
                </span>
                <b class="num">{{ t.complete_count }}/{{ t.target_count }}</b>
                <small v-if="view(t).note" :class="{ alert: view(t).alert }">{{ view(t).note }}</small>
              </td>
              <td class="num">{{ fmtMoney(t.pay_price) }}</td>
              <td>
                <span v-if="view(t).remain" class="remain" :class="{ soon: view(t).soon }">剩 {{ view(t).remain }}</span>
                <template v-else>{{ fmtShortTime(t.valid_start_time) }} 开始</template>
                <small>{{ fmtShortTime(t.valid_end_time) }} 截止</small>
              </td>
              <td>
                <button type="button" class="btn btn-link" :aria-expanded="expanded === t.team_id" @click="toggle(t.team_id, $event)">
                  {{ expanded === t.team_id ? '收起' : '成员' }}
                </button>
              </td>
            </tr>
            <tr v-if="expanded === t.team_id" class="detail">
              <td colspan="6">
                <TeamDetail :team="t" :now="now" :rows="members[t.team_id]" :order="data.via?.orderId" :error="memberError[t.team_id]" @retry="loadMembers(t.team_id)" />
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
            <th>队伍</th>
            <th>活动</th>
            <th class="state">状态</th>
            <th>进度</th>
            <th class="num">拼团价</th>
            <th>开始</th>
            <th>截止</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="t in data.list" :key="t.team_id">
            <tr class="go" @click="onRow($event, () => toggle(t.team_id, $event))">
              <td class="num"><CopyId :value="t.team_id" name="队伍号" /></td>
              <td class="long">{{ t.activity_name ?? '—' }} <span class="muted num">#{{ t.activity_id }}</span></td>
              <td><Badge :tone="view(t).tone" :label="view(t).label" /></td>
              <td>
                <span class="progress" role="img" :aria-label="progressText(t)">
                  <span v-if="view(t).remain" class="bar lock" :style="{ width: `${(t.lock_count / t.target_count) * 100}%` }" />
                  <span class="bar paid" :style="{ width: `${(t.complete_count / t.target_count) * 100}%` }" />
                </span>
                <b class="num">{{ t.complete_count }}/{{ t.target_count }}</b> 人付款
                <span v-if="view(t).note" class="sub" :class="view(t).alert ? 'alert' : 'muted'">{{ view(t).note }}</span>
              </td>
              <td class="num">{{ fmtMoney(t.pay_price) }}</td>
              <td class="muted">{{ fmtShortTime(t.valid_start_time) }}</td>
              <td>
                <template v-if="view(t).remain">
                  <span class="remain" :class="{ soon: view(t).soon }">剩 {{ view(t).remain }}</span>
                  <span class="sub muted">{{ fmtShortTime(t.valid_end_time) }}</span>
                </template>
                <span v-else class="muted">{{ fmtShortTime(t.valid_end_time) }}</span>
              </td>
              <td>
                <button type="button" class="btn btn-link" :aria-expanded="expanded === t.team_id" @click="toggle(t.team_id, $event)">
                  {{ expanded === t.team_id ? '收起' : '成员' }}
                </button>
              </td>
            </tr>
            <tr v-if="expanded === t.team_id" class="detail">
              <td colspan="8">
                <TeamDetail :team="t" :now="now" :rows="members[t.team_id]" :order="data.via?.orderId" :error="memberError[t.team_id]" @retry="loadMembers(t.team_id)" />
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
.search {
  width: 220px;
}
.order-note {
  margin: 0 0 10px;
  color: var(--graphite);
  font-size: 0.8125rem;
}
.order-note b {
  color: var(--danger);
}
.order-note b.wait {
  color: var(--warn);
}
.look {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.look button {
  position: relative;
  min-height: 32px;
  padding: 4px 12px;
  border: 0;
  border-radius: 999px;
  background: var(--warn-bg);
  color: var(--warn);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
/* 看着不高，手指点的范围够 44 */
.look button::after {
  content: '';
  position: absolute;
  inset: -6px 0;
}
.look .soon {
  background: var(--danger-bg);
  color: var(--danger);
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
.feed .progress {
  flex: 1;
  max-width: 120px;
  margin: 0;
}
.bar {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: inherit;
}
.bar.lock {
  background: var(--violet-soft);
}
.bar.paid {
  background: var(--violet-fill);
}
.note {
  margin-left: auto;
  color: var(--graphite);
  white-space: nowrap;
}
.remain {
  color: var(--ink);
  font-weight: 700;
}
.remain.soon {
  color: var(--danger);
}
.alert,
.mid small.alert {
  color: var(--warn);
  font-weight: 700;
}
.detail > td {
  background: var(--row-hover);
  padding: 8px 14px 14px 36px;
}
.mid .detail > td {
  padding: 4px 6px 12px;
}
/* 字号调得很大：人数和说明各占一行，不挤成一竖条 */
@media (max-width: 19.9em) {
  .feed .feed-line {
    flex-wrap: wrap;
  }
  .feed .progress {
    flex: 1 0 64px;
  }
  .feed-line > span:not(.progress) {
    white-space: nowrap;
  }
  .feed .note {
    flex-basis: 100%;
    margin-left: 0;
  }
}
</style>
