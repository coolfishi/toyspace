<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BaseModal from '@/components/BaseModal.vue'
import EmptyBox from '@/components/EmptyBox.vue'
import OrderTeamPanel from '@/components/OrderTeamPanel.vue'
import PriceTag from '@/components/PriceTag.vue'
import ProductShelf from '@/components/ProductShelf.vue'
import SkeletonCards from '@/components/SkeletonCards.vue'
import StateBlock from '@/components/StateBlock.vue'
import { usePolling } from '@/composables/usePolling'
import { findProduct, products } from '@/data/products'
import { api, errorMessage, isApiError } from '@/services'
import { submitPayForm } from '@/services/live/payForm'
import { maskUserId } from '@/services/demo/demoApi'
import { useSessionStore } from '@/stores/session'
import { useToastStore } from '@/stores/toast'
import type { Order } from '@/types'
import { canRefund, characterName, formatDateTime, orderStatusView } from '@/utils/format'
import { clearPendingPayment, readPendingPayment, savePendingPayment } from '@/utils/pendingPayment'

const PAGE_SIZE = 5

const session = useSessionStore()
const toast = useToastStore()
const router = useRouter()

const orders = ref<Order[]>([])
const lastId = ref<string | null>(null)
const hasMore = ref(false)
const state = ref<'loading' | 'ready' | 'error'>('loading')
const loadingMore = ref(false)
const loadError = ref('')
const moreError = ref('')

const refundTarget = ref<Order | null>(null)
const refunding = ref(false)
const refundError = ref('')

const pendingPay = ref(readPendingPayment())

// 继续付款
const PAY_WINDOW = 'toyspace-pay'
const paying = ref<string | null>(null)
const cashier = ref<Order | null>(null)
const cashierBusy = ref(false)
const cashierError = ref('')

function isUnpaid(o: Order) {
  return o.status === 'PAY_WAIT' || o.status === 'CREATE'
}

async function payOrder(o: Order) {
  if (!session.user || paying.value) return
  paying.value = o.orderId
  // 真实模式：在点击当下打开支付窗口，避免被浏览器拦截
  const payWindow = api.mode === 'live' ? window.open('', PAY_WINDOW) : null
  try {
    const res = await api.repay(session.user, o.orderId)
    if (res.kind === 'demo') {
      cashierError.value = ''
      cashier.value = res.order
      return
    }
    const pending = { productId: o.productId ?? '', since: res.startedAt, orderId: o.orderId }
    savePendingPayment(pending)
    if (payWindow && !payWindow.closed) {
      submitPayForm(res.form, PAY_WINDOW)
      pendingPay.value = pending
    } else {
      // 弹窗被拦截：当前页跳转支付，付款后支付宝会跳回订单页
      submitPayForm(res.form)
    }
  } catch (e) {
    payWindow?.close()
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    toast.show(errorMessage(e), 'error')
    // 订单状态可能已经变化（已付款、已超时关闭），刷新一次
    await refreshLoaded().catch(() => undefined)
  } finally {
    paying.value = null
  }
}

async function settleCashier(action: 'confirm' | 'cancel') {
  const target = cashier.value
  if (!target || !session.user || cashierBusy.value) return
  cashierBusy.value = true
  cashierError.value = ''
  try {
    const settled = await api.settleDemoPayment(session.user, target.orderId, action)
    orders.value = orders.value.map((o) => (o.orderId === settled.orderId ? settled : o))
    cashier.value = null
    if (settled.status === 'CLOSE') toast.show(settled.closeReason ?? '订单已关闭', 'info')
    else toast.show('付款完成', 'success')
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') {
      cashier.value = null
      return onUnauthorized()
    }
    cashierError.value = errorMessage(e)
  } finally {
    cashierBusy.value = false
  }
}

