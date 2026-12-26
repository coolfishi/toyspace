<script setup lang="ts">
import { useBackOnline } from '@/composables/useBackOnline'
import { RETRY_AWAY_MS, useFreshOnReturn } from '@/composables/useFreshOnReturn'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import EmptyPanel from '@/components/EmptyPanel.vue'
import HeroTeam from '@/components/HeroTeam.vue'
import ProductCard from '@/components/ProductCard.vue'
import SkeletonCards from '@/components/SkeletonCards.vue'
import StateBlock from '@/components/StateBlock.vue'
import { useNow } from '@/composables/useNow'
import { shielded } from '@/router/doubleTap'
import { usePolling } from '@/composables/usePolling'
import { categories, filterProducts, findProduct, nearProducts, products } from '@/data/products'
import { api, errorMessage } from '@/services'
import { useSessionStore } from '@/stores/session'
import { joinedTeams, knownOrders, lapsedOf, markMine, recentOrders, unpaidOf, waitingOf, within } from '@/utils/myTeams'
import { appConfig } from '@/config/env'
import { recall, remember } from '@/utils/pageCache'
import { focusChip } from '@/utils/focusBack'
import { payDeadline } from '@/utils/payDeadline'
import { fillSlots, pickTeams, rankTeams } from '@/utils/teamList'
import type { ActiveTeam, CategoryId, Order } from '@/types'
import { characterName, endsSoon, formatCountdown, formatPrice } from '@/utils/format'

const route = useRoute()
const router = useRouter()
const now = useNow()
const session = useSessionStore()

const textOf = (q: LocationQuery) => (typeof q.q === 'string' ? q.q : '')
const categoryOf = (q: LocationQuery) => categories.find((c) => c.id === q.c)?.id ?? 'all'
const query = ref(textOf(route.query))
const category = ref<CategoryId | 'all'>(categoryOf(route.query))
const results = computed(() => filterProducts(products, query.value, category.value))

// 每个分类在当前搜索词下有几件
const countOf = (c: CategoryId | 'all') => filterProducts(products, query.value, c).length

// 筛选条件写回地址栏，刷新和返回时保留
/** 正在写的有几次：这时地址落后于输入框，不能反过来盖掉刚打的字 */
let writing = 0
watch([query, category], async ([q, c]) => {
  // 是地址变了带过来的：不用写回，再写一次会把返回时恢复的位置冲掉
  if (!writing && q.trim() === textOf(route.query) && c === categoryOf(route.query)) return
  writing += 1
  await router.replace({
    query: { ...(q.trim() ? { q: q.trim() } : {}), ...(c !== 'all' ? { c } : {}) },
    hash: route.hash,
    // 告诉路由这是筛选，不要滚回顶部
    state: { filtering: true },
  })
  writing -= 1
  // 写成了两边本来就一样；还没写完就点了“首页”会被取消，跟回地址，不然地址是首页、货架还筛着
  followRoute(route.query)
})

// 从导航点“首页”、又返回等途径换了地址：筛选跟着地址走
function followRoute(q: LocationQuery) {
  if (route.name !== 'home' || writing) return
  if (textOf(q) !== query.value.trim()) query.value = textOf(q)
  category.value = categoryOf(q)
}
watch(() => route.query, followRoute)

/** 搜的词在别的分类里有几件：这个分类没有时提示去看 */
const elsewhere = computed(() => (query.value.trim() && category.value !== 'all' ? countOf('all') : 0))

/** 哪儿都没有：可能打错了，或把两件的词混在一起，摆出相近的 */
const near = computed(() => (results.value.length || elsewhere.value ? [] : nearProducts(products, query.value)))
const shown = computed(() => (results.value.length ? results.value : near.value))

/** 搜了没有的作品：说清店里有什么，不让人一个个词去试 */
const worksOnShelf = categories.map((c) => `《${c.name}》`).join('和')

const searchInput = ref<HTMLInputElement | null>(null)
/** 打字时结果在屏幕外（手机键盘占掉半屏）就把搜索框提到顶栏下面，边打边看得到结果 */
async function showResults() {
  await nextTick()
  const input = searchInput.value
  const first = document.querySelector('#shelf .grid, #shelf .none')
  if (!input || !first) return
  const top = input.getBoundingClientRect().top
  const header = document.querySelector<HTMLElement>('header.bar')?.offsetHeight ?? 0
  const seen = window.visualViewport?.height ?? window.innerHeight
  if (top >= header && first.getBoundingClientRect().top < seen * 0.6) return
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: top + window.scrollY - header - (window.innerWidth > 720 ? 32 : 12), behavior: smooth ? 'smooth' : 'auto' })
}
watch(query, () => {
  if (document.activeElement === searchInput.value) showResults()
})
/** 有的手机弹出键盘会压矮页面，上面的内容跟着变矮，搜索框会滑到顶栏底下 */
function keepSearch() {
  if (query.value && document.activeElement === searchInput.value && window.matchMedia?.('(pointer: coarse)').matches) showResults()
}
onMounted(() => window.addEventListener('resize', keepSearch))
onBeforeUnmount(() => window.removeEventListener('resize', keepSearch))
/** 回车：手机上收起键盘看结果 */
function onEnter(e: KeyboardEvent) {
  if (e.isComposing) return
  if (window.matchMedia?.('(pointer: coarse)').matches) searchInput.value?.blur()
  showResults()
}
function clearQuery() {
  query.value = ''
  searchInput.value?.focus()
}

const filtered = computed(() => shown.value.length < products.length)

function clearFilters() {
  query.value = ''
  showAll()
}
function showAll() {
  category.value = 'all'
  void focusChip()
}

// 从商品页返回时先显示刚才的拼团，再悄悄换新
const seenTeams = recall<ActiveTeam[] | null>('home-teams')
const teams = ref<ActiveTeam[] | null>(seenTeams ?? null)
const teamsState = ref<'loading' | 'ready' | 'error'>(seenTeams === undefined ? 'loading' : 'ready')
const teamsError = ref('')
/** 四个位置放不下的，点“再看”才露出来；从商品页返回时还是展开的 */
const seenMore = recall<{ rest: ActiveTeam[]; open: boolean; who: string }>('home-teams-more')
const restTeams = ref<ActiveTeam[]>(seenMore?.rest ?? [])
const allOpen = ref(seenMore?.open ?? false)
/** 展开后只看哪一件商品的，空是全部 */
const who = ref(seenMore?.who ?? '')
const TEAM_SLOTS = 4
/** 只多出这么几个时直接摆出来，不值得为它们多点一下 */
const FEW = 2
/** 多取一些再挑：接口按“占了几成”排，大团差两人会排在小团差一人前面 */
const TEAM_POOL = 20

