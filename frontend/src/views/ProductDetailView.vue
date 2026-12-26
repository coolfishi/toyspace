<script setup lang="ts">
import { serverNow } from '@/utils/serverClock'
import { useBackOnline } from '@/composables/useBackOnline'
import { RETRY_AWAY_MS, useFreshOnReturn } from '@/composables/useFreshOnReturn'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CheckoutDialog from '@/components/CheckoutDialog.vue'
import PriceTag from '@/components/PriceTag.vue'
import ProductGallery from '@/components/ProductGallery.vue'
import ProductShelf from '@/components/ProductShelf.vue'
import SeatRow from '@/components/SeatRow.vue'
import { xrayEnabled } from '@/xray/trace'
import StateBlock from '@/components/StateBlock.vue'
import NotFoundView from './NotFoundView.vue'
import SizeCompare from '@/components/SizeCompare.vue'
import SkeletonCards from '@/components/SkeletonCards.vue'
import SlowNote from '@/components/SlowNote.vue'
import TeamItem from '@/components/TeamItem.vue'
import { useInvite } from '@/composables/useInvite'
import { useNow } from '@/composables/useNow'
import { usePolling } from '@/composables/usePolling'
import { categoryName, findProduct, products } from '@/data/products'
import { api, errorMessage, isApiError } from '@/services'
import { ACTIVITY_CLOSED, SHOP_WIDE, UNCLEAR } from '@/services/http'
import { useSessionStore } from '@/stores/session'
import { useToastStore } from '@/stores/toast'
import { appConfig } from '@/config/env'
import { recall, remember, rememberPrice } from '@/utils/pageCache'
import type { ActiveTeam, MarketInfo, Order, PurchaseRequest, PurchaseType, Team } from '@/types'
import { code39 } from '@/utils/code39'
import { endsSoon, characterName, formatCountdown, formatPrice, groupDigits } from '@/utils/format'
import { clearIntent, type PurchaseIntent, saveIntent, takeIntent } from '@/utils/intent'
import { maskUserId } from '@/services/demo/demoApi'
import { invitedTeamId, isCutTeamId } from '@/utils/invite'
import { useJoinedTeam } from '@/composables/useJoinedTeam'
import { busyAhead, joinedTeams, knownOrders, lapsedOf, leftOf, recentOrders, teamsOf, unpaidOf, waitingOf, withoutLeft, within } from '@/utils/myTeams'
import { payDeadline } from '@/utils/payDeadline'
import { addPublicTeams, foldTeams, isJoinable, mergeTeams, nextBest, rankTeams } from '@/utils/teamList'
import XrayNote from '@/xray/XrayNote.vue'

const props = defineProps<{ goodsId: string }>()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const toast = useToastStore()

const product = computed(() => findProduct(props.goodsId))
const barcode = computed(() => (product.value ? code39(product.value.id) : null))
// 商品名拆成系列和角色两行显示
const linePrefix = computed(() => {
  const p = product.value
  return p ? p.name.slice(0, p.name.length - characterName(p).length).trim() : ''
})
// 同作品的排前面
const others = computed(() =>
  products
    .filter((p) => p.id !== props.goodsId)
    .sort((a, b) => Number(b.category === product.value?.category) - Number(a.category === product.value?.category))
    .slice(0, 4),
)
const purchasability = computed(() => api.purchasability(props.goodsId))
const isLive = api.mode === 'live'

const market = ref<MarketInfo | null>(null)
const state = ref<'idle' | 'loading' | 'ready' | 'error' | 'login' | 'closed'>('idle')
// 活动不可用时重试没有用，和加载失败分开显示
const closedCodes = ACTIVITY_CLOSED
const loadError = ref('')
/** 为什么买不了；是整个商城都停了，就不请他去看别的手办 */
const closedCode = ref('')
const shopWide = computed(() => SHOP_WIDE[closedCode.value])
/** 分不清是系统忙还是这件没有活动：两种都说，除了重试也给一条别的路 */
const unclear = ref(false)
/** 活动停了也能单买，不过要这会儿查到过原价（活动停着的时候查不到） */
const singlePrice = computed(() => (market.value?.productId === props.goodsId ? market.value.originalPrice : null))
const retryCooldown = ref(false)

const checkoutOpen = ref(false)
const pending = ref<PurchaseRequest | null>(null)
/** 登录回来时已经加不进去的那个团 */
const missedTeam = ref<string | null>(null)

/** 从“买不了”重新查：不先摆出记着的旧价格，免得闪一下“发起拼团”又没了 */
const recheck = () => loadMarket(true)
async function loadMarket(again: unknown = false) {
  if (!product.value) return
  // 没登录就回来了：刚才点的不算数，免得之后登录时突然弹出确认
  if (!session.user) clearIntent()
  if (!purchasability.value.ok) {
    state.value = 'idle'
    return
  }
  // 真实模式价格和队伍需要登录后查询
  if (isLive && !session.user) {
    state.value = 'login'
    loadPublicTeams()
    return
  }
  const id = props.goodsId
  const seen = again === true ? undefined : seenMarket(id)
  if (seen) {
    market.value = seen
    state.value = 'ready'
    return updateSeen(id)
  }
  state.value = 'loading'
  try {
    const around = lookAround()
    const info = await api.getMarket(props.goodsId, session.user)
    const intent = takeIntent(props.goodsId)
    market.value = await withTeams(info, [wantedId.value, intent?.teamId], around)
    state.value = 'ready'
    resumeIntent(intent)
  } catch (e) {
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    unclear.value = isApiError(e) && e.code === UNCLEAR
    loadError.value = unclear.value ? '可能是系统忙，也可能是这件商品暂时没有活动。' : errorMessage(e)
    state.value = isApiError(e) && closedCodes.includes(e.code ?? '') ? 'closed' : 'error'
    if (state.value === 'closed') rememberPrice(props.goodsId, null)
    closedCode.value = (isApiError(e) && e.code) || ''
    if (isApiError(e) && e.kind === 'rate_limit') {
      retryCooldown.value = true
      setTimeout(() => (retryCooldown.value = false), 3000)
    }
  }
}

/** 上次看到的价格和队伍。想看的团当时没查过、也不在里面，就老实等，免得先说“没找到” */
function seenMarket(id: string): MarketInfo | undefined {
  const any = recall<MarketInfo>(`market:${id}`)
  if (!wantedId.value || any?.teams.some((t) => t.teamId === wantedId.value)) return any
  return recall<MarketInfo>(`market:${id}:${wantedId.value}`)
}

/** 刚看过这件商品：已经显示着上次的价格和队伍，去换成最新的 */
const outdated = ref(false)
async function updateSeen(id: string) {
  outdated.value = false
  try {
    const around = lookAround()
    const info = await withTeams(await api.getMarket(id, session.user), [wantedId.value, checkoutOpen.value ? pending.value?.teamId : null], around)
    if (id === props.goodsId) market.value = info
    toast.clear('stale')
  } catch (e) {
    if (id !== props.goodsId) return
    if (isApiError(e) && e.kind === 'unauthorized') return onUnauthorized()
    // 活动这会儿已经关了：不能再留着旧价格
    if (isApiError(e) && closedCodes.includes(e.code ?? '')) {
      rememberPrice(id, null)
      loadError.value = errorMessage(e)
      closedCode.value = e.code ?? ''
      state.value = 'closed'
      return
    }
    outdated.value = true
    toast.show('没能更新，显示的是刚才的价格和拼团。', 'error', undefined, 'stale')
  }
}
// 每次拿到新的都记下，返回时先用它
watch(market, (m) => {
  if (!m) return
  remember(`market:${m.productId}`, m)
  rememberPrice(m.productId, { original: m.originalPrice, group: m.payPrice })
  if (wantedId.value) remember(`market:${m.productId}:${wantedId.value}`, m)
})

// 从朋友的邀请链接进来：地址里带着队伍号
const invite = useInvite()
const now = useNow()
const invitedId = computed(() => invitedTeamId(route.query.team))
/** 想看的那个团：朋友邀请的，或者在首页点的 */
const wantedId = computed(() => invitedId.value ?? invitedTeamId(route.query.pick))
const wantedLabel = computed(() => (invitedId.value ? '朋友的团' : '你选的'))
const joinedId = ref<string | null>(null)
const wantedTeam = computed(() => {
  if (!wantedId.value) return undefined
  return (market.value ? allTeams.value : (publicTeams.value ?? [])).find((t) => t.teamId === wantedId.value)
})
/** 自己正在等人的团：这一页最该做的是喊朋友来，不是再开一个。想看的那个优先 */
const ownTeam = computed(() => {
  if (state.value !== 'ready') return undefined
  const waiting = allTeams.value.filter((t) => t.isMine && !lapsed.value.has(t.teamId) && t.validEndTime > now.value && t.lockCount < t.targetCount)
  return waiting.find((t) => t.teamId === wantedId.value) ?? waiting[0]
})
const inviteMore = (t: Team) => invite(props.goodsId, t.teamId, { ...t, price: market.value?.payPrice })

