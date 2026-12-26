<script setup lang="ts">
import { focusChip } from '@/utils/focusBack'
import { serverNow } from '@/utils/serverClock'
import { useBackOnline } from '@/composables/useBackOnline'
import { useSlow } from '@/composables/useSlow'
import { RETRY_AWAY_MS, useFreshOnReturn } from '@/composables/useFreshOnReturn'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseModal from '@/components/BaseModal.vue'
import BusyLabel from '@/components/BusyLabel.vue'
import EmptyPanel from '@/components/EmptyPanel.vue'
import GoodsStrip from '@/components/GoodsStrip.vue'
import OrderNo from '@/components/OrderNo.vue'
import OrderTeamPanel from '@/components/OrderTeamPanel.vue'
import { useInvite } from '@/composables/useInvite'
import PriceTag from '@/components/PriceTag.vue'
import ResultBar from '@/components/ResultBar.vue'
import ProductShelf from '@/components/ProductShelf.vue'
import { hadOrderFilter, saveOrderFilter } from '@/utils/orderFilterSeen'
import SkeletonCards from '@/components/SkeletonCards.vue'
import StateBlock from '@/components/StateBlock.vue'
import { usePolling } from '@/composables/usePolling'
import { appConfig } from '@/config/env'
import { findProduct, products } from '@/data/products'
import { api, errorMessage, isApiError, isServerDown } from '@/services'
import { isUnsure } from '@/services/http'
import { submitPayForm } from '@/services/live/payForm'
import { openPayWindow, PAY_WINDOW } from '@/services/live/payWindow'
import { maskUserId } from '@/services/demo/demoApi'
import { useSessionStore } from '@/stores/session'
import { useToastStore } from '@/stores/toast'
import { recall, remember } from '@/utils/pageCache'
import type { Order } from '@/types'
import { ensureTitleFont } from '@/utils/titleFont'
import { canRefund, characterName, formatDateTime, formatPrice, isRefunded, orderStatusView, teamEnded, openSeats } from '@/utils/format'
import { mergeRefreshed } from '@/utils/orderPages'
import { saveBusy } from '@/utils/myTeams'
import { newsLine, nextAwaited, readAwaited, saveAwaited, settledSince } from '@/utils/orderNews'
import { joinedSince, nextJoined, readJoined, saveJoined } from '@/utils/teamJoins'
import { inFilter, orderFilters, type OrderFilter } from '@/utils/orderFilter'
import { nextPins, pinnedFirst, unseen } from '@/utils/orderPin'
import { payDeadline } from '@/utils/payDeadline'
import { payOutcome } from '@/utils/payOutcome'
import { isRefundSlow, nextRefundSeen, readRefundSeen, saveRefundSeen } from '@/utils/refundWatch'
import { clearPendingPayment, readPendingPayment, savePendingPayment } from '@/utils/pendingPayment'
import { revealInDialog } from '@/utils/revealInDialog'

/** 第一次多拿些：后台查几笔都是同样的两条查询，没付的、等人的才能从这里面提到最前 */
const PAGE_SIZE = 20
/** 往下翻时一次多拿几笔 */
const MORE_SIZE = 10
/** 订单多了才给筛选，几笔一眼就看完 */
const FILTER_FROM = 6
/** 商城一次最多给这么多 */
const MAX_SIZE = 50

const session = useSessionStore()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()

// 从商品页返回时先显示刚才的列表（包括“加载更多”出来的），滚动位置才回得去；随后悄悄换新
interface SeenOrders {
  orders: Order[]
  lastId: string | null
  hasMore: boolean
  /** 哪几笔提到了最前：返回时照原样摆，不然位置对了、看到的却是另一笔 */
  pins: string[]
  toggled: Set<string>
  filter: OrderFilter
}
const seen = recall<SeenOrders>('orders')
const orders = ref<Order[]>(seen?.orders ?? [])
const lastId = ref<string | null>(seen?.lastId ?? null)
const hasMore = ref(seen?.hasMore ?? false)
/** 提到最前面的待付款、等人的订单；只影响显示，加载和刷新仍按 orders 的顺序 */
const pins = ref(seen?.pins ?? [])
const filter = ref<OrderFilter>(seen?.filter ?? 'all')
function showAll() {
  filter.value = 'all'
  void focusChip()
}
const filterLabel = computed(() => orderFilters.find((f) => f.id === filter.value)!.label)
/** 要动手的两类写上几笔；更早的还没取完时，拼团中的可能不止这些 */
const todoCount = computed(() => {
  const count = (f: OrderFilter) => orders.value.filter((o) => inFilter(o, f, clock.value)).length
  const team = count('team')
  return { pay: count('pay') || '', team: team ? `${team}${hasMore.value ? '+' : ''}` : '' } as Partial<Record<OrderFilter, string | number>>
})
const canFilter = computed(() => orders.value.length >= FILTER_FROM || hasMore.value || filter.value !== 'all')
/** 上次有筛选按钮：加载时就摆着，也能先选好 */
const hadFilter = hadOrderFilter()
const listed = computed(() => pinnedFirst(orders.value, pins.value).filter((o) => inFilter(o, filter.value, clock.value)))
const state = ref<'loading' | 'ready' | 'error'>(seen ? 'ready' : 'loading')
const loadingMore = ref(false)
const loadError = ref('')
const moreError = ref('')

const isDemo = appConfig.mode === 'demo'
const refundTarget = ref<Order | null>(null)
const refunding = ref(false)
const refundSlowly = useSlow(refunding)
/** 退单没等到结果，正在看订单变了没有 */
const rechecking = ref(false)
// 弹窗矮的时候（手机横屏）提示可能在按钮后面，滚出来给人看见
const refundLine = ref<HTMLElement | null>(null)
watch(refundLine, revealInDialog)
const refundError = ref('')
/** 退单没等到结果的那笔，定时查到它变了为止；checked 是之后有没有查成过 */
const unsure = ref<{ order: Order; checked: boolean } | null>(null)

const pendingPay = ref(readPendingPayment())