// 占位张数用上次看到的团数，多数时候加载完高度不变，下面的内容不跳
const COUNT_KEY = 'toyspace.home.teams'
function lastCount() {
  try {
    const n = Number(localStorage.getItem(COUNT_KEY) ?? 4)
    return Math.min(TEAM_SLOTS + FEW, Math.max(1, Math.round(n) || 1))
  } catch {
    return 4
  }
}
const skeletonCount = lastCount()
const rowOf = (n: number) => (n === 3 || n === 5 || n === 6 ? 3 : n > 3 ? 4 : 2)

/** 列表本身分不出哪个是自己的团：同时去查，最多多等一会儿，不耽误列表出来 */
async function fetchTeams() {
  const joined = joinedTeams(session.user)
  void recentOrders(session.user).then((o) => o && (myOrders.value = o))
  const all = await api.listActiveTeams(TEAM_POOL)
  // 接着点进商品页时，那边先照这份显示
  if (all) remember('public-teams', all)
  // 这次没查到就沿用已经标着的
  const known = () => new Set(everyTeam.value.filter((t) => t.isMine).map((t) => t.teamId))
  return all && markMine(all, (await within(joined, 800)) ?? known())
}
/** 占了名额还没付款的团：卡片直接去付款，不叫人喊朋友 */
const myOrders = ref<Order[]>(knownOrders(session.user))
const unpaidTeams = computed(
  () => new Map(unpaidOf(myOrders.value, appConfig.payTimeoutMinutes, now.value).map((o) => [o.team?.teamId, payDeadline(o, appConfig.payTimeoutMinutes, now.value)!.minutes])),
)
/** 没赶上付款、还没关掉的：不叫人喊朋友，去订单里看 */
const lapsed = computed(() => lapsedOf(myOrders.value, appConfig.payTimeoutMinutes, now.value))
/** 自己等着的团，放在主视觉里：没付款的最急，其次是最快到期的 */
const heroTeams = computed(() => {
  const known = (o: Order) => !!o.team && !!findProduct(o.productId ?? '')
  return [...unpaidOf(myOrders.value, appConfig.payTimeoutMinutes, now.value), ...waitingOf(myOrders.value, now.value)].filter(known)
})

// 在首页退出登录：不再标着“我的团”
watch(() => session.user?.userId, () => refreshTeams())

let freshAt = 0
async function loadTeams() {
  teamsState.value = 'loading'
  try {
    const all = await fetchTeams()
    teams.value = all && pickTeams(all, TEAM_SLOTS)
    restTeams.value = all ? rankTeams(all.filter((t) => !teams.value!.includes(t))) : []
    freshAt = Date.now()
    teamsState.value = 'ready'
    try {
      localStorage.setItem(COUNT_KEY, String((teams.value?.length ?? 1) + (restTeams.value.length <= FEW ? restTeams.value.length : 0)))
    } catch {
      // 存不了就用默认张数
    }
  } catch (e) {
    teamsError.value = errorMessage(e)
    teamsState.value = 'error'
  }
}

// 点了“看全部”“清空搜索”“再看几个拼团”，原位马上换成商品：连点两下不会跳进商品页
watch([query, category, allOpen, who], shielded)

// 主视觉：搁板上并排的三盒，左鸣人、中五条悟、右虎杖
const heroProducts = ['NR-01', 'JJ-01', 'JJ-02'].map((id) => findProduct(id)!)

const liveTeams = computed(() => (teams.value ?? []).filter((t) => t.validEndTime > now.value))
const liveRest = computed(() => restTeams.value.filter((t) => t.validEndTime > now.value))
/** 剩下的不多，全都摆出来 */
const fewLeft = computed(() => liveRest.value.length <= FEW)
const everyTeam = computed(() => [...liveTeams.value, ...liveRest.value])
/** 大显示器上一排放几张票：四张一排，三张和六张按三张排；按手办筛选时不跟着变 */
const teamsPerRow = computed(() => rowOf(everyTeam.value.length))
const whoOptions = computed(() =>
  products.flatMap((p) => {
    const count = everyTeam.value.filter((t) => t.productId === p.id).length
    return count ? [{ id: p.id, name: characterName(p), count }] : []
  }),
)
/** 正在看的那件一个团都不剩了，就回到全部 */
const whoNow = computed(() => (whoOptions.value.some((o) => o.id === who.value) ? who.value : ''))
const shownTeams = computed(() =>
  allOpen.value ? everyTeam.value.filter((t) => !whoNow.value || t.productId === whoNow.value) : fewLeft.value ? everyTeam.value : liveTeams.value,
)
/** “再看”点完就没了：焦点接到新露出来的第一个团，键盘接着往下看 */
async function openAll() {
  const cards = () => [...document.querySelectorAll<HTMLElement>('.team-card')]
  const before = new Set(cards().map((e) => e.dataset.team))
  allOpen.value = true
  await nextTick()
  cards().find((e) => !before.has(e.dataset.team))?.focus({ preventScroll: true })
}
async function foldAll() {
  allOpen.value = false
  who.value = ''
  await nextTick()
  // 收起后这一段变短，停在它的开头，不会落到下面几段去
  const top = teamsSection.value?.getBoundingClientRect().top ?? 0
  if (top < 0) teamsSection.value?.scrollIntoView({ block: 'start' })
  teamsSection.value?.querySelector<HTMLElement>('.more-teams button')?.focus({ preventScroll: true })
}
const noTeams = computed(() => teamsState.value === 'ready' && teams.value !== null && !shownTeams.value.length)
const oneLeft = computed(() => shownTeams.value.some((t) => !t.isMine && t.targetCount - t.lockCount === 1))