/** 这件商品下了单还没付款、还来得及付的：主按钮是去付款，免得以为没买成又下一单 */
const myOrders = ref<Order[]>(knownOrders(session.user))
/** 查完了没有：没查完时按上次记的留着那排按钮 */
const ordersIn = ref(false)
async function loadMyOrders(fresh = false) {
  const who = session.user?.userId
  // 一直查不到也不能老占着，照常让人买
  setTimeout(() => (ordersIn.value = true), 4000)
  let got = await recentOrders(session.user, fresh)
  // 没有订单在等就不会去查；可原来还有团，得知道是付了还是关了
  if (got && !got.length && session.user && teamsOf(myOrders.value).size) got = await api.listOrders(session.user, null, 20).then((page) => page.orders, () => null)
  // 查不到就沿用原来的
  if (who !== session.user?.userId) return
  if (got) myOrders.value = got
  ordersIn.value = true
}
const unpaid = computed(() => {
  // 活动停了、商城暂停时，已经下好的单照样能付
  if (state.value !== 'ready' && state.value !== 'closed') return undefined
  const list = unpaidOf(myOrders.value.filter((o) => o.productId === props.goodsId), appConfig.payTimeoutMinutes, now.value)
  return list.find((o) => o.team?.teamId === wantedId.value) ?? list[0]
})
/** 买不了的时候：自己这件已经付过款、还在等人的，别让他以为没了 */
const stillWaiting = computed(() => (state.value === 'closed' ? waitingOf(myOrders.value.filter((o) => o.productId === props.goodsId), now.value)[0]?.team : undefined))
const ownNote = computed(() =>
  unpaid.value
    ? `你之前下的那单还能付款，还剩 ${payMinutes.value} 分钟。`
    : stillWaiting.value
      ? `你参加的团还在，还差 ${stillWaiting.value.targetCount - stillWaiting.value.lockCount} 人，到期没凑齐原路退款。`
      : '',
)
const left = computed(() => leftOf(myOrders.value))
const lapsed = computed(() => lapsedOf(myOrders.value, appConfig.payTimeoutMinutes, now.value))
const payMinutes = computed(() => (unpaid.value && payDeadline(unpaid.value, appConfig.payTimeoutMinutes, now.value)?.minutes) || 0)
/** 参加不了，自己也没有这件的团在拼或等付款：这一页只剩单独购买 */
const singleOnly = computed(() => !!barred.value && !unpaid.value && !ownTeam.value)
const unpaidTeam = computed(() => unpaid.value?.team?.teamId)
/** 确实查过、但找不到或已经不能加入，才说团没了 */
interface Barred { goods: string; activity: number | string; reason: string }
/** 刚被拒过的几分钟内再进来也记得，不用再点一次才知道 */
const bar = ref<Barred | null>(null)
watch(() => props.goodsId, (id) => (bar.value = recall<Barred>(`barred:${id}`) ?? null), { immediate: true })
/** 这个人参加不了这件商品的拼团，为什么；商品换了活动就不算 */
const barred = computed(() => (state.value === 'ready' && bar.value?.goods === props.goodsId && bar.value.activity === market.value?.activityId ? bar.value.reason : ''))
const inviteState = computed(() => {
  if (!wantedId.value) return null
  if (unpaidTeam.value === wantedId.value) return invitedId.value ? 'unpaid' : null
  // 点开的是自己已经在的团：说清楚，不让人再下一单
  if (wantedTeam.value?.isMine) return invitedId.value && ownTeam.value?.teamId === wantedId.value ? 'mine' : null
  if (joinedId.value === wantedId.value) return null
  // 队伍号不全，查了也查不到，不用等
  if (isCutTeamId(invitedId.value)) return purchasability.value.ok ? 'gone' : null
  // 没加载出来也要让人知道是朋友喊来的
  if (state.value === 'error') return invitedId.value ? 'unknown' : null
  if (state.value !== 'ready' && state.value !== 'login') return null
  const t = wantedTeam.value
  // 没登录时只有公开列表可查：没给全就不能说团没了
  if (!t && state.value === 'login' && publicLoad.value !== 'complete') return publicLoad.value === 'partial' && invitedId.value ? 'unknown' : null
  return t && t.validEndTime > now.value && t.lockCount < t.targetCount ? (invitedId.value ? (barred.value ? 'barred' : 'open') : null) : 'gone'
})

/** 还在查朋友的团：先占好位置，查到时下面不会被往下推 */
const inviteLoading = computed(
  () =>
    !!invitedId.value &&
    !isCutTeamId(invitedId.value) &&
    purchasability.value.ok &&
    joinedId.value !== invitedId.value &&
    (checkingMine.value || state.value === 'loading' || state.value === 'idle' || (state.value === 'login' && !wantedTeam.value && publicLoad.value === 'loading')),
)

/** 朋友的团能加入时，它就是这一页的主按钮；自己开团和单买退到次要位置 */
const inviteTeam = computed(() => (inviteState.value === 'open' ? wantedTeam.value : undefined))

/** 首页点“去参团”过来的：主按钮就是参加那个团，免得顺手点成自己另开一个。自己有单要付、有团在拼的先顾自己的 */
const picked = computed(() => {
  if (invitedId.value || barred.value || unpaid.value || ownTeam.value || joined.value?.going) return undefined
  if (state.value !== 'ready' && state.value !== 'login') return undefined
  const t = wantedTeam.value
  return t && !t.isMine && joinedId.value !== t.teamId && t.validEndTime > now.value && t.lockCount < t.targetCount ? t : undefined
})
const joinLoading = computed(() => inviteLoading.value || (!invitedId.value && !!wantedId.value && !unpaid.value && joinedId.value !== wantedId.value))
/** 加载时按钮上面要不要多留一排：myOrders 查到了会重新算 */
const busy = computed(() => (myOrders.value, busyAhead(session.user, props.goodsId)))
const rowAhead = computed(() => joinLoading.value || busy.value)
/** 价格先到、订单还在路上，或者朋友的团还没查清：那排先空着，不等到了再把下面推下去 */
const rowPending = computed(() => ((busy.value && !ordersIn.value) || inviteLoading.value) && !goTeam.value && !unpaid.value && !ownTeam.value)
/** 这一页主按钮要加入的团 */
const goTeam = computed(() => inviteTeam.value ?? picked.value)

/** 没登录时：只要没确定团没了，主按钮就是登录后加入它；还在查、没查到的也一样，登录回来再核对 */
const loginToJoin = computed(() => state.value === 'login' && !!invitedId.value && (inviteLoading.value || inviteState.value === 'open' || inviteState.value === 'unknown'))
function loginThenJoin() {
  if (!product.value || !invitedId.value) return
  saveIntent({ productId: product.value.id, type: 'join', teamId: invitedId.value })
  router.push({ name: 'login', query: { redirect: route.fullPath } })
}

/** 朋友的团进不去了：查得到就说清是满员还是结束，查不到才说可能 */
const inviteGone = computed(() => {
  const t = wantedTeam.value
  if (isCutTeamId(invitedId.value)) return { head: '邀请链接没复制全', why: '让朋友重发一次吧。' }
  if (!t) return { head: '没找到朋友的拼团', why: '可能满员或结束了。' }
  return t.validEndTime <= now.value ? { head: '朋友的团已经结束了', why: '' } : { head: '朋友的团已经满员了', why: '' }
})
/** 还能加入的别的团有几个 */
const otherTeams = computed(
  () =>
    (market.value?.teams ?? publicTeams.value ?? []).filter(
      (t) => t.teamId !== wantedId.value && !t.isMine && t.validEndTime > now.value && t.lockCount < t.targetCount,
    ).length,
)
function seeTeams() {
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  teamsSection.value?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' })
}

/** 想看的团排最前面，然后是自己还在等人的：先看到自己的，再看别人的 */
function invitedFirst<T extends Team>(teams: T[]): T[] {
  const at = Date.now()
  const rank = (t: T) => (t.teamId === wantedId.value ? 2 : t.isMine && t.lockCount < t.targetCount && t.validEndTime > at ? 1 : 0)
  return [...teams].sort((a, b) => rank(b) - rank(a))
}

/** 和查价同时去查：公开的团，还有自己正在等的团（有订单在等时才查） */
function lookAround() {
  // 演示数据本来就给全了
  if (!isLive || !session.user) return null
  const open = api.listActiveTeams(PUBLIC_LIMIT).catch(() => null)
  return { open, both: Promise.all([open, joinedTeams(session.user)]) }
}
/** 价格已经到了，最多再等这么久，补不全就先只显示接口给的 */
const EXTRA_WAIT_MS = 800

/** 接口每次只随机给两个别人的团，用公开列表补全；指定要看的团一定要等到 */
async function withTeams(info: MarketInfo, ids: (string | null | undefined)[], around: ReturnType<typeof lookAround>): Promise<MarketInfo> {
  const here = (t: ActiveTeam) => t.productId === info.productId && t.activityId === info.activityId
  const got = around && (await within(around.both, EXTRA_WAIT_MS))
  if (got?.[0] && got[1] && session.user) {
    info = { ...info, teams: addPublicTeams(info.teams, got[0].filter(here), got[1], maskUserId(session.user.userId)) }
  }
  const missing = ids.filter((id) => id && !info.teams.some((t) => t.teamId === id))
  let extra: Team[] = []
  if (missing.length) {
    try {
      const all = (await (around ? around.open : api.listActiveTeams(PUBLIC_LIMIT))) ?? []
      extra = all.filter((t) => missing.includes(t.teamId) && here(t))
    } catch {
      /* 补不上就只显示接口给的 */
    }
  }
  return { ...info, teams: rankTeams([...extra, ...info.teams], wantedId.value) }
}

/** 未登录也能看到正在进行的团：和首页用同一个公开接口，挑出这件商品的；null 表示不确定，只显示登录提示 */
const PUBLIC_LIMIT = 20
const publicTeams = ref<ActiveTeam[] | null>(null)
/** complete 是公开列表已经给全了，partial 是没给全或没拿到 */
const publicLoad = ref<'loading' | 'complete' | 'partial'>('loading')