// 支付宝付款后带着订单号跳回来：付款通知可能晚几秒到，先等结果，别让人以为没付上又付一次。
// 地址里的参数只决定显示什么，付没付款以服务器返回的订单状态为准
const returned = String(route.query.out_trade_no ?? '')
const justPaid = ref(/^[\w-]{6,64}$/.test(returned))
const invite = useInvite()
/** 判断队伍到没到期用的时间，到点才更新 */
const clock = ref(serverNow())
const paidOrder = ref<Order | null>(null)
/** 顶上的付款结果跟着订单走：朋友陆续加入、凑齐或到期都会变 */
const paid = computed(() => {
  if (!paidOrder.value) return null
  const o = orders.value.find((x) => x.orderId === paidOrder.value?.orderId) ?? paidOrder.value
  const r = payOutcome(o, clock.value)
  return { ...r, order: o }
})
// 支付页是新开的窗口，付完可以直接关掉
const inPayWindow = window.name === PAY_WINDOW
if (justPaid.value) {
  pendingPay.value = { productId: '', since: serverNow(), orderId: returned }
  savePendingPayment(pendingPay.value)
}

function isConfirming(o: Order) {
  return justPaid.value && isUnpaid(o) && pendingPay.value?.orderId === o.orderId
}

/** 正在等哪一笔：写明是什么、多少钱，好几笔没付时不会弄混 */
const pendingOrder = computed(() => orders.value.find((o) => o.orderId === pendingPay.value?.orderId))

const pendingBox = ref<HTMLElement | null>(null)

function stopWaiting() {
  clearPendingPayment()
  pendingPay.value = null
  justPaid.value = false
}

// 继续付款
const paying = ref<string | null>(null)
const cashier = ref<Order | null>(null)
const cashierBusy = ref(false)
/** 点的是付款还是取消，转圈就放在哪个按钮上 */
const settling = ref<'confirm' | 'cancel' | null>(null)
const cashierError = ref('')

function isUnpaid(o: Order) {
  return o.status === 'PAY_WAIT' || o.status === 'CREATE'
}

// 还能付多久：按分钟显示，十几秒走一次就够
const tick = ref(serverNow())
const ticker = setInterval(() => {
  tick.value = serverNow()
  // 时限刚过的几分钟里商城会把订单关掉，停在页面上时跟着变
  const since = (o: Order) => tick.value - o.orderTime - appConfig.payTimeoutMinutes * 60_000
  const closing = appConfig.payTimeoutMinutes > 0 && orders.value.some((o) => isUnpaid(o) && since(o) > 0 && since(o) < 5 * 60_000)
  if (closing && !document.hidden && !loadingMore.value && state.value === 'ready') refreshLoaded().catch(() => undefined)
}, 15_000)
onBeforeUnmount(() => clearInterval(ticker))
watch(orders, (list, before) => {
  // 刚收到回信，手机时间不准的这时才对准
  tick.value = clock.value = serverNow()
  // 翻页翻出来的、已经摆在下面的都不提，正看着的内容不会往下跳
  if (!loadingMore.value) pins.value = nextPins(pins.value, unseen(list, before), appConfig.payTimeoutMinutes, tick.value)
}, { flush: 'sync' })

// 等到结果的订单（成团、没凑齐退款、退款到账）：离开期间变的，回来也要说一声
const newsIds = ref<string[]>([])
let awaited = readAwaited()
const thisYear = `${new Date().getFullYear()}-`
const refundSeen = ref(readRefundSeen())
const refundSlow = (o: Order) => isRefundSlow(o, refundSeen.value, tick.value)
let firstLook = !seen
const news = computed(() =>
  newsIds.value
    .filter((id) => id !== paidOrder.value?.orderId)
    .flatMap((id) => orders.value.find((o) => o.orderId === id) ?? [])
    .map((o) => ({ order: o, ...newsLine(o) })),
)
watch(orders, (list) => {
  const fresh = settledSince(awaited, list, firstLook).map((o) => o.orderId)
  firstLook = false
  if (fresh.length) newsIds.value = [...new Set([...fresh, ...newsIds.value])]
  awaited = nextAwaited(awaited, list)
  saveAwaited(awaited)
  if (session.user) saveBusy(session.user.userId, list)
  refundSeen.value = nextRefundSeen(refundSeen.value, list)
  saveRefundSeen(refundSeen.value)
})

// 朋友付款加入、还没凑齐：说一声，并在队伍里标出是谁；离开期间加入的回来也标
let joined = readJoined()
const fresh = ref(new Map<string, string[]>())
watch(orders, (list) => {
  const news = joinedSince(joined, list)
  joined = nextJoined(joined, list)
  saveJoined(joined)
  if (!news.length) return
  const next = new Map(fresh.value)
  for (const n of news) next.set(n.order.orderId, [...(next.get(n.order.orderId) ?? []), ...n.labels])
  fresh.value = next
  // 刚付完款的那笔，顶上的结果条自己会变
  const told = news.filter((n) => n.order.orderId !== paidOrder.value?.orderId)
  if (told.length > 1) toast.show(`${told.length} 个拼团有朋友加入了`, 'success')
  else if (told.length) {
    const { order, labels } = told[0]
    toast.show(`“${titleOf(order).name}”又有 ${labels.length} 人付款加入，${openSeats(order.team!) ? `还差 ${openSeats(order.team!)} 人` : `就等 ${order.team!.targetCount - order.team!.completeCount} 人付款`}`, 'success')
  }
})

/** 商城说已经付不了的订单（过了时限、拼团结束了）：列表里还没关，但不能再让人去付 */
const unpayable = ref(new Map<string, string>())
const payLeft = (o: Order) => (unpayable.value.has(o.orderId) ? null : payDeadline(o, appConfig.payTimeoutMinutes, tick.value))
const canPay = (o: Order) => isUnpaid(o) && !isConfirming(o) && !teamEnded(o, clock.value) && !unpayable.value.has(o.orderId)
function noteOf(o: Order) {
  if (isUnpaid(o) && !teamEnded(o, clock.value)) return unpayable.value.get(o.orderId) ?? payLeft(o)?.text ?? orderStatusView(o, clock.value).note
  // 还没开始退的，买家自己申请就能马上退
  if (refundSlow(o)) return o.status === 'PAY_SUCCESS' ? '自动退款比平时慢，可以点“申请退单”' : '退款比平时慢，还在继续处理'
  const note = orderStatusView(o, clock.value).note
  if (isDemo && o.status === 'WAIT_REFUND') return note?.replace('几分钟', '几秒钟')
  // 演示站没有真的付过钱
  return isRefunded(o) && appConfig.mode === 'live' ? `${note?.replace(/，已原路退回$/, '')}，支付宝账单里可查` : note
}
/** 没凑齐、正在退的：不用等钱到账，可以再开一团 */
const expiredRefund = (o: Order) => o.status === 'WAIT_REFUND' && !!o.closeReason?.includes('到期')
/** 窄屏上按钮已经说清楚的说明不重复；付款时限要一直看得到 */
function isSpare(o: Order) {
  return isUnpaid(o) && !teamEnded(o, clock.value) && !payLeft(o) && !unpayable.value.has(o.orderId)
}