onMounted(() => (teamsState.value === 'ready' ? refreshTeams() : loadTeams()))
onBeforeUnmount(() => {
  if (teamsState.value !== 'ready') return
  remember('home-teams', teams.value)
  remember('home-teams-more', { rest: restTeams.value, open: allOpen.value, who: who.value })
})
useBackOnline(() => {
  if (teamsState.value === 'error') loadTeams()
})

/** 鼠标或键盘焦点停着的那张卡，刷新时不换走 */
function pinnedTeam(): string | null {
  const strip = teamsSection.value
  const card =
    strip?.querySelector<HTMLElement>('.team-card:focus-visible') ??
    (window.matchMedia?.('(hover: hover)').matches ? strip?.querySelector<HTMLElement>('.team-card:hover') : null)
  return card?.dataset.team ?? null
}

/** 还在的团留在原位只换人数，空出来的位置补上最好凑齐的 */
function refill(before: ActiveTeam[], fresh: ActiveTeam[]) {
  const shown = new Set(before.map((t) => t.teamId))
  const kept = fresh.filter((t) => shown.has(t.teamId))
  const onShelf = new Set(kept.map((t) => t.productId))
  const rest = fresh.filter((t) => !shown.has(t.teamId))
  const other = pickTeams(rest.filter((t) => !onShelf.has(t.productId)), TEAM_SLOTS)
  const same = pickTeams(rest.filter((t) => onShelf.has(t.productId)), TEAM_SLOTS)
  return fillSlots(before, [...kept, ...other, ...same], TEAM_SLOTS, pinnedTeam())
}

/** 悄悄换成最新的拼团：离开一阵子回来、看着看着有团到点了，或一直停在这一段 */
let refreshing: Promise<void> | null = null
function refreshTeams(): Promise<void> {
  if (teamsState.value !== 'ready') return Promise.resolve()
  refreshing ??= fetchTeams()
    .then((fresh) => {
      if (fresh && (allOpen.value || fewLeft.value)) {
        // 全都露着时整列都留在原位
        const all = fillSlots([...(teams.value ?? []), ...restTeams.value], rankTeams(fresh), TEAM_POOL, pinnedTeam())
        teams.value = all.slice(0, TEAM_SLOTS)
        restTeams.value = all.slice(TEAM_SLOTS)
      } else {
        teams.value = fresh && refill(teams.value ?? [], fresh)
        restTeams.value = rankTeams((fresh ?? []).filter((t) => !teams.value?.some((x) => x.teamId === t.teamId)))
      }
      freshAt = Date.now()
    })
    // 没换成就留着原来的，到点的团会自己收起来
    .catch(() => undefined)
    .finally(() => (refreshing = null))
  return refreshing
}

// 这一段在屏幕里时每半分钟更新一次人数；滑走或切到后台就不查
const TEAMS_EVERY_MS = 30_000
const teamsSection = ref<HTMLElement | null>(null)
// 点进商品页：先看到是哪件、多少钱，选的团在底部黄条里或同一屏内。横屏手机、矮屏电脑上两样都没有，直接落到拼团列表
const roomy = window.matchMedia?.('(min-height: 780px), (max-width: 45em) and (min-height: 501px)')
const teamHash = ref('')
const setTeamHash = () => (teamHash.value = roomy && !roomy.matches ? '#teams' : '')
setTeamHash()
window.addEventListener('resize', setTeamHash)
onBeforeUnmount(() => window.removeEventListener('resize', setTeamHash))

const teamsWatcher = usePolling(async () => {
  if (!document.hidden && Date.now() - freshAt >= TEAMS_EVERY_MS / 2) await refreshTeams()
  return false
}, TEAMS_EVERY_MS)
let teamsSeen: IntersectionObserver | undefined
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined' || !teamsSection.value) return
  teamsSeen = new IntersectionObserver(
    ([e]) =>
      e.isIntersecting ? teamsWatcher.start(freshAt > 0 && Date.now() - freshAt >= TEAMS_EVERY_MS) : teamsWatcher.stop(),
    // 压在顶栏后面的不算看得见
    { rootMargin: '-80px 0px 0px' },
  )
  teamsSeen.observe(teamsSection.value)
})
onBeforeUnmount(() => teamsSeen?.disconnect())
useFreshOnReturn(refreshTeams)
useFreshOnReturn(() => teamsState.value === 'error' && loadTeams(), RETRY_AWAY_MS)
watch(
  () => liveTeams.value.length,
  (n, before) => {
    if (n < before && n < (teams.value?.length ?? 0)) refreshTeams()
  },
)
</script>

