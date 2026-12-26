<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBackClose } from '@/router/backClose'
import { clearToken, session } from './api'
import { clearDrafts } from './formDraft'
import { tabTo, useListReset } from './listQuery'
import StateNote from './components/StateNote.vue'
import { firstPageFailed } from './router/loadFailure'
import { freshness } from './loader'
import { clearNavTodo, navTodo, refreshNavTodo, todoText } from './todoCounts'
import { nextTheme, setTheme, theme, themeName } from './theme'
import { traceRun } from './traceRun'
import { dismissToast, holdToasts, releaseToasts, toasts } from './toast'

const route = useRoute()
const router = useRouter()
const navOpen = ref(false)
useBackClose(() => navOpen.value, () => (navOpen.value = false))
const reload = () => window.location.reload()

// 打字时收起底部标签栏：有的浏览器会把它顶到键盘上面，占掉看结果的地方。收键盘时晚一点再出来，免得抢走正要点的那一下
const typing = ref(false)
let back: ReturnType<typeof setTimeout> | undefined
function onFocus(e: FocusEvent) {
  clearTimeout(back)
  const isField = e.target instanceof HTMLElement && e.target.matches('input:not([type=checkbox], [type=radio], [type=range]), textarea')
  if (e.type === 'focusin' && isField) typing.value = window.matchMedia('(pointer: coarse)').matches
  else back = setTimeout(() => (typing.value = false), 250)
}
onMounted(() => {
  document.addEventListener('focusin', onFocus)
  document.addEventListener('focusout', onFocus)
})
onBeforeUnmount(() => {
  clearTimeout(back)
  document.removeEventListener('focusin', onFocus)
  document.removeEventListener('focusout', onFocus)
})
const { round, again } = useListReset()
/** 点了菜单；点的就是这一页时，手机上的“更多”也要收起来 */
function onNav(e: MouseEvent, path: string) {
  navOpen.value = false
  again(e, path)
}
const inShell = computed(() => route.name !== 'login' && !!session.token)

