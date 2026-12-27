<script setup lang="ts">
import { serverNow } from '@/utils/serverClock'
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { useInvite } from '@/composables/useInvite'
import { useNow } from '@/composables/useNow'
import { useSlow } from '@/composables/useSlow'
import { usePolling } from '@/composables/usePolling'
import { api, errorMessage, isApiError, isServerDown } from '@/services'
import { ACTIVITY_CLOSED, GROUP_REFUSED, TEAM_ENDED, TEAM_FULL, isUnsure } from '@/services/http'
import { submitPayForm } from '@/services/live/payForm'
import { appConfig } from '@/config/env'
import { openPayWindow, PAY_WINDOW } from '@/services/live/payWindow'
import type { MarketInfo, Order, Product, PurchaseRequest, Team, User } from '@/types'
import { characterName, endsSoon, formatCountdown, formatPrice, teamEnded } from '@/utils/format'
import { isLostOrder } from '@/utils/lostOrder'
import { nextAwaited, readAwaited, saveAwaited } from '@/utils/orderNews'
import { payDeadline } from '@/utils/payDeadline'
import { payOutcome } from '@/utils/payOutcome'
import { savePendingPayment } from '@/utils/pendingPayment'
import { revealInDialog } from '@/utils/revealInDialog'
import { nextBest } from '@/utils/teamList'
import { copyText } from '@/utils/invite'
import { useToastStore } from '@/stores/toast'
import { isWechat } from '@/utils/wechat'
import BaseModal from './BaseModal.vue'
import BusyLabel from './BusyLabel.vue'
import SeatRow from './SeatRow.vue'
import GoodsStrip from './GoodsStrip.vue'

const props = defineProps<{
  open: boolean
  product: Product
  market: MarketInfo
  request: PurchaseRequest | null
  user: User
  /** 几人成团；还没查到时为空 */
  targetCount?: number | null
  /** 去登录的工夫已经满员或结束的团 */
  missedTeam?: string | null
}>()
const emit = defineEmits<{ close: []; changed: []; placed: []; unauthorized: []; stale: []; 'group-closed': [reason: string, code?: string]; 'group-barred': [reason: string]; 'open-own': []; 'join-other': [teamId: string]; 'buy-single': [] }>()

type Phase = 'confirm' | 'cashier' | 'waiting' | 'result'

const phase = ref<Phase>('confirm')
const busy = ref(false)
const error = ref('')
const errorLine = ref<HTMLElement | null>(null)
// 弹窗矮的时候（手机横屏）原因可能在折线下面，滚出来给人看见
watch(errorLine, revealInDialog)
const order = ref<Order | null>(null)
const paidOrder = ref<Order | null>(null)
const cancelled = ref(false)
const payStartedAt = ref(0)
const payOrderId = ref<string | undefined>()
const checking = ref(false)
/** 点了“查询结果”正在等；后台自动查的不算 */
const asking = ref(false)
/** 收银台点的是哪个按钮，转圈就放在哪个上 */
const settling = ref<'confirm' | 'cancel' | null>(null)
const toast = useToastStore()
const inWechat = isWechat()
/** 带上要加入的那个团，到浏览器里打开就在最前面；朋友邀请来的，地址里本来就有 */
async function copyPage() {
  const url = new URL(window.location.href)
  if (props.request?.teamId && url.searchParams.get('team') !== props.request.teamId) {
    url.searchParams.delete('team')
    url.searchParams.set('pick', props.request.teamId)
  }
  const ok = await copyText(url.href)
  toast.show(ok ? '网址已复制，到浏览器里粘贴打开。' : '没能复制，请用右上角的菜单打开。', ok ? 'success' : 'error')
}
/** 点了“查询结果”但还没到账：不是出错，平静地告诉对方再等等 */
const notYet = ref(false)
/** 查询本身没连上服务器：不能说成“还没收到付款” */
const cannotCheck = ref(false)
/** 还没付的这笔订单，查到后按它的下单时间算还能付多久 */
const unpaidOrder = ref<Order | null>(null)

/** 拼团这条路走不通（活动停了、次数用完了）：再点确认也一样，换成单独购买 */
const refused = ref('')
/** 拼团下单时服务出故障：可以等，也可以改成单独购买 */
const groupDown = ref(false)
const amount = computed(() =>
  props.request?.type === 'single' || refused.value ? props.market.originalPrice : props.market.payPrice,
)
const team = computed(() => props.market.teams.find((t) => t.teamId === props.request?.teamId))

/** 确认框开着时改了价：说清刚才是多少，别让人按旧价点下去。换了买法（拼团改单买）不算 */
const seenPrice = ref<number | null>(null)
watch(
  () => [props.open, props.request?.type, refused.value] as const,
  ([open]) => (seenPrice.value = open ? amount.value : null),
  { immediate: true },
)
const oldPrice = computed(() => (phase.value === 'confirm' && seenPrice.value !== null && seenPrice.value !== amount.value ? seenPrice.value : null))