async function loadPublicTeams(quiet = false) {
  const id = props.goodsId
  const show = (all: ActiveTeam[]) => {
    const mine = all.filter((t) => t.productId === id)
    // 列表取满了却没有这件商品，不能断定没人开团
    if (!mine.length && all.length >= PUBLIC_LIMIT) publicTeams.value = null
    // 正在看的留在原位，只换人数
    else if (quiet && publicTeams.value?.length) publicTeams.value = mergeTeams(publicTeams.value, mine, { teams: mine, complete: all.length < PUBLIC_LIMIT }, null, undefined, watchingTeams()) as ActiveTeam[]
    else publicTeams.value = rankTeams(mine, wantedId.value)
  }
  if (!quiet) {
    publicTeams.value = null
    publicLoad.value = 'loading'
    const seen = recall<ActiveTeam[]>('public-teams')
    if (seen && (!wantedId.value || seen.some((t) => t.teamId === wantedId.value))) show(seen)
  }
  try {
    const all = await api.listActiveTeams(PUBLIC_LIMIT)
    if (id !== props.goodsId) return
    publicLoad.value = all && all.length < PUBLIC_LIMIT ? 'complete' : 'partial'
    if (!all) return
    remember('public-teams', all)
    show(all)
  } catch {
    if (id === props.goodsId && publicLoad.value === 'loading') publicLoad.value = 'partial'
    /* 拿不到就显示登录提示 */
  }
}

/** 团多时先收着，点一下再全部列出来 */
const teamsOpen = ref(false)
watch(() => props.goodsId, () => (teamsOpen.value = false))
const allTeams = computed<Team[]>(() => (state.value === 'login' ? publicTeams.value : withoutLeft(market.value?.teams ?? [], left.value)) ?? [])
const shownTeams = computed(() => foldTeams(allTeams.value, teamsOpen.value))
/** 展开后接着停在新出来的第一个团上，键盘和读屏不用从头找 */
async function openTeams() {
  const at = shownTeams.value.length
  teamsOpen.value = true
  await nextTick()
  teamsSection.value?.querySelectorAll<HTMLElement>('.team')[at]?.querySelector('button')?.focus({ preventScroll: true })
}
/** 占位放几条：首页刚拿到过公开列表，就照这件商品的团数来，到了不把下面推下去 */
const bones = computed(() => {
  const seen = recall<ActiveTeam[]>('public-teams')
  return seen ? Math.max(1, foldTeams(seen.filter((t) => t.productId === props.goodsId), false).length) : 2
})
const foldedCount = computed(() => allTeams.value.length - shownTeams.value.length)

/** 静默刷新拼团状态（下单后、有队伍到期、准备参团时），失败不打断用户 */
async function refreshMarket() {
  const id = props.goodsId
  try {
    const info = await api.getMarket(id, session.user)
    const got = new Set(info.teams.map((t) => t.teamId))
    const before = market.value?.teams ?? []
    let open: { teams: Team[]; complete: boolean } | null = null
    if (before.some((t) => (t.isMine || isJoinable(t)) && !got.has(t.teamId)) || (wantedId.value && !got.has(wantedId.value))) {
      const all = await api.listActiveTeams(PUBLIC_LIMIT).catch(() => null)
      if (all) open = { teams: all.filter((t) => t.productId === id && t.activityId === info.activityId), complete: all.length < PUBLIC_LIMIT }
    }
    if (id !== props.goodsId) return
    const teams = mergeTeams(before, info.teams, open, checkoutOpen.value ? pending.value?.teamId : null, undefined, watchingTeams())
    const wanted = teams.some((t) => t.teamId === wantedId.value) ? undefined : open?.teams.find((t) => t.teamId === wantedId.value)
    market.value = { ...info, teams: invitedFirst(wanted ? [wanted, ...teams] : teams) }
  } catch (e) {
    // 活动停了：不留着点了没用的“发起拼团”；别的错误保留旧数据
    if (id === props.goodsId && isApiError(e) && closedCodes.includes(e.code ?? '')) {
      loadError.value = errorMessage(e)
      closedCode.value = e.code ?? ''
      state.value = 'closed'
    }
  }
}

// 停在页面上时有队伍到期：换掉它，顺便看看其他队伍的最新人数
let deadline: ReturnType<typeof setTimeout> | undefined
watch(
  () => market.value?.teams,
  (teams) => {
    clearTimeout(deadline)
    const ends = (teams ?? []).map((t) => t.validEndTime).filter((t) => t > serverNow())
    if (!ends.length) return
    const wait = Math.min(...ends) - serverNow() + 1000
    // 一天以后的事不用等，回到页面时会刷新
    if (wait < 86_400_000) deadline = setTimeout(() => refreshMarket(), wait)
  },
)
onBeforeUnmount(() => clearTimeout(deadline))

/** 列表里的团还差几人：只更新正在显示的，不添新的，免得看着看着列表变长 */
async function refreshCounts() {
  if (state.value === 'login') return loadPublicTeams(true)
  if (state.value !== 'ready' || !market.value) return
  const id = props.goodsId
  const all = await api.listActiveTeams(PUBLIC_LIMIT)
  if (!all || id !== props.goodsId || !market.value) return
  const { teams, activityId } = market.value
  const mine = all.filter((t) => t.productId === id && t.activityId === activityId)
  // 原来没有团，现在有人开了
  if (!teams.length) return mine.length ? refreshMarket() : undefined
  const next = mergeTeams(teams, [], { teams: mine, complete: all.length < PUBLIC_LIMIT }, checkoutOpen.value ? pending.value?.teamId : null, undefined, watchingTeams())
  market.value = { ...market.value, teams: next }
}

// 拼团列表在屏幕里时每半分钟更新一次；开着透视时不查，免得刷掉正在看的记录
const teamsSection = ref<HTMLElement | null>(null)
let teamsInView = false
/** 正看着列表；切到后台不算 */
const watchingTeams = () => teamsInView && !document.hidden
/** 往上滑走了：满员、到期的留着没用，收掉；朋友喊来的那个和自己的留着 */
function dropGone() {
  const keep = (t: Team) => t.isMine || t.teamId === wantedId.value || t.teamId === pending.value?.teamId || isJoinable(t)
  if (market.value?.teams.some((t) => !keep(t))) market.value = { ...market.value, teams: market.value.teams.filter(keep) }
  if (publicTeams.value?.some((t) => !keep(t))) publicTeams.value = publicTeams.value.filter(keep)
}
const countsWatcher = usePolling(async () => {
  if (!document.hidden && !xrayEnabled.value) {
    // 过了付款时限的，商城一两分钟内会关掉
    if (lapsed.value.size) void loadMyOrders(true)
    await refreshCounts()
  }
  return false
}, 30_000)
let teamsSeen: IntersectionObserver | undefined
watch(
  teamsSection,
  (el) => {
    teamsSeen?.disconnect()
    countsWatcher.stop()
    if (!el || typeof IntersectionObserver === 'undefined') return
    teamsSeen = new IntersectionObserver(([e]) => {
      teamsInView = e.isIntersecting
      if (teamsInView) countsWatcher.start()
      else {
        countsWatcher.stop()
        // 往下滑过去的先不收：上面少几行，正在看的内容会跳
        if (e.boundingClientRect.top > 0) dropGone()
      }
    })
    teamsSeen.observe(el)
  },
  { flush: 'post' },
)
onBeforeUnmount(() => teamsSeen?.disconnect())

// 手机上拼团列表在第二屏：还没滚到时，先在购买栏上面露出最快能成的那个团
const teamsAhead = ref(false)
const teamsPlaced = ref(false)
let aheadWatcher: IntersectionObserver | undefined
watch(
  teamsSection,
  (el) => {
    aheadWatcher?.disconnect()
    teamsAhead.value = teamsPlaced.value = false
    if (!el || typeof IntersectionObserver === 'undefined') return
    // 底下让出购买栏和这一条的高度，标题真的露出来了才收；上面不设边，滚过去了也算看过，从页底一下跳回来照样会触发
    aheadWatcher = new IntersectionObserver(([e]) => {
      teamsAhead.value = !e.isIntersecting
      teamsPlaced.value = true
    }, { rootMargin: '99999px 0px -150px' })
    aheadWatcher.observe(el)
  },
  { flush: 'post' },
)
onBeforeUnmount(() => aheadWatcher?.disconnect())
/** 首页点过来的团没了，说明写在拼团列表里；列表还在屏幕外就另外提一句，免得把黄条上的当成刚才选的 */
let toldGone = ''
watch([() => inviteState.value === 'gone' && !invitedId.value, teamsPlaced], ([gone, placed]) => {
  const id = wantedId.value
  if (!gone || !placed || !id || toldGone === id) return
  toldGone = id
  if (teamsAhead.value && !checkoutOpen.value) toast.show('你选的团可能已经满员或结束了，可以换一个，或者自己发起。')
})
/** 有朋友的团要进、自己已经在拼时不提；首页点过来的那个优先 */
const quickTeam = computed(() => {
  if (!teamsAhead.value || barred.value || invitedId.value || unpaid.value || rowPending.value || (state.value !== 'ready' && state.value !== 'login')) return undefined
  if (allTeams.value.some((t) => t.isMine && !lapsed.value.has(t.teamId) && t.validEndTime > now.value)) return undefined
  return nextBest(allTeams.value, new Set(), quickId.value ?? wantedId.value, now.value)
})
/** 露出来的还能加入就不换，免得手指要点时变成别的 */
const quickId = ref<string | null>(null)
watch(quickTeam, (t) => t && (quickId.value = t.teamId))
watch(() => props.goodsId, () => (quickId.value = null))

function onUnauthorized() {
  session.logout()
  toast.show('登录已失效，请重新登录。', 'error')
  router.push({ name: 'login', query: { redirect: route.fullPath } })
}

/** 确认下单时才发现登录过期：记住选的是什么，登录回来接着确认 */
function onCheckoutUnauthorized() {
  const p = pending.value
  if (p) saveIntent({ productId: p.productId, type: p.type, teamId: p.teamId })
  onUnauthorized()
}