/** 顶栏写清数据是几点的；没更新成功也要说，免得把旧数据当新的 */
const freshText = computed(() => {
  const d = new Date(freshness.at)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())} ${freshness.failed ? '的数据，没能更新' : '更新'}`
})

const groups = [
  { label: '经营', items: [{ to: '/', icon: 'M4 13h6V4H4zM14 20h6V11h-6zM4 20h6v-3H4zM14 7h6V4h-6z', name: '概览' }] },
  {
    label: '商品与活动',
    items: [
      { to: '/products', icon: 'M4 8l8-4 8 4v8.5l-8 4-8-4zM4 8l8 4 8-4M12 12v8.5', name: '商品' },
      { to: '/activities', icon: 'M4 11V4h7l9 9-7 7zM8 8h.01', name: '拼团活动' },
    ],
  },
  {
    label: '交易',
    items: [
      { to: '/teams', icon: 'M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-5.5 6.5-5.5s6.5 1.9 6.5 5.5M16 5.3a3.5 3.5 0 0 1 0 6.4M18 14.9c2.2.7 3.5 2.5 3.5 5.1', name: '拼团队伍' },
      { to: '/orders', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5', name: '商城订单' },
      { to: '/trace', icon: 'M6 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 7v4a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3', name: '链路追踪' },
    ],
  },
  {
    label: '运维',
    items: [
      { to: '/switches', icon: 'M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7zM16 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', name: '运行开关' },
      { to: '/notify', icon: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4', name: '通知任务' },
    ],
  },
]

// 手机底部标签栏放最常用的四个，其余在“更多”里
const tabs = ['/', '/orders', '/teams', '/activities'].map((to) => groups.flatMap((g) => g.items).find((i) => i.to === to)!)
const shortName: Record<string, string> = { '/orders': '订单', '/teams': '队伍', '/activities': '活动' }
const inTabs = (path: string) => tabs.some((t) => t.to === path)
/** 从订单列表点进来看链路，还算在“订单”里，不跳到“更多” */
const viaOrders = computed(() => route.path === '/trace' && !!traceRun.value)

watch(() => route.fullPath, () => (navOpen.value = false))

// 待办数标在导航上，不在概览页也看得到。概览自己会带回这两个数，不另查
const todoOf = (to: string) => (to === '/orders' ? navTodo.refunds : to === '/notify' ? navTodo.notifies : 0)
const countTodo = () => {
  if (inShell.value && route.path !== '/') void refreshNavTodo()
}
watch([() => route.path, inShell], countTodo, { immediate: true })
watch(() => session.token, (t) => t || clearNavTodo())
const todoTimer = setInterval(countTodo, 300_000)
document.addEventListener('visibilitychange', countTodo)
onBeforeUnmount(() => {
  clearInterval(todoTimer)
  document.removeEventListener('visibilitychange', countTodo)
})

/** 键盘操作：越过左边一长列导航。不走地址里的 #main，免得多一条后退记录 */
const toMain = () => document.querySelector<HTMLElement>('main.content')?.focus({ preventScroll: true })
// 登录成功等跳转后，原来的按钮没了、焦点掉到页面开头；接到正文上，再按 Tab 就从内容开始
watch(
  () => route.path,
  async () => {
    await nextTick()
    if (document.activeElement && document.activeElement !== document.body) return
    toMain()
  },
  { flush: 'post' },
)

// 打开导航后键盘从第一个菜单项开始；关掉时焦点回到原来的按钮
let opener: HTMLElement | null = null
watch(
  navOpen,
  (open) => {
    if (open) {
      opener = document.activeElement as HTMLElement | null
      const links = Array.from(document.querySelectorAll<HTMLElement>('#side-nav .link'))
      links.find((l) => l.offsetParent !== null)?.focus({ preventScroll: true })
    } else {
      opener?.focus({ preventScroll: true })
      opener = null
    }
  },
  { flush: 'post' },
)

// 窗口矮或字号大时侧栏要滚动，保证当前页的菜单项完整露出来
const nav = ref<HTMLElement | null>(null)
watch(
  [() => route.path, nav, navOpen, () => navTodo.refunds, () => navTodo.notifies],
  () => nav.value?.querySelector('.current')?.scrollIntoView({ block: 'nearest' }),
  { flush: 'post' },
)

// 手机上往上划一下就收起提示，不用去够那个小叉
let swipeY = 0
function onToastDown(e: PointerEvent) {
  swipeY = e.clientY
}
function onToastUp(e: PointerEvent, id: number) {
  if (e.pointerType === 'touch' && swipeY - e.clientY > 20) closeToast(id)
}

function logout() {
  clearToken()
  session.expired = false
  clearDrafts()
  router.push('/login')
}
// 从哪里进到提示里的，点完就把焦点还回去，不掉到页面开头
let beforeToast: HTMLElement | null = null
function onToastFocus(e: FocusEvent) {
  holdToasts()
  const from = e.relatedTarget
  if (from instanceof HTMLElement && !from.closest('.toasts')) beforeToast = from
}
function closeToast(id: number) {
  const inside = document.activeElement?.closest('.toasts')
  dismissToast(id)
  // 输入框就不还了：触屏上会弹键盘
  if (inside && beforeToast?.isConnected && !beforeToast.matches('input, textarea, select')) beforeToast.focus({ preventScroll: true })
}
/** 点提示里的“撤销” */
function actToast(t: (typeof toasts)[number]) {
  closeToast(t.id)
  t.action?.run()
}
</script>

<template>
  <div v-if="inShell" class="shell" @keydown.esc="navOpen = false">
    <a class="skip" href="#main" @click.prevent="toMain">跳到主要内容</a>
    <div v-if="navOpen" class="scrim" @click="navOpen = false" />
    <aside id="side-nav" class="side" :class="{ open: navOpen }">
      <div class="brand">
        <span class="cn">玩集</span>
        <span class="en">TOYSPACE</span>
        <span class="tag">管理台</span>
      </div>
      <nav ref="nav" aria-label="管理导航">
        <div v-for="g in groups" :key="g.label" class="group" :class="{ 'in-tabs': g.items.every((i) => inTabs(i.to)) }">
          <p class="group-label">{{ g.label }}</p>
          <RouterLink v-for="item in g.items" :key="item.to" :to="item.to" class="link" exact-active-class="current" :class="{ 'in-tabs': inTabs(item.to) }" @click="onNav($event, item.to)">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path :d="item.icon" /></svg>
            {{ item.name }}
            <span v-if="todoOf(item.to)" class="pill num"><span aria-hidden="true">{{ todoText(todoOf(item.to)) }}</span><span class="visually-hidden">，{{ todoOf(item.to) }} 条待处理</span></span>
            <span v-else-if="item.to === '/switches' && navTodo.held" class="pill"><span aria-hidden="true">!</span><span class="visually-hidden">，买家受影响</span></span>
          </RouterLink>
        </div>
      </nav>
      <div class="side-foot">
        <button type="button" class="link as-btn look" @click="setTheme(nextTheme(theme))">
          外观<span class="now" aria-live="polite">{{ themeName }}</span>
        </button>
        <a href="/" target="_blank" rel="noopener" class="link">打开商城</a>
        <button type="button" class="link as-btn" @click="logout">退出登录</button>
      </div>
    </aside>
    <div class="main">
      <header class="top">
        <button type="button" class="menu" :aria-label="navOpen ? '关闭导航' : '打开导航'" :aria-expanded="navOpen" aria-controls="side-nav" @click="navOpen = !navOpen">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
          <span v-if="navTodo.refunds || navTodo.notifies || navTodo.held" class="spot" aria-hidden="true" />
        </button>
        <h1>{{ route.meta.title }}</h1>
        <button v-if="freshness.run && freshness.at" type="button" class="fresh" :class="{ busy: freshness.busy, failed: freshness.failed }" :aria-label="`刷新，${freshText}`" :disabled="freshness.busy" @click="freshness.run()">
          <span class="when num" aria-hidden="true">{{ freshText }}</span>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 11a8 8 0 1 0-.6 4.2M20 4.5V11h-6.5" /></svg>
        </button>
        <span v-if="freshness.loading" class="progress" aria-hidden="true" />
      </header>
      <main id="main" class="content" tabindex="-1">
        <StateNote v-if="firstPageFailed" kind="error" title="页面没有加载出来" detail="请检查网络后重新加载。">
          <button type="button" class="btn btn-primary" @click="reload">重新加载</button>
        </StateNote>
        <RouterView :key="round" />
      </main>
    </div>
    <nav class="tabbar" :class="{ 'more-open': navOpen, typing }" aria-label="常用页面">
      <RouterLink v-for="t in tabs" :key="t.to" :to="tabTo(t.to, route.path)" class="tab" :class="{ on: viaOrders && t.to === '/orders' }" exact-active-class="on" @click="onNav($event, t.to)">
        <span class="tab-icon"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path :d="t.icon" /></svg><span v-if="todoOf(t.to)" class="pill num"><span aria-hidden="true">{{ todoText(todoOf(t.to)) }}</span><span class="visually-hidden">，{{ todoOf(t.to) }} 条待处理</span></span></span>
        {{ shortName[t.to] ?? t.name }}
      </RouterLink>
      <button type="button" class="tab" :class="{ on: navOpen || !(inTabs(route.path) || viaOrders) }" :aria-expanded="navOpen" aria-controls="side-nav" @click="navOpen = !navOpen">
        <span class="tab-icon"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z" /></svg><span v-if="navTodo.held" class="pill"><span aria-hidden="true">!</span><span class="visually-hidden">，运行开关：买家受影响</span></span><span v-else-if="todoOf('/notify')" class="pill num"><span aria-hidden="true">{{ todoText(todoOf('/notify')) }}</span><span class="visually-hidden">，{{ todoOf('/notify') }} 条通知待处理</span></span></span>
        更多
      </button>
    </nav>
  </div>
  <RouterView v-else-if="!firstPageFailed" />
  <main v-else class="content" tabindex="-1">
    <StateNote kind="error" title="页面没有加载出来" detail="请检查网络后重新加载。">
      <button type="button" class="btn btn-primary" @click="reload">重新加载</button>
    </StateNote>
  </main>

  <TransitionGroup
    name="toast"
    tag="div"
    class="toasts"
    aria-live="polite"
    @pointerenter="holdToasts"
    @pointerleave="releaseToasts"
    @focusin="onToastFocus"
    @focusout="releaseToasts"
  >
    <div
      v-for="t in toasts"
      :key="t.id"
      class="toast"
      :class="[t.tone, { lines: t.text.includes('\n') }]"
      @pointerdown="onToastDown"
      @pointerup="onToastUp($event, t.id)"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path :d="t.tone === 'error' ? 'M12 6v7M12 17.5v.5' : 'M6 12.5l4 4 8-9'" />
      </svg>
      <span>{{ t.text }}</span>
      <button v-if="t.action" type="button" class="act" @click="actToast(t)">{{ t.action.label }}</button>
      <button type="button" class="x" aria-label="关闭提示" @click="closeToast(t.id)">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  </TransitionGroup>
</template>

<style scoped>
.skip {
  position: fixed;
  z-index: 300;
  top: 12px;
  left: 16px;
  padding: 10px 16px;
  border-radius: 8px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-weight: 700;
  text-decoration: none;
}
/* 平时收在屏幕上边，Tab 到了才出来 */
.skip:not(:focus) {
  transform: translateY(calc(-100% - 24px));
  opacity: 0;
}
@media print {
  .skip {
    display: none;
  }
}
.shell {
  display: grid;
  grid-template-columns: calc(var(--sidebar) + env(safe-area-inset-left, 0px)) minmax(0, 1fr);
  min-height: 100vh;
  min-height: 100dvh;
}

.side {
  position: sticky;
  top: 0;
  height: 100vh;
  /* 平板浏览器地址栏露着时，底下的“退出登录”也在屏幕里 */
  height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 22px 14px 22px calc(14px + env(safe-area-inset-left, 0px));
  background: var(--bar);
  color: rgba(255, 255, 255, 0.8);
}

.brand {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  padding: 0 10px 22px;
}

.cn {
  font-family: var(--font-title);
  font-size: 1.75rem;
  line-height: 1.1;
  color: #fff;
}

.en {
  font-family: var(--font-figure);
  font-size: 1rem;
  letter-spacing: 0.04em;
  color: var(--sticker);
}

.tag {
  width: 100%;
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.62);
}

nav {
  flex: 1;
  overflow-y: auto;
}

.group + .group {
  margin-top: 18px;
}

.group-label {
  padding: 0 10px 6px;
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.55);
}

.link {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  border-radius: 10px;
  color: inherit;
  text-decoration: none;
  text-align: left;
}

@media (hover: hover) {
  .link:hover {
    background: rgba(255, 255, 255, 0.07);
  }
}

.link.current {
  background: var(--sticker);
  color: var(--on-sticker);
  font-weight: 700;
}

.link svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

/* 导航区会滚动，框画在里面才不会被裁 */
.side :focus-visible {
  outline-color: var(--sticker);
  outline-offset: -3px;
}

.side .link.current:focus-visible {
  outline-color: var(--on-sticker);
}

.link:active {
  background: rgba(255, 255, 255, 0.14);
}

.link.current:active {
  background: var(--sticker);
  color: var(--on-sticker);
}

.pill {
  min-width: 20px;
  margin-left: auto;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--danger-fill);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: max(20px, 1.4em);
  text-align: center;
}

.spot {
  position: absolute;
  top: 7px;
  right: 6px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--danger-fill);
  box-shadow: 0 0 0 2px var(--bar);
}

.as-btn {
  border: 0;
  background: transparent;
  cursor: pointer;
}

/* 外观：点一下换一种，现在是哪种写在右边。下面两个并排时它单独占一行 */
.look {
  grid-column: 1 / -1;
}
.look .now {
  margin-left: auto;
  font-size: 0.87em;
}

.side-foot {
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  padding-top: 12px;
}

.main {
  min-width: 0;
}

.top {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 28px 32px 0;
}
/* 超大屏：标题栏和内容同宽，一起居中，刷新按钮不会孤零零挂在屏幕最右边 */
@media (min-width: 106.25em) {
  .top,
  .content {
    width: 100%;
    max-width: 1704px;
    margin-inline: auto;
  }
}

.fresh {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  margin-left: auto;
  padding: 0 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--graphite);
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
}
@media (hover: hover) {
  .fresh:hover {
    background: var(--hover);
    color: var(--ink);
  }
}
@media (pointer: coarse) {
  .fresh {
    min-height: 44px;
    /* 按钮晚一步出现，不把标题那一行撑高 */
    margin-block: -4px;
  }
}
.fresh svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.fresh.failed {
  color: var(--danger);
}
.fresh.busy svg {
  animation: turn 0.8s linear infinite;
}
/* 换条件、翻页时顶上的进度线；一眨眼就回来的不显示 */
.progress {
  position: fixed;
  z-index: 60;
  top: 0;
  right: 0;
  left: calc(var(--sidebar) + env(safe-area-inset-left, 0px));
  height: 3px;
  overflow: hidden;
  animation: show 0.2s 0.15s both;
}
.progress::before {
  content: '';
  display: block;
  width: 40%;
  height: 100%;
  border-radius: 3px;
  background: var(--violet-fill);
  animation: slide 1.1s ease-in-out infinite;
}
@keyframes show {
  from {
    opacity: 0;
  }
}
@keyframes slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(250%);
  }
}
@keyframes turn {
  to {
    transform: rotate(360deg);
  }
}

.menu {
  position: relative;
  display: none;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.content {
  /* 超大屏上各页同宽（内容 1640），表格不会拉得太散 */
  max-width: 1704px;
  padding: 20px max(32px, env(safe-area-inset-right, 0px)) 48px 32px;
}

.toasts {
  position: fixed;
  right: 20px;
  top: 20px;
  z-index: 200;
  display: grid;
  gap: 8px;
  width: min(360px, calc(100vw - 40px));
}

.toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--pop);
  color: #fff;
  /* 手机和平板上会落在同色的顶栏上，靠一圈细边分开 */
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.22), 0 10px 28px rgba(5, 7, 28, 0.28);
}

.toast svg {
  flex: none;
  margin-top: 0.15em;
  fill: none;
  stroke: currentColor;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.toast > span {
  min-width: 0;
  /* 改了几项价格：一项一行 */
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.toast .act {
  position: relative;
  flex: none;
  align-self: center;
  margin: -4px 0 -4px auto;
  padding: 4px 10px;
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}
.toast .act + .x {
  align-self: center;
  margin-left: 0;
}
.toast .act + .x::after {
  left: -4px;
}

.toast .x {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: -2px -8px -2px auto;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

/* 点击范围外扩到 44px */
.toast button::after {
  content: '';
  position: absolute;
  inset: -8px;
}

.toast .x svg {
  margin: 0;
}

.toast-enter-active,
.toast-leave-active,
.toast-move {
  transition: opacity 0.2s, transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.toast-leave-active {
  position: absolute;
  width: 100%;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-12px);
}

.toast.ok {
  background: var(--ok-fill);
}

.toast.error {
  background: var(--danger-fill);
}

.scrim,
.tabbar {
  display: none;
}

@media (max-width: 62.5em) {
  .shell {
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
  }
  .side {
    position: fixed;
    z-index: 60;
    left: 0;
    width: calc(min(280px, 82vw) + env(safe-area-inset-left, 0px));
    height: 100vh;
    height: 100dvh;
    transform: translateX(-100%);
    /* 收起时不可聚焦 */
    visibility: hidden;
    transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), visibility 0.25s;
  }
  .side.open {
    transform: none;
    visibility: visible;
    /* 立刻可见，焦点才移得进来 */
    transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .side .link {
    min-height: 44px;
    font-size: 0.9375rem;
  }
  .scrim {
    display: block;
    position: fixed;
    z-index: 55;
    inset: 0;
    background: rgba(5, 7, 28, 0.55);
  }
  /* 顶栏吸顶，和商城手机端一致 */
  .top {
    position: sticky;
    top: 0;
    z-index: 40;
    gap: 4px;
    height: 56px;
    padding: 0 var(--page-x) 0 calc(var(--page-x) - 10px);
    background: var(--bar);
    color: #fff;
  }
  .top h1 {
    font-size: 1.5rem;
  }
  /* 顶栏一直在，进度线贴着它的下沿 */
  .progress {
    position: absolute;
    top: auto;
    bottom: 0;
    left: 0;
  }
  .progress::before {
    background: var(--sticker);
  }
  .fresh {
    min-height: 44px;
    margin-right: -10px;
    color: rgba(255, 255, 255, 0.75);
  }
  .fresh.failed {
    color: var(--sticker);
  }
  .fresh:focus-visible {
    outline-color: var(--sticker);
  }
  .fresh:not(.failed):hover {
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
  }
  .menu {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
  }
  .content {
    padding: 16px var(--page-x) 40px;
  }
  /* 让开顶栏，菜单按钮一直点得到 */
  /* 盖在顶栏上，不挡筛选和列表；几条叠在同一处，只露最新的，它收起后旧的再露出来 */
  .toasts {
    top: max(6px, env(safe-area-inset-top, 0px));
    right: max(8px, var(--edge));
    left: auto;
    width: min(440px, calc(100vw - 2 * max(8px, var(--edge))));
  }
  .toasts > * {
    grid-area: 1 / 1;
  }
  .toast {
    align-items: center;
    min-height: 44px;
    padding-block: 8px;
    touch-action: none;
  }
  /* 有好几行时，对勾跟着第一行 */
  .toast.lines > svg {
    align-self: flex-start;
  }
}

/* 矮窗口：收紧间距，导航尽量一屏放完 */
@media (min-width: 45.0625em) and (max-height: 720px) {
  .side {
    padding-block: 14px max(10px, env(safe-area-inset-bottom, 0px));
  }
  .brand {
    padding-bottom: 12px;
  }
  .group + .group {
    margin-top: 8px;
  }
  .group-label {
    padding-bottom: 2px;
  }
  .side-foot {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding-top: 8px;
  }
}
@media (min-width: 62.5625em) and (max-height: 720px) {
  .link {
    padding-block: 6px;
  }
}

/* 还能往下滚时底边有一道浅色渐变，滚到底就被同色块盖住 */
@media (min-width: 45.0625em) {
  .side nav {
    background:
      linear-gradient(var(--bar), var(--bar)) bottom / 100% 28px no-repeat local,
      linear-gradient(transparent, rgba(255, 255, 255, 0.16)) bottom / 100% 28px no-repeat scroll;
  }
}

/* 手机：底部标签栏，“更多”从底部升起 */
@media (max-width: 45em) {
  .menu {
    display: none;
  }
  .top {
    padding-left: var(--page-x);
  }
  .content {
    padding-bottom: calc(88px + env(safe-area-inset-bottom));
  }
  .tabbar {
    position: fixed;
    z-index: 65;
    right: 0;
    bottom: 0;
    left: 0;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    padding: 0 var(--edge) env(safe-area-inset-bottom);
    background: var(--panel);
    box-shadow: 0 -1px 0 var(--line), 0 -10px 24px -16px rgba(22, 26, 58, 0.45);
  }
  .tabbar.typing {
    visibility: hidden;
  }
  .tab {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 2px;
    height: max(58px, calc(0.975rem + 42px));
    padding: 0;
    border: 0;
    background: none;
    color: var(--graphite);
    font: inherit;
    font-size: 0.75rem;
    line-height: 1.3;
    text-decoration: none;
    cursor: pointer;
  }
  .tab-icon {
    display: grid;
    place-items: center;
    width: 48px;
    height: 27px;
    border-radius: 9px;
    transition: background 0.2s;
  }
  .tab-icon {
    position: relative;
  }
  .tab .pill {
    position: absolute;
    top: -6px;
    /* 从右边对齐：数字变长往左长，最右一格也不会伸出屏幕 */
    right: -5px;
    min-width: 18px;
    padding: 0 5px;
    font-size: min(0.6875rem, 15px);
    line-height: max(18px, 1.3em);
    box-shadow: 0 0 0 2px var(--panel);
  }
  .tab svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tab.on {
    color: var(--ink);
    font-weight: 700;
  }
  .tab.on .tab-icon {
    background: var(--sticker);
    color: var(--on-sticker);
  }
  /* 打开“更多”时只亮它一个 */
  .more-open a.tab.on {
    color: var(--graphite);
    font-weight: inherit;
  }
  .more-open a.tab.on .tab-icon {
    background: none;
    color: inherit;
  }
  .tab:active .tab-icon {
    transform: scale(0.92);
  }
  .tab:focus-visible {
    outline-offset: -3px;
  }
  .side {
    top: auto;
    right: 0;
    bottom: 0;
    width: auto;
    height: auto;
    max-height: 80vh;
    padding: 20px var(--page-x) calc(74px + env(safe-area-inset-bottom));
    border-radius: 20px 20px 0 0;
    background: var(--panel);
    color: var(--ink);
    transform: translateY(100%);
  }
  .brand,
  .side .in-tabs,
  .group-label {
    display: none;
  }
  .side nav {
    display: grid;
    grid-template-columns: 1fr 1fr;
    /* 菜单到了高度上限时整块滚动，不把格子压扁 */
    grid-auto-rows: max-content;
    gap: 10px;
  }
  .side .link {
    /* 字号调大时，四个字的名字仍放得下一行 */
    font-size: min(0.9375rem, 5.6vw);
  }
  .side .group {
    display: contents;
  }
  .side .group.in-tabs {
    display: none;
  }
  .side nav .link {
    min-height: 56px;
    padding-inline: 16px;
    border-radius: 14px;
    background: var(--paper);
    font-weight: 700;
  }
  .side nav .link.current {
    background: var(--sticker);
    color: var(--on-sticker);
  }
  /* 贴在右上角，不占文字的地方 */
  .side nav .link {
    position: relative;
  }
  .side nav .pill {
    position: absolute;
    top: 6px;
    right: 6px;
  }
  .side-foot {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 14px;
    border-top-color: var(--line);
  }
  .side-foot .link {
    justify-content: center;
    color: var(--graphite);
  }
  .side :focus-visible {
    outline-color: var(--violet);
  }
}

/* 手机横屏：上下固定的栏压低，标签的图标和文字并排 */
@media (max-width: 62.5em) and (max-height: 500px) and (orientation: landscape) {
  .top {
    height: 48px;
  }
}
@media (min-width: 480px) and (max-width: 45em) and (max-height: 500px) and (orientation: landscape) {
  .content {
    padding-bottom: calc(68px + env(safe-area-inset-bottom));
  }
  .tab {
    grid-auto-flow: column;
    justify-content: center;
    align-items: center;
    gap: 4px;
    height: 44px;
    font-size: 0.8125rem;
  }
  .tab-icon {
    width: 40px;
  }
  /* 和竖屏一样在图标右上角，收进来一点，不碰右边的文字 */
  .tab .pill {
    right: -1px;
  }
  .side {
    padding-bottom: calc(56px + env(safe-area-inset-bottom));
  }
  .side nav {
    grid-template-columns: repeat(4, 1fr);
  }
  .side .link {
    font-size: min(0.9375rem, 3.7vw);
  }
  .side nav .link {
    min-height: 48px;
    padding-inline: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .fresh.busy svg,
  .progress::before {
    animation: none !important;
  }
  .progress::before {
    width: 100%;
  }
}

/* 小手机又把字号调到两倍：顶栏只留标题和刷新图标，不折行 */
@media (max-width: 11em) {
  .fresh .when {
    display: none;
  }
}
</style>