// 确认时先看清自己坐哪个位置：开团坐第一个，参团接在已有的人后面
const seats = computed(() => {
  if (props.request?.type === 'single') return null
  if (props.request?.type === 'join') {
    const t = team.value
    return t && t.lockCount < t.targetCount ? { total: t.targetCount, filled: t.lockCount, you: t.lockCount + 1 } : null
  }
  const total = props.targetCount
  return total ? { total, filled: 0, you: 1 } : null
})
const leftOf = (t: Team | undefined) => (t ? t.targetCount - t.lockCount - 1 : 0)
const leftAfterMe = computed(() => leftOf(team.value))
const joinLead = (left: number) => (left > 0 ? `你加入后还差 ${left} 人` : '你正好补上最后一个名额')
const showSeats = computed(() => !!seats.value && seats.value.total <= 5)

// 弹窗开着的时候，团可能到点、也可能被别人补满
const now = useNow()
const refusedTeam = ref<string | null>(null)
/** 被拒的团是结束了，不是满员 */
const refusedEnded = ref(false)
const teamGone = computed(() => {
  if (props.request?.type !== 'join' || phase.value !== 'confirm' || busy.value) return null
  const t = team.value
  if (t?.isMine) return null
  if (!t && props.missedTeam && props.missedTeam === props.request.teamId) return '没找到你刚才选的拼团，可能满员或结束了'
  const turnedDown = !!refusedTeam.value && refusedTeam.value === props.request.teamId
  if ((t && t.validEndTime <= now.value) || (turnedDown && refusedEnded.value)) return '这个拼团刚刚结束了'
  if ((t && t.lockCount >= t.targetCount) || turnedDown) return '这个拼团刚刚满员了'
  return null
})
/** 这次弹窗里没赶上的团，可能不止一个 */
const missed = ref<string[]>([])
/** 没赶上时换一个：价格一样，比自己从头喊人快 */
const other = ref<string | null>(null)
const otherTeam = computed(() => props.market.teams.find((t) => t.teamId === other.value))
watch(
  [teamGone, () => props.market.teams, now],
  ([gone]) => {
    if (!gone) return
    const id = props.request?.teamId
    if (id && !missed.value.includes(id)) missed.value.push(id)
    other.value = nextBest(props.market.teams, new Set(missed.value), other.value, now.value)?.teamId ?? null
  },
  { immediate: true },
)
function joinOther() {
  if (!otherTeam.value) return
  error.value = ''
  emit('join-other', otherTeam.value.teamId)
  other.value = null
}
function buySingle() {
  groupDown.value = false
  refused.value = ''
  error.value = ''
  emit('buy-single')
}
function openOwn() {
  error.value = ''
  emit('open-own')
}

/** 确认前先说这一下的结果，其余的放小字 */
const copy = computed(() => {
  switch (props.request?.type) {
    case 'single':
      return { title: '确认单独购买', action: '确认购买', lead: '按原价购买，不用等人凑齐' }
    case 'join':
      return {
        title: '确认加入拼团',
        action: '确认参团',
        lead: team.value ? joinLead(leftAfterMe.value) : '加入这个拼团',
      }
    default:
      return {
        title: '确认发起拼团',
        action: '确认开团',
        lead: props.targetCount && props.targetCount > 1 ? `再有 ${props.targetCount - 1} 人加入就成团` : '人齐就成团',
      }
  }
})
const joinLeft = computed(() => (props.request?.type === 'join' && team.value ? team.value.validEndTime - now.value : 0))
const saved = computed(() =>
  props.request?.type === 'single' || refused.value ? 0 : props.market.originalPrice - props.market.payPrice,
)

// 到没到期单独算，免得每秒都把结果重画一遍
const expired = computed(() => !!paidOrder.value && teamEnded(paidOrder.value, now.value))
const result = computed(() => {
  if (phase.value !== 'result' || !paidOrder.value) return null
  return payOutcome(paidOrder.value, expired.value ? Infinity : 0, cancelled.value)
})

/** 下单时没等到回信，后来查到订单其实下好了：支付页还没打开过 */
const found = ref(false)

/**
 * 没有新窗口、当前页直接跳去支付：支付宝打开慢时这个弹窗还看得见，按返回时手机也可能原样恢复它。
 * 订单已经下好了，不能还停在“确认”；回来或一直没跳走，就去查结果。
 */
const leaving = ref(false)
let leaveTimer: ReturnType<typeof setTimeout> | undefined
function leave() {
  leaving.value = true
  clearTimeout(leaveTimer)
  leaveTimer = setTimeout(stayed, 10_000)
}
function stayed() {
  clearTimeout(leaveTimer)
  if (!leaving.value) return
  leaving.value = false
  if (props.open && phase.value === 'waiting') void checkNow()
}
const onPageShow = (e: PageTransitionEvent) => {
  if (e.persisted) stayed()
}
window.addEventListener('pageshow', onPageShow)
onScopeDispose(() => {
  clearTimeout(leaveTimer)
  window.removeEventListener('pageshow', onPageShow)
})