// 拼团进度面板：拼团中的订单默认展开，其余按需点开
const toggled = ref(new Set<string>())
function teamOpenByDefault(o: Order) {
  return o.team?.state === 'open' && o.status !== 'CLOSE'
}
function isTeamShown(o: Order) {
  return teamOpenByDefault(o) !== toggled.value.has(o.orderId)
}
function toggleTeam(o: Order) {
  const next = new Set(toggled.value)
  if (next.has(o.orderId)) next.delete(o.orderId)
  else next.add(o.orderId)
  toggled.value = next
}

function onUnauthorized() {
  session.logout()
  toast.show('登录已失效，请重新登录。', 'error')
  router.push({ name: 'login', query: { redirect: '/orders' } })
}

async function loadFirst() {
  if (!session.user) return
  state.value = 'loading'
  try {
    const page = await api.listOrders(session.user, null, PAGE_SIZE)
    orders.value = page.orders
    lastId.value = page.lastId
    hasMore.value = page.hasMore
    state.value = 'ready'
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    loadError.value = errorMessage(e)
    state.value = 'error'
  }
}

async function loadMore() {
  if (!session.user || loadingMore.value || !hasMore.value) return
  loadingMore.value = true
  moreError.value = ''
  try {
    const page = await api.listOrders(session.user, lastId.value, PAGE_SIZE)
    const known = new Set(orders.value.map((o) => o.orderId))
    orders.value = [...orders.value, ...page.orders.filter((o) => !known.has(o.orderId))]
    lastId.value = page.lastId
    hasMore.value = page.hasMore
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    moreError.value = errorMessage(e)
  } finally {
    loadingMore.value = false
  }
}

/** 静默刷新已加载的订单（用于退款处理中、待确认支付） */
async function refreshLoaded(): Promise<boolean> {
  if (!session.user) return true
  const size = Math.max(PAGE_SIZE, orders.value.length)
  const page = await api.listOrders(session.user, null, size)
  orders.value = page.orders
  lastId.value = page.lastId
  hasMore.value = page.hasMore
  if (pendingPay.value) {
    const since = pendingPay.value.since - 60_000
    const paid = page.orders.find(
      (o) =>
        (pendingPay.value?.orderId ? o.orderId === pendingPay.value.orderId : o.productId === pendingPay.value?.productId && o.orderTime >= since) &&
        o.status !== 'PAY_WAIT' &&
        o.status !== 'CREATE',
    )
    if (paid) {
      clearPendingPayment()
      pendingPay.value = null
      toast.show(paid.status === 'CLOSE' ? '支付未完成，订单已关闭。' : '付款结果已确认。', paid.status === 'CLOSE' ? 'info' : 'success')
    }
  }
  return !needsWatching.value
}

const needsWatching = computed(
  () =>
    !!pendingPay.value ||
    orders.value.some((o) => o.status === 'WAIT_REFUND' || (o.status === 'PAY_SUCCESS' && !!o.team && o.team.state !== 'done')),
)
const watcher = usePolling(refreshLoaded, api.mode === 'demo' ? 3000 : 8000, 10 * 60_000)
watch(needsWatching, (v) => (v ? watcher.start() : watcher.stop()))

function askRefund(order: Order) {
  refundError.value = ''
  refundTarget.value = order
}

async function doRefund() {
  const target = refundTarget.value
  if (!target || !session.user || refunding.value) return
  refunding.value = true
  refundError.value = ''
  try {
    const status = await api.refund(session.user, target.orderId)
    orders.value = orders.value.map((o) =>
      o.orderId === target.orderId
        ? { ...o, status, closeReason: status === 'CLOSE' ? '已取消订单' : o.closeReason }
        : o,
    )
    toast.show(status === 'CLOSE' ? '订单已取消' : '已提交退单，退款处理中', 'success')
    refundTarget.value = null
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') {
      refundTarget.value = null
      return onUnauthorized()
    }
    refundError.value = errorMessage(e)
  } finally {
    refunding.value = false
  }
}

const refundIsCancel = computed(() => refundTarget.value?.status === 'PAY_WAIT' || refundTarget.value?.status === 'CREATE')

function thumbOf(order: Order) {
  return order.productId ? findProduct(order.productId)?.images[0].src : undefined
}

