<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter, type RouteLocationNormalized } from 'vue-router'
import { AdminError, api } from '@/api'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import AdminModal from '@/components/AdminModal.vue'
import { glance } from '@/formSync'
import { useLoader } from '@/loader'
import { buyerImpact, confirmFor, doneText, guardOff, mergeChannels, holdsBuyers, notApplied, notAppliedText, parseChannels, type Ask } from '@/switches'
import { toast } from '@/toast'
import { navTodo } from '@/todoCounts'

interface Item {
  key: string
  label: string
  kind: 'switch' | 'range' | 'text'
  on?: string
  off?: string
  hint: string
  value: string | null
}

const items = ref<Item[]>([])
const drafts = ref<Record<string, string>>({})
const saving = ref<string | null>(null)
const failed = ref('')
const pending = ref<{ item: Item; value: string; ask: Ask } | null>(null)
/** 商城自己在用的“来源加渠道”，拦住它要提醒；读不到就不提醒，不影响改开关 */
const own = ref<string[]>([])
/** 还在查：先写省略号占住那半句，免得到了以后说明多出一行、下面往下挪 */
const ownPending = ref(true)
async function loadOwn() {
  try {
    own.value = [...new Set((await api<{ source: string; channel: string }[]>('/skus')).map((s) => s.source + s.channel))]
  } catch {
    own.value = []
  } finally {
    ownPending.value = false
  }
}

const dirty = (item: Item) => drafts.value[item.key] !== (item.value ?? '')

/** 改了没保存就离开：先问一句，免得以为已经生效 */
const unsaved = computed(() => items.value.filter(dirty))
const shown = (item: Item, value: string | null) => (value ? `${value}${item.kind === 'range' ? '%' : ''}` : '空')
const router = useRouter()
const leavingTo = ref<RouteLocationNormalized | null>(null)
let letGo = false
// 用全局守卫而不是 onBeforeRouteLeave：要排在“后退先关弹窗”的后面
const unguard = router.beforeEach((to, from) => {
  if (to.path === from.path) return
  // 登录失效、退出登录时不拦
  if (letGo || to.path === '/login' || !unsaved.value.length) return
  leavingTo.value = to
  return false
})
onBeforeUnmount(unguard)
function leave() {
  letGo = true
  if (leavingTo.value) router.push(leavingTo.value.fullPath)
}
/** 刷新、关掉标签页时由浏览器来问 */
const onUnload = (e: BeforeUnloadEvent) => {
  if (unsaved.value.length) e.preventDefault()
}
window.addEventListener('beforeunload', onUnload)
onBeforeUnmount(() => window.removeEventListener('beforeunload', onUnload))

/** 填到一半别人改了同一项：说清楚，保存时先停一次 */
const theirs = ref<Record<string, string>>({})
// 存好或还原了，这句就过去了
watch(unsaved, (left) => {
  for (const key of Object.keys(theirs.value)) if (!left.some((i) => i.key === key)) delete theirs.value[key]
})
function meet(item: Item, latest: string) {
  if (!dirty(item) || latest === (item.value ?? '')) return
  if (item.kind === 'text') {
    const both = mergeChannels(item.value ?? '', drafts.value[item.key], latest)
    drafts.value[item.key] = both
    theirs.value[item.key] = both === latest ? '' : '刚刚有人改过名单，已经和你填的合在一起。'
  } else theirs.value[item.key] = '刚刚有人改过。'
}

/** 换上新读到的值；还没保存的输入留着 */
function take(list: Item[]) {
  for (const i of items.value) meet(i, list.find((x) => x.key === i.key)?.value ?? '')
  const kept = items.value.filter(dirty).map((i) => [i.key, drafts.value[i.key]])
  items.value = list
  drafts.value = { ...Object.fromEntries(list.map((i) => [i.key, i.value ?? ''])), ...Object.fromEntries(kept) }
}

const { loading, error, load } = useLoader(
  () => api<Item[]>('/dcc'),
  (list) => {
    // 还在核对刚保存的，先不换回旧值
    if (!saving.value && !Object.keys(checking.value).length) take(list)
  },
)