/** 刚去付款时说要做什么；查过没查到，先说结果 */
const waitingLine = computed(() => {
  if (checking.value && asking.value) return '正在查询订单…'
  if (leaving.value) return '正在打开支付页…'
  if (found.value) return '订单已经下好了'
  if (cannotCheck.value) return '暂时查不到付款结果'
  if (notYet.value) return '还没收到付款结果'
  return '请在新打开的支付宝页面付款'
})

const title = computed(() => {
  if (phase.value === 'cashier') return '模拟收银台'
  if (phase.value === 'waiting') return found.value ? '还没付款' : '等待付款'
  if (phase.value === 'result') return result.value?.title ?? '付款结果'
  return copy.value.title
})

watch(
  () => props.open,
  (open) => {
    if (open) {
      phase.value = 'confirm'
      missed.value = []
      other.value = null
      refusedTeam.value = null
      refused.value = ''
      groupDown.value = false
      busy.value = false
      error.value = ''
      found.value = false
      leaving.value = false
      finder.stop()
      order.value = null
      paidOrder.value = null
      cancelled.value = false
    } else {
      poller.stop()
      teamWatcher.stop()
    }
  },
)

function handleError(e: unknown) {
  if (isApiError(e) && e.kind === 'unauthorized') {
    emit('unauthorized')
    return
  }
  error.value = errorMessage(e)
}

/** 同一件商品没付款的订单后端会接着用，超时后再点一次是安全的 */
function handleCheckoutError(e: unknown) {
  if (isApiError(e) && [...TEAM_FULL, TEAM_ENDED].includes(e.code ?? '') && props.request?.type === 'join') {
    refusedEnded.value = e.code === TEAM_ENDED
    refusedTeam.value = props.request.teamId ?? null
    emit('stale')
  } else if (api.mode === 'live' && isApiError(e) && props.request?.type !== 'single' && GROUP_REFUSED.includes(e.code ?? '')) {
    refused.value = errorMessage(e).replace(/。$/, '')
    if (ACTIVITY_CLOSED.includes(e.code ?? '')) emit('group-closed', errorMessage(e), e.code)
    else emit('group-barred', errorMessage(e))
  } else if (isServerDown(e)) {
    // 支付停了，单独买也付不了；只是拼团出故障时，单独购买不受影响
    const pay = isApiError(e) && e.code === 'PAY_UNAVAILABLE'
    groupDown.value = !pay && props.request?.type !== 'single'
    error.value = `${pay ? '支付服务' : '服务'}暂时出了故障，这次没有扣款。请稍后再试${groupDown.value ? '，或者先按原价单独购买' : ''}。`
  } else if (isUnsure(e)) {
    error.value = '没有等到下单结果，这次没有扣款。网络好了再点一次，不会重复下单。'
    lookForOrder()
  }
  else handleError(e)
}

/** 没等到回信的那次下单 */
let lost: { req: PurchaseRequest; productId: string; since: number } | null = null
let sentAt = 0
/** 服务器可能已经下好了单，只是回信丢了：替买家去订单里找，关掉弹窗也接着找 */
const finder = usePolling(
  async () => {
    const wanted = lost
    if (!wanted || busy.value) return false
    const o = await api.findRecentOrder(props.user, wanted.productId, wanted.since)
    // 等的工夫又点了一次，或者换了商品，以新的为准
    if (wanted !== lost || busy.value) return false
    if (!isLostOrder(o, wanted.req)) return false
    lost = null
    saveAwaited({ ...readAwaited(), [o.orderId]: 'PAY_WAIT' })
    if (props.open && phase.value === 'confirm') {
      payStartedAt.value = wanted.since
      payOrderId.value = o.orderId
      unpaidOrder.value = o
      notYet.value = false
      cannotCheck.value = false
      error.value = ''
      found.value = true
      phase.value = 'waiting'
      poller.start()
    }
    emit('placed')
    return true
  },
  4000,
  60_000,
)
function lookForOrder() {
  if (api.mode !== 'live' || !props.request) return
  lost = { req: props.request, productId: props.product.id, since: sentAt }
  finder.start()
}