/** 商品名拆成系列和角色两行；对不上本地商品资料时整行显示 */
function titleOf(order: Order) {
  const p = order.productId ? findProduct(order.productId) : undefined
  const name = p && characterName(p)
  if (!name || !order.productName.endsWith(name)) return { line: '', name: order.productName }
  return { line: order.productName.slice(0, -name.length).trim(), name }
}

// 还没买过的排前面
const suggestions = computed(() => {
  const bought = new Set(orders.value.map((o) => o.productId))
  return [...products].sort((a, b) => Number(bought.has(a.id)) - Number(bought.has(b.id))).slice(0, 4)
})

onMounted(async () => {
  await loadFirst()
  if (needsWatching.value) watcher.start()
})
</script>

<template>
  <section class="container orders">
    <header class="head">
      <h1>我的订单</h1>
      <p v-if="session.user" class="who">{{ session.user.displayName }}（{{ maskUserId(session.user.userId) }}）</p>
    </header>

    <div v-if="pendingPay" class="pending" role="status">
      <span class="spinner" aria-hidden="true" />
      <p>
        请在支付页完成付款，付款结果确认后订单状态会自动更新。<br />
        <small>支付宝页面提示“用户未登录”时，关掉那个页面，在下面的订单上重新点“去付款”即可。</small>
      </p>
      <button type="button" class="btn btn-quiet" @click="clearPendingPayment(); pendingPay = null">不再等待</button>
    </div>

    <SkeletonCards v-if="state === 'loading'" kind="order" :count="3" label="正在加载订单" />
    <StateBlock
      v-else-if="state === 'error'"
      kind="error"
      title="订单没有加载出来"
      :detail="loadError"
      action-label="重新加载"
      @action="loadFirst"
    />
    <div v-else-if="orders.length === 0" class="none" role="status">
      <EmptyBox label="0" class="none-box" />
      <div class="none-copy">
        <h2>还没有订单</h2>
        <p>挑一件喜欢的展品，发起拼团或者单独购买。</p>
        <RouterLink to="/" class="btn btn-primary">去逛逛</RouterLink>
      </div>
    </div>

    <template v-else>
      <ul class="list">
        <li v-for="o in orders" :key="o.orderId" class="order" :class="`tone-${orderStatusView(o).tone}`">
          <RouterLink v-if="o.productId" :to="`/products/${o.productId}`" class="thumb" tabindex="-1" aria-hidden="true">
            <img v-if="thumbOf(o)" :src="thumbOf(o)" alt="" width="96" height="96" loading="lazy" />
          </RouterLink>
          <div v-else class="thumb" aria-hidden="true" />
          <div class="main">
            <p class="name">
              <RouterLink v-if="o.productId" :to="`/products/${o.productId}`">
                <span v-if="titleOf(o).line" class="line">{{ titleOf(o).line }} </span>{{ titleOf(o).name }}
              </RouterLink>
              <template v-else>{{ o.productName }}</template>
            </p>
            <p class="meta">
              <time :datetime="new Date(o.orderTime).toISOString()">{{ formatDateTime(o.orderTime) }}</time>
              <span class="no">订单号 <span class="num">{{ o.orderId }}</span></span>
            </p>
            <p class="status">
              <span class="badge">{{ orderStatusView(o).label }}</span>
              <span v-if="orderStatusView(o).note" class="note">{{ orderStatusView(o).note }}</span>
              <button
                v-if="o.team"
                type="button"
                class="team-toggle"
                :aria-expanded="isTeamShown(o)"
                :aria-controls="`team-${o.orderId}`"
                @click="toggleTeam(o)"
              >
                {{ isTeamShown(o) ? '收起拼团' : '查看拼团' }}
              </button>
            </p>
          </div>
          <div class="side">
            <PriceTag :value="o.payAmount" />
            <button
              v-if="isUnpaid(o)"
              type="button"
              class="btn btn-primary btn-small"
              :disabled="!!paying"
              @click="payOrder(o)"
            >
              <span v-if="paying === o.orderId" class="spinner" aria-hidden="true" />
              {{ paying === o.orderId ? '正在打开' : '去付款' }}
            </button>
            <button
              v-if="canRefund(o)"
              type="button"
              class="btn btn-secondary btn-small"
              @click="askRefund(o)"
            >
              {{ o.status === 'PAY_WAIT' || o.status === 'CREATE' ? '取消订单' : '申请退单' }}
            </button>
          </div>
          <OrderTeamPanel
            v-if="o.team && isTeamShown(o)"
            :id="`team-${o.orderId}`"
            class="team"
            :team="o.team"
            :product-id="o.productId"
          />
        </li>
      </ul>

      <div class="more">
        <p v-if="moreError" class="more-error" role="alert">{{ moreError }}</p>
        <button v-if="hasMore" type="button" class="btn btn-secondary" :disabled="loadingMore" @click="loadMore">
          <span v-if="loadingMore" class="spinner" aria-hidden="true" />
          {{ loadingMore ? '正在加载' : moreError ? '重试加载更多' : '加载更多' }}
        </button>
        <p v-else class="end">已显示全部订单</p>
      </div>
    </template>

    <section v-if="state === 'ready'" class="shelf" aria-labelledby="shelf-title">
      <h2 id="shelf-title">{{ orders.length ? '再逛逛货架' : '从这几件挑起' }}</h2>
      <ProductShelf :products="suggestions" />
    </section>

    <BaseModal :open="!!cashier" title="模拟收银台" :locked="cashierBusy" @close="cashier = null">
      <p v-if="cashier">
        {{ cashier.productName }}，¥{{ cashier.payAmount }}。这是模拟收银台，不会产生真实扣款。
      </p>
      <p v-if="cashierError" class="refund-error" role="alert">{{ cashierError }}</p>
      <template #actions>
        <button type="button" class="btn btn-secondary" :disabled="cashierBusy" @click="settleCashier('cancel')">取消支付</button>
        <button type="button" class="btn btn-primary" :disabled="cashierBusy" data-autofocus @click="settleCashier('confirm')">
          <span v-if="cashierBusy" class="spinner" aria-hidden="true" />
          {{ cashierBusy ? '正在支付' : `确认支付 ¥${cashier?.payAmount ?? ''}` }}
        </button>
      </template>
    </BaseModal>

    <BaseModal
      :open="!!refundTarget"
      :title="refundIsCancel ? '取消这笔订单？' : '申请退单？'"
      :locked="refunding"
      @close="refundTarget = null"
    >
      <p v-if="refundTarget">
        {{ refundTarget.productName }}，¥{{ refundTarget.payAmount }}。
        <template v-if="refundIsCancel">订单还没付款，取消后直接关闭。</template>
        <template v-else>退单后拼团名额会释放，款项原路退回，处理期间订单显示为“退款处理中”。</template>
      </p>
      <p v-if="refundError" class="refund-error" role="alert">{{ refundError }}</p>
      <template #actions>
        <button type="button" class="btn btn-secondary" :disabled="refunding" data-autofocus @click="refundTarget = null">
          保留订单
        </button>
        <button type="button" class="btn btn-primary" :disabled="refunding" @click="doRefund">
          <span v-if="refunding" class="spinner" aria-hidden="true" />
          {{ refunding ? '正在提交' : refundIsCancel ? '取消订单' : '确认退单' }}
        </button>
      </template>
    </BaseModal>
  </section>