let timer = 0
/** 刚保存、还没核对到新值的 */
const checking = ref<Record<string, string>>({})
/** 下发要一点时间，隔一会儿再看一次；最后一次还没变就明说，不让开关悄悄跳回去 */
const CHECK_AFTER = [600, 1500, 3000]
/** 保存后在后台核对；读不到就保持刚保存的样子，不把整页换成错误提示 */
function recheck(turn = 0) {
  clearTimeout(timer)
  timer = window.setTimeout(async () => {
    let list: Item[] | undefined
    try {
      list = await api<Item[]>('/dcc')
    } catch {
      /* 读不到就等下一次 */
    }
    // 正在保存别的：那边存完会一起核对
    if (saving.value) return
    const late = list ? notApplied(list, checking.value) : Object.keys(checking.value)
    const last = turn === CHECK_AFTER.length - 1
    if (late.length && !last) return recheck(turn + 1)
    checking.value = {}
    if (!list) return toast('改动已保存，但没能核对是否生效，请刷新看看', 'error')
    take(list)
    for (const i of list.filter((x) => late.includes(x.key))) toast(notAppliedText(i), 'error', undefined, i.key)
  }, CHECK_AFTER[turn])
}
onBeforeUnmount(() => clearTimeout(timer))

const impact = (item: Item) => buyerImpact(item, item.value, own.value)
/** 影响买家的排前面，写在那一行里，也汇总到最上面 */
const impacts = computed(() => items.value.filter(impact))
// 导航上的标记跟着这一页走，关回来马上就没了
watch(
  () => (items.value.length ? holdsBuyers(items.value) : undefined),
  (held) => {
    if (held !== undefined) navTodo.held = held
  },
)
const notes = computed(() => items.value.filter((i) => !impact(i) && guardOff(i)))

/** 正在核对最新值的那一项 */
const looking = ref('')
/** 保存前看一眼有没有人刚改过；改过就换上最新的，先停下让人看 */
async function submit(item: Item) {
  if (looking.value) return
  // 自己刚存的还在下发，这时读到旧值不算别人改的
  if (!(item.key in checking.value) && !verifying.has(item.key)) {
    looking.value = item.key
    const list = await glance(() => api<Item[]>('/dcc')).catch(() => undefined)
    looking.value = ''
    // 登录失效，已经去登录页了
    if (list === undefined) return
    const now = list?.find((i) => i.key === item.key)
    if (now && (now.value ?? '') !== (item.value ?? '')) {
      meet(item, now.value ?? '')
      settleOne(now)
      if (!dirty(item)) toast(`${item.label}已经是 ${shown(item, item.value)}，有人刚改过`, 'ok', undefined, item.key)
      void keepFocus(item.key)
      await nextTick()
      // 小屏上这句可能在底部标签栏后面
      return document.querySelector(`#sw-${item.key} .unsaved`)?.scrollIntoView({ block: 'nearest' })
    }
  }
  request(item, drafts.value[item.key])
}

/** 会影响买家的改动先确认；黑名单先整理成英文逗号 */
function request(item: Item, raw: string) {
  failed.value = ''
  const value = item.kind === 'text' ? parseChannels(raw).join(',') : raw
  const ask = confirmFor(item, value, own.value)
  if (ask) pending.value = { item, value, ask }
  else apply(item, value)
}