async function confirm() {
  if (!props.request || busy.value) return
  finder.stop()
  lost = null
  found.value = false
  sentAt = serverNow()
  busy.value = true
  error.value = ''
  groupDown.value = false
  // 真实模式：在点击当下打开支付窗口，避免被浏览器拦截
  let payWindow: Window | null = null
  if (api.mode === 'live') payWindow = openPayWindow()
  try {
    const res = await api.checkout(props.user, props.request)
    if (res.kind === 'demo') {
      order.value = res.order
      saveAwaited(nextAwaited(readAwaited(), [res.order]))
      phase.value = 'cashier'
      emit('changed')
    } else {
      payStartedAt.value = res.startedAt
      payOrderId.value = res.orderId
      // 先不付就关掉：商品页和首页凭这个记录去查，提醒接着付款
      if (res.orderId) saveAwaited({ [res.orderId]: 'PAY_WAIT', ...readAwaited() })
      notYet.value = false
      cannotCheck.value = false
      unpaidOrder.value = null
      if (payWindow && !payWindow.closed) {
        submitPayForm(res.form, PAY_WINDOW)
        phase.value = 'waiting'
        poller.start()
      } else {
        // 弹窗被拦截：当前页跳转支付，回来后在订单页确认结果
        savePendingPayment({ productId: props.product.id, since: res.startedAt, orderId: res.orderId })
        phase.value = 'waiting'
        poller.start()
        leave()
        submitPayForm(res.form)
      }
    }
  } catch (e) {
    payWindow?.close()
    handleCheckoutError(e)
  } finally {
    busy.value = false
  }
}

/** 支付页出错（如支付宝提示用户未登录）时，为同一笔订单重新生成支付页 */
async function reopenPay() {
  if (!payOrderId.value || busy.value) return
  busy.value = true
  error.value = ''
  const payWindow = openPayWindow()
  try {
    const res = await api.repay(props.user, payOrderId.value)
    if (res.kind !== 'redirect') return
    found.value = false
    if (payWindow && !payWindow.closed) submitPayForm(res.form, PAY_WINDOW)
    else {
      savePendingPayment({ productId: props.product.id, since: payStartedAt.value, orderId: payOrderId.value })
      leave()
      submitPayForm(res.form)
    }
  } catch (e) {
    payWindow?.close()
    handleError(e)
    // 可能已经付款或订单已关闭，查一次结果
    await checkPayment()
  } finally {
    busy.value = false
  }
}

async function settle(action: 'confirm' | 'cancel') {
  if (!order.value || busy.value) return
  busy.value = true
  settling.value = action
  error.value = ''
  try {
    const settled = await api.settleDemoPayment(props.user, order.value.orderId, action)
    order.value = settled
    paidOrder.value = settled
    cancelled.value = action === 'cancel'
    phase.value = 'result'
    emit('changed')
  } catch (e) {
    handleError(e)
  } finally {
    busy.value = false
    settling.value = null
  }
}

// 真实模式：付款结果以订单查询为准
async function checkPayment(): Promise<boolean> {
  checking.value = true
  try {
    const latest = await api.findRecentOrder(props.user, props.product.id, payStartedAt.value, payOrderId.value)
    // 等结果时已经点了“重新下单”，这次查到的不算
    if (phase.value !== 'waiting') return true
    cannotCheck.value = false
    unpaidOrder.value = latest
    if (latest && ['PAY_SUCCESS', 'DEAL_DONE', 'CLOSE', 'WAIT_REFUND'].includes(latest.status)) {
      error.value = ''
      paidOrder.value = latest
      phase.value = 'result'
      if (unsettled(latest)) teamWatcher.start()
      emit('changed')
      return true
    }
    return false
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') {
      emit('unauthorized')
      return true
    }
    cannotCheck.value = isApiError(e) && ['network', 'timeout', 'http'].includes(e.kind)
    return false
  } finally {
    checking.value = false
  }
}

// 付完款关掉弹窗去逛别的：记下这笔在等成团，有结果了导航上会标
watch(paidOrder, (o) => {
  if (o && props.open) saveAwaited(nextAwaited(readAwaited(), [o]))
})

const poller = usePolling(checkPayment, 5000, 15 * 60_000)
/** 刚下单还没查到订单时，先按下单的时刻算，时限从一开始就写着 */
const payLeft = computed(() => {
  if (phase.value !== 'waiting' || !payOrderId.value) return null
  const placed = unpaidOrder.value ?? { status: 'PAY_WAIT' as const, orderTime: payStartedAt.value, team: team.value && { state: 'open' as const, validEndTime: team.value.validEndTime } }
  return payDeadline(placed, appConfig.payTimeoutMinutes, now.value)
})

/** 没付成的，回到确认这一步再来一次；团已经满员或结束时那里会换成自己开团 */
function orderAgain() {
  poller.stop()
  teamWatcher.stop()
  error.value = ''
  order.value = null
  paidOrder.value = null
  payOrderId.value = undefined
  found.value = false
  cancelled.value = false
  refusedTeam.value = null
  phase.value = 'confirm'
}

/** 付款后结果还会变：等人凑齐，或者等商城更新 */
function unsettled(o: Order) {
  return o.status === 'PAY_SUCCESS' && !!o.team
}

// 弹窗开着等人时，朋友付了款这里跟着坐满；演示模式里只有自己，不用查
const teamWatcher = usePolling(
  async () => {
    if (document.hidden) return false
    const latest = await api.findRecentOrder(props.user, props.product.id, payStartedAt.value, payOrderId.value)
    if (!latest || phase.value !== 'result') return false
    const before = paidOrder.value
    paidOrder.value = latest
    if (before?.status !== latest.status || before?.team?.completeCount !== latest.team?.completeCount) emit('changed')
    return !unsettled(latest)
  },
  8000,
  30 * 60_000,
)