<template>
  <section class="hero" aria-labelledby="hero-title">
    <div class="container hero-grid">
      <div class="hero-copy">
        <h1 id="hero-title"><span>拉上朋友</span><span>拼团拆盒</span></h1>
        <div class="hero-note" :class="{ taken: heroTeams.length }">
          <p>《火影忍者》和《咒术回战》六款正版手办。两三个人拼一团，每人都按拼团价买；到期没凑齐，付的钱原路退回。</p>
          <!-- 换掉的是写给新客看的介绍，占的地方一样高，页面不跳 -->
          <HeroTeam v-if="heroTeams.length" :order="heroTeams[0]" :count="heroTeams.length" :pay-minutes="unpaidTeams.get(heroTeams[0].team?.teamId)" :now="now" />
        </div>
        <div class="hero-actions">
          <a href="#shelf" class="btn btn-primary">看全部手办</a>
          <!-- 查过了确实没有团：不领人去看空的一栏 -->
          <a v-if="noTeams" href="#how" class="btn btn-secondary">怎么拼团</a>
          <a v-else href="#teams" class="btn btn-secondary"><span>加入<span class="long">正在进行的</span>拼团</span></a>
        </div>
      </div>

      <!-- 下面盒子里的名字是三级标题，给读屏补上中间一级 -->
      <h2 class="visually-hidden">主打手办</h2>
      <div class="hero-shelf">
        <div v-for="p in heroProducts" :key="p.id" class="hero-slot">
          <ProductCard :product="p" />
        </div>
      </div>
    </div>
  </section>

  <section id="shelf" class="container shelf" aria-labelledby="shelf-title">
    <div class="shelf-head">
      <h2 id="shelf-title">货架上的全部</h2>
      <div class="filters">
        <div class="search">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" />
            <path d="M16 16l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
          <input
            ref="searchInput"
            v-model="query"
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            maxlength="40"
            placeholder="搜索角色、作品、系列"
            aria-label="搜索手办"
            @keydown.enter="onEnter"
          />
          <button v-if="query" type="button" class="wipe" aria-label="清空搜索" @click="clearQuery">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
          </button>
        </div>
        <div class="chips" role="group" aria-label="按分类筛选">
          <button type="button" class="chip" :aria-pressed="category === 'all'" @click="category = 'all'">
            全部<span class="num" aria-hidden="true">{{ countOf('all') }}</span>
          </button>
          <button
            v-for="c in categories"
            :key="c.id"
            type="button"
            class="chip"
            :class="c.id"
            :aria-pressed="category === c.id"
            @click="category = c.id"
          >
            {{ c.name }}<span class="num" aria-hidden="true">{{ countOf(c.id) }}</span>
          </button>
        </div>
      </div>
    </div>
    <!-- 件数已经写在分类按钮上，这里只念给读屏；搜不到、有相近的才显示出来 -->
    <p class="count" :class="{ plain: !near.length }" aria-live="polite">
      <template v-if="near.length">没有“{{ query.trim() }}”，相近的有：</template>
      <template v-else>共 {{ results.length }} 件</template>
    </p>

    <TransitionGroup v-if="shown.length" name="sort" tag="div" class="grid">
      <div v-for="p in shown" :key="p.id" class="slot">
        <ProductCard :product="p" />
      </div>
      <!-- 筛选后最后一行没排满：空位放一个虚线盒子，点了看全部 -->
      <button
        v-if="filtered"
        key="rest"
        type="button"
        class="rest"
        :class="{ 'full-3': shown.length % 3 === 0, 'full-2': shown.length % 2 === 0, wide: shown.length % 3 === 1 }"
        @click="clearFilters"
      >
        <span>还有 <b class="num">{{ products.length - shown.length }}</b> 件</span>
        <span class="rest-go">看全部</span>
      </button>
    </TransitionGroup>
    <EmptyPanel
      v-else
      title="没有找到这款手办"
      :detail="elsewhere ? `这个分类里没有“${query.trim()}”，全部手办里有 ${elsewhere} 件。` : `没有和“${query.trim()}”对得上的。现在只有${worksOnShelf}的手办。`"
    >
      <button v-if="elsewhere" type="button" class="btn btn-primary" @click="showAll">看这 {{ elsewhere }} 件</button>
      <button v-else type="button" class="btn btn-primary" @click="clearFilters">看全部手办</button>
    </EmptyPanel>
  </section>

  <section id="teams" ref="teamsSection" class="teams" aria-labelledby="teams-title">
    <div class="container">
      <div class="teams-head">
        <h2 id="teams-title">正在拼团</h2>
        <p v-if="teamsState === 'loading' || shownTeams.length">{{ oneLeft ? '补上最后一个名额，马上成团。' : '人齐就成团，到期没凑齐原路退款。' }}</p>
      </div>
      <SkeletonCards v-if="teamsState === 'loading'" kind="ticket" :style="{ '--per': rowOf(skeletonCount) }" :count="skeletonCount" label="正在加载拼团" />
      <StateBlock
        v-else-if="teamsState === 'error'"
        kind="error"
        title="拼团列表没有加载出来"
        :detail="teamsError"
        action-label="重新加载"
        @action="loadTeams"
      />
      <p v-else-if="teams === null" class="teams-note">
        实时拼团按商品查询。打开任意商品页，就能看到这件商品正在进行的拼团。
      </p>
      <StateBlock
        v-else-if="shownTeams.length === 0"
        kind="empty"
        title="现在没有可以加入的拼团"
        detail="挑一件喜欢的手办，自己发起一个吧。"
      >
        <a href="#shelf" class="btn btn-primary btn-small">去货架挑一件</a>
      </StateBlock>
      <template v-else>
      <div v-if="allOpen && whoOptions.length > 1" class="who" role="group" aria-label="按手办筛选拼团">
        <button type="button" :aria-pressed="!whoNow" @click="who = ''">全部 <span class="num">{{ everyTeam.length }}</span></button>
        <button v-for="o in whoOptions" :key="o.id" type="button" :aria-pressed="whoNow === o.id" @click="who = o.id">{{ o.name }} <span class="num">{{ o.count }}</span></button>
      </div>
      <ul class="team-strip" :style="{ '--per': teamsPerRow }">
        <li v-for="t in shownTeams" :key="t.teamId">
          <RouterLink
            :to="unpaidTeams.has(t.teamId) || (t.isMine && lapsed.has(t.teamId)) ? '/orders' : { path: `/products/${t.productId}`, query: { pick: t.teamId }, hash: teamHash }"
            class="team-card"
            :data-team="t.teamId"
            :class="findProduct(t.productId)?.category"
          >
            <span class="team-art"><img :src="findProduct(t.productId)?.images[0].src" :style="{ backgroundImage: findProduct(t.productId)?.images[0].preview }" alt="" width="96" height="96" loading="lazy" /></span>
            <span class="team-body">
              <span class="team-name">{{ characterName(findProduct(t.productId)!) }}<span v-if="t.isMine" class="own">{{ unpaidTeams.has(t.teamId) ? '待付款' : lapsed.has(t.teamId) ? '付款超时' : '我的团' }}</span></span>
              <span class="team-meta">
                <!-- 十人以上的大团只写还差几人 -->
                <span v-if="t.targetCount <= 10" class="seats" :class="{ many: t.targetCount > 4, lots: t.targetCount > 6 }" aria-hidden="true">
                  <i v-for="i in t.targetCount" :key="i" :class="{ on: i <= t.lockCount }" />
                </span>
                <span class="left">还差 <b>{{ t.targetCount - t.lockCount }}</b> 人</span>
              </span>
              <!-- 没付款的，时限以付款为准 -->
              <span v-if="unpaidTeams.has(t.teamId)" class="team-time" :class="{ soon: unpaidTeams.get(t.teamId)! <= 5 }">付款还剩 <span class="num">{{ unpaidTeams.get(t.teamId) }}</span> 分钟</span>
              <span v-else class="team-time" :class="{ soon: endsSoon(t.validEndTime - now) }">{{ endsSoon(t.validEndTime - now) ? '快结束' : '剩余' }} <span class="num">{{ formatCountdown(t.validEndTime - now) }}</span></span>
            </span>
            <span class="team-go">
              <span v-if="t.payPrice" class="team-price" :class="{ long: formatPrice(t.payPrice).length > 5 }"><span class="visually-hidden">拼团价</span><b class="num">¥{{ formatPrice(t.payPrice) }}</b></span>
              <span class="go">{{ unpaidTeams.has(t.teamId) ? '去付款' : t.isMine ? (lapsed.has(t.teamId) ? '看订单' : '去邀请') : '去参团' }}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></span>
            </span>
          </RouterLink>
        </li>
      </ul>
      <p v-if="!fewLeft" class="more-teams">
        <button v-if="allOpen" type="button" @click="foldAll">收起</button>
        <button v-else type="button" @click="openAll">再看 {{ liveRest.length }} 个拼团</button>
      </p>
      </template>
    </div>
  </section>

  <section id="how" class="container how" aria-labelledby="how-title">
    <h2 id="how-title">怎么拼团</h2>
    <ol class="steps">
      <li>
        <h3>选一件手办</h3>
        <p>在商品页发起新拼团，或者加入别人还没满员的拼团。</p>
      </li>
      <li>
        <h3>付款锁定名额</h3>
        <p>按拼团价付款后名额就是你的。每个拼团都有倒计时，到点就停止加入。</p>
      </li>
      <li>
        <h3>人齐成团</h3>
        <p>人数凑齐即拼团成功，等待发货。到期没凑齐，已付款项原路退回。</p>
      </li>
    </ol>
  </section>