/** 没等到结果的，隔一会儿自己去看有没有生效，不用操作的人刷新页面猜。改动影响所有买家，不能停在“可能” */
const VERIFY_AFTER = [1200, 2500, 4000]
/** 每个开关各核对各的：核对着这个去改那个，互不打断 */
const verifying = new Map<string, symbol>()
onBeforeUnmount(() => verifying.clear())
/** 只换这一项：别的可能正在保存或核对 */
function settleOne(now: Item) {
  const item = items.value.find((i) => i.key === now.key)
  if (item) item.value = now.value
}
async function verify(key: string, value: string) {
  const mine = Symbol()
  verifying.set(key, mine)
  // 弹窗开着就写在弹窗里，离按钮近；已经关掉的用提示条
  const say = (text: string) => {
    if (pending.value?.item.key === key) failed.value = text
    else toast(text, 'error', undefined, key)
  }
  const nameOf = () => items.value.find((i) => i.key === key)?.label ?? ''
  say(`${nameOf()}：没有等到服务器的结果，正在核对有没有生效`)
  let list: Item[] | undefined
  for (const ms of VERIFY_AFTER) {
    await new Promise((done) => setTimeout(done, ms))
    // 离开了页面，或者又点了一次：以后来的为准
    if (verifying.get(key) !== mine) return
    list = await api<Item[]>('/dcc').catch(() => undefined)
    if (verifying.get(key) !== mine) return
    const now = list?.find((i) => i.key === key)
    if (now?.value === value) {
      settleOne(now)
      drafts.value[key] = value
      verifying.delete(key)
      if (pending.value?.item.key === key) pending.value = null
      toast(doneText(now, value), 'ok', undefined, key)
      return void keepFocus(key)
    }
  }
  verifying.delete(key)
  const now = list?.find((i) => i.key === key)
  if (now) {
    settleOne(now)
    say(notAppliedText(now))
  } else say(`${nameOf()}：还是连不上，可能已经生效。网络好了再刷新看看`)
}

async function apply(item: Item, value: string) {
  if (saving.value === item.key) return
  verifying.delete(item.key)
  saving.value = item.key
  failed.value = ''
  try {
    await api(`/dcc/${item.key}`, { method: 'PUT', body: { value } })
    toast(doneText(item, value), 'ok', undefined, item.key)
    pending.value = null
    // 配置通过消息下发，先显示新值，稍等再核对
    item.value = value
    drafts.value[item.key] = value
    checking.value[item.key] = value
    recheck()
  } catch (e) {
    const why = e instanceof Error ? e.message : '更新失败'
    // 弹窗开着就写在弹窗里，离按钮近，可以直接重试
    const unsure = e instanceof AdminError && e.unsure
    if (unsure) void verify(item.key, value)
    else if (pending.value) failed.value = `没有改成：${why}`
    else toast(`${item.label}没有改成：${why}`, 'error', undefined, item.key)
  } finally {
    saving.value = null
    void keepFocus(item.key)
    // 这次没存成，前一项的核对被打断过，接着核对
    if (Object.keys(checking.value).length) recheck()
  }
}

/** 存好后“保存”变灰，焦点会掉回页首：留在这一行，接着按 Tab 就是它的控件。不直接进输入框，免得手机弹出键盘 */
async function keepFocus(key: string) {
  await nextTick()
  // 确认弹窗关上时先由它还焦点，还不回去（按钮已变灰）再接手
  await new Promise((done) => setTimeout(done, 60))
  const at = document.activeElement
  if ((at && at !== document.body) || document.querySelector('[role=dialog]')) return
  document.getElementById(`sw-${key}`)?.focus({ preventScroll: true })
}

/** 点完“还原”自己就没了：留在这一行 */
function undo(item: Item) {
  drafts.value[item.key] = item.value ?? ''
  void keepFocus(item.key)
}

/** 后台给的说明偏技术，这里按对买家的影响写 */
const hint = (item: Item) => {
  if (item.key === 'scBlacklist') return `名单里的渠道付款后不能成团，会自动退款。写法是来源加渠道，多个用逗号隔开${ownPending.value ? '；商城自己是 ……' : own.value.length ? `；商城自己是 ${own.value.join('、')}。` : '。'}`
  if (item.key === 'downgradeSwitch') return '拼团服务出故障时用。开启后买家看不到价格，拼团和单独购买都不行。'
  if (item.key === 'cutRange') return '按用户 ID 抽出一部分人，只有他们看得到价格、买得了。平时应该是 100%。'
  if (item.key === 'rateLimiterSwitch') return '每个用户每秒最多查 1 次价格，防止有人刷接口。'
  if (item.key === 'cacheSwitch') return '开启时活动和优惠配置走缓存；关闭后每次都读数据库，会慢一些。'
  return item.hint
}