async function checkNow() {
  if (asking.value) return
  asking.value = true
  error.value = ''
  notYet.value = !(await checkPayment())
  asking.value = false
}

/** 付款成功但还缺人：主按钮换成邀请朋友 */
const invite = useInvite()
const inviteTeamId = computed(() =>
  result.value?.waiting ? (paidOrder.value?.team?.teamId ?? props.request?.teamId ?? null) : null,
)
const timeLeft = computed(() => (result.value?.waiting && paidOrder.value?.team ? paidOrder.value.team.validEndTime - now.value : 0))

// 每进一步或提交完，原来的按钮会换掉或刚恢复可用；焦点掉了就接到这一步的主按钮上，键盘能一路回车走完
watch([phase, busy, inviteTeamId], async () => {
  if (!props.open || busy.value) return
  await nextTick()
  const at = document.activeElement
  if (at && at !== document.body && at.getAttribute('role') !== 'dialog') return
  document.querySelector<HTMLElement>('[role=dialog] .actions [data-autofocus]')?.focus({ preventScroll: true })
})

/** 成团时撒的彩纸：[横向 %, 纵向 %, 角度]，避开中间的座位 */
const CONFETTI = [
  [4, 16, 20], [11, 62, -35], [17, 28, 60], [23, 80, 15], [8, 86, 75], [28, 8, -20], [38, 88, 40], [47, 6, 70],
  [58, 90, -15], [66, 7, 30], [74, 80, -50], [79, 24, 10], [87, 60, 55], [92, 14, -30], [95, 84, 25],
]

/** 提交了几秒还没回音：说一声还在等，别让人以为卡住了 */
const slow = useSlow(busy)

const locked = computed(() => busy.value || phase.value === 'cashier')
</script>