</template>

<style scoped>
.orders {
  padding-top: 40px;
  max-width: 920px;
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 24px;
  margin-bottom: 28px;
}

h1 {
  font-size: var(--t-3xl);
}

.who {
  color: var(--graphite);
  font-size: var(--t-sm);
}

.pending {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 14px;
  margin-bottom: 20px;
  padding: 14px 18px;
  border-radius: var(--r-plinth);
  background: var(--violet-mist);
  color: var(--violet);
}

.pending p {
  flex: 1 1 240px;
  color: var(--ink);
}

.list {
  display: grid;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.order {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  gap: 20px;
  align-items: center;
  padding: 16px 22px 16px 16px;
  border-radius: var(--r-plinth);
  background: var(--card);
  box-shadow: var(--shadow-box);
}

.thumb {
  width: 96px;
  height: 120px;
  border-radius: 10px;
  background: var(--plinth);
  overflow: hidden;
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
}

.name {
  font-family: var(--font-display);
  font-size: 1.5rem;
  line-height: 1.25;
}

.name a {
  text-decoration: none;
}

.name a:hover {
  color: var(--violet);
}

.name .line {
  display: block;
  font-family: var(--font-num);
  font-size: 0.875rem;
  color: var(--graphite);
}

.none {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 32px clamp(24px, 6vw, 72px);
  padding: 36px 24px;
  border-radius: var(--r-plinth);
  background: radial-gradient(circle, rgba(240, 106, 26, 0.4) 22%, transparent 24%) 0 0 / 16px 16px, var(--sticker);
}

.none-box {
  flex: none;
  width: clamp(104px, 28vw, 168px);
}

.none-box :deep(.box-top) {
  background: var(--violet);
  color: #fff;
}

.none-copy {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 20px 24px;
  border-radius: 14px;
  background: var(--card);
}

.none h2 {
  font-size: 2rem;
  line-height: 1.1;
}

.none-copy p {
  color: var(--graphite);
}

.shelf {
  margin-top: 56px;
}

.shelf h2 {
  margin-bottom: 18px;
  font-size: clamp(1.75rem, 3vw, 2.25rem);
  line-height: 1;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-size: var(--t-xs);
  color: var(--graphite);
}

.status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-top: 8px;
}