/** 加减一格；没设置过的从 0 起。到头了只标成不可用、不真的禁用：禁用会丢焦点 */
function nudge(item: Item, by: number) {
  drafts.value[item.key] = String(Math.min(100, Math.max(0, Number(drafts.value[item.key] || 0) + by)))
}

/** 手指竖着划是想翻页，不是改比例：横向没怎么动就退回按下前的值 */
let touch: { x: number; y: number; value: string } | null = null
function onSlideStart(e: TouchEvent, item: Item) {
  const t = e.touches[0]
  touch = { x: t.clientX, y: t.clientY, value: drafts.value[item.key] }
}
function onSlideEnd(e: TouchEvent, item: Item) {
  const t = e.changedTouches[0]
  if (!touch || !t) return
  const dx = Math.abs(t.clientX - touch.x)
  const dy = Math.abs(t.clientY - touch.y)
  const before = touch.value
  touch = null
  // 浏览器在松手后还会再写一次值，等它写完再退
  if (dy > 24 && dy > dx * 2) setTimeout(() => (drafts.value[item.key] = before))
}

onMounted(() => {
  load()
  loadOwn()
})
</script>

<template>
  <p class="muted intro">改了马上生效，不用重启服务。</p>
  <Loading v-if="loading && !items.length" kind="settings" :rows="5" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <template v-else>
  <p class="now" :class="{ alert: impacts.length }" role="status">
    <template v-if="impacts.length"><b>买家受影响</b><span v-for="i in impacts" :key="i.key">{{ i.label }}：{{ impact(i) }}</span></template>
    <template v-else><b>商城正常开放</b><span v-if="!notes.length">所有用户都能看价格、下单，限流已开启</span></template>
    <span v-for="i in notes" :key="i.key">{{ i.label }}已关：{{ guardOff(i) }}</span>
  </p>
  <ul class="list">
    <li v-for="item in items" :id="`sw-${item.key}`" :key="item.key" tabindex="-1" :class="{ hot: impact(item), plain: item.kind === 'switch' }">
      <div class="text">
        <p class="name">{{ item.label }} <code>{{ item.key }}</code></p>
        <p class="muted">{{ hint(item) }}</p>
      </div>
      <div class="control" :class="{ wide: item.kind !== 'switch' }" :aria-busy="saving === item.key">
        <template v-if="item.kind === 'switch'">
          <!-- 文字在前，开关贴右边，和下面的“保存”对齐；改成“保存中”时开关也不动 -->
          <span class="state">{{ saving === item.key ? '保存中' : item.value === item.on ? '开启' : '关闭' }}</span>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="item.value === item.on"
            :aria-label="item.label"
            :aria-disabled="saving === item.key || undefined"
            @click="saving !== item.key && request(item, item.value === item.on ? item.off! : item.on!)"
          >
            <span class="knob" />
          </button>
        </template>
        <form v-else class="inline" :class="{ ranged: item.kind === 'range' }" @submit.prevent="submit(item)">
          <template v-if="item.kind === 'range'">
            <button type="button" class="nudge" aria-label="减 1%" :aria-disabled="Number(drafts[item.key] || 0) <= 0" @click="nudge(item, -1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" /></svg>
            </button>
            <input
              v-model="drafts[item.key]"
              class="slider"
              type="range"
              min="0"
              max="100"
              :style="{ '--at': `${drafts[item.key] || 50}%` }"
              :aria-label="item.label"
              :aria-valuetext="`${drafts[item.key]}%`"
              @touchstart.passive="onSlideStart($event, item)"
              @touchend="onSlideEnd($event, item)"
              @touchcancel="onSlideEnd($event, item)"
            />
            <button type="button" class="nudge" aria-label="加 1%" :aria-disabled="Number(drafts[item.key] || 0) >= 100" @click="nudge(item, 1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M12 6v12" /></svg>
            </button>
            <output class="percent num">{{ drafts[item.key] === '' ? '未设置' : `${drafts[item.key]}%` }}</output>
          </template>
          <input v-else v-model="drafts[item.key]" class="input" type="text" enterkeyhint="done" autocomplete="off" :aria-label="item.label" placeholder="没有拦任何渠道" autocapitalize="off" autocorrect="off" spellcheck="false" />
          <div v-if="item.kind === 'range'" class="presets" role="group" aria-label="常用比例">
            <button v-for="n in ['0', '10', '50', '100']" :key="n" type="button" :aria-pressed="drafts[item.key] === n" @click="drafts[item.key] = n">{{ n }}%</button>
          </div>
          <button type="submit" class="btn btn-secondary" :disabled="saving === item.key || looking === item.key || !dirty(item)" :aria-busy="saving === item.key || looking === item.key">{{ saving === item.key || looking === item.key ? '保存中' : '保存' }}</button>
          <p v-if="dirty(item) && saving !== item.key" class="unsaved">
            <b v-if="item.kind === 'text' && buyerImpact(item, drafts[item.key], own)">{{ buyerImpact(item, drafts[item.key], own) }}。</b>
            <b v-if="theirs[item.key]" role="alert">{{ theirs[item.key] }}</b>
            还没保存，现在是 {{ shown(item, item.value) }}
            <button type="button" class="btn btn-link" @click="undo(item)">还原</button>
          </p>
        </form>
      </div>
    </li>
  </ul>
  </template>

  <AdminModal :open="!!pending" :title="pending?.ask.title ?? ''" :busy="!!saving" @close="pending = null">
    <p>{{ pending?.ask.body }}</p>
    <p v-if="failed" class="error-line failed" role="alert">{{ failed }}</p>
    <template #actions>
      <button type="button" class="btn btn-secondary" :disabled="!!saving" @click="pending = null">取消</button>
      <button type="button" class="btn btn-danger" :disabled="!!saving" :aria-busy="!!saving" @click="pending && apply(pending.item, pending.value)">{{ saving ? '保存中' : pending?.ask.action }}</button>
    </template>
  </AdminModal>

  <AdminModal :open="!!leavingTo" title="改动还没保存" @close="leavingTo = null">
    <p v-for="i in unsaved" :key="i.key">{{ i.label }}改成了 {{ shown(i, drafts[i.key]) }}，还没生效，现在仍是 {{ shown(i, i.value) }}。</p>
    <template #actions>
      <button type="button" class="btn btn-danger" @click="leave">不保存，离开</button>
      <button type="button" class="btn btn-primary" @click="leavingTo = null">继续编辑</button>
    </template>
  </AdminModal>