function startPurchase(type: PurchaseType, team?: Team, fresh = false) {
  if (!product.value || !purchasability.value.ok) return
  if (!session.user) {
    saveIntent({ productId: product.value.id, type, teamId: team?.teamId })
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  if (!market.value) return
  if (type === 'join' && !isJoinable(team)) {
    toast.show('这个拼团已结束或满员，可以另开一团。', 'error')
    return
  }
  pending.value = {
    productId: product.value.id,
    type,
    activityId: market.value.activityId,
    teamId: team?.teamId,
  }
  checkoutOpen.value = true
  // 列表可能是几分钟前的：趁用户看确认信息时核对一次，满员了弹窗会马上说，不用等点了确认
  if (type === 'join' && !fresh) refreshMarket()
}

// 登录回来后恢复购买意图，但仍需用户在弹窗里确认
function resumeIntent(intent: PurchaseIntent | null) {
  if (!intent || !market.value) return
  if (intent.type === 'join') {
    const team = market.value.teams.find((t) => t.teamId === intent.teamId)
    if (team?.isMine) {
      // 登录前认不出是自己的团：不能让人在里面再下一单。从邀请链接进来的，页面顶上已经写着
      if (inviteState.value !== 'mine') toast.show('你已经在这个团里了，不用再参团。')
      return
    }
    if (!isJoinable(team)) {
      // 去登录的工夫没赶上：照样打开，里面说明原因，可以接着自己开一团
      pending.value = { productId: intent.productId, type: 'join', activityId: market.value.activityId, teamId: intent.teamId }
      missedTeam.value = intent.teamId ?? null
      checkoutOpen.value = true
      return
    }
    startPurchase('join', team, true)
  } else {
    startPurchase(intent.type)
  }
}

/** 想加入的团在确认前满员或结束了：不关弹窗，直接改成自己开一团 */
function openOwnTeam() {
  if (!pending.value || !market.value) return
  pending.value = { productId: pending.value.productId, type: 'open', activityId: market.value.activityId, teamId: undefined }
}

/** 没赶上的换成另一个能加入的团 */
function joinOtherTeam(teamId: string) {
  if (!pending.value || !market.value) return
  pending.value = { productId: pending.value.productId, type: 'join', activityId: market.value.activityId, teamId }
}

/** 活动过了时间也查得到拼团价，下单才知道拼不了：页面跟着换，不留着点了必失败的“发起拼团” */
function onGroupClosed(reason: string, code = '') {
  rememberPrice(props.goodsId, null)
  loadError.value = reason
  closedCode.value = code
  state.value = 'closed'
}

/** 次数用完了、不在活动人群里：团还在，只是这个人进不去。再点哪个团都一样，页面上也不再请他参团 */
function onGroupBarred(reason: string) {
  if (!market.value) return
  bar.value = { goods: props.goodsId, activity: market.value.activityId, reason }
  remember(`barred:${props.goodsId}`, bar.value)
  refreshMarket()
}

/** 活动停了或次数用完了：同一个弹窗里改成按原价单买 */
function switchToSingle() {
  if (!pending.value || !market.value) return
  pending.value = { productId: pending.value.productId, type: 'single', activityId: market.value.activityId, teamId: undefined }
}

function onCheckoutClose() {
  checkoutOpen.value = false
  // 可能下了单没付款：主按钮马上换成去付款
  loadMyOrders(true)
}

function onCheckoutChanged() {
  // 已经加入朋友的团，邀请条用不上了；团满后也不会误报“没找到”
  if (pending.value?.teamId && pending.value.teamId === wantedId.value) joinedId.value = pending.value.teamId
  refreshMarket()
}

/** 朋友的团加不进去：可能是自己早就在里面 */
const cannotJoin = computed(() => inviteState.value === 'gone' && state.value === 'ready' && !isCutTeamId(invitedId.value))
const { checking: checkingMine, joined } = useJoinedTeam(() => session.user, invitedId, cannotJoin, myOrders, now)
/** 已经在里面的，再开一团不是这一页最该做的事 */
const staying = computed(() => !!joined.value?.going)

watch([() => props.goodsId, wantedId], loadMarket, { immediate: true })
watch([() => props.goodsId, () => session.user?.userId], () => loadMyOrders(), { immediate: true })
useBackOnline(() => {
  if (state.value === 'error') loadMarket()
  else if (outdated.value && state.value === 'ready') updateSeen(props.goodsId)
})
useFreshOnReturn(() => {
  if (state.value === 'ready') {
    refreshMarket()
    // 可能在别的窗口付完了
    loadMyOrders(!!unpaid.value)
  } else if (state.value === 'login') loadPublicTeams(true)
})
useFreshOnReturn(() => state.value === 'error' && !retryCooldown.value && loadMarket(), RETRY_AWAY_MS)
// 说了“过一会儿再来看看”：回来时替他查一次
useFreshOnReturn(() => state.value === 'closed' && shopWide.value && !checkoutOpen.value && recheck())
watch(
  () => product.value?.name,
  (name) => {
    document.title = `${name ?? '没有这件商品'} | 玩集 TOYSPACE`
  },
  { immediate: true },
)

// 电脑上：价格和下单按钮滚出屏幕后，在顶栏下面补一条购买栏
const buySection = ref<HTMLElement | null>(null)
const buyPassed = ref(false)
let buyWatcher: IntersectionObserver | undefined
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return
  buyWatcher = new IntersectionObserver(
    ([e]) => (buyPassed.value = !e.isIntersecting && e.boundingClientRect.bottom < window.innerHeight / 2),
    { rootMargin: '-64px 0px 0px' },
  )
  watch(
    buySection,
    (el) => {
      buyWatcher?.disconnect()
      buyPassed.value = false
      if (el) buyWatcher?.observe(el)
    },
    { immediate: true },
  )
})
onBeforeUnmount(() => buyWatcher?.disconnect())

const saving = computed(() => (market.value ? Number((market.value.originalPrice - market.value.payPrice).toFixed(2)) : 0))
const targetCount = computed(() => market.value?.teams[0]?.targetCount ?? (isLive ? null : product.value?.demoTarget) ?? null)
const targetText = computed(() => (targetCount.value ? `${targetCount.value} 人成团` : '人齐成团'))
</script>