/** 去付款被拒：已经付过是好消息，和刚付完一样亮出结果；付不了的收起按钮、写明原因 */
async function onPayRefused(o: Order, e: unknown) {
  const code = isApiError(e) ? e.code : undefined
  // 订单状态可能已经变化（已付款、已超时关闭），刷新一次
  await refreshLoaded().catch(() => undefined)
  const latest = orders.value.find((x) => x.orderId === o.orderId)
  if (code === 'ORDER_PAID') {
    if (latest && !isUnpaid(latest)) {
      paidOrder.value = latest
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else toast.show('这笔订单已经付过款，状态马上更新。', 'success')
    return
  }
  if (code === 'ORDER_CLOSED' || code === 'TEAM_ENDED') {
    if (latest && isUnpaid(latest))
      unpayable.value = new Map(unpayable.value).set(o.orderId, code === 'TEAM_ENDED' ? '拼团已结束，不用再付款；取消后可以重新下单' : '已过付款时限，可以重新下单')
    toast.show(code === 'TEAM_ENDED' ? '拼团已经结束，不用再付款。' : '已过付款时限，可以重新下单。', 'info')
    return
  }
  toast.show(errorMessage(e), 'error', undefined, 'pay')
}

async function payOrder(o: Order) {
  if (!session.user || paying.value) return
  paying.value = o.orderId
  toast.clear('pay')
  // 真实模式：在点击当下打开支付窗口，避免被浏览器拦截
  const payWindow = api.mode === 'live' ? openPayWindow() : null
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
    } else {
      // 弹窗被拦截：当前页跳转支付，付款后支付宝会跳回订单页；按返回时手机可能原样恢复这一页，等待提示也要在
      submitPayForm(res.form)
    }
    pendingPay.value = pending
    // 从下面的订单点的：等待提示在屏幕外，滚出来，付完切回来第一眼就看到
    await nextTick()
    pendingBox.value?.scrollIntoView({ block: 'nearest' })
  } catch (e) {
    payWindow?.close()
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    // 没连上：马上说，不等刷新列表。支付页没打开，钱没有动过
    if (isApiError(e) && (e.kind === 'network' || e.kind === 'timeout')) {
      toast.show('没有连上服务器，支付页没打开，这次没有扣款。网络好了再点“去付款”。', 'error', undefined, 'pay')
      return
    }
    if (isServerDown(e)) {
      toast.show('服务暂时出了故障，支付页没打开，这次没有扣款。请稍后再点“去付款”。', 'error', undefined, 'pay')
      return
    }
    await onPayRefused(o, e)
  } finally {
    paying.value = null
  }
}

async function settleCashier(action: 'confirm' | 'cancel') {
  const target = cashier.value
  if (!target || !session.user || cashierBusy.value) return
  cashierBusy.value = true
  settling.value = action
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
    settling.value = null
  }
}

// 拼团进度面板：付了款、在等人的默认展开，其余按需点开。没付款时先收着，只突出“去付款”
const toggled = ref(seen?.toggled ?? new Set<string>())
/** 退款或关闭的订单已经不在队伍里：不再显示队伍，更不能喊朋友来 */
function inTeam(o: Order) {
  return !!o.team && o.status !== 'CLOSE' && o.status !== 'WAIT_REFUND'
}
function teamOpenByDefault(o: Order) {
  return inTeam(o) && o.team?.state === 'open' && !isUnpaid(o)
}
/** 付款前后分开记：付款前点开过，付完照样展开 */
const toggleKey = (o: Order) => (isUnpaid(o) ? `${o.orderId}:unpaid` : o.orderId)
function isTeamShown(o: Order) {
  return inTeam(o) && teamOpenByDefault(o) !== toggled.value.has(toggleKey(o))
}
function toggleTeam(o: Order) {
  const next = new Set(toggled.value)
  const key = toggleKey(o)
  if (next.has(key)) next.delete(key)
  else next.add(key)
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
    saveOrderFilter(canFilter.value)
    settlePending()
    // 地址里的订单号不是这个账号的，就不等了
    if (justPaid.value && !orders.value.some(isConfirming)) stopWaiting()
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    loadError.value = errorMessage(e)
    state.value = 'error'
  }
}

/** 显示着刚才的列表，去换成最新的；换不成就说一声 */
const outdated = ref(false)
async function refreshSeen() {
  try {
    await refreshLoaded()
    outdated.value = false
    toast.clear('stale')
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    outdated.value = true
    toast.show('没能更新，显示的是刚才的订单。', 'error', undefined, 'stale')
  }
}
const owner = session.user?.userId
onBeforeUnmount(() => {
  // 换了账号的，不把上一个人的订单记到新账号名下
  if (state.value !== 'ready' || !session.user || session.user.userId !== owner) return
  remember('orders', { orders: orders.value, lastId: lastId.value, hasMore: hasMore.value, pins: pins.value, toggled: toggled.value, filter: filter.value } satisfies SeenOrders)
})

useBackOnline(() => {
  if (moreError.value) loadMore()
  if (state.value === 'error') loadFirst()
  else if (outdated.value) refreshSeen()
})

useFreshOnReturn(() => {
  // 有订单在等结果时，轮询自己会马上查一次
  if (state.value === 'ready' && !loadingMore.value && !watcher.isActive()) refreshLoaded().catch(() => undefined)
})
useFreshOnReturn(() => state.value === 'error' && loadFirst(), RETRY_AWAY_MS)