</template>

<style scoped>
.intro {
  margin-bottom: 14px;
}
.list {
  max-width: 820px;
  margin: 0;
  padding: 0;
  list-style: none;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--line);
}
.list li:last-child {
  border-bottom: 0;
}
/* 一句话说清现在拼团是不是正常 */
.now {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  max-width: 820px;
  margin-bottom: 12px;
  padding: 12px 20px;
  border-radius: 12px;
  background: var(--ok-bg);
  color: var(--ok);
  font-size: 0.875rem;
}
.now.alert {
  background: var(--warn-bg);
  color: var(--warn);
}
.list li.hot {
  box-shadow: inset 4px 0 0 var(--warn);
}
.list li.hot:first-child {
  border-top-left-radius: 14px;
}
.list li.hot:last-child {
  border-bottom-left-radius: 14px;
}
.name {
  font-weight: 700;
}
code {
  margin-left: 6px;
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--graphite);
}
.control {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.inline {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  justify-content: end;
  gap: 4px 8px;
}
.inline > .input {
  grid-column: 1 / 3;
}
/* 上面一行减、滑块、加、数值，下面一行常用比例和保存 */
.inline.ranged {
  grid-template-columns: auto 1fr auto auto;
}
.nudge {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: var(--plinth);
  color: var(--ink);
  cursor: pointer;
}
.nudge svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
}
.nudge[aria-disabled='true'] {
  opacity: 0.4;
  cursor: default;
}
.presets {
  display: flex;
  flex-wrap: wrap;
  grid-column: 1 / 4;
  gap: 6px;
}
.presets button {
  position: relative;
  min-width: 48px;
  height: max(30px, 1.9rem);
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: var(--plinth);
  color: var(--ink);
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
}
.presets button[aria-pressed='true'] {
  background: var(--violet-mist);
  color: var(--violet);
  font-weight: 700;
}
.unsaved b {
  display: block;
}
.unsaved {
  scroll-margin-block: 80px;
  grid-column: 1 / -1;
  color: var(--warn);
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
}
.inline .btn-secondary {
  min-width: 68px;
}
/* 转圈和“保存中”用掉两边留白，按钮不变宽，滑杆和输入框就不会被挤一下 */
.inline .btn-secondary[aria-busy='true'] {
  gap: 4px;
  padding-inline: 0;
}
.inline .btn-secondary[aria-busy='true']::before {
  width: 11px;
  height: 11px;
}
.slider {
  width: 200px;
  height: 32px;
  margin: 0;
  touch-action: pan-y;
  appearance: none;
  background: linear-gradient(90deg, var(--violet-fill) var(--at), var(--plinth) var(--at)) center / 100% 6px no-repeat;
  cursor: pointer;
}
.slider::-webkit-slider-thumb {
  appearance: none;
  width: 22px;
  height: 22px;
  border: 3px solid var(--violet);
  border-radius: 50%;
  background: #fff;
}
.slider::-moz-range-thumb {
  box-sizing: border-box;
  width: 22px;
  height: 22px;
  border: 3px solid var(--violet);
  border-radius: 50%;
  background: #fff;
}
.slider:focus-visible {
  outline: none;
}
.slider:focus-visible::-webkit-slider-thumb {
  box-shadow: 0 0 0 2px var(--panel), 0 0 0 5px var(--violet);
}
.slider:focus-visible::-moz-range-thumb {
  box-shadow: 0 0 0 2px var(--panel), 0 0 0 5px var(--violet);
}
.percent {
  min-width: 3.2em;
  font-weight: 700;
  text-align: right;
}
.inline .input {
  width: 260px;
}
.switch {
  position: relative;
  width: 46px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--field-line);
  cursor: pointer;
}
.switch[aria-checked='true'] {
  background: var(--violet-fill);
}
/* 开着反而影响买家的（降级），不和正常的“开启”一个颜色 */
.hot .switch[aria-checked='true'] {
  background: var(--warn-fill);
}
.hot .state {
  color: var(--warn);
  font-weight: 700;
}
/* 点击区域外扩到 44px 高，开关大小不变 */
.switch::after {
  content: '';
  position: absolute;
  inset: -9px -6px;
}
.knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.15s;
}
.switch[aria-checked='true'] .knob {
  transform: translateX(20px);
}
.state {
  width: 3em;
  text-align: right;
  font-size: 0.8125rem;
}
/* 平板、横屏手机也是用手点的 */
@media (pointer: coarse) {
  .nudge {
    width: 44px;
    height: 44px;
  }
  .presets button {
    height: 44px;
  }
}
@media (max-width: 700px) {
  .list li {
    flex-wrap: wrap;
    gap: 12px;
    padding: 16px;
  }
  .text {
    flex: 1 1 200px;
  }
  /* 开关和名称同一行，说明在下面写满整行 */
  .list li.plain {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px 12px;
  }
  .plain .text {
    display: contents;
  }
  .plain .text .muted {
    grid-area: 2 / 1 / 3 / -1;
  }
  .plain .name {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 9px;
  }
  .plain code {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .plain .state {
    width: auto;
  }
  .control.wide {
    flex: 1 1 100%;
    min-width: 0;
  }
  .inline {
    width: 100%;
  }
  .slider {
    height: 44px;
  }
  .nudge {
    width: 44px;
    height: 44px;
  }
  .presets button {
    flex: 1 1 20%;
    min-width: min-content;
    height: max(44px, 1.9rem);
    padding: 0 4px;
  }
  .unsaved .btn-link {
    min-height: 40px;
    padding-inline: 8px;
  }
  .now {
    padding: 12px 16px;
  }
  .slider,
  .inline .input {
    flex: 1;
    width: auto;
    min-width: 0;
  }
}
@media (max-width: 371px) {
  .nudge {
    width: 34px;
  }
}
</style>