<template>
  <NotFoundView v-if="!product" missing="product" :invited="!!invitedId" />

  <article v-else class="container detail" :class="{ 'has-bar': purchasability.ok }">
    <nav class="crumbs" aria-label="当前位置">
      <RouterLink to="/">首页</RouterLink>
      <span aria-hidden="true">/</span>
      <RouterLink :to="{ path: '/', query: { c: product.category }, hash: '#shelf' }">{{
        categoryName(product.category)
      }}</RouterLink>
      <span aria-hidden="true">/</span>
      <span aria-current="page">{{ product.name }}</span>
    </nav>

    <div v-if="inviteLoading" class="invite open" role="status">
      <p>
        <span class="from">朋友喊你来拼团</span>
        <strong>正在看还差几人</strong>
        <span class="when">稍等一下</span>
      </p>
    </div>
    <div v-else-if="joined" class="invite" :class="joined.going ? 'mine' : 'gone back'" role="status">
      <p>
        <span class="from">{{ joined.from }}</span>
        <strong>{{ joined.head }}</strong>
        <span class="when">{{ joined.why }}</span>
      </p>
      <RouterLink to="/orders" class="btn btn-small stay" :class="joined.going ? 'btn-primary' : 'btn-secondary'">看订单</RouterLink>
    </div>
    <div v-else-if="inviteState && invitedId" class="invite" :class="inviteState === 'barred' ? 'gone' : inviteState" role="status">
      <p v-if="inviteState === 'open' && wantedTeam">
        <span class="from">朋友喊你来拼团<template v-if="saving > 0">，<b>省 ¥{{ formatPrice(saving) }}</b></template></span>
        <strong>{{ wantedTeam.targetCount - wantedTeam.lockCount === 1 ? '就差你一个' : `还差 ${wantedTeam.targetCount - wantedTeam.lockCount} 人` }}</strong>
        <span class="when">
          <span>{{ wantedTeam.ownerLabel }} 的团</span>
          <span :class="{ soon: endsSoon(wantedTeam.validEndTime - now) }">{{ endsSoon(wantedTeam.validEndTime - now) ? '快结束' : '剩余' }} <time class="num">{{ formatCountdown(wantedTeam.validEndTime - now) }}</time></span>
        </span>
      </p>
      <p v-else-if="inviteState === 'unpaid'">
        <span class="from">这个团给你留了位置</span>
        <strong>还没付款</strong>
        <span class="when"><span :class="{ soon: payMinutes <= 5 }">{{ payMinutes }} 分钟内付款，超时位置会让出来</span></span>
      </p>
      <p v-else-if="inviteState === 'mine' && ownTeam">
        <span class="from">你已经在这个团里了</span>
        <strong>还差 {{ ownTeam.targetCount - ownTeam.lockCount }} 人</strong>
        <span class="when">
          <span :class="{ soon: endsSoon(ownTeam.validEndTime - now) }">{{ endsSoon(ownTeam.validEndTime - now) ? '快结束' : '剩余' }} <time class="num">{{ formatCountdown(ownTeam.validEndTime - now) }}</time></span>
        </span>
      </p>
      <p v-else-if="inviteState === 'unknown'">
        <strong>朋友喊你来拼团</strong>
        <span>{{ state === 'error' ? '这个团的情况没加载出来，重新加载看看。' : '登录后就能看到这个团还差几人。' }}</span>
      </p>
      <p v-else-if="inviteState === 'barred'">
        <strong>朋友的团你加不进去</strong>
        <span>{{ barred }}</span>
      </p>
      <p v-else>
        <strong>{{ inviteGone.head }}</strong>
        <span>{{ inviteGone.why }}{{ barred ? '' : otherTeams ? `还有 ${otherTeams} 个团能加入，也能自己开一个。` : '可以自己发起一个，再喊朋友来。' }}</span>
      </p>
      <!-- 五人以内画座位，一眼看到自己补哪个位置 -->
      <SeatRow v-if="inviteTeam && inviteTeam.targetCount <= 5" class="invite-seats" :class="{ many: inviteTeam.targetCount > 3 }" :total="inviteTeam.targetCount" :filled="inviteTeam.lockCount" :you="inviteTeam.lockCount + 1" />
      <SeatRow v-if="inviteState === 'mine' && ownTeam && ownTeam.targetCount <= 5" class="invite-seats" :class="{ many: ownTeam.targetCount > 3 }" :total="ownTeam.targetCount" :filled="ownTeam.lockCount" />
      <RouterLink v-if="inviteState === 'unpaid'" to="/orders" class="btn btn-primary btn-small">去付款</RouterLink>
      <button v-if="inviteState === 'mine' && ownTeam" type="button" class="btn btn-primary btn-small" @click="inviteMore(ownTeam)">邀请朋友</button>
      <button v-if="inviteState === 'gone' && otherTeams && !barred" type="button" class="btn btn-secondary btn-small stay" @click="seeTeams">看别的团</button>
      <button
        v-if="inviteState === 'open'"
        type="button"
        class="btn btn-primary btn-small"
        :disabled="checkoutOpen"
        @click="startPurchase('join', wantedTeam)"
      >
        加入这个团
      </button>
    </div>

    <div class="columns">
    <div class="top">
      <!-- 左侧做成一个大手办盒：作品色条 + 开窗图集 -->
      <div class="box" :class="product.category">
        <p class="box-top">
          <span class="num">{{ product.line }}</span>
          <span>{{ product.maker }}</span>
        </p>
        <ProductGallery :images="product.images" class="box-gallery" />
      </div>

      <div class="info">
      <section ref="buySection" class="buy" aria-labelledby="product-name">
        <p class="kicker"><span class="series-tag" :class="product.category">{{ categoryName(product.category) }}</span><span v-if="linePrefix" class="line-name num" aria-hidden="true">{{ linePrefix }}</span></p>
        <h1 id="product-name">
          <span v-if="linePrefix" class="visually-hidden">{{ linePrefix }}</span>
          {{ characterName(product) }}
        </h1>
        <p class="tagline"><span v-for="part in product.tagline.match(/[^，]+，?/g)" :key="part">{{ part }}</span></p>

        <div v-if="!purchasability.ok" class="notice warn" role="status">
          {{ purchasability.reason }}
        </div>

        <div v-else-if="state === 'login'" class="price-box locked">
          <div class="price-main">
            <span class="price-label">拼团价</span>
            <span class="price-hidden num" aria-hidden="true">¥<i /><i /><i /></span>
          </div>
          <p class="rule">{{ loginToJoin || picked ? '登录后先看价格，确认了才下单。到期没凑齐原路退款。' : '登录后查看拼团价，还能发起或加入拼团。' }}</p>
          <button v-if="loginToJoin" type="button" class="btn btn-primary btn-block" @click="loginThenJoin">登录后加入朋友的团</button>
          <button v-else-if="picked" type="button" class="btn btn-primary btn-block" @click="startPurchase('join', picked)">登录后参加你选的团</button>
          <RouterLink v-else :to="{ name: 'login', query: { redirect: route.fullPath } }" class="btn btn-primary btn-block">
            登录看价格
          </RouterLink>
        </div>

        <!-- 占位和加载后的内容一样高，数据到了下面不会被往下推 -->
        <div v-else-if="state === 'loading' || state === 'idle'" class="ghost" role="status">
          <span class="visually-hidden">正在加载价格</span>
          <SlowNote />
          <!-- 用同样的字占位，只是看不见：字号调大、窄屏折行时也和加载后一样高 -->
          <div class="price-box" aria-hidden="true">
            <div class="price-main"><span class="price-label g-text">拼团价</span><PriceTag :value="169" size="lg" class="g-text" /></div>
            <p class="price-sub"><span class="g-text">单买 <PriceTag :value="199" size="sm" /></span><span class="save g-text">拼团省 ¥30</span></p>
            <p class="rule"><span class="g-text">3 人成团，到期没凑齐原路退款。</span></p>
            <SeatRow class="price-seats g-seats" :total="3" :filled="0" />
          </div>
          <!-- 从朋友的链接、首页的拼团点进来：上面多一排加入那个团的按钮 -->
          <div class="actions" :class="{ invited: rowAhead }" aria-hidden="true"><span v-if="rowAhead" class="btn g-btn join">加入朋友的团 ¥169</span><span class="btn g-btn">单独购买 ¥199</span><span class="btn g-btn">发起拼团 ¥169</span></div>
          <p class="xray-line" aria-hidden="true" />
        </div>

        <StateBlock v-else-if="state === 'closed'" :class="{ dead: !singlePrice }" kind="empty" :title="singlePrice ? '现在不能拼团' : (shopWide?.title ?? '现在买不了')" :detail="(singlePrice ? loadError : (shopWide?.detail ?? '这件暂时没有在卖，价格也查不到。先看看别的手办吧。')) + ownNote">
          <div class="ways" :class="{ below: ownNote }" data-focus-row>
            <button v-if="shopWide" type="button" class="btn btn-secondary btn-small" @click="recheck">重新查价格</button>
            <RouterLink v-else to="/#shelf" class="btn btn-secondary btn-small">看看别的手办</RouterLink>
            <RouterLink v-if="ownNote" to="/orders" class="btn btn-primary btn-small in-bar">{{ unpaid ? '去付款' : '看我的拼团' }}</RouterLink>
            <button v-else-if="singlePrice" type="button" class="btn btn-primary btn-small in-bar" @click="startPurchase('single')">单独购买 ¥{{ formatPrice(singlePrice) }}</button>
          </div>
        </StateBlock>

        <StateBlock v-else-if="state === 'error' && unclear" class="dead" kind="error" title="价格没有加载出来" :detail="loadError">
          <div class="ways" data-focus-row>
            <RouterLink to="/#shelf" class="btn btn-secondary btn-small">看看别的手办</RouterLink>
            <button type="button" class="btn btn-primary btn-small" @click="loadMarket">重新加载</button>
          </div>
        </StateBlock>

        <StateBlock
          v-else-if="state === 'error'"
          kind="error"
          title="价格没有加载出来"
          :detail="loadError"
          :action-label="retryCooldown ? '稍等几秒' : '重新加载'"
          @action="!retryCooldown && loadMarket()"
        />

        <template v-else-if="market">
          <div class="price-box">
            <div class="price-main">
              <span class="price-label">{{ singleOnly ? '单买价' : '拼团价' }}</span>
              <PriceTag :value="singleOnly ? market.originalPrice : market.payPrice" size="lg" :tone="singleOnly ? 'ink' : 'violet'" />
              <XrayNote
                label="规则树试算"
                text="价格不是写死的：拼团服务用规则树逐个节点算出来。限流 → 参数校验 → DCC 降级与切量 → 多线程查活动和折扣（直减、满减、折扣、N 元购四种策略）→ 人群标签 → 组装结果。"
              />
            </div>
            <p v-if="!singleOnly" class="price-sub">
              单买 <PriceTag :value="market.originalPrice" size="sm" tone="muted" strike />
              <span v-if="saving > 0" class="save">拼团省 ¥{{ formatPrice(saving) }}</span>
            </p>
            <p v-if="barred" class="rule barred" role="status">{{ barred }}</p>
            <p v-else class="rule">{{ targetText }}，到期没凑齐原路退款。</p>
            <!-- 开团后自己占一个位置，其余等朋友来 -->
            <SeatRow v-if="!singleOnly && targetCount && targetCount <= 5" class="price-seats" :class="{ many: targetCount > 3, below: xrayEnabled }" :total="targetCount" :filled="(goTeam ?? ownTeam)?.lockCount ?? 1" :you="goTeam ? goTeam.lockCount + 1 : undefined" />
          </div>
          <div class="actions" data-focus-row :class="{ invited: goTeam || unpaid || ownTeam || rowPending }">
            <button v-if="goTeam" type="button" class="btn btn-primary join" :disabled="checkoutOpen" @click="startPurchase('join', goTeam)">
              {{ inviteTeam ? '加入朋友的团' : '参加你选的团' }} ¥{{ formatPrice(market.payPrice) }}
            </button>
            <RouterLink v-else-if="unpaid" to="/orders" class="btn btn-primary join">去付款，还剩 {{ payMinutes }} 分钟</RouterLink>
            <button v-else-if="ownTeam" type="button" class="btn btn-primary join" @click="inviteMore(ownTeam)">
              邀请朋友，还差 {{ ownTeam.targetCount - ownTeam.lockCount }} 人
            </button>
            <span v-else-if="rowPending" class="btn g-btn join waiting" aria-hidden="true">去付款</span>
            <button type="button" class="btn" :class="singleOnly ? 'btn-primary' : 'btn-secondary'" @click="startPurchase('single')">
              单独购买 ¥{{ formatPrice(market.originalPrice) }}
            </button>
            <button v-if="!barred" type="button" class="btn" :class="goTeam || unpaid || ownTeam || rowPending || staying ? 'btn-secondary' : 'btn-primary'" @click="startPurchase('open')">
              {{ ownTeam || unpaidTeam || staying ? '再开一团' : '发起拼团' }} ¥{{ formatPrice(market.payPrice) }}
            </button>
          </div>
          <p class="xray-line">
            <XrayNote
              label="锁单责任链"
              text="下单时商城先防重复提交，再请拼团服务锁单：责任链依次校验活动是否可用、用户参与次数、组队名额，全部通过才落库，然后商城去支付宝下单；支付宝下单失败会回滚锁单。"
            />
          </p>
        </template>
      </section>

      <section id="teams" ref="teamsSection" class="team-block" aria-labelledby="teams-title">
          <div class="team-head">
          <h2 id="teams-title">
            正在拼团
            <XrayNote
              label="Redis 组队名额"
              text="参团时拼团服务用 Redis 原子自增抢占队伍名额，超过目标人数直接失败，避免高并发下超卖；退单后通过恢复键把名额补回来。"
            />
          </h2>
          <p v-if="state === 'ready' && market?.stats.teamCount" class="stats">
            已开团 {{ groupDigits(market.stats.teamCount) }} 个，参团 {{ groupDigits(market.stats.userCount) }} 人
            <span v-if="!isLive" class="demo-tag">演示数据</span>
          </p>
          <p v-else-if="state === 'loading' || state === 'idle'" class="stats ghost" aria-hidden="true"><span class="g-text">已开团 12 个，参团 31 人</span></p>
          </div>
          <!-- 从首页点进来会直接滚到这里，提示就放在这里 -->
          <p v-if="inviteState === 'gone' && !invitedId" class="pick-gone" role="status">你选的团可能已经满员或结束了，看看别的团，或者自己发起一个。</p>
          <template v-if="state === 'ready' && market">
            <ul v-if="allTeams.length" class="teams">
              <TeamItem
                v-for="t in shownTeams"
                :key="t.teamId"
                :team="t"
                :busy="checkoutOpen"
                :disabled-reason="barred"
                :pay-minutes="t.teamId === unpaidTeam ? payMinutes : undefined"
                :lapsed="lapsed.has(t.teamId)"
                :tag="t.teamId === wantedId && !t.isMine ? wantedLabel : undefined"
                @join="startPurchase('join', $event)"
                @invite="inviteMore($event)"
              />
            </ul>
            <p v-else class="empty-teams">{{ barred ? '还没有人开团。' : '还没有人开团。发起拼团后，把邀请链接发给朋友一起拼。' }}</p>
          </template>
          <ul v-else-if="state === 'login' && publicTeams?.length" class="teams">
            <TeamItem
              v-for="t in shownTeams"
              :key="t.teamId"
              :team="t"
              :tag="t.teamId === wantedId ? wantedLabel : undefined"
              @join="startPurchase('join', $event)"
            />
          </ul>
          <p v-else-if="state === 'login'" class="empty-teams">
            {{ publicTeams ? '还没有人开团。登录后可以发起，再邀请朋友。' : '登录后可以看到这件商品正在进行的拼团。' }}
          </p>
          <p v-else-if="!purchasability.ok" class="empty-teams">这件商品暂不开放拼团。</p>
          <p v-else-if="state === 'closed'" class="empty-teams">{{ shopWide ? '恢复以后' : '有活动时' }}，正在进行的拼团会显示在这里。</p>
          <SkeletonCards v-else-if="state === 'loading' || state === 'idle'" kind="team" :count="bones" label="正在加载拼团" />
          <p v-else class="empty-teams">拼团信息加载后显示在这里。</p>
          <button v-if="foldedCount > 0 && (state === 'ready' || state === 'login')" type="button" class="btn btn-secondary more-teams" @click="openTeams">再看 {{ foldedCount }} 个拼团</button>
      </section>
      </div>
    </div>

    <section class="block about" aria-labelledby="about-title">
      <div class="about-body">
        <h2 id="about-title">设计介绍</h2>
        <p v-for="(para, i) in product.description" :key="i">{{ para }}</p>
        <SizeCompare :product="product" />
        <p class="disclaimer">
          图片来自 Good Smile Company，<a :href="product.sourceUrl" target="_blank" rel="noopener noreferrer">查看官方产品页</a>
        </p>
      </div>
      <div class="box-back">
        <h2>盒背说明</h2>
        <dl class="specs">
          <div><dt>尺寸</dt><dd>{{ product.size }}</dd></div>
          <div><dt>材质</dt><dd>{{ product.material }}</dd></div>
          <div><dt>比例</dt><dd>{{ product.scale }}</dd></div>
          <div><dt>厂商</dt><dd>{{ product.maker }}</dd></div>
          <div><dt>系列</dt><dd>{{ product.line }}</dd></div>
          <div><dt>官方定价</dt><dd>{{ product.officialPriceJpy.toLocaleString('zh-CN') }} 日元（本站价格为演示价）</dd></div>
        </dl>
        <!-- 真的条形码，扫出来是商品编号 -->
        <div v-if="barcode" class="barcode" aria-hidden="true">
          <svg :viewBox="`0 0 ${barcode.width} 20`" :width="barcode.width * 2" height="40" preserveAspectRatio="none" shape-rendering="crispEdges">
            <rect v-for="b in barcode.bars" :key="b.x" :x="b.x" y="0" :width="b.w" height="20" />
          </svg>
          <span class="num">{{ product.id }}</span>
        </div>
      </div>
    </section>
    </div>

    <section class="block others" aria-labelledby="others-title">
      <h2 id="others-title">货架上还有</h2>
      <ProductShelf :products="others" />
    </section>

    <!-- 购买栏：手机固定在底部；电脑上滚过价格后出现在顶栏下面 -->
    <div v-if="purchasability.ok" class="buy-bar" data-focus-row :class="{ passed: buyPassed }" role="region" aria-label="购买">
      <button v-if="quickTeam && !xrayEnabled" type="button" class="quick" :disabled="checkoutOpen" @click="picked ? seeTeams() : startPurchase('join', quickTeam)">
        <span class="quick-left">{{ quickTeam.teamId === wantedId ? '你选的团' : '' }}还差 <b>{{ quickTeam.targetCount - quickTeam.lockCount }}</b> 人{{ quickTeam.teamId === wantedId ? '' : '就成团' }}</span>
        <time class="num" :class="{ soon: endsSoon(quickTeam.validEndTime - now) }">{{ formatCountdown(quickTeam.validEndTime - now) }}</time>
        <span class="quick-go">{{ picked ? '看拼团' : '去参团' }}</span>
      </button>
      <div class="bar-goods">
        <img :src="product.images[0].src" :style="{ backgroundImage: product.images[0].preview }" alt="" width="40" height="48" />
        <p>
          <strong>{{ characterName(product) }}</strong>
          <span v-if="state === 'ready' && market && !barred">{{ targetText }}<template v-if="saving > 0">，拼团省 ¥{{ formatPrice(saving) }}</template></span>
        </p>
      </div>
      <button v-if="loginToJoin" type="button" class="btn btn-primary" @click="loginThenJoin">登录后加入朋友的团</button>
      <button v-else-if="inviteTeam && market" type="button" class="btn btn-primary" :disabled="checkoutOpen" @click="startPurchase('join', inviteTeam)">加入朋友的团 ¥{{ formatPrice(market.payPrice) }}</button>
      <button v-else-if="picked" type="button" class="btn btn-primary" :disabled="checkoutOpen" @click="startPurchase('join', picked)">{{ market ? `参加你选的团 ¥${formatPrice(market.payPrice)}` : '登录后参加你选的团' }}</button>
      <RouterLink v-else-if="unpaid" to="/orders" class="btn btn-primary">去付款，还剩 {{ payMinutes }} 分钟</RouterLink>
      <button v-else-if="ownTeam" type="button" class="btn btn-primary" @click="inviteMore(ownTeam)">邀请朋友，还差 {{ ownTeam.targetCount - ownTeam.lockCount }} 人</button>
      <!-- 多半有单要付：先不露出“发起拼团”，免得它在手指底下变成“去付款” -->
      <button v-else-if="rowPending" type="button" class="btn btn-primary" disabled>正在加载</button>
      <template v-else-if="state === 'ready' && market">
        <button v-if="barred" type="button" class="btn btn-primary" @click="startPurchase('single')">单独购买 ¥{{ formatPrice(market.originalPrice) }}</button>
        <template v-else>
        <button type="button" class="btn btn-secondary" @click="startPurchase('single')">
          单买 ¥{{ formatPrice(market.originalPrice) }}
        </button>
        <button type="button" class="btn" :class="staying ? 'btn-secondary' : 'btn-primary'" @click="startPurchase('open')">
          {{ staying ? '再开一团' : '发起拼团' }} ¥{{ formatPrice(market.payPrice) }}
        </button>
        </template>
      </template>
      <RouterLink
        v-else-if="state === 'login'"
        :to="{ name: 'login', query: { redirect: route.fullPath } }"
        class="btn btn-primary"
        >登录看价格</RouterLink
      >
      <RouterLink v-else-if="stillWaiting" to="/orders" class="btn btn-primary">看我的拼团，还差 {{ stillWaiting.targetCount - stillWaiting.lockCount }} 人</RouterLink>
      <button v-else-if="state === 'closed' && singlePrice" type="button" class="btn btn-primary" @click="startPurchase('single')">单独购买 ¥{{ formatPrice(singlePrice) }}</button>
      <template v-else-if="state === 'closed'">
        <p class="bar-why">{{ shopWide?.short ?? '这件现在买不了' }}</p>
        <button v-if="shopWide" type="button" class="btn btn-primary" @click="recheck">重新查价格</button>
        <RouterLink v-else to="/#shelf" class="btn btn-primary">看看别的手办</RouterLink>
      </template>
      <template v-else-if="state === 'error'">
        <RouterLink v-if="unclear" to="/#shelf" class="btn btn-secondary">看看别的手办</RouterLink>
        <button type="button" class="btn btn-primary" :disabled="retryCooldown" @click="loadMarket">
          {{ retryCooldown ? '稍等几秒' : '重新加载价格' }}
        </button>
      </template>
      <button v-else type="button" class="btn btn-primary" disabled>正在加载</button>
    </div>

    <CheckoutDialog
      :target-count="targetCount"
      v-if="market && session.user"
      :open="checkoutOpen"
      :product="product"
      :market="market"
      :request="pending"
      :missed-team="missedTeam"
      :user="session.user"
      @close="onCheckoutClose"
      @changed="onCheckoutChanged"
      @placed="loadMyOrders(true)"
      @stale="refreshMarket"
      @group-closed="onGroupClosed"
      @group-barred="onGroupBarred"
      @open-own="openOwnTeam"
      @join-other="joinOtherTeam"
      @buy-single="switchToSingle"
      @unauthorized="
        checkoutOpen = false;
        onCheckoutUnauthorized()
      "
    />
  </article>
