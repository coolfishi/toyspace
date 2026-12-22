<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, fmtMoney, fmtShortTime, type Page } from '@/api'
import GoodsThumb from '@/components/GoodsThumb.vue'
import { queryText, rememberList, useQueryChange } from '@/listQuery'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import Badge from '@/components/Badge.vue'
import Pager from '@/components/Pager.vue'
import { orderStatuses } from '@/orderStatus'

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
}

const settle: Record<number, string> = { 0: '未结算', 1: '已结算', 2: '被拒' }

const route = useRoute()
const status = ref(queryText(route.query.status))
const keyword = ref(queryText(route.query.keyword))
const page = ref(1)
const memo = rememberList({ status, keyword, page })
const data = ref<Page<Order> | null>(null)
const loading = ref(true)
const error = ref('')

async function load() {
  memo.save()
  loading.value = true
  error.value = ''
  try {
    const q = new URLSearchParams({ page: String(page.value), pageSize: '20', status: status.value, keyword: keyword.value.trim() })
    data.value = await api<Page<Order>>(`/orders?${q}`)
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

/** 状态下面那行小字：关闭原因，或拼团单的结算情况 */
function stateNote(o: Order) {
  if (o.close_reason) return o.close_reason
  return o.market_type === 1 && o.pay_time ? `结算：${settle[o.settle_status]}` : ''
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

onMounted(load)
useQueryChange(() => {
  status.value = queryText(route.query.status)
  keyword.value = queryText(route.query.keyword)
  search()
})
</script>

<template>
  <form class="toolbar" @submit.prevent="search">
    <select v-model="status" class="input narrow" aria-label="订单状态" @change="search">
      <option value="">全部状态</option>
      <option v-for="(s, k) in orderStatuses" :key="k" :value="k">{{ s.label }}</option>
    </select>
    <input v-model="keyword" class="input search" placeholder="订单、用户、商品、队伍" aria-label="搜索订单" />
    <button type="submit" class="btn btn-secondary">查询</button>
    <span class="spacer" />
    <span class="muted">用户在商城里下的订单，拼团单与拼团队伍一一对应</span>
  </form>

  <Loading v-if="loading && !data" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <StateNote v-else-if="data && !data.list.length" :title="status || keyword ? '没有符合条件的订单' : '还没有订单'" :detail="status || keyword ? undefined : '有人在商城下单后，会出现在这里。'">
    <button v-if="status || keyword" type="button" class="btn btn-secondary" @click="reset">清除筛选</button>
  </StateNote>
  <template v-else-if="data">
    <div class="table-wrap" :aria-busy="loading">
      <table v-cards>
        <thead>
          <tr>
            <th>订单号</th>
            <th>商品</th>
            <th>用户</th>
            <th>方式</th>
            <th class="num">实付</th>
            <th class="state">状态</th>
            <th>下单时间</th>
            <th>付款时间</th>
            <th><span class="visually-hidden">操作</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="o in data.list" :key="o.order_id">
            <td class="num">{{ o.order_id }}</td>
            <td class="goods"><GoodsThumb :id="o.product_id" /><span class="goods-name">{{ o.product_name }} <span class="muted sub">{{ o.product_id }}</span></span></td>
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
              <span v-if="stateNote(o)" class="muted sub on-card">{{ stateNote(o) }}</span>
            </td>
            <td>
              <Badge :tone="orderStatuses[o.status]?.tone ?? 'muted'" :label="orderStatuses[o.status]?.label ?? o.status" />
              <span v-if="stateNote(o)" class="muted sub off-card">{{ stateNote(o) }}</span>
            </td>
            <td class="muted">{{ fmtShortTime(o.order_time) }}</td>
            <td class="muted">{{ fmtShortTime(o.pay_time) }}</td>
            <td>
              <RouterLink :to="{ path: '/trace', query: { orderId: o.order_id } }" class="btn btn-link">链路</RouterLink>
            </td>
          </tr>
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
  width: 260px;
}
</style>