.badge {
  padding: 2px 10px;
  border-radius: 6px;
  font-size: var(--t-xs);
  font-weight: 900;
}

.note {
  font-size: var(--t-xs);
  color: var(--graphite);
}

.tone-wait .badge {
  background: var(--warn-bg);
  color: var(--warn);
}
.tone-paid .badge {
  background: var(--violet-mist);
  color: var(--violet);
}
.tone-done .badge {
  background: var(--ok-bg);
  color: var(--ok);
}
.tone-refund .badge {
  background: var(--danger-bg);
  color: var(--danger);
}
.tone-closed .badge {
  background: var(--plinth);
  color: var(--graphite);
}
.tone-closed .thumb img {
  opacity: 0.55;
}

.team-toggle {
  padding: 0;
  border: 0;
  background: none;
  color: var(--violet);
  font: inherit;
  font-size: var(--t-xs);
  font-weight: 700;
  cursor: pointer;
}

.team-toggle:hover {
  text-decoration: underline;
}

/* 点击区域外扩，视觉大小不变 */
.team-toggle {
  position: relative;
}

.team-toggle::after {
  content: '';
  position: absolute;
  inset: -11px -8px;
}

.team {
  grid-column: 1 / -1;
}

.side {
  display: grid;
  justify-items: end;
  gap: 12px;
}

.more {
  display: grid;
  justify-items: center;
  gap: 10px;
  margin-top: 28px;
}

.more-error,
.refund-error {
  color: var(--danger);
  font-size: var(--t-sm);
}

.refund-error {
  margin-top: 12px;
}

.end {
  color: var(--graphite);
  font-size: var(--t-sm);
}

@media (max-width: 600px) {
  .order {
    grid-template-columns: 72px minmax(0, 1fr);
    gap: 12px 14px;
    align-items: start;
    padding: 14px;
  }
  .none {
    gap: 16px;
    padding: 22px 14px;
  }
  .none-copy {
    padding: 16px;
  }
  .none h2 {
    font-size: 1.625rem;
  }
  .shelf {
    margin-top: 40px;
  }
  .thumb {
    width: 72px;
    height: 92px;
  }
  .name {
    font-size: 1.3125rem;
  }
  .orders {
    padding-top: 24px;
  }
  .head {
    margin-bottom: 18px;
  }
  .side {
    grid-column: 1 / -1;
    padding-top: 12px;
    border-top: 2px dashed var(--line);
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .side > :first-child {
    margin-right: auto;
  }
}
</style>