</template>

<style scoped>
.detail {
  padding-top: 20px;
}

.crumbs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: var(--t-xs);
  color: var(--graphite);
  margin-bottom: 20px;
}

.crumbs a {
  text-decoration: none;
}

@media (hover: hover) {
  .crumbs a:hover {
    color: var(--violet);
  }
}

/* 点击区域外扩，视觉大小不变 */
.crumbs a {
  position: relative;
}

.crumbs a::after {
  content: '';
  position: absolute;
  inset: -10px -6px;
}

.pick-gone {
  margin-bottom: 12px;
  font-size: var(--t-sm);
  color: var(--warn);
}

.invite {
  display: flex;
  /* 字号调大时按钮换到下一行，不把文字挤成一条 */
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
  padding: 12px 14px 12px 18px;
  /* 和加载时那三行一样高：团没了只剩两行，下面也不往上跳 */
  min-height: 6.4375rem;
  border-radius: 14px;
  background: var(--card);
}

.invite.open,
.invite.mine,
.invite.unpaid,
.invite.unknown {
  background: var(--sticker);
}

.invite p {
  flex: 1 1 8.5em;
  min-width: 0;
}

.invite strong {
  display: block;
  font-weight: 900;
}

.invite p span {
  font-size: var(--t-sm);
}