async function loadMore() {
  if (!session.user || loadingMore.value || !hasMore.value) return
  const pressed = moreBox.value?.contains(document.activeElement)
  loadingMore.value = true
  moreError.value = ''
  try {
    const page = await api.listOrders(session.user, lastId.value, filter.value === 'all' ? MORE_SIZE : MAX_SIZE)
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
  // 全加载完，按钮就没了：焦点落在“已显示全部订单”上，不掉回页面开头
  await nextTick()
  if (pressed && !hasMore.value && document.activeElement === document.body) moreBox.value?.querySelector<HTMLElement>('.end')?.focus({ preventScroll: true })
}

// 快翻到底时自己接着加载；没加载出来就停下，等人点重试
const moreBox = ref<HTMLElement | null>(null)
let nearEnd: IntersectionObserver | undefined
watch(
  [moreBox, hasMore, loadingMore, moreError],
  () => {
    nearEnd?.disconnect()
    if (!moreBox.value || !hasMore.value || loadingMore.value || moreError.value) return
    nearEnd = new IntersectionObserver((seen) => seen.some((x) => x.isIntersecting) && loadMore(), { rootMargin: '0px 0px 600px' })
    nearEnd.observe(moreBox.value)
  },
  { flush: 'post' },
)
onBeforeUnmount(() => nearEnd?.disconnect())

/** 等待中的那笔订单有结果了就收尾 */
function settlePending() {
  const pending = pendingPay.value
  if (!pending) return
  const settled = orders.value.find(
    (o) => (pending.orderId ? o.orderId === pending.orderId : o.productId === pending.productId && o.orderTime >= pending.since - 60_000) && !isUnpaid(o),
  )
  if (!settled) return
  // 付完才发现团已经结束：钱付过又退了，不能说成没付
  const refunded = settled.status === 'WAIT_REFUND' || isRefunded(settled)
  const showBanner = refunded || (justPaid.value && settled.status !== 'CLOSE')
  stopWaiting()
  if (showBanner) paidOrder.value = settled
  else if (settled.status === 'CLOSE') toast.show('支付未完成，订单已关闭。', 'info')
  else toast.show('付款结果已确认。', 'success')
}

/** 静默刷新已加载的订单（用于退款处理中、待确认支付） */
async function refreshLoaded(): Promise<boolean> {
  if (!session.user) return true
  const size = Math.min(MAX_SIZE, Math.max(PAGE_SIZE, orders.value.length))
  const page = await api.listOrders(session.user, null, size)
  const waiting = new Set(orders.value.filter((o) => o.status === 'WAIT_REFUND').map((o) => o.orderId))
  const merged = mergeRefreshed({ orders: orders.value, lastId: lastId.value, hasMore: hasMore.value }, page)
  orders.value = merged.orders
  const back = page.orders.filter((o) => waiting.has(o.orderId) && isRefunded(o) && !newsIds.value.includes(o.orderId))
  // 刚说完“正在原路退回”就退到了：那条收掉，只留结果
  back.forEach((o) => toast.clear(`refund${o.orderId}`))
  if (back.length) toast.show(`¥${formatPrice(back.reduce((sum, o) => sum + o.payAmount, 0))} 已原路退回`, 'success')
  followRefundTarget()
  lastId.value = merged.lastId
  hasMore.value = merged.hasMore
  settlePending()
  return !needsWatching.value
}

const needsWatching = computed(
  () =>
    !!pendingPay.value ||
    !!unsure.value ||
    orders.value.some((o) => o.status === 'WAIT_REFUND' || (o.status === 'PAY_SUCCESS' && !!o.team)),
)
const watcher = usePolling(refreshLoaded, api.mode === 'demo' || justPaid.value ? 3000 : 8000, 10 * 60_000)
watch(needsWatching, (v) => (v ? watcher.start() : watcher.stop()))

// 停在页面上时队伍到期了：当场换掉“去付款”，再问一次服务器
let deadline: ReturnType<typeof setTimeout> | undefined
watch(
  [orders, clock],
  () => {
    clearTimeout(deadline)
    const ends = orders.value.flatMap((o) => (o.team?.state === 'open' && o.team.validEndTime > serverNow() ? [o.team.validEndTime] : []))
    if (!ends.length) return
    // 超过 24 天的定时器会立刻触发，封顶后到点再排
    deadline = setTimeout(
      () => {
        clock.value = serverNow()
        if (Math.min(...ends) <= clock.value && !loadingMore.value) refreshLoaded().catch(() => undefined)
      },
      Math.min(86_400_000, Math.min(...ends) - serverNow() + 50),
    )
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(deadline))

function askRefund(order: Order) {
  unsure.value = null
  refundError.value = ''
  refundTarget.value = order
}

/** 确认框开着的时候订单可能变了：说明跟着变；已经不用退了就关掉 */
function followRefundTarget() {
  if (refunding.value) return
  const asked = unsure.value
  const now = asked && orders.value.find((o) => o.orderId === asked.order.orderId)
  if (asked && now && refundTaken(now)) {
    // 刚才那次其实受理了，关掉了确认框也说一声
    unsure.value = null
    refundTarget.value = null
    toastRefund(asked.order, now.status)
    return
  }
  if (asked && !asked.checked) {
    unsure.value = { ...asked, checked: true }
    if (refundTarget.value) refundError.value = '重新连上了，看起来还没提交上。可以再点一次，不会重复处理。'
  }
  const target = refundTarget.value
  if (!target) return
  const latest = orders.value.find((o) => o.orderId === target.orderId)
  if (!latest) return
  if (canRefund(latest)) {
    refundTarget.value = latest
    return
  }
  refundTarget.value = null
  toast.show(latest.status === 'WAIT_REFUND' ? '这笔订单已经在退款了' : '这笔订单已经关闭', 'info')
}

function toastRefund(before: Order, status: Order['status']) {
  if (status === 'CLOSE') return toast.show(canceling(before) ? '订单已取消，没有扣款' : `¥${formatPrice(before.payAmount)} 已原路退回`, 'success')
  toast.show(canceling(before) ? '这笔订单刚刚付过款，已转为退款' : `已提交退单，¥${formatPrice(before.payAmount)} 正在原路退回`, 'success', undefined, `refund${before.orderId}`)
}

/** 退单受理了：在退款，或者已经关闭。只是刚好成团、刚付过款的不算 */
const refundTaken = (o: Order) => o.status === 'WAIT_REFUND' || o.status === 'CLOSE'
async function doRefund() {
  const target = refundTarget.value
  if (!target || !session.user || refunding.value) return
  refunding.value = true
  refundError.value = ''
  unsure.value = null
  try {
    const status = await api.refund(session.user, target.orderId)
    orders.value = orders.value.map((o) =>
      o.orderId === target.orderId
        ? { ...o, status, closeReason: status === 'CLOSE' ? '已取消订单' : o.closeReason }
        : o,
    )
    toastRefund(target, status)
    refundTarget.value = null
    // 退款常常几秒内就到账，早点看一眼最终状态
    setTimeout(() => refreshLoaded().catch(() => undefined), 1500)
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') {
      refundTarget.value = null
      return onUnauthorized()
    }
    const lost = isUnsure(e)
    const failed = isApiError(e) && e.code === 'REFUND_FAILED'
    if (lost || failed || (isApiError(e) && (e.kind === 'http' || e.code === 'REFUND_REFUSED'))) {
      // 没等到结果不等于没受理：看一眼订单现在的状态
      rechecking.value = true
      const checked = await refreshLoaded().then(() => true, () => false)
      const now = orders.value.find((o) => o.orderId === target.orderId)
      if (now && refundTaken(now)) {
        toastRefund(target, now.status)
        refundTarget.value = null
        return
      }
      // 等的工夫成团了：确认框里的说明跟着换
      if (now) refundTarget.value = now
      if (lost) {
        // 可能晚一点才受理，接着查；关掉确认框也查
        unsure.value = { order: now ?? target, checked }
        watcher.start()
        refundError.value = checked ? '没有等到结果，看起来还没提交上。再点一次就行，不会重复处理。' : '没有等到结果。连上后会自动核对，也可以再点一次，不会重复处理。'
        return
      }
    }
    // 没凑齐的，买家不点系统也在一遍遍地退
    const auto = failed && !canceling(target) && teamEnded(target, clock.value) && target.status === 'PAY_SUCCESS'
    refundError.value = auto ? '退单这次没有成功，订单没有变。系统会继续自动退款，你也可以过几分钟再试，不会重复退款。' : errorMessage(e)
  } finally {
    refunding.value = false
    rechecking.value = false
  }
}

const canceling = (o: Order | null) => o?.status === 'PAY_WAIT' || o?.status === 'CREATE'
const refundIsCancel = computed(() => canceling(refundTarget.value))
/** 退单对拼团的影响，按队伍现在的状态说 */
const refundTeamNote = computed(() => {
  const o = refundTarget.value
  if (!o?.team) return ''
  if (o.status === 'DEAL_DONE' || o.team.state === 'done') return '已经成团，不影响其他人。'
  if (teamEnded(o, clock.value)) return refundIsCancel.value ? '' : refundSlow(o) ? '拼团到期没凑齐，自动退款还没开始，申请后马上处理。' : '拼团到期没凑齐，不申请也会自动退款。'
  return '名额会让出来，要再参加得重新下单。'
})

function thumbOf(order: Order) {
  return order.productId ? findProduct(order.productId)?.images[0] : undefined
}

// 微信用户的显示名里已经带了脱敏 ID，不再重复
const accountLabel = computed(() => {
  const u = session.user
  if (!u) return ''
  return u.displayName.includes('*') ? u.displayName : `${u.displayName}（${maskUserId(u.userId)}）`
})

/** 商品名拆成系列和角色两行；对不上本地商品资料时整行显示 */
// 已经下架、前端不认识的商品，名字用的是后端给的字
watch(orders, (list) => ensureTitleFont(list.map((o) => o.productName).join('')))

const productLines = [...new Set(products.map((p) => p.name.slice(0, -characterName(p).length).trim()))].filter(Boolean)
function titleOf(order: Order) {
  const p = order.productId ? findProduct(order.productId) : undefined
  const name = p && characterName(p)
  if (!name || !order.productName.endsWith(name)) {
    // 商城里已经没有的商品：认得出系列名就同样分成两行
    const line = productLines.find((l) => order.productName.startsWith(`${l} `)) ?? ''
    return { line, name: order.productName.slice(line.length).trim() }
  }
  return { line: order.productName.slice(0, -name.length).trim(), name }
}

/** 大屏上订单在左、货架在右；没有订单时不分栏 */
const split = computed(() => state.value === 'loading' || (state.value === 'ready' && orders.value.length > 0))

// 还没买过的排前面
const suggestions = computed(() => {
  const bought = new Set(orders.value.map((o) => o.productId))
  return [...products].sort((a, b) => Number(bought.has(a.id)) - Number(bought.has(b.id))).slice(0, 4)
})

onMounted(async () => {
  // 支付宝带回来的一长串参数用完就从地址栏去掉
  if (returned) router.replace({ path: route.path })
  await (seen && !justPaid.value ? refreshSeen() : loadFirst())
  if (needsWatching.value) watcher.start()
})
</script>

<template>
  <section class="container orders" :class="{ split }">
    <header class="head">
      <h1>我的订单</h1>
      <p v-if="session.user" class="who">{{ accountLabel }}</p>
    </header>

    <div class="mainline">
      <div v-if="pendingPay" ref="pendingBox" class="pending">
        <span class="spinner" aria-hidden="true" />
        <div class="wait" role="status">
          <strong>{{ justPaid ? '正在确认付款结果' : '等你在支付宝付款' }}</strong>
          <p v-if="pendingOrder" class="what">{{ titleOf(pendingOrder).name }} <b class="num">¥{{ formatPrice(pendingOrder.payAmount) }}</b></p>
          <p>{{ justPaid ? '通常只要几秒，这里会自动更新，不用重复付款。' : '付完这里会自动更新。支付页打不开，或提示“用户未登录”，重新打开一次就行。' }}</p>
        </div>
        <div class="wait-acts">
          <button v-if="!justPaid && pendingOrder && canPay(pendingOrder)" type="button" class="btn btn-secondary btn-small" :disabled="!!paying" :aria-busy="!!paying" @click="payOrder(pendingOrder)">
            <BusyLabel :busy="!!paying" text="正在打开">重新打开支付页</BusyLabel>
          </button>
          <button type="button" class="btn btn-quiet btn-small" @click="stopWaiting">不再等待</button>
        </div>
      </div>

      <ResultBar v-if="paid" :tone="paid.tone" @close="paidOrder = null">
        <!-- 还差几人最要紧，和付款成功写在同一句里 -->
        <strong>{{ paid.title }}{{ paid.lead ? `，${paid.lead}` : '' }}</strong><br />
        {{ paid.detail }}<template v-if="inPayWindow">这个页面可以关掉了。</template>
        <template v-if="paid.waiting && paid.order.team && paid.order.productId" #action>
          <button
            type="button"
            class="btn btn-primary btn-small"
            @click="invite(paid.order.productId, paid.order.team.teamId, { ...paid.order.team, price: paid.order.payAmount })"
          >
            邀请朋友
          </button>
        </template>
        <template v-else-if="paid.tone === 'closed' && thumbOf(paid.order)" #action>
          <RouterLink :to="`/products/${paid.order.productId}`" class="btn btn-secondary btn-small">重新下单</RouterLink>
        </template>
      </ResultBar>

      <ResultBar v-if="news.length === 1 && state === 'ready'" :tone="news[0].good ? 'success' : 'closed'" @close="newsIds = []">
        <strong>{{ news[0].title }}</strong><br />
        “{{ titleOf(news[0].order).name }}”{{ news[0].detail }}
        <template v-if="!news[0].good && thumbOf(news[0].order)" #action>
          <RouterLink :to="`/products/${news[0].order.productId}`" class="btn btn-secondary btn-small">重新下单</RouterLink>
        </template>
      </ResultBar>
      <!-- 好几笔：有成有退，逐笔标出来，不用一个对勾盖过去 -->
      <ResultBar v-else-if="news.length && state === 'ready'" :tone="news.every((n) => n.good) ? 'success' : 'closed'" :icon="false" @close="newsIds = []">
        <strong>{{ news.length }} 笔订单有结果了</strong>
        <ul class="news">
          <li v-for="n in news" :key="n.order.orderId">
            <svg :class="{ good: n.good }" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
              <circle cx="24" cy="24" r="22" fill="currentColor" />
              <path :d="n.good ? 'M14 25l7 7 13-15' : 'M16 24h16'" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span><b>{{ titleOf(n.order).name }}</b> {{ n.title }}</span>
          </li>
        </ul>
      </ResultBar>

      <div v-if="state === 'loading' ? hadFilter : state === 'ready' && orders.length && canFilter" class="chips" role="group" aria-label="按状态筛选订单">
        <button v-for="f in orderFilters" :key="f.id" type="button" class="chip" :aria-pressed="filter === f.id" @click="filter = f.id">
          {{ f.label }}<span v-if="todoCount[f.id]" class="num">{{ todoCount[f.id] }}</span>
        </button>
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
      <EmptyPanel v-else-if="orders.length === 0" title="还没有订单" detail="挑一件喜欢的手办，发起拼团或者单独购买。">
        <RouterLink to="/" class="btn btn-primary">去逛逛</RouterLink>
      </EmptyPanel>

      <template v-else>
        <p v-if="!listed.length && !hasMore" class="nothing" role="status">
          没有{{ filterLabel }}的订单。<button type="button" class="btn btn-quiet" @click="showAll">看全部订单</button>
        </p>
        <ul v-if="listed.length" class="list">
          <li v-for="o in listed" :key="o.orderId" class="order" :class="[`tone-${isConfirming(o) ? 'paid' : orderStatusView(o, clock).tone}`, { slim: !isUnpaid(o), again: expiredRefund(o) }]">
            <RouterLink v-if="thumbOf(o)" :to="`/products/${o.productId}`" class="thumb" tabindex="-1" aria-hidden="true">
              <img :src="thumbOf(o)!.src" :style="{ backgroundImage: thumbOf(o)!.preview }" alt="" width="96" height="96" loading="lazy" />
            </RouterLink>
            <!-- 商城里已经没有这件商品：一只空盒 -->
            <div v-else class="thumb gone" aria-hidden="true">
              <svg viewBox="0 0 32 40"><rect x="2" y="2" width="28" height="36" rx="4" /><path d="M2 10h28" /><rect x="7" y="15" width="18" height="18" rx="2" /></svg>
            </div>
            <div class="main">
              <p class="name">
                <RouterLink v-if="thumbOf(o)" :to="`/products/${o.productId}`">
                  <span v-if="titleOf(o).line" class="line">{{ titleOf(o).line }} </span>{{ titleOf(o).name }}
                </RouterLink>
                <template v-else><span v-if="titleOf(o).line" class="line">{{ titleOf(o).line }} </span>{{ titleOf(o).name }}</template>
              </p>
              <p class="meta">
                <time :datetime="new Date(o.orderTime).toISOString()"><span :class="{ 'this-year': formatDateTime(o.orderTime).startsWith(thisYear) }">{{ formatDateTime(o.orderTime).slice(0, 5) }}</span>{{ formatDateTime(o.orderTime).slice(5) }}</time>
                <OrderNo :value="o.orderId" />
              </p>
              <p class="status">
                <span class="badge">{{ isConfirming(o) ? '确认付款中' : orderStatusView(o, clock).label }}</span>
                <span v-if="noteOf(o) && !isConfirming(o)" class="note" :class="{ spare: isSpare(o), soon: payLeft(o)?.soon, slow: refundSlow(o) }">{{ noteOf(o) }}</span>
                <button
                  v-if="inTeam(o)"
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
              <div class="acts">
                <button
                  v-if="canPay(o)"
                  type="button"
                  class="btn btn-small"
                  :class="payLeft(o)?.minutes === 0 ? 'btn-secondary pay' : 'btn-primary pay'"
                  :disabled="!!paying"
                  :aria-busy="paying === o.orderId"
                  @click="payOrder(o)"
                >
                  <BusyLabel :busy="paying === o.orderId" text="正在打开" compact>去付款</BusyLabel>
                </button>
                <button
                  v-if="canRefund(o) && !isConfirming(o)"
                  type="button"
                  class="btn btn-quiet btn-small undo"
                  @click="askRefund(o)"
                >
                  {{ o.status === 'PAY_WAIT' || o.status === 'CREATE' ? '取消订单' : '申请退单' }}
                </button>
                <RouterLink v-if="(o.status === 'CLOSE' || unpayable.has(o.orderId) || expiredRefund(o) || (isUnpaid(o) && teamEnded(o, clock))) && thumbOf(o)" :to="`/products/${o.productId}`" class="btn btn-secondary btn-small">
                  重新下单
                </RouterLink>
              </div>
            </div>
            <OrderTeamPanel
              v-if="o.team && isTeamShown(o)"
              :id="`team-${o.orderId}`"
              class="team"
              :team="o.team"
              :product-id="o.productId"
              :price="o.payAmount"
              :fresh="fresh.get(o.orderId)"
            />
          </li>
        </ul>

        <div ref="moreBox" class="more">
          <p v-if="moreError" class="more-error" role="alert">{{ moreError }}</p>
          <button v-if="hasMore" type="button" class="btn btn-secondary" :disabled="loadingMore" :aria-busy="loadingMore" @click="loadMore">
            <span v-if="loadingMore" class="spinner" aria-hidden="true" />
            {{ loadingMore ? (filter === 'all' ? '正在加载' : `正在找更早的${filterLabel}订单`) : moreError ? '重试加载更多' : '加载更多' }}
          </button>
          <p v-else-if="listed.length" class="end" role="status" tabindex="-1">{{ filter === 'all' ? '已显示全部订单' : `${filterLabel}的订单共 ${listed.length} 笔` }}</p>
        </div>
      </template>

    </div>

    <section v-if="state === 'ready'" class="shelf" aria-labelledby="shelf-title">
      <h2 id="shelf-title">{{ orders.length ? '再逛逛货架' : '从这几件挑起' }}</h2>
      <ProductShelf :products="suggestions" />
    </section>

    <BaseModal :open="!!cashier" title="模拟收银台" :locked="cashierBusy" @close="cashier = null">
      <GoodsStrip v-if="cashier" :image="thumbOf(cashier)" v-bind="titleOf(cashier)" :price="cashier.payAmount" />
      <p class="dialog-note">这是模拟收银台，不会产生真实扣款。</p>
      <p v-if="cashierError" class="refund-error" role="alert">{{ cashierError }}</p>
      <template #actions>
        <button type="button" class="btn btn-secondary" :disabled="cashierBusy" :aria-busy="settling === 'cancel'" @click="settleCashier('cancel')">
          <BusyLabel :busy="settling === 'cancel'" text="正在取消">取消支付</BusyLabel>
        </button>
        <button type="button" class="btn btn-primary" :disabled="cashierBusy" :aria-busy="settling === 'confirm'" data-autofocus @click="settleCashier('confirm')">
          <BusyLabel :busy="settling === 'confirm'" text="正在支付">确认支付 ¥{{ cashier ? formatPrice(cashier.payAmount) : '' }}</BusyLabel>
        </button>
      </template>
    </BaseModal>

    <BaseModal
      :open="!!refundTarget"
      :title="refundIsCancel ? '取消这笔订单？' : '申请退单？'"
      :locked="refunding"
      @close="refundTarget = null"
    >
      <template v-if="refundTarget">
        <GoodsStrip :image="thumbOf(refundTarget)" v-bind="titleOf(refundTarget)" :price="refundTarget.payAmount" />
        <p v-if="refundIsCancel" class="dialog-note">订单还没付款，取消后直接关闭，不会扣款。<br v-if="refundTeamNote" />{{ refundTeamNote }}</p>
        <!-- 退单前最想知道的几件事，一行一件 -->
        <dl v-else class="refund-facts">
          <div>
            <dt>退多少</dt>
            <dd><strong>¥{{ formatPrice(refundTarget.payAmount) }}</strong>，原路退回付款账户</dd>
          </div>
          <div>
            <dt>多久到</dt>
            <dd v-if="isDemo">几秒钟（演示订单，没有真的扣过钱）</dd>
            <dd v-else>一般几分钟<small>银行卡付的，银行可能晚几天入账</small></dd>
          </div>
          <div v-if="refundTeamNote">
            <dt>拼团</dt>
            <dd>{{ refundTeamNote.replace(/。$/, '') }}</dd>
          </div>
        </dl>
      </template>
      <p v-if="rechecking || refundSlowly" ref="refundLine" class="refund-wait" role="status">{{ rechecking ? '没有等到结果，正在核对这笔订单处理了没有。' : '网络有点慢，还在等结果，请不要关闭页面。' }}</p>
      <p v-if="refundError" ref="refundLine" class="refund-error" role="alert">{{ refundError }}</p>
      <template #actions>
        <button type="button" class="btn btn-secondary" :disabled="refunding" data-autofocus @click="refundTarget = null">
          保留订单
        </button>
        <button type="button" class="btn btn-primary" :disabled="refunding" :aria-busy="refunding" @click="doRefund">
          <span v-if="refunding" class="spinner" aria-hidden="true" />
          {{ rechecking ? '正在核对' : refunding ? '正在提交' : refundError ? '再试一次' : refundIsCancel ? '取消订单' : '确认退单' }}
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
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 4px 14px;
  align-items: center;
  margin-bottom: 20px;
  padding: 14px 18px;
  border-radius: var(--r-plinth);
  background: var(--violet-mist);
  color: var(--violet);
}