<template>
  <BaseModal :open="open" :title="title" :locked="locked" @close="emit('close')">
    <GoodsStrip
      class="goods"
      :class="{ yields: phase === 'waiting' || phase === 'result', waits: phase === 'waiting' }"
      :image="product.images[0]"
      :line="product.line"
      :name="characterName(product)"
      :sub="product.size.replace(/（.*?）/g, '')"
      :price="amount"
      :saved="phase === 'confirm' ? saved : 0"
      :tone="request?.type === 'single' || refused ? 'ink' : 'violet'"
    />

    <template v-if="phase === 'confirm'">
      <p v-if="oldPrice !== null" class="gone brief" role="alert"><strong>价格刚刚变了</strong>刚才是 ¥{{ formatPrice(oldPrice) }}，现在是 ¥{{ formatPrice(amount) }}。</p>
      <!-- 放在最前面：横屏手机上弹窗矮，放后面会被按钮挡住 -->
      <p v-if="api.mode === 'live' && inWechat" class="hint warn">微信里可能打不开支付宝，先换到浏览器再下单：点右上角“···”，或<button type="button" class="copy" @click="copyPage">复制网址</button></p>
      <p v-if="refused" class="gone" role="alert"><strong>{{ refused }}</strong>还可以按原价单独购买，不用等人凑齐。</p>
      <template v-else-if="teamGone">
        <p class="gone" :class="{ brief: otherTeam }" role="alert"><strong>{{ teamGone }}</strong>{{ otherTeam ? '换这个团，价格一样：' : '可以自己开一团，价格一样，再喊朋友来凑齐。' }}</p>
        <div v-if="otherTeam" class="plan other" :class="{ seated: otherTeam.targetCount <= 5, many: otherTeam.targetCount > 3 && otherTeam.targetCount <= 5 }">
          <SeatRow v-if="otherTeam.targetCount <= 5" :total="otherTeam.targetCount" :filled="otherTeam.lockCount" :you="otherTeam.lockCount + 1" />
          <div>
            <p class="lead">{{ joinLead(leftOf(otherTeam)) }}</p>
            <p class="fact" :class="{ soon: endsSoon(otherTeam.validEndTime - now) }">
              <span>{{ otherTeam.ownerLabel }} 的团</span>
              <span>{{ endsSoon(otherTeam.validEndTime - now) ? '快结束' : '剩余' }} <span class="num">{{ formatCountdown(otherTeam.validEndTime - now) }}</span></span>
            </p>
          </div>
        </div>
      </template>
      <div v-else class="plan" :class="{ seated: showSeats, many: showSeats && seats!.total > 3 }">
        <SeatRow v-if="seats && showSeats" v-bind="seats" />
        <div>
          <p class="lead">{{ copy.lead }}</p>
          <p v-if="team && joinLeft > 0" class="fact" :class="{ soon: endsSoon(joinLeft) }">
            <span>{{ team.ownerLabel }} 的团</span>
            <span>{{ endsSoon(joinLeft) ? '快结束' : '剩余' }} <span class="num">{{ formatCountdown(joinLeft) }}</span></span>
          </p>
          <!-- 时限从下单算起，不是付款后 -->
          <p v-if="request?.type === 'open'" class="fact">点确认开始计时，到期没凑齐原路退款。</p>
          <p v-else-if="request?.type === 'join'" class="fact">
            {{ joinLeft > 0 && endsSoon(joinLeft) ? '付款也要赶在到期前，没成团原路退款。' : '到期没凑齐，付的钱原路退回。' }}
          </p>
        </div>
      </div>
      <p v-if="api.mode === 'live' && !inWechat && !teamGone && !refused && !slow" class="hint">确认后打开支付宝付款。</p>
    </template>

    <template v-else-if="phase === 'cashier'">
      <p class="note">这是模拟收银台，不会产生真实扣款。确认后订单变为已付款。</p>
      <p class="order-no">订单号 <span class="num">{{ order?.orderId }}</span></p>
    </template>

    <template v-else-if="phase === 'waiting'">
      <p class="checking" aria-live="polite">
        <span v-if="!found || leaving" class="spinner" aria-hidden="true" />
        <span>
          {{ waitingLine }}
          <small v-if="leaving">订单已经下好了，付完回到这里会自动更新。</small>
          <small v-else-if="found">刚才网络不好，没打开支付页。点“去付款”接着付，不会重复下单。</small>
          <small v-else-if="cannotCheck">没连上服务器，网络恢复后会自动再查，不用重复付款。</small>
          <small v-else-if="notYet">付好了的话稍等几秒，这里会自动更新，不用重复付款。</small>
          <small v-else>付好后这里会自动更新。</small>
          <small v-if="payLeft" class="deadline" :class="{ soon: payLeft.soon }">{{ payLeft.text }}</small>
        </span>
      </p>
      <details v-if="!found" class="help" @toggle="revealInDialog($event.target as HTMLElement)">
        <summary>不想现在付，或支付页打不开？</summary>
        <p>暂时不付也可以，稍后在“我的订单”里点“去付款”继续；{{ appConfig.payTimeoutMinutes }} 分钟内没付，订单会自动关闭。</p>
        <p>支付宝页面提示“用户未登录”时，关掉那个页面，点下面的“重新打开支付页”即可，不会重复下单。</p>
      </details>
    </template>

    <template v-else-if="result">
      <div class="result" :class="result.tone">
        <svg v-if="result.tone === 'success'" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
          <circle cx="24" cy="24" r="22" fill="currentColor" />
          <path d="M14 25l7 7 13-15" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <svg v-else viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
          <circle cx="24" cy="24" r="22" fill="currentColor" />
          <path d="M16 24h16" stroke="#fff" stroke-width="4" stroke-linecap="round" />
        </svg>
        <div>
          <div aria-live="polite">
            <p v-if="result.lead" class="lead">{{ result.lead }}</p>
            <p :class="{ fact: result.lead }">{{ result.detail }}</p>
          </div>
          <p v-if="timeLeft > 0" class="time-left" :class="{ soon: endsSoon(timeLeft) }">
            剩余 <span class="num">{{ formatCountdown(timeLeft) }}</span>
          </p>
        </div>
      </div>
      <!-- 付款成功：贴纸黄底上亮出队伍座位 -->
      <div v-if="result.seats" class="cheer" :class="{ full: result.seats.filled >= result.seats.total }">
        <span v-if="result.seats.filled >= result.seats.total" class="confetti" aria-hidden="true">
          <i v-for="(c, i) in CONFETTI" :key="i" :style="{ left: `${c[0]}%`, top: `${c[1]}%`, rotate: `${c[2]}deg`, '--i': i }" />
        </span>
        <SeatRow v-if="result.seats.total <= 10" v-bind="result.seats" />
        <!-- 十人以上一个个数不过来，换成进度条 -->
        <span v-else class="gauge" aria-hidden="true"><i :style="{ width: `${(result.seats.filled / result.seats.total) * 100}%` }" /></span>
        <span class="num">{{ result.seats.filled }}/{{ result.seats.total }}</span>
      </div>
    </template>

    <p v-if="slow" ref="errorLine" class="hint slow" role="status">网络有点慢，还在等结果，请不要关闭页面。</p>
    <p v-if="error" ref="errorLine" class="error" role="alert">{{ error }}</p>

    <template #actions>
      <template v-if="phase === 'confirm'">
        <button v-if="groupDown && !teamGone" type="button" class="btn btn-secondary" @click="buySingle">单独购买 ¥{{ formatPrice(market.originalPrice) }}</button>
        <button v-else-if="!refused && teamGone && otherTeam" type="button" class="btn btn-secondary" @click="openOwn">自己开一团</button>
        <button v-else type="button" class="btn btn-secondary" :disabled="busy" @click="emit('close')">再想想</button>
        <button v-if="refused" type="button" class="btn btn-primary" data-autofocus @click="buySingle">单独购买 ¥{{ formatPrice(market.originalPrice) }}</button>
        <button v-else-if="teamGone && otherTeam" type="button" class="btn btn-primary" data-autofocus @click="joinOther">换这个团 ¥{{ formatPrice(amount) }}</button>
        <button v-else-if="teamGone" type="button" class="btn btn-primary" data-autofocus @click="openOwn">自己开一团 ¥{{ formatPrice(amount) }}</button>
        <button v-else type="button" class="btn btn-primary" :disabled="busy || !request" :aria-busy="busy" data-autofocus @click="confirm">
          <BusyLabel :busy="busy" text="正在提交">{{ groupDown ? '再试一次' : copy.action }} ¥{{ formatPrice(amount) }}</BusyLabel>
        </button>
      </template>
      <template v-else-if="phase === 'cashier'">
        <button type="button" class="btn btn-secondary" :disabled="busy" :aria-busy="settling === 'cancel'" @click="settle('cancel')">
          <BusyLabel :busy="settling === 'cancel'" text="正在取消">取消支付</BusyLabel>
        </button>
        <button type="button" class="btn btn-primary" :disabled="busy" :aria-busy="settling === 'confirm'" data-autofocus @click="settle('confirm')">
          <BusyLabel :busy="settling === 'confirm'" text="正在支付">确认支付 ¥{{ formatPrice(amount) }}</BusyLabel>
        </button>
      </template>
      <template v-else-if="phase === 'waiting'">
        <button type="button" class="btn btn-secondary" @click="emit('close')">稍后再付</button>
        <button v-if="payOrderId" type="button" class="btn" :class="found ? 'btn-primary' : 'btn-secondary'" :disabled="busy" :aria-busy="busy" :data-autofocus="found ? '' : undefined" @click="reopenPay">
          <BusyLabel :busy="busy" text="正在打开">{{ found ? `去付款 ¥${formatPrice(amount)}` : '重新打开支付页' }}</BusyLabel>
        </button>
        <button v-if="!found" type="button" class="btn btn-primary" :aria-busy="asking" data-autofocus @click="checkNow">
          <BusyLabel :busy="asking" text="正在查询">我已付款，查询结果</BusyLabel>
        </button>
      </template>
      <template v-else>
        <RouterLink to="/orders" class="btn btn-secondary" @click="emit('close')">查看订单</RouterLink>
        <button v-if="inviteTeamId" type="button" class="btn btn-primary" data-autofocus @click="invite(product.id, inviteTeamId, paidOrder?.team && { ...paidOrder.team, price: paidOrder.payAmount })">
          邀请朋友
        </button>
        <button v-else-if="result?.retry" type="button" class="btn btn-primary" data-autofocus @click="orderAgain">重新下单</button>
        <!-- 这件已经买好了，去货架看别的；想留在这一页就点叉 -->
        <RouterLink v-else to="/#shelf" class="btn btn-primary" data-autofocus @click="emit('close')">继续逛逛</RouterLink>
      </template>
    </template>
  </BaseModal>