</template>

<style scoped>
/* 主视觉：贴纸黄海报，左侧大字，右侧三盒探出下沿，踩到货架上 */
.hero {
  position: relative;
  isolation: isolate;
  background: var(--poster);
}

/* 网点：漫画印刷的网纹，从右下角向左上淡出 */
.hero::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 0;
  background: radial-gradient(circle, var(--poster-dot, var(--naruto)) 28%, transparent 30%) 0 0 / 16px 16px;
  mask-image: linear-gradient(300deg, rgba(0, 0, 0, 0.75), transparent 62%);
}

.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  align-items: end;
  gap: clamp(24px, 4vw, 56px);
}

.hero-copy {
  align-self: center;
  padding-block: clamp(40px, 5vw, 72px);
}

.hero-copy h1 {
  font-size: clamp(4rem, 10.4vw, 9rem);
  line-height: 0.96;
  margin-left: -0.03em;
  color: var(--poster-title);
}

.hero-copy h1 span {
  display: block;
  white-space: nowrap;
}

.hero-copy p {
  margin-top: 20px;
  max-width: 25em;
  font-size: var(--t-lg);
  text-wrap: balance;
}

.hero-note {
  display: grid;
}

.hero-note > * {
  grid-area: 1 / 1;
}

.hero-note.taken > p {
  visibility: hidden;
}

.hero-note > .mine {
  align-self: end;
  width: 100%;
  margin-top: 4px;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 28px;
}

@media (hover: hover) {
  .hero-actions .btn-secondary:hover {
    background: var(--solid);
    color: #fff;
  }
}

.hero-shelf {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
  gap: clamp(10px, 1.6vw, 20px);
  margin-top: 56px;
  margin-bottom: -48px;
}

.hero-slot {
  animation: drop 0.7s cubic-bezier(0.2, 0.9, 0.25, 1.1) both;
}

.hero-slot:nth-child(1) {
  transform: rotate(-4deg);
  animation-delay: 0.08s;
}

.hero-slot:nth-child(2) {
  z-index: 1;
  transform: translateY(-22px) scale(1.08);
}

.hero-slot:nth-child(3) {
  transform: rotate(4deg);
  animation-delay: 0.16s;
}

/* 启动骨架里盒子已经摆好了，直接换成真的，不再落一遍 */
:global(html.from-boot .hero-slot) {
  animation: none !important;
}

@keyframes drop {
  from {
    opacity: 0;
    transform: translateY(-48px);
  }
}

/* 盒子脚下一团柔和的接触阴影，像立在台面上，不再画搁板 */
.hero-slot,
.slot {
  position: relative;
}

.hero-slot::after,
.slot::after {
  content: '';
  position: absolute;
  z-index: -1;
  left: 6%;
  right: 6%;
  bottom: -16px;
  height: 32px;
  background: radial-gradient(closest-side, rgba(22, 26, 58, 0.34), transparent);
}

.shelf {
  /* 大段留白放在外边距里：跳过来时标题贴着顶栏，不带进首屏的残片 */
  margin-top: 92px;
  padding-top: 36px;
  /* 抵掉 base.css 里 scroll-padding 多让的 12px */
  scroll-margin-top: -12px;
}

.shelf-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

h2 {
  font-size: clamp(2.25rem, 4vw, 3.25rem);
  line-height: 1;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

.search {
  position: relative;
  flex: 1 1 220px;
}

.search > svg {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--graphite);
}

.search input {
  width: 100%;
  height: max(44px, 2.75rem);
  padding: 0 44px 0 40px;
  border: 2px solid var(--line);
  border-radius: var(--r-field);
  background: var(--card);
}

.search input::-webkit-search-cancel-button {
  display: none;
}