.news {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.news li {
  display: flex;
  gap: 8px;
  padding: 3px 0;
}

.news svg {
  flex: none;
  margin-top: 0.15em;
  color: var(--graphite);
}

.news svg.good {
  color: var(--ok);
}

.news b {
  margin-right: 4px;
}

.wait {
  color: var(--ink);
  font-size: var(--t-sm);
}

.wait strong {
  font-size: 1rem;
  font-weight: 900;
}

.wait .what .num {
  margin-left: 6px;
  font-size: 1.0625rem;
  font-weight: 400;
}

.wait-acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}

/* 手机上按钮另起一行，说明用满整行 */
@media (max-width: 45em) {
  .pending {
    grid-template-columns: auto minmax(0, 1fr);
    padding: 14px 16px;
  }
  .pending > .spinner {
    align-self: start;
    margin-top: 0.25em;
  }
  .wait-acts {
    grid-column: 1 / -1;
    justify-content: space-between;
    margin-top: 8px;
  }
  .wait-acts > :only-child {
    margin-left: auto;
  }
}

/* 和首页的分类筛选同一种样子 */
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 16px;
}

.chip {
  height: max(40px, 2.5rem);
  padding: 0 16px;
  border: 2px solid var(--stroke);
  border-radius: 10px;
  background: var(--card);
  font-size: var(--t-sm);
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: transform 0.12s;
}