</template>

<style scoped>
.note {
  margin-top: 16px;
}

.plan {
  margin-top: 16px;
}

.plan.seated {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 16px;
}

.plan :deep(.seat) {
  width: 40px;
  height: 45px;
}

.plan .lead {
  font-weight: 700;
}

.plan .fact {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 12px;
  margin-top: 2px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.fact .num {
  font-size: 1.0625rem;
  color: var(--ink);
}

.fact.soon > :last-child,
.fact.soon .num {
  color: var(--danger);
}

/* 横屏手机字号调得很大时，人数图标跟第一行对齐，不被底部按钮盖住 */
@media (max-width: 30em) {
  .plan.seated {
    align-items: start;
  }
}

/* 位置多时排在文字上面 */
@media (max-width: 480px), (max-width: 30em) and (min-height: 501px) {
  .plan.seated {
    grid-template-columns: 1fr;
    justify-items: start;
    gap: 10px;
  }
}

@media (min-width: 30.0625em) and (min-height: 501px) {
  .plan.many {
    grid-template-columns: 1fr;
    justify-items: start;
    gap: 10px;
  }
}

.hint,
.order-no {
  margin-top: 8px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.gone {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--violet-mist);
}

.gone strong {
  display: block;
  color: var(--violet);
}

.checking {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--violet-mist);
  color: var(--violet);
  font-weight: 700;
}

.checking .spinner {
  flex: none;
}

.checking small {
  display: block;
  margin-top: 2px;
  color: var(--ink);
  font-size: var(--t-sm);
  font-weight: 400;
}

.checking .deadline.soon {
  color: var(--danger);
  font-weight: 700;
}

.result .lead {
  font-weight: 700;
}

.result .fact {
  font-size: var(--t-sm);
  color: var(--graphite);
}

.hint.warn {
  color: var(--warn);
}