.wipe {
  position: absolute;
  top: 0;
  right: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 100%;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.wipe svg {
  width: 20px;
  height: 20px;
  padding: 3px;
  border-radius: 50%;
  background: var(--graphite);
  fill: none;
  stroke: var(--card);
  stroke-width: 3;
  stroke-linecap: round;
}

.wipe:focus-visible {
  outline-offset: -6px;
}

@media (hover: hover) {
  .wipe:hover svg {
    background: var(--solid);
  }
}

.search input:placeholder-shown {
  text-overflow: ellipsis;
}

.search input:focus {
  border-color: var(--ink);
  outline: none;
  /* 旁边的筛选按钮一直是深边框，光换边框颜色分不出来 */
  box-shadow: 0 0 0 3px var(--sticker);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  height: max(40px, 2.5rem);
  padding: 0 16px;
  border: 2px solid var(--stroke);
  border-radius: 10px;
  background: var(--card);
  font-size: var(--t-sm);
  font-weight: 700;
  cursor: pointer;
}

.chip .num {
  margin-left: 6px;
  font-size: 0.8125rem;
  font-weight: 400;
  opacity: 0.75;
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

/* 选中作品时用它的盒子颜色 */
.chip.naruto[aria-pressed='true'] {
  background: var(--naruto);
  color: var(--on-sticker);
}

.chip.jjk[aria-pressed='true'] {
  background: var(--jjk);
}

.count {
  overflow-wrap: anywhere;
  margin: 20px 0 16px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.count.plain {
  height: 0;
  margin: 24px 0 0;
  overflow: hidden;
}

/* 商品格 */
.grid {
  --shelf-gap: 36px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 48px var(--shelf-gap);
  padding: 0 0 16px;
  isolation: isolate;
  position: relative;
}

.rest {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 10px;
  padding: 24px 12px;
  border: 2px dashed var(--plinth-deep);
  border-radius: 14px;
  background: transparent;
  color: var(--graphite);
  font: inherit;
  cursor: pointer;
}

.rest b {
  color: var(--ink);
  font-size: 1.5em;
}

.rest-go {
  color: var(--violet);
  font-weight: 700;
}

.rest.full-3 {
  display: none;
}

.rest.wide {
  grid-column: span 2;
}

@media (hover: hover) {
  .rest:hover {
    border-color: var(--violet);
    background: var(--card);
  }
}

/* 筛选时留下的盒子滑到新位置，新出现的淡入 */
.sort-move,
.sort-enter-active {
  transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.25s;
}

.sort-enter-from {
  opacity: 0;
  transform: translateY(14px);
}

/* 要走的立刻让位：虚线盒子在手机上另有 display，得压过它，不然页面会先长高再缩回来 */
.sort-leave-active {
  display: none !important;
}

/* 正在拼团：整条墨蓝色带 */
.teams {
  margin-top: 88px;
  padding: 56px 0 64px;
  background: var(--bar);
  color: #fff;
  /* 正好停在导航下沿，不露出上一段的底色 */
  scroll-margin-top: -13px;
}

.teams :deep(.state) {
  border: 0;
}

.teams-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 24px;
}

.teams-head p {
  color: rgba(255, 255, 255, 0.72);
}

.teams :deep(.state) {
  color: var(--ink);
}

.teams-note {
  padding: 20px 24px;
  border-radius: var(--r-plinth);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.8);
}

.team-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.team-strip li {
  display: grid;
}

@media (prefers-reduced-motion: no-preference) {
  /* 换上来的新团淡入，看得出这里变了 */
  .team-strip li {
    animation: team-in 0.3s ease-out;
  }
  @keyframes team-in {
    from {
      opacity: 0;
    }
  }
}

.who {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 20px;
}

.who button,
.more-teams button {
  min-height: 44px;
  padding: 0 16px;
  border: 1.5px solid rgba(255, 255, 255, 0.4);
  border-radius: 12px;
  background: transparent;
  color: #fff;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.who .num {
  margin-left: 2px;
  color: rgba(255, 255, 255, 0.72);
}

.who button[aria-pressed='true'] {
  border-color: var(--sticker);
  background: var(--sticker);
  color: var(--on-sticker);
}

.who button[aria-pressed='true'] .num {
  color: inherit;
}

.more-teams {
  margin-top: 20px;
  text-align: center;
}

.more-teams button {
  min-width: 220px;
}

.who button:focus-visible,
.more-teams button:focus-visible {
  outline: 3px solid var(--sticker);
  outline-offset: 2px;
}

@media (hover: hover) {
  .who button:not([aria-pressed='true']):hover,
  .more-teams button:hover {
    background: rgba(255, 255, 255, 0.12);
  }
}

/* 拼团票：左边票根是手办，右边副券撕线，上下各咬一个半圆缺口 */
.team-card {
  position: relative;
  --series: var(--naruto);
  /* 跟着字号走，字调大时“去参团”也放得下 */
  --stub: 7rem;
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) var(--stub);
  align-items: stretch;
  min-height: 112px;
  border-radius: 14px;
  overflow: hidden;
  background: var(--card);
  color: var(--ink);
  text-decoration: none;
  mask: radial-gradient(circle 9px at calc(100% - var(--stub)) 0, transparent 98%, #000) top / 100% 51% no-repeat,
    radial-gradient(circle 9px at calc(100% - var(--stub)) 100%, transparent 98%, #000) bottom / 100% 51% no-repeat;
  transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.team-card.jjk {
  --series: var(--jjk);
}

.team-art {
  position: relative;
  overflow: hidden;
  background: var(--series);
}

.team-art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background-size: cover;
  object-position: center 22%;
  background-position: center 22%;
  transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.team-body {
  display: grid;
  align-content: center;
  gap: 2px;
  min-width: 0;
  padding: 12px 16px;
}

.team-name {
  font-family: var(--font-display);
  font-size: 1.5rem;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.own {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 5px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-family: var(--font-body, inherit);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.7;
  vertical-align: 0.2em;
  white-space: nowrap;
}

/* 最窄的手机名字旁边放不下，贴在图片左下角 */
@media (max-width: 360px) {
  .own {
    position: absolute;
    left: 6px;
    bottom: 6px;
    margin: 0;
  }
}

.team-meta,
.team-time {
  font-size: var(--t-xs);
  color: var(--graphite);
}

.left {
  color: var(--ink);
  font-size: var(--t-sm);
  font-weight: 700;
  white-space: nowrap;
}

.left b {
  color: var(--violet);
  font-size: 1.1em;
}

.seats {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-right: 6px;
  vertical-align: -1px;
}

.seats i {
  width: 12px;
  height: 12px;
  border-radius: 4px;
  border: 2px solid var(--series);
}

.seats.many {
  gap: 2px;
  margin-right: 5px;
}

.seats.many i {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.seats i.on {
  background: var(--series);
}

.team-time .num {
  color: var(--ink);
  font-size: 1.0625rem;
}

.team-time.soon,
.team-time.soon .num {
  color: var(--danger);
}

/* 副券用贴纸黄，一眼看出能点；价格和货架上的贴纸同色 */
.team-go {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-left: 2px dashed rgba(22, 26, 58, 0.35);
  background: var(--sticker);
  color: var(--on-sticker);
  font-family: var(--font-display);
  font-size: 1.25rem;
  white-space: nowrap;
}

.team-price {
  font-size: 1.75rem;
  line-height: 1.15;
}

.team-price b {
  font-weight: 400;
}

/* 四位数还带小数：收小一档，不顶到撕线 */
.team-price.long b {
  font-size: 0.72em;
}

/* 有了价格，按钮的字收小一级 */
.team-price + .go {
  font-size: 1.125rem;
}

.go {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.team-go svg {
  width: 0.9em;
  height: 0.9em;
  fill: none;
  stroke: currentColor;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

@media (hover: hover) {
  .team-card:hover {
    transform: translateY(-3px);
  }
  .team-card:hover .team-art img {
    transform: scale(1.07);
  }
  .team-card:hover .team-go svg {
    transform: translateX(4px);
  }
}

.how {
  padding-top: 88px;
}

/* 玩法说明：一张说明书，三步之间用折线隔开 */
.steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 28px 0 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
  border-radius: var(--r-plinth);
  background: var(--card);
  box-shadow: var(--shadow-box);
}

.steps li {
  counter-increment: step;
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 20px;
  align-content: start;
  padding: 32px 28px;
}

.steps li + li {
  border-left: 2px dashed var(--line);
}

/* 玩法是真实的先后步骤，所以用序号 */
.steps li::before {
  content: counter(step);
  grid-row: 1 / 3;
  font-family: var(--font-num);
  font-size: 4.5rem;
  line-height: 0.95;
  color: var(--step);
  text-shadow: 4px 4px 0 var(--step-shade);
}

.steps h3 {
  font-size: 1.625rem;
}

.steps p {
  margin-top: 6px;
  color: var(--graphite);
  font-size: var(--t-sm);
}

/* 平板和手机横屏仍是一行三个，只收窄间距；700 以下才两个 */
@media (max-width: 60em) {
  .grid {
    column-gap: 16px;
  }
  .steps {
    grid-template-columns: 1fr;
  }
  .steps li {
    padding: 22px 20px;
  }
  .steps li + li {
    border-left: 0;
    border-top: 2px dashed var(--line);
  }
  .steps li::before {
    font-size: 3.75rem;
    min-width: 0.62em;
  }
}

/* 手机横屏保持左右两栏，不走这里 */
@media (max-width: 53.75em) and (orientation: portrait), (max-width: 35em) {
  .hero-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
  /* 网点只留在盒子背后，不垫在正文下面 */
  .hero::before {
    mask-image: linear-gradient(0deg, rgba(0, 0, 0, 0.75), transparent 48%);
  }
  .hero-copy {
    padding-block: 28px 0;
  }
  /* 四个字撑满屏宽，海报的读法 */
  .hero-copy h1 {
    font-size: min(29vw, 15rem);
  }
  .hero-copy p {
    max-width: 40em;
    margin-top: 14px;
    font-size: var(--t-md);
    line-height: 1.55;
  }
  .hero-actions {
    margin-top: 18px;
  }
  .hero-shelf {
    width: min(100%, 600px);
    margin: 48px auto -40px;
  }
  .shelf {
    margin-top: 60px;
  }
}

/* 宽一些的竖屏：盒子大，中间那张抬得更高，留够空别顶到上面的按钮 */
@media (min-width: 500px) and (max-width: 53.75em) and (orientation: portrait) {
  .hero-shelf {
    margin-top: 64px;
  }
}

/* 平板竖屏：标题排成一行，手办留在第一屏 */
@media (min-width: 600px) and (max-width: 53.75em) and (orientation: portrait) {
  .hero-copy h1 {
    display: flex;
    justify-content: space-between;
    font-size: 14vw;
  }
  .hero-copy p {
    margin-top: 18px;
    font-size: var(--t-lg);
    /* 只在标点处换行，不把“拼一团”拆开 */
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
}

/* 小屏手机：标题收一点，盒子能露出来 */
@media (max-width: 30em) and (max-height: 640px) and (orientation: portrait) {
  .hero-copy {
    padding-top: 20px;
  }
  .hero-copy h1 {
    font-size: 24vw;
  }
  .hero-shelf {
    margin-top: 40px;
  }
}

/* 宽屏：盒子放大，略微探出版心，把右上方的空地填起来 */
@media (min-width: 85em) {
  .hero-grid {
    grid-template-columns: auto minmax(0, 1fr);
    gap: 40px;
  }
  .hero-copy p {
    max-width: 17em;
  }
  .hero-shelf {
    margin-right: -56px;
  }
  :global(html.xray-open .hero-shelf) {
    margin-right: 0;
  }
}

@media (min-width: 143.75em) {
  .hero-copy h1 {
    font-size: 11.5rem;
  }
  .hero-copy p {
    font-size: 1.375rem;
  }
}

/* 手机横屏：标题收小，按钮留在第一屏 */
@media (max-height: 500px) and (orientation: landscape) {
  .hero-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: start;
  }
  .hero-copy {
    align-self: start;
    padding-block: 14px 24px;
  }
  .hero-copy h1 {
    font-size: min(7.6vw, 4.5rem);
  }
  .hero-copy p {
    margin-top: 8px;
    font-size: var(--t-sm);
    line-height: 1.5;
  }
  .hero-copy .hero-actions {
    margin-top: 10px;
  }
  .hero-shelf {
    margin-top: 34px;
  }
}
@media (max-width: 360px), (min-width: 53.8125em) and (max-width: 62.4375em), (max-height: 500px) and (orientation: landscape) {
  .hero-actions .long {
    display: none;
  }
}

/* 卡片窄的时候座位格一行放不下，旁边已经写了还差几人 */
@media (max-width: 30em), (min-width: 45.0625em) and (max-width: 60em) {
  .seats.lots {
    display: none;
  }
}

@media (max-width: 360px) {
  .seats.many {
    display: none;
  }
}

/* 小平板和手机横屏：两列时图和副券让一点，倒计时放得进一行 */
@media (min-width: 45.0625em) and (max-width: 51.1875em) {
  .team-card {
    --stub: 6.375rem;
    grid-template-columns: 84px minmax(0, 1fr) var(--stub);
  }
  .team-body {
    padding-inline: 12px 8px;
  }
}

@media (max-width: 45em) {
  .team-strip {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .hero-actions .btn {
    flex: 1 1 auto;
    padding-inline: 14px;
  }
  .teams {
    margin-top: 64px;
    padding: 44px 0 48px;
  }
  .how {
    padding-top: 56px;
  }
  .steps {
    margin-top: 20px;
  }
}

@media (max-width: 43.75em) {
  .rest.full-3 {
    display: grid;
  }
  .rest.full-2 {
    display: none;
  }
  .rest.wide {
    grid-column: auto;
  }
  .grid {
    --shelf-gap: 24px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 44px var(--shelf-gap);
  }
}

@media (max-width: 30em) {
  .grid {
    --shelf-gap: 12px;
    --cover: 11 / 12.6;
    gap: 20px var(--shelf-gap);
  }
  .hero-slot:nth-child(2) {
    transform: translateY(-14px) scale(1.06);
  }
  /* 标题和搜索框一行，分类一行：省下的高度给商品，一屏看全四件的价格。字号调大放不下时搜索框自己换行 */
  .shelf-head {
    align-items: center;
    gap: 12px;
  }
  .shelf {
    padding-top: 18px;
  }
  .count.plain {
    margin-top: 14px;
  }
  .shelf-head h2 {
    flex: none;
    font-size: 1.875rem;
  }
  .filters {
    display: contents;
  }
  .search {
    flex: 1 1 8.5em;
  }
  .search > svg {
    left: 12px;
  }
  .search input {
    padding-left: 36px;
  }
  .search input:placeholder-shown {
    padding-right: 6px;
  }
  /* 分类等分成一排，拇指好点 */
  .chips {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    width: 100%;
  }
  .chip {
    padding: 0 4px;
  }
  .team-card {
    --stub: min(5.125rem, 27vw);
    grid-template-columns: 78px minmax(0, 1fr) var(--stub);
    min-height: 104px;
  }
  .team-body {
    padding: 10px 12px;
  }
  .team-name {
    font-size: 1.25rem;
  }
  .team-go {
    font-size: min(1.0625rem, 6vw);
  }
  .team-price {
    font-size: min(1.5rem, 7.5vw);
  }
  .team-price + .go {
    font-size: min(1rem, 5.5vw);
  }
}

/* 小笔记本：窗口矮，首屏收紧，让三只盒子和价格都露出来 */
@media (min-width: 62.5em) and (min-height: 501px) and (max-height: 740px) {
  .hero-copy {
    padding-block: 28px;
  }
  .hero-copy h1 {
    font-size: 7.25rem;
  }
  .hero-copy p {
    margin-top: 14px;
    font-size: var(--t-md);
  }
  .hero-actions {
    margin-top: 20px;
  }
  .hero-shelf {
    justify-self: end;
    width: min(100%, 580px);
    margin-top: 44px;
  }
  .shelf {
    margin-top: 72px;
    padding-top: 32px;
  }
}

/* 按下的反馈：全局去掉了系统点击高亮，这里自己给 */
.team-card:active {
  transform: scale(0.98);
}

/* 字号调得很大时一排放不下三个作品名：按字数排，排不下就换行 */
@media (max-width: 17.4em) {
  .chips {
    display: flex;
  }
  .chip {
    flex: 1 0 auto;
    padding: 0 10px;
  }
  /* 拼团票：图片收窄，角色名折行写全，“我的团”贴在图片上 */
  .team-card {
    grid-template-columns: 56px minmax(0, 1fr) var(--stub);
  }
  .team-name {
    white-space: normal;
  }
  .own {
    position: absolute;
    left: 5px;
    bottom: 6px;
    margin: 0;
  }
}

.chip {
  transition: transform 0.12s;
}

.chip:active {
  transform: scale(0.95);
}

/* 橙色焦点框在黄底上看不清，换成墨色 */
.hero :focus-visible {
  outline-color: var(--ink);
}

/* 票根的缺口遮罩会裁掉外框，焦点框画在里面 */
.team-card:focus-visible {
  outline: 0;
}

.team-card:focus-visible .team-go {
  outline: 3px solid var(--on-sticker);
  outline-offset: -9px;
  border-radius: 14px;
}

/* 旧系统没有容器查询，主视觉的小盒子单独收一收，贴纸才不压住名字 */
@supports not (container-type: inline-size) {
  @media (max-width: 35em) {
    .hero-slot :deep(.was) {
      display: none;
    }
    .hero-slot :deep(.line) {
      font-size: 0.6875rem;
    }
    .hero-slot :deep(.name) {
      font-size: 0.9375rem;
    }
    .hero-slot :deep(.sticker) {
      bottom: 34px;
      width: 54px;
      height: 54px;
    }
    .hero-slot :deep(.sticker b) {
      font-size: 1rem;
    }
  }
}

/* 大显示器：六件排成一行，不用翻两屏才看完 */
@media (min-width: 106.25em) {
  .grid {
    --shelf-gap: 20px;
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  /* 拼团票也排成一行，不再是两张宽票中间空着一大片；开着透视面板放不下时自动少放一张 */
  .team-strip,
  .teams :deep(.as-ticket) {
    grid-template-columns: repeat(auto-fill, minmax(max(19rem, (100% - (var(--per) - 1) * 16px) / var(--per) - 0.5px), 1fr));
  }
  .team-strip .team-card {
    --stub: 6rem;
    grid-template-columns: 84px minmax(0, 1fr) var(--stub);
  }
  .team-strip .team-body {
    padding-inline: 13px 6px;
  }
  .seats.many i {
    width: 9px;
    height: 9px;
  }
  .seats.many {
    gap: 1px;
    margin-right: 4px;
  }
  .own {
    position: absolute;
    left: 5px;
    bottom: 6px;
    margin: 0;
  }
}
</style>