.chip .num {
  margin-left: 5px;
  font-size: 0.8125rem;
  font-weight: 400;
  opacity: 0.8;
}

.chip:active {
  transform: scale(0.95);
}

@media (hover: hover) {
  .chip:hover {
    background: var(--sticker);
    color: var(--on-sticker);
  }
}

.chip[aria-pressed='true'] {
  background: var(--solid);
  color: #fff;
}

.nothing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
  padding: 12px 12px 12px 20px;
  border-radius: var(--r-plinth);
  background: var(--card);
  color: var(--graphite);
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

.thumb.gone {
  display: grid;
  place-items: center;
}

.gone svg {
  width: 34%;
  fill: none;
  stroke: var(--graphite);
  stroke-width: 2;
  opacity: 0.55;
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
  background-position: center 25%;
  background-size: cover;
}

.name {
  font-family: var(--font-display);
  font-size: 1.5rem;
  line-height: 1.25;
  /* 在空格处换行，不把角色名拆开 */
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.name a {
  text-decoration: none;
}

@media (hover: hover) {
  .name a:hover {
    color: var(--violet);
  }
}

.name .line {
  display: block;
  font-family: var(--font-line);
  font-size: 0.875rem;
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

/* 大屏：订单在左，货架收到右边，左右边缘和顶栏对齐。启动画面 boot.css 里的 .boot-orders 要跟着改 */
@media (min-width: 75em) {
  .orders {
    max-width: var(--maxw);
  }
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(21.25rem, 29%, 27.5rem);
    column-gap: 40px;
    align-items: start;
  }
  .split .head {
    grid-column: 1 / -1;
  }
  .split .shelf {
    margin-top: 0;
  }
  .split .shelf h2 {
    font-size: 1.75rem;
  }
  .split .shelf :deep(.shelf-row) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
}

/* 屏幕够高、整块放得下时，往下翻订单它也留在旁边 */
@media (min-width: 75em) and (min-height: 57em) {
  .split .shelf {
    position: sticky;
    top: calc(var(--header-h) + 24px);
  }
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-size: var(--t-xs);
  color: var(--graphite);
}

/* 手机上今年的订单不写年份，订单号放得进同一行 */
@media (max-width: 47.5em) {
  .this-year {
    display: none;
  }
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

.note.soon {
  color: var(--danger);
  font-weight: 700;
}

.note.slow {
  color: var(--warn);
  font-weight: 700;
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

@media (hover: hover) {
  .team-toggle:hover {
    text-decoration: underline;
  }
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

.acts {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

/* 去付款是主按钮，放在最右 */
.acts .pay {
  order: 1;
}

/* 退单、取消不常用，不和付款、邀请抢眼；右边和价格对齐 */
.undo {
  min-height: 40px;
  padding-inline: 10px;
  color: var(--graphite);
  text-decoration: underline;
  text-decoration-color: var(--line);
  text-underline-offset: 4px;
}
.undo:only-child {
  margin-right: -10px;
}

.acts:empty {
  display: none;
}

.more {
  display: grid;
  justify-items: center;
  gap: 10px;
  margin-top: 28px;
}

.more-error,
.dialog-note {
  margin-top: 16px;
}

.refund-facts {
  display: grid;
  gap: 10px;
  margin: 18px 0 0;
}
.refund-facts div {
  display: grid;
  grid-template-columns: 3.5em minmax(0, 1fr);
  gap: 0 12px;
}
.refund-facts dt {
  color: var(--graphite);
}
.refund-facts dd {
  margin: 0;
}
.refund-facts small {
  display: block;
  color: var(--graphite);
  font-size: var(--t-sm);
}
/* 字号调大后右边只剩几个字宽：名目和内容上下排 */
@media (max-width: 17.4em) {
  .refund-facts div {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* 手机横屏：三件事都要在按钮上面露全 */
@media (max-height: 500px) and (min-width: 30em) {
  .refund-facts {
    gap: 4px;
    margin-top: 12px;
  }
  .refund-facts small {
    display: inline;
    margin-left: 0.75em;
  }
}

.refund-wait {
  margin-top: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--violet-mist);
  color: var(--violet);
  font-size: var(--t-sm);
}

.refund-error {
  margin-top: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: var(--t-sm);
}

.end {
  color: var(--graphite);
  font-size: var(--t-sm);
}

@media (max-width: 37.5em) {
  /* 五个状态排满一行，拇指好点；最窄的屏幕也放得下 */
  .chip {
    position: relative;
    flex: 1 1 auto;
    height: max(44px, 2.75rem);
    padding: 0 6px;
  }
  /* 五个按钮刚好一排：笔数贴在角上，不占宽度 */
  .chip .num {
    position: absolute;
    top: -9px;
    right: -5px;
    min-width: 20px;
    margin: 0;
    padding: 0 5px;
    border-radius: 10px;
    background: var(--sticker);
    color: var(--on-sticker);
    font-size: min(0.8125rem, 16px);
    line-height: 20px;
    opacity: 1;
  }
  .order {
    grid-template-columns: 72px minmax(0, 1fr);
    gap: 12px 14px;
    align-items: start;
    position: relative;
    padding: 14px;
  }
  /* 状态放到右上角，往下滑时一眼能扫到 */
  .badge {
    position: absolute;
    top: 14px;
    right: 14px;
  }
  /* 只让开状态那一块，名字长到第三行时用满整行 */
  .name::before {
    content: '';
    float: right;
    width: calc(4rem + 28px);
    height: 28px;
  }
  .status {
    margin-top: 4px;
  }
  /* 按钮或下面的拼团面板已经说清楚了，窄屏不再重复 */
  .note.spare {
    display: none;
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
  /* 不用付款的订单收紧一些，待付款的更显眼 */
  .slim {
    row-gap: 2px;
  }
  .slim .thumb {
    grid-row: 1 / span 2;
    align-self: stretch;
    height: auto;
    min-height: 92px;
  }
  .slim .side {
    grid-column: 2;
    align-self: end;
    min-height: 40px;
    margin-bottom: -6px;
    padding-top: 0;
    border-top: 0;
  }
  /* 空盒没有图可看，不跟着拉长 */
  .slim .thumb.gone {
    align-self: start;
    height: 92px;
  }
  /* 带“重新下单”按钮的，和上面那行字隔开 */
  .slim.again .side,
  .slim.tone-closed .side {
    margin: 4px 0 -2px;
  }
  .slim .team {
    margin-top: 12px;
  }
}

/* 字号调得很大：状态不再占住右上角，名字用整行，不会一个字一个字往下掉 */
@media (max-width: 17em) {
  .order {
    grid-template-columns: 52px minmax(0, 1fr);
    column-gap: 12px;
  }
  /* 文字很长时图也不跟着拉成细条 */
  .thumb,
  .slim .thumb,
  .slim .thumb.gone {
    align-self: start;
    width: 52px;
    height: 66px;
    min-height: 0;
  }
  .badge {
    position: static;
  }
  .name::before {
    content: none;
  }
}

/* 手机横屏：第一屏多留给订单 */
@media (max-height: 500px) and (orientation: landscape) {
  .orders {
    padding-top: 16px;
  }
  .head {
    margin-bottom: 12px;
  }
}
/* 字号调大后一排放不下五个：上三下二，不让“退款”自己占一整行 */
@media (max-width: 17.4em) {
  .chip {
    flex-basis: 25%;
  }
}
</style>