.invite.open strong,
.invite.mine strong,
.invite.unpaid strong,
.invite.back strong {
  font-size: 1.25rem;
  line-height: 1.35;
}

.invite .when {
  /* 占位和加载后一样高 */
  min-height: 1.6rem;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 12px;
}

.invite-seats {
  flex: none;
  flex-wrap: nowrap;
  gap: 4px;
}

.invite-seats :deep(.seat) {
  width: 25px;
  height: 28px;
}

.invite-seats.many {
  gap: 3px;
}

.invite-seats.many :deep(.seat) {
  width: 19px;
  height: 22px;
}

.invite .when .num {
  font-size: 1.0625rem;
  line-height: 1.5;
}

.invite .soon {
  color: var(--danger);
  font-weight: 700;
}

/* 宽屏上价格卡里就有同样的座位，这里不重复画；最窄的手机留给文字 */
@media (min-width: 45.0625em), (max-width: 374px) {
  .invite-seats {
    display: none;
  }
}

/* 黄底上自己的位置换成白的 */
.invite-seats :deep(.you) {
  fill: var(--card);
}

.invite-seats :deep(.seat:not(.on):not(.you)) {
  stroke: var(--ink);
}

.invite .btn {
  flex: none;
}

.top {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: clamp(28px, 4vw, 56px);
  align-items: start;
}

/* 平板、展开的折叠屏和横屏手机上图片矮、右栏高，左边会空一大块。改成两栏各排各的：
   图片下面直接接设计介绍，队伍下面接盒背说明 */
@media (min-width: 45.0625em) and (max-width: 79.9375em), (min-width: 561px) and (max-width: 79.9375em) and (orientation: landscape), (min-width: 40em) and (max-width: 45em) and (orientation: portrait) {
  .columns {
    --gap: clamp(28px, 4vw, 56px);
    --left: calc((100% - var(--gap)) * 0.535);
    display: flow-root;
  }
  .columns > .top,
  .columns > .about {
    display: contents;
  }
  .box,
  .about-body {
    float: left;
    clear: left;
    width: var(--left);
  }
  .info,
  .box-back {
    float: right;
    clear: right;
    width: calc(100% - var(--gap) - var(--left));
  }
  .about-body,
  .box-back {
    margin-top: 48px;
  }
}

/* 大显示器：照片原图宽 570，盒子不再跟着变宽，多出来的给右栏 */
@media (min-width: 106.25em) {
  .top {
    grid-template-columns: 760px minmax(0, 1fr);
    gap: 72px;
  }
}

/* 左侧大手办盒 */
.box {
  --series: var(--naruto);
  --series-fg: var(--on-sticker);
  border-radius: 12px;
  background: var(--card);
  box-shadow: var(--shadow-box);
}

.box.jjk {
  --series: var(--jjk);
  --series-fg: #fff;
}

.box-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px;
  border-radius: 12px 12px 0 0;
  background: var(--series);
  color: var(--series-fg);
  font-size: var(--t-xs);
  font-weight: 700;
  line-height: 1.6;
}

.box-top .num {
  font-family: var(--font-line);
  font-size: 1.05rem;
  letter-spacing: 0.04em;
}

/* 字号调大时先截厂商名，盒盖始终一行；下面的规格表里有全名 */
.box-top span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.box-top .num {
  flex: none;
}

/* 只剩一两个字母就不如不写 */
@media (max-width: 14em) {
  .box-top .num + span {
    display: none;
  }
}

.box-gallery {
  padding: 12px 12px 16px;
}

.kicker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.series-tag {
  padding: 2px 10px;
  border-radius: 6px;
  background: var(--naruto);
  color: var(--on-sticker);
  font-weight: 900;
}

.series-tag.jjk {
  background: var(--jjk);
  color: #fff;
}

h1 {
  margin-top: 14px;
  font-size: clamp(3.25rem, 6vw, 5rem);
  line-height: 1;
}

.line-name {
  font-family: var(--font-line);
  line-height: 1.2;
  font-size: 1.25rem;
  letter-spacing: 0.05em;
  color: var(--graphite);
}

.tagline {
  margin-top: 10px;
  color: var(--graphite);
  font-size: var(--t-lg);
  max-width: 28em;
}

/* 放不下时只在逗号后换行，不把词拆开 */
.tagline span {
  display: inline-block;
}

.price-box {
  margin-top: 24px;
  padding: 20px 22px;
  border-radius: var(--r-plinth);
  background: var(--card);
  box-shadow: var(--shadow-box);
}

.price-box {
  position: relative;
}

.price-hidden {
  display: inline-flex;
  align-items: flex-end;
  gap: 5px;
  color: var(--violet);
  font-size: 2rem;
  line-height: 1;
}

/* 还没揭晓的价格：三格贴纸 */
.price-hidden i {
  width: 30px;
  height: 46px;
  border-radius: 7px;
  background: radial-gradient(circle, rgba(240, 106, 26, 0.5) 26%, transparent 28%) 0 0 / 9px 9px, var(--sticker);
}

.locked .btn {
  margin-top: 16px;
}

.price-seats {
  position: absolute;
  right: 22px;
  top: 26px;
}

/* 透视模式下价格旁边有说明标签，让出位置 */
.price-seats.below {
  position: static;
  margin-top: 12px;
}

/* 价格旁放不下时，座位排到规则下面；超过 5 人不画 */
@media (max-width: 30em) {
  .price-seats.many {
    position: static;
    margin-top: 12px;
  }
}

/* 小屏横屏的右栏同样很窄 */
@media (max-width: 360px), (min-width: 561px) and (max-width: 45em) and (orientation: landscape), (min-width: 40em) and (max-width: 45em) and (orientation: portrait) {
  .price-seats {
    position: static;
    margin-top: 12px;
  }
}

.price-box > p:first-child:not(.price-sub) {
  margin-bottom: 12px;
}

.ghost {
  position: relative;
}

.ghost .g-text,
.ghost .g-btn,
.g-btn.waiting {
  border-radius: 6px;
  background: var(--plinth);
  color: transparent;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  user-select: none;
  animation: breathe 1.4s ease-in-out infinite alternate;
}

.stats.ghost .g-text {
  background: var(--plinth-deep);
}

.ghost .g-seats {
  visibility: hidden;
}

.ghost .g-btn,
.g-btn.waiting {
  border-color: transparent;
  border-radius: 12px;
  background: var(--plinth-deep);
  box-shadow: none;
}

@keyframes breathe {
  to {
    opacity: 0.6;
  }
}

.price-main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
}

.price-label {
  white-space: nowrap;
  font-family: var(--font-display);
  font-size: 1.25rem;
  color: var(--ink);
}

.price-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin-top: 8px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.save {
  padding: 2px 10px;
  border-radius: 6px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-size: var(--t-xs);
  font-weight: 900;
}

.rule {
  margin-top: 10px;
  font-size: var(--t-sm);
}

.rule.barred {
  color: var(--warn);
  font-weight: 700;
}

.team-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 12px;
  margin-bottom: 14px;
}