.hint .copy {
  /* 点得到的范围比字高，行距不变 */
  margin: -12px 0;
  padding: 12px 4px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.help {
  margin-top: 10px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.help summary {
  padding: 8px 0;
  color: var(--violet);
  font-weight: 700;
  cursor: pointer;
}

.help p + p {
  margin-top: 6px;
}

.result {
  display: grid;
  grid-template-columns: 44px 1fr;
  align-items: center;
  gap: 14px;
  margin-top: 16px;
}

.result.success {
  color: var(--ok);
}

.result.closed {
  color: var(--graphite);
}

.result .time-left {
  margin-top: 2px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.time-left .num {
  font-size: 1.0625rem;
  color: var(--ink);
}

.time-left.soon,
.time-left.soon .num {
  color: var(--danger);
}

.result svg {
  animation: pop 0.45s cubic-bezier(0.3, 1.8, 0.5, 1) both;
}

@keyframes pop {
  from {
    transform: scale(0) rotate(-40deg);
  }
}

.result p {
  color: var(--ink);
}

.cheer.full {
  position: relative;
  overflow: hidden;
  padding-block: 34px;
}

.cheer.full :deep(.seat) {
  width: 48px;
  height: 54px;
}

.cheer.full :deep(.crowd .seat) {
  width: 100%;
  height: auto;
}

.cheer.full > :not(.confetti) {
  position: relative;
}

.confetti i {
  position: absolute;
  width: 8px;
  height: 14px;
  border-radius: 2px;
  background: var(--violet);
  animation: fall 0.7s cubic-bezier(0.2, 0.8, 0.3, 1) both;
  animation-delay: calc(0.25s + var(--i) * 30ms);
}

.confetti i:nth-child(3n) {
  background: #fff;
}

.confetti i:nth-child(3n + 1) {
  background: var(--danger);
}

@keyframes fall {
  from {
    opacity: 0;
    transform: translateY(-120px) rotate(-200deg);
  }
}

.cheer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 18px;
  margin-top: 18px;
  padding: 20px;
  border-radius: 14px;
  background: radial-gradient(circle, rgba(240, 106, 26, 0.55) 26%, transparent 28%) 0 0 / 14px 14px, var(--sticker);
}

.cheer .num {
  padding: 2px 12px;
  border-radius: 8px;
  background: var(--bar);
  color: var(--sticker);
  font-size: 1.5rem;
  line-height: 1.4;
}

.cheer :deep(.seats) {
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--card);
}

.gauge {
  flex: 1;
  max-width: 220px;
  height: 24px;
  overflow: hidden;
  border: 3px solid var(--ink);
  border-radius: 10px;
  background: var(--card);
}

.gauge i {
  display: block;
  height: 100%;
  background: var(--violet);
  transform-origin: left;
  animation: grow 0.6s cubic-bezier(0.2, 0.8, 0.3, 1) both;
}

@keyframes grow {
  from {
    transform: scaleX(0);
  }
}

/* 最窄的手机：五个座位也排在一行 */
@media (max-width: 371px) {
  .cheer {
    gap: 12px;
    padding-inline: 12px;
  }
  .cheer :deep(.seats:not(.crowd)) {
    flex-wrap: nowrap;
    gap: 4px;
    padding-inline: 10px;
  }
  .cheer:not(.full) :deep(.seats:not(.crowd) .seat) {
    width: 26px;
    height: 29px;
  }
  .cheer.full :deep(.seats:not(.crowd) .seat) {
    width: 28px;
    height: 32px;
  }
}

.error {
  margin-top: 14px;
  padding: 10px 14px;
  border-radius: var(--r-field);
  background: var(--danger-bg);
  color: var(--danger);
  font-size: var(--t-sm);
}

@media (max-width: 17.4em) {
  .goods.yields {
    display: none;
  }
  .checking,
  .result {
    align-items: start;
  }
  .checking .spinner {
    margin-top: 0.4em;
  }
  .note,
  .plan,
  .checking,
  .result {
    margin-top: 8px;
  }
}

/* 又窄又矮的手机：等付款时三个按钮叠着放，商品条让位才都露得出来 */
@media (max-width: 371px) and (max-height: 620px) {
  .goods.yields {
    display: none;
  }
  .goods.waits + .checking {
    margin-top: 0;
  }
}

/* 手机横屏：等付款和付完款时先看清状态，商品信息让位；出错的原因不压在按钮下面 */
@media (min-width: 561px) and (max-height: 500px) {
  .goods.yields {
    display: none;
  }
  .plan,
  .note {
    margin-top: 12px;
  }
  /* 参团时“还差几人”和“谁的团、剩多久”并成一行，最后一句不被按钮切掉 */
  .plan > div:last-child {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 14px;
  }
  .plan .fact:last-child {
    flex-basis: 100%;
  }
  /* 下面还要放推荐的团：提示压成一行 */
  .gone.brief {
    margin-top: 10px;
    padding: 6px 14px;
  }
  .gone.brief strong {
    display: inline;
    margin-right: 10px;
  }
  .plan.other {
    margin-top: 10px;
  }
  .cheer.full {
    margin-top: 12px;
    padding-block: 18px;
  }
}
</style>