.stats {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.demo-tag {
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  font-size: var(--t-xs);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 20px;
}

/* 平分一行；价格位数多、放不下时各占一行 */
.actions .btn,
.actions .g-btn {
  flex: 1 1 calc(50% - 6px);
  padding-inline: 10px;
}

/* 朋友的团独占一行，自己开团和单买排在下面 */
.actions .join {
  flex-basis: 100%;
}

/* 不能拼团时的两条路，排一行 */
.ways {
  display: flex;
  flex: 1 0 auto;
  gap: 10px;
}

/* 说明长的时候按钮放下一行，不把字挤成窄窄一条 */
.ways.below {
  flex-basis: 100%;
}

.ways .btn {
  flex: 1 1 auto;
}

.notice {
  margin-top: 24px;
  padding: 16px 20px;
  border-radius: var(--r-plinth);
}

.notice.warn {
  background: var(--warn-bg);
  color: var(--warn);
}

.buy :deep(.state) {
  margin-top: 24px;
  padding: 28px 20px;
}

.about {
  display: grid;
  /* 和上面的图片区、购买区同一条分栏线 */
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 32px clamp(28px, 4vw, 56px);
}

@media (min-width: 106.25em) {
  .about {
    grid-template-columns: 760px minmax(0, 1fr);
    column-gap: 72px;
  }
}

/* 盒背：虚线框 + 条形码，像包装盒背面的说明 */
.box-back {
  align-self: start;
  padding: 22px 24px;
  border: 2px dashed var(--plinth-deep);
  border-radius: var(--r-plinth);
}

.specs {
  display: grid;
  margin: 0;
}

.specs div {
  display: grid;
  grid-template-columns: 5em 1fr;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  font-size: var(--t-sm);
}

.specs dt {
  color: var(--graphite);
}

.specs dd {
  margin: 0;
}

.specs div:last-child {
  border-bottom: 0;
}

.barcode {
  display: inline-grid;
  justify-items: center;
  gap: 4px;
  margin-top: 16px;
}

.barcode svg {
  display: block;
  fill: var(--ink);
}

.barcode .num {
  font-size: var(--t-xs);
  letter-spacing: 0.3em;
  text-indent: 0.3em;
}

.block {
  margin-top: 72px;
}

.team-block {
  margin-top: 36px;
  /* 扣掉 base.css 里 scroll-padding 已经让出的部分 */
  scroll-margin-top: calc(78px - var(--header-h));
}

.team-block h2 {
  font-size: 1.625rem;
}

.block h2 {
  font-size: clamp(1.75rem, 3vw, 2.25rem);
  line-height: 1;
  margin-bottom: 18px;
}

.more-teams {
  width: 100%;
  margin-top: 12px;
}

.teams {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.empty-teams {
  padding: 20px 24px;
  border-radius: var(--r-plinth);
  border: 2px dashed var(--line);
  background: var(--card);
  color: var(--graphite);
}

.about-body {
  display: grid;
  align-content: start;
  gap: 12px;
  max-width: 40em;
  font-size: var(--t-lg);
}

.disclaimer {
  font-size: var(--t-sm);
  color: var(--graphite);
}

.buy-bar,
.quick {
  display: none;
}

@keyframes quick-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}

@keyframes bar-in {
  from {
    transform: translateY(-100%);
  }
}

/* 横屏手机太矮，不再多占一条 */
@media (min-width: 45.0625em) and (min-height: 561px) {
  .buy-bar {
    position: fixed;
    z-index: 40;
    top: var(--header-h);
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    height: 68px;
    padding-inline: max(var(--gutter), calc((100% - var(--maxw)) / 2 + var(--gutter)));
    background: var(--card);
    box-shadow: 0 10px 24px -16px rgba(22, 26, 58, 0.45);
    visibility: hidden;
  }
  /* 只在滑出时有动画：用 transition 的话，转屏或缩放窗口跨过断点时会闪一下 */
  .buy-bar.passed {
    visibility: visible;
    animation: bar-in 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .buy-bar .btn {
    height: 44px;
    min-height: 0;
  }
}

/* 透视面板占掉右侧时让开 */
@media (min-width: 68.75em) {
  :global(html.xray-open .buy-bar) {
    right: var(--xray-w);
    /* 固定定位的百分比按整个窗口算，要减去面板 */
    padding-inline: max(var(--gutter), calc((100% - var(--xray-w) - var(--maxw)) / 2 + var(--gutter)));
  }
}

.bar-goods {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  margin-right: auto;
}

/* 手机上原因在下面，先在底栏说一声 */
.bar-why {
  display: none;
  flex: none;
  align-self: center;
  margin: 0;
  color: var(--graphite);
  font-size: var(--t-sm);
}

.bar-goods img {
  flex: none;
  width: 40px;
  height: 48px;
  border-radius: 6px;
  object-fit: cover;
  object-position: center 25%;
  background-position: center 25%;
  background-size: cover;
}

.bar-goods strong {
  display: block;
  font-family: var(--font-display);
  font-size: 1.375rem;
  font-weight: 400;
  line-height: 1.2;
}

.bar-goods span {
  color: var(--graphite);
  font-size: var(--t-xs);
}

.xray-line {
  margin-top: 10px;
}

.xray-line :deep(.note) {
  margin-left: 0;
}

/* 手机竖屏排成一栏；横屏保持左右两栏，不走这里 */
@media (max-width: 39.9375em) and (orientation: portrait), (max-width: 560px) {
  .top,
  .about {
    grid-template-columns: minmax(0, 1fr);
  }
  .top {
    gap: 18px;
  }
}

@media (max-width: 45em) and (orientation: portrait), (max-width: 560px), (max-height: 500px) {
  /* 作品名在上面的导航里、系列名在盒子色条上，紧挨着，不再写第二遍 */
  .kicker {
    display: none;
  }
  h1 {
    margin-top: 0;
  }
}

/* 横屏高度紧，价格尽量进第一屏 */
@media (max-height: 500px) {
  .detail {
    padding-top: 10px;
  }
  .crumbs {
    margin-bottom: 10px;
  }
  .box-gallery {
    padding: 10px;
  }
}

/* 笔记本把网页放大后，窗口只剩五百多高：收紧间距，购买按钮不被屏幕底边切掉 */
@media (min-width: 45.0625em) and (min-height: 501px) and (max-height: 600px) and (orientation: landscape) {
  .detail {
    padding-top: 14px;
  }
  .crumbs {
    margin-bottom: 12px;
  }
  h1 {
    margin-top: 8px;
  }
  .tagline {
    margin-top: 6px;
  }
  .price-box {
    margin-top: 14px;
    padding-block: 14px;
  }
  .actions {
    margin-top: 14px;
  }
}

/* 手机横屏：名字、价格和购买按钮要一起留在第一屏。顶栏能回首页，不再写位置 */
@media (max-height: 500px) and (min-width: 561px) and (orientation: landscape) {
  .crumbs {
    display: none;
  }
  /* 邀请条排成一行，把高度让给价格 */
  .invite {
    /* 占位、加入按钮、满员提示都一样高，加载完不跳 */
    min-height: 52px;
    margin-bottom: 12px;
    padding-block: 7px;
  }
  .invite p {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 16px;
  }
  h1 {
    font-size: 2.5rem;
  }
  .tagline {
    margin-top: 4px;
    font-size: var(--t-sm);
  }
  .price-box {
    margin-top: 10px;
    padding: 12px 16px;
  }
  .price-box :deep(.lg) {
    font-size: 2.25rem;
  }
  .price-sub {
    margin-top: 4px;
  }
  .rule {
    margin-top: 4px;
  }
  .price-seats {
    top: 14px;
    right: 16px;
  }
  .price-seats:not(.many):not(.below) {
    position: absolute;
    margin: 0;
  }
  /* 开团人数挪到按钮下面 */
  .buy,
  .ghost {
    display: flex;
    flex-direction: column;
  }
  .actions {
    margin-top: 12px;
  }
}

/* 最窄的横屏手机，邀请条会折成两行 */
@media (max-height: 500px) and (min-width: 561px) and (max-width: 600px) and (orientation: landscape) {
  .invite {
    min-height: 68px;
  }
}

@media (max-width: 45em) {
  /* 底部购买栏已经有同一个按钮 */
  .buy .actions:not(.invited),
  .actions .join,
  .invite .btn:not(.stay),
  .ways .in-bar,
  .dead .ways,
  .locked .btn-block {
    display: none;
  }
  .detail {
    padding-top: 12px;
  }
  .crumbs {
    margin-bottom: 12px;
  }
  .box-gallery {
    padding: 10px;
  }
  .block {
    margin-top: 48px;
  }
  .about-body {
    font-size: var(--t-md);
  }
  .buy-bar {
    position: fixed;
    z-index: 40;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    padding: 12px max(16px, var(--edge)) max(12px, env(safe-area-inset-bottom));
    background: var(--card);
    box-shadow: 0 -1px 0 var(--line), 0 -10px 24px -16px rgba(22, 26, 58, 0.45);
  }
  .buy-bar > .bar-goods {
    display: none;
  }
  .buy-bar > .bar-why {
    display: block;
  }
  /* 贴在购买栏上沿，不占页面高度 */
  .quick {
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 6px max(16px, var(--edge));
    border: 0;
    border-radius: 14px 14px 0 0;
    background: var(--sticker);
    color: var(--on-sticker);
    font: inherit;
    font-size: min(var(--t-sm), 5.4vw);
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    animation: quick-in 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .quick:focus-visible {
    outline-offset: -4px;
  }
  .quick .num {
    font-size: 1.125em;
    font-weight: 400;
  }
  .quick .soon {
    color: var(--danger);
  }
  .quick-go {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }
  .quick-go::after {
    content: '';
    width: 7px;
    height: 7px;
    border: solid;
    border-width: 2px 2px 0 0;
    transform: rotate(45deg);
  }
  /* 主按钮宽一些；字号调得很大、一行放不下时各占一行 */
  .buy-bar .btn {
    flex: 1 1 0;
    padding: 0 12px;
    /* 字号调大时按屏宽封顶，两个按钮尽量留在一行，不多占一截屏幕 */
    font-size: min(var(--t-md), 6.2vw);
  }
  .buy-bar .btn-primary {
    flex-grow: 1.4;
  }
}

/* 最窄的手机：价格上万带角分时也放得下 */
@media (max-width: 350px) {
  .buy-bar {
    gap: 8px;
    padding-inline: 12px;
  }
  .buy-bar .btn {
    padding: 0 6px;
    font-size: var(--t-sm);
  }
}

@media (max-width: 45em) and (max-height: 500px) and (orientation: landscape) {
  /* 太矮，再盖一条就看不到东西了 */
  .quick {
    display: none;
  }
  .buy-bar {
    padding-block: 7px max(9px, env(safe-area-inset-bottom));
  }
}

/* 手机把系统字号调得很大时（em 按系统字号算）：价格旁边没有空位，示意的小人让开 */
@media (max-width: 17em), (max-width: 30em) and (max-height: 500px) and (orientation: landscape) {
  .price-seats {
    display: none;
  }
}

/* 字号调得很大：只留还差几人和去参团 */
@media (max-width: 14em) {
  .quick .num {
    display: none;
  }
}

@media (max-width: 11em) {
  .buy-bar .btn {
    padding: 0 4px;
    font-size: min(var(--t-sm), 20px);
  }
}
</style>
