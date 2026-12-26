<script setup lang="ts">
import { useRouter } from 'vue-router'
import { serverNow } from '@/serverClock'
import { computed, reactive, ref, watch } from 'vue'
import { AdminError, api, fmtCount, fmtMoney, fmtShortTime, toLocalInput } from '@/api'
import { ensureTitleFont } from '@/titleFont'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import CountField from '@/components/CountField.vue'
import BindSkus from '@/components/BindSkus.vue'
import PriceImpact from '@/components/PriceImpact.vue'
import AdminModal from '@/components/AdminModal.vue'
import Badge from '@/components/Badge.vue'
import { activityErrors, discountErrors, exprError, meantRate, namedTarget, previewGap, useFormCheck } from '@/formCheck'
import { useFlash } from '@/flash'
import { pullRow, useFormSync } from '@/formSync'
import { keepDraft, takeDraft, useAutoDraft, useDrafts } from '@/formDraft'
import { useLoader } from '@/loader'
import { usePhone, useTablet } from '@/media'
import { onRow } from '@/rowClick'
import { activityProblem, activityStatus, activityView, endAfter, extendEnd, extensions, formConflict, savedChange, stopImpact } from '@/activityStatus'
import { groupPrice, priceRows, rowsDoubt } from '@/price'
import { safeCreate, safeEdit, safeRemove, sameForm } from '@/safeSave'
import { toast } from '@/toast'

interface Activity {
  activity_id: number
  activity_name: string
  discount_id: string
  discount_name: string | null
  market_plan: string | null
  market_expr: string | null
  group_type: number
  take_limit_count: number
  target: number
  valid_time: number
  status: number
  start_time: string
  end_time: string
  sku_count: number
  team_count: number
}
interface Discount {
  discount_id: string
  discount_name: string
  discount_desc: string
  market_plan: string
  market_expr: string
  activity_count: number
}

const plans: Record<string, { label: string; ask: string; hint: string; placeholder: string }> = {
  ZJ: { label: '直减', ask: '减多少（元）', hint: '在原价上减去固定金额', placeholder: '20' },
  MJ: { label: '满减', ask: '满多少减多少（元）', hint: '原价不到门槛的商品不优惠', placeholder: '' },
  ZK: { label: '折扣', ask: '打几折', hint: '填小数，0.8 表示八折', placeholder: '0.8' },
  N: { label: 'N 元购', ask: '拼团价（元）', hint: '直接按这个价格成交', placeholder: '9.9' },
}
/** 规则里的金额原样写，只给上千的加逗号 */
const yuan = (v: string) => v.trim().replace(/^\d+/, (n) => fmtCount(Number(n)))
function describe(plan: string | null, expr: string | null) {
  if (!plan || !expr) return '—'
  if (plan === 'ZJ') return `直减 ¥${yuan(expr)}`
  if (plan === 'MJ') {
    const [x, y] = expr.split(',')
    return `满 ¥${yuan(x)} 减 ¥${yuan(y ?? '')}`
  }
  if (plan === 'ZK') return `${Number((Number(expr) * 10).toFixed(2))} 折`
  if (plan === 'N') return `${yuan(expr)} 元购`
  return expr
}

/** 名称本身就写清了规则（“直减 30 元”）时，不再跟一遍 */
function ruleLabel(d: Discount) {
  const rule = describe(d.market_plan, d.market_expr)
  const plain = (s: string) => s.replace(/[\s¥,元]/g, '')
  return plain(d.discount_name) === plain(rule) ? d.discount_name : `${d.discount_name}（${rule}）`
}

const activities = ref<Activity[]>([])
const now = ref(serverNow())
const discounts = ref<Discount[]>([])
const busy = ref(false)

/** 有效期下面那行：还剩多久，加上和商品对不上的地方 */
const aside = (a: Activity) => [activityView(a, now.value).when, activityProblem(a, now.value)].filter(Boolean).join('，')

const { loading, error, load } = useLoader(
  () => Promise.all([api<Activity[]>('/activities'), api<Discount[]>('/discounts')]),
  (d) => {
    ;[activities.value, discounts.value] = d
    now.value = serverNow()
  },
  { cacheKey: () => 'activities' },
)

/** 商品只在编辑时用来算影响，打开表单时才取；取不到就不列，不影响保存 */
const skus = ref<{ goods_id: string; goods_name: string; original_price: number | string; activity_id: number | null }[]>([])
const loadSkus = () => api<typeof skus.value>('/skus').then((l) => (skus.value = l)).catch(() => undefined)
const ruleOf = (id: string) => discounts.value.find((d) => d.discount_id === id) ?? null

// ---- 活动编辑 ----
const actOpen = ref(false)
const phone = usePhone()
const tablet = useTablet()
const actEditing = ref<number | null>(null)
const editingDiscount = computed(() => discounts.value.find((d) => d.discount_id === disEditing.value))
const editingActivity = computed(() => activities.value.find((a) => a.activity_id === actEditing.value))

/** 手机上从编辑弹窗里删除：先关掉编辑，再确认；删不了的留在弹窗里，只说原因 */
function askDelete() {
  const a = actOpen.value && editingActivity.value
  const d = disOpen.value && editingDiscount.value
  if (a) deleteActivity(a)
  else if (d) deleteDiscount(d)
  if (!confirm.value) return
  actOpen.value = false
  disOpen.value = false
}

/** 删不了的按钮也能点，点了说原因：平板没有鼠标悬停的提示 */
function deleteActivity(a: Activity) {
  if (a.team_count > 0) toast(`“${a.activity_name}”有过拼团，删不了。不想再用，把状态改成“已废弃”就行`, 'error', actOpen.value ? undefined : { label: '去编辑', run: () => editActivity(a) }, 'delete')
  else confirm.value = { kind: 'activity', id: a.activity_id, name: a.activity_name, skus: a.sku_count }
}
function deleteDiscount(d: Discount) {
  if (d.activity_count > 0) toast(`有 ${fmtCount(d.activity_count)} 个活动在用“${d.discount_name}”，要先换掉才能删`, 'error', undefined, 'delete')
  else confirm.value = { kind: 'discount', id: d.discount_id, name: d.discount_name }
}
const actError = ref('')
const act = reactive({
  activityName: '',
  discountId: '',
  /** 拼团服务存了这个值但不用：都是凑齐才成团。表单里不放，原来是什么就存回什么 */
  groupType: 0,
  takeLimitCount: 1,
  target: 3,
  validTime: 60,
  status: 1,
  startTime: '',
  endTime: '',
})

const { errors: actErr, dirty: actDirty, onChange: actChange, pass: actPass, markDirty: actMark, rebase: actRebase } = useFormCheck(act, actOpen, () => activityErrors(named.value), { startTime: 'endTime' })

/** 分钟数换成好读的说法 */
function duration(min: number) {
  if (!min) return '—'
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  return [d && `${d} 天`, h && `${h} 小时`, m && `${m} 分钟`].filter(Boolean).join(' ')
}

const preview = computed(() => {
  const v = activityView({ status: act.status, start_time: act.startTime, end_time: act.endTime }, serverNow())
  const d = discounts.value.find((x) => x.discount_id === act.discountId)
  // 不在今年的写上年份；日期不从中间断行
  const day = (v: string) => (v ? v.slice(v.startsWith(`${new Date().getFullYear()}-`) ? 5 : 0, 10).replace(/-/g, '\u2060-\u2060') : '—')
  return {
    title: `${activityErrors(act).target ? '' : `${act.target} 人团，`}${d ? describe(d.market_plan, d.market_expr) : '未选优惠'}`,
    detail: previewGap(named.value) || `开团后 ${duration(Number(act.validTime))}内凑齐，每人最多参加 ${act.takeLimitCount} 次。${day(act.startTime)} 至 ${day(act.endTime)}，${v.live || !v.when ? v.label : `${v.label}（${v.when}）`}。`,
  }
})

/** 换了优惠：绑着的商品拼团价跟着变。活动没开着时没有拼团价，不列 */
const actRows = computed(() => {
  const before = activities.value.find((a) => a.activity_id === actEditing.value)
  if (!before || before.discount_id === act.discountId) return []
  if (!activityView({ status: act.status, start_time: act.startTime, end_time: act.endTime }, now.value).live) return []
  return priceRows(skus.value.filter((s) => s.activity_id === before.activity_id), activityView(before, now.value).live ? ruleOf(before.discount_id) : null, ruleOf(act.discountId))
})
const actDoubt = computed(() => rowsDoubt(actRows.value))

/** 正在编辑的活动还有几个团在拼；没查到是 null */
const ongoing = ref<number | null>(null)
async function countOngoing(a: Activity) {
  ongoing.value = a.team_count ? null : 0
  if (!a.team_count) return
  const r = await api<{ total: number }>(`/teams?status=0&keyword=${a.activity_id}`).catch(() => null)
  if (actEditing.value === a.activity_id) ongoing.value = r?.total ?? null
}

/** 存之前要说的：改停了会影响谁；没有影响时，再看时间和状态对不对得上 */
const conflict = computed(() => {
  // 时间没填对时，那一格下面已经说了
  if (activityErrors(act).startTime || activityErrors(act).endTime) return null
  const next = { status: act.status, start_time: act.startTime, end_time: act.endTime }
  const before = activities.value.find((a) => a.activity_id === actEditing.value)
  const impact = before && stopImpact(before, next, ongoing.value, serverNow())
  if (impact) return { text: `存了以后，${impact}`, fix: act.status !== 1, back: true }
  const mismatch = formConflict(next, serverNow())
  return mismatch && { ...mismatch, back: false }
})
// 手机上提醒在按钮下面看不见的地方，一出现就露出来
const conflictBox = ref<HTMLElement | null>(null)
watch(conflictBox, (el) => {
  // 刚打开的表单从头看，不自己往下跳
  if (!actDirty.value) return
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
}, { flush: 'post' })

/** 新建时名称可以不填，存的时候按人数和优惠起 */
const suggested = computed(() => {
  const d = discounts.value.find((x) => x.discount_id === act.discountId)
  return d && !activityErrors(act).target ? `${act.target} 人团${describe(d.market_plan, d.market_expr).replace(/ /g, '')}` : ''
})
/** 没填名称的新活动按起好的名称检查；人数或优惠没填对时，那一格自己会说 */
const named = computed(() => (actEditing.value || act.activityName.trim() ? act : { ...act, activityName: suggested.value || '—' }))

/** 存失败后名称已经填上了：再改人数、换优惠，名称跟着变；自己动过就不再管 */
let used = ''
watch(suggested, (name) => {
  if (used && name && act.activityName === used) act.activityName = used = name
})
const nameGap = computed(() => namedTarget(act.activityName, act.target))

// 活动和优惠共用一个标记，编号前加字母区分
const { savedId, flash } = useFlash()

// ---- 给活动选商品 ----
const binding = ref<Activity | null>(null)
const justMade = ref(false)
/** 正在卖的活动才让选：绑上没开的活动，商品反而买不了 */
const canBind = (a: Activity | undefined) => !!a && activityView(a, now.value).live
function bindTo(a: Activity, fresh = false) {
  justMade.value = fresh
  actOpen.value = false
  binding.value = a
  boundId = a.activity_id
}
let boundId = 0
async function onBound() {
  await load()
  flash(`a${boundId}`)
}

function newActivity() {
  actSent.value = 0
  used = ''
  newAct.reset()
  actEditing.value = null
  const end = new Date(serverNow())
  end.setMonth(end.getMonth() + 3)
  Object.assign(act, {
    activityName: '',
    discountId: discounts.value[0]?.discount_id ?? '',
    groupType: 0,
    takeLimitCount: 1,
    target: 3,
    validTime: 60,
    status: 1,
    startTime: toLocalInput(new Date(serverNow())),
    endTime: toLocalInput(end),
  })
  actError.value = ''
  actOpen.value = true
}

const actForm = (a: Activity) => ({
  activityName: a.activity_name,
  discountId: a.discount_id,
  groupType: a.group_type,
  takeLimitCount: a.take_limit_count,
  target: a.target,
  validTime: a.valid_time,
  status: a.status,
  startTime: toLocalInput(a.start_time),
  endTime: toLocalInput(a.end_time),
})
const { note: actNote, check: actCheck } = useFormSync<ReturnType<typeof actForm>>(act, actOpen, {
  what: '个活动',
  editing: () => !!actEditing.value,
  latest: () => (editingActivity.value ? actForm(editingActivity.value) : null),
  names: { activityName: '名称', discountId: '优惠规则', takeLimitCount: '每人次数', target: '成团人数', validTime: '拼团时长', status: '状态', startTime: '开始时间', endTime: '结束时间' },
  show: (k, v) => {
    if (k === 'activityName') return `“${v}”`
    if (k === 'discountId') return `“${discounts.value.find((d) => d.discount_id === v)?.discount_name ?? v}”`
    if (k === 'status') return `“${activityStatus[Number(v)]?.label ?? v}”`
    if (k === 'validTime') return `${v} 分钟`
    return String(v).replace('T', ' ')
  },
  rebase: actRebase,
})
function editActivity(a: Activity) {
  actSent.value = 0
  used = ''
  actEditing.value = a.activity_id
  Object.assign(act, actForm(a))
  actError.value = ''
  actOpen.value = true
  countOngoing(a)
  loadSkus()
}

const newAct = safeCreate(async () => (await api<Activity[]>('/activities')).map((a) => ({ id: a.activity_id, name: a.activity_name })))
const router = useRouter()
/** 商品页把买不了的排在最前，过去就能接着换活动 */
const toSwap = { label: '去换', run: () => void router.push('/products') }

async function saveActivity(ev: Event) {
  if (busy.value) return
  if (!actPass(ev.target as Element)) return
  busy.value = true
  if (!actEditing.value && !act.activityName.trim()) act.activityName = used = suggested.value
  actSent.value ||= sameName(activities.value.map((a) => a.activity_name), act.activityName) + 1
  actError.value = ''
  const known = new Set(activities.value.map((a) => a.activity_id))
  try {
    if (!(await actCheck(() => pullRow(activities, () => api<Activity[]>('/activities'), (a) => a.activity_id === actEditing.value)))) {
      actSent.value = 0
      return
    }
    const before = activities.value.find((a) => a.activity_id === actEditing.value)
    const body = { ...act, startTime: new Date(act.startTime).getTime(), endTime: new Date(act.endTime).getTime() }
    if (actEditing.value)
      await safeEdit(
        () => api(`/activities/${actEditing.value}`, { method: 'PUT', body }),
        async () => (await api<Activity[]>('/activities')).some((a) => a.activity_id === actEditing.value && sameForm(actForm(a), act)),
      )
    else await newAct.run(act.activityName, activities.value.map((a) => a.activity_id), () => api('/activities', { method: 'POST', body }))
    const moved = actRows.value.filter((x) => x.now !== x.was).length
    const isNew = !actEditing.value
    const change = before && savedChange(before, { status: act.status, start_time: act.startTime, end_time: act.endTime }, serverNow())
    if (change) toast(`活动已保存，${change.text}`, 'ok', change.swap ? toSwap : undefined)
    else if (!isNew) toast(moved ? `活动已保存，${moved} 件商品的拼团价已经变了` : '活动已保存')
    actOpen.value = false
    await load()
    // 没绑商品的活动买家看不到：趁热选好
    const made = isNew ? activities.value.find((a) => !known.has(a.activity_id) && a.activity_name.trim() === act.activityName.trim()) : undefined
    const id = made?.activity_id ?? actEditing.value
    if (id) flash(`a${id}`)
    // 弹窗里会说已经建好，不再另弹提示挡住按钮
    if (made && canBind(made)) bindTo(made, true)
    else if (isNew) toast('活动已创建')
  } catch (e) {
    if (!(e instanceof AdminError && e.unsure)) actSent.value = 0
    keepDraft('activity', e, actEditing.value, act)
    actError.value = (e as Error).message
  } finally {
    busy.value = false
  }
}

// ---- 优惠编辑 ----
const disOpen = ref(false)
const disEditing = ref<string | null>(null)
const disError = ref('')
const dis = reactive({ discountName: '', discountDesc: '', marketPlan: 'ZJ', marketExpr: '' })
const { errors: disErr, dirty: disDirty, onChange: disChange, pass: disPass, markDirty: disMark, rebase: disRebase } = useFormCheck(dis, disOpen, () => {
  const e = discountErrors(dis)
  // 新建时名称可以不填，存的时候按规则起
  if (!disEditing.value) delete e.discountName
  return e
})
const autoName = computed(() => (exprError(dis.marketPlan, dis.marketExpr) ? '' : describe(dis.marketPlan, dis.marketExpr)))

/** 填活动填到一半去建优惠：建完或放弃都回到那张表，填过的还在 */
const fromAct = ref(false)
let actTouched = false
function discountForAct() {
  actTouched = actDirty.value
  actOpen.value = false
  newDiscount()
  fromAct.value = true
}
function backToAct() {
  fromAct.value = false
  actOpen.value = true
  if (actTouched) actMark()
}
function closeDiscount() {
  disOpen.value = false
  if (fromAct.value) backToAct()
}
/** 满减分两格填，存的时候还是“满多少,减多少” */
const mjPart = (i: 0 | 1) =>
  computed({
    get: () => dis.marketExpr.split(',')[i] ?? '',
    set: (v: string) => {
      const parts = [mjFull.value, mjCut.value]
      parts[i] = v.replace(/,/g, '').trim()
      dis.marketExpr = parts.join(',')
    },
  })
const mjFull = mjPart(0)
const mjCut = mjPart(1)
/** 每种方式的写法不同，换方式时不带着上一种的数字；换回来还在 */
const exprs: Record<string, string> = {}
const marketPlan = computed({
  get: () => dis.marketPlan,
  set: (v: string) => {
    exprs[dis.marketPlan] = dis.marketExpr
    dis.marketPlan = v
    dis.marketExpr = exprs[v] ?? ''
  },
})
watch(disOpen, () => Object.keys(exprs).forEach((k) => delete exprs[k]))
/** 拿常见的原价举例 */
const SAMPLE = 199
const samplePrice = computed(() => (exprError(dis.marketPlan, dis.marketExpr) ? null : groupPrice(SAMPLE, dis.marketPlan, dis.marketExpr)))
/** 正在用这条优惠的商品 */
const disRows = computed(() => {
  if (!disEditing.value) return []
  const live = new Set(activities.value.filter((a) => a.discount_id === disEditing.value && activityView(a, now.value).live).map((a) => a.activity_id))
  const next = exprError(dis.marketPlan, dis.marketExpr) ? null : { market_plan: dis.marketPlan, market_expr: dis.marketExpr }
  return priceRows(skus.value.filter((s) => s.activity_id !== null && live.has(s.activity_id)), ruleOf(disEditing.value), next)
})
const disDoubt = computed(() => rowsDoubt(disRows.value))
/** 八折填成了 8：给一个按钮直接改对 */
const rateFix = computed(() => (disErr.value.marketExpr && dis.marketPlan === 'ZK' ? meantRate(dis.marketExpr) : null))
function useRate() {
  if (rateFix.value) dis.marketExpr = rateFix.value
  if (!window.matchMedia('(pointer: coarse)').matches) document.querySelector<HTMLInputElement>('#dis-form [name=marketExpr]')?.focus()
}
const planInfo = computed(() => plans[dis.marketPlan])

function newDiscount() {
  disSent.value = 0
  fromAct.value = false
  newDis.reset()
  disEditing.value = null
  Object.assign(dis, { discountName: '', discountDesc: '', marketPlan: 'ZJ', marketExpr: '' })
  disError.value = ''
  disOpen.value = true
}

const disForm = (d: Discount) => ({ discountName: d.discount_name, discountDesc: d.discount_desc, marketPlan: d.market_plan, marketExpr: d.market_expr })
const { note: disNote, check: disCheck } = useFormSync<ReturnType<typeof disForm>>(dis, disOpen, {
  what: '条优惠',
  editing: () => !!disEditing.value,
  latest: () => {
    const d = discounts.value.find((x) => x.discount_id === disEditing.value)
    return d ? disForm(d) : null
  },
  names: { discountName: '名称', discountDesc: '说明', marketPlan: '优惠方式', marketExpr: '优惠力度' },
  show: (k, v) => (k === 'marketPlan' ? `“${plans[String(v)]?.label ?? v}”` : `“${v}”`),
  rebase: disRebase,
})
function editDiscount(d: Discount) {
  disSent.value = 0
  fromAct.value = false
  disEditing.value = d.discount_id
  Object.assign(dis, disForm(d))
  disError.value = ''
  disOpen.value = true
  loadSkus()
}

const newDis = safeCreate(async () => (await api<Discount[]>('/discounts')).map((d) => ({ id: d.discount_id, name: d.discount_name })))
async function saveDiscount(ev: Event) {
  if (busy.value) return
  if (!disPass(ev.target as Element)) return
  busy.value = true
  disError.value = ''
  if (!disEditing.value && !dis.discountName.trim()) dis.discountName = autoName.value
  disSent.value ||= sameName(discounts.value.map((d) => d.discount_name), dis.discountName) + 1
  const known = new Set(discounts.value.map((d) => d.discount_id))
  try {
    if (!(await disCheck(() => pullRow(discounts, () => api<Discount[]>('/discounts'), (d) => d.discount_id === disEditing.value)))) {
      disSent.value = 0
      return
    }
    if (disEditing.value)
      await safeEdit(
        () => api(`/discounts/${disEditing.value}`, { method: 'PUT', body: dis }),
        async () => (await api<Discount[]>('/discounts')).some((d) => d.discount_id === disEditing.value && sameForm(disForm(d), dis)),
      )
    else await newDis.run(dis.discountName, discounts.value.map((d) => d.discount_id), () => api('/discounts', { method: 'POST', body: dis }))
    const moved = disRows.value.filter((x) => x.now !== x.was).length
    if (fromAct.value) {
      await load()
      const made = discounts.value.find((d) => !known.has(d.discount_id) && d.discount_name.trim() === dis.discountName.trim())
      if (made) {
        act.discountId = made.discount_id
        actTouched = true
      }
      toast(made ? '优惠已创建，已给这个活动选上' : '优惠已创建')
      closeDiscount()
      return
    }
    toast(!disEditing.value ? '优惠已创建' : moved ? `优惠已保存，${moved} 件商品的拼团价已经变了` : '优惠已保存')
    disOpen.value = false
    await load()
    const id = disEditing.value ?? discounts.value.find((d) => !known.has(d.discount_id) && d.discount_name.trim() === dis.discountName.trim())?.discount_id
    if (id) flash(`d${id}`)
  } catch (e) {
    if (!(e instanceof AdminError && e.unsure)) disSent.value = 0
    keepDraft('discount', e, disEditing.value, dis)
    if (fromAct.value) keepDraft('activity', e, actEditing.value, act)
    disError.value = (e as Error).message
  } finally {
    busy.value = false
  }
}

const sameName = (names: string[], name: string) => names.filter((n) => n.trim() === name.trim()).length
const actSent = ref(0)
const disSent = ref(0)
// 从活动里去建优惠时，活动那张表先收着，也要存
useAutoDraft('activity', act, { keep: () => actDirty.value || (fromAct.value && disOpen.value), id: () => actEditing.value, sent: actSent })
useAutoDraft('discount', dis, { keep: () => disDirty.value, id: () => disEditing.value, sent: disSent })

const confirm = ref<{ kind: 'activity' | 'discount'; id: string | number; name: string; skus?: number } | null>(null)
// 名称会出现在弹窗标题里
watch(confirm, (c) => {
  removeError.value = ''
  if (c) void ensureTitleFont(c.name)
})
const removeError = ref('')
async function remove() {
  if (busy.value) return
  const c = confirm.value
  if (!c) return
  busy.value = true
  removeError.value = ''
  try {
    await safeRemove(
      () => api(c.kind === 'activity' ? `/activities/${c.id}` : `/discounts/${c.id}`, { method: 'DELETE' }),
      async () =>
        c.kind === 'activity' ? (await api<Activity[]>('/activities')).some((a) => a.activity_id === c.id) : (await api<Discount[]>('/discounts')).some((d) => d.discount_id === c.id),
    )
    if (c.kind === 'discount') toast('优惠已删除')
    else if (c.skus) toast(`活动已删除，${c.skus} 件商品要换活动`, 'ok', toSwap)
    else toast('活动已删除')
    confirm.value = null
    await load()
  } catch (e) {
    removeError.value = e instanceof Error ? e.message : '删除失败'
  } finally {
    busy.value = false
  }
}

useDrafts(load, () => {
  let a = takeDraft<typeof act>('activity')
  let d = takeDraft<typeof dis>('discount')
  // 上次点了保存没等到结果，其实已经建好了：不再打开那张表，免得建出两份
  const actName = a?.form.activityName.trim()
  if (a?.sent && a.id === null && sameName(activities.value.map((x) => x.activity_name), actName!) >= a.sent) {
    toast(`活动“${actName}”已经创建好了`)
    a = null
  }
  const disName = d?.form.discountName.trim()
  const twins = discounts.value.filter((x) => x.discount_name.trim() === disName)
  const made = d?.sent && d.id === null && twins.length >= d.sent ? twins.reduce((x, y) => (Number(y.discount_id) > Number(x.discount_id) ? y : x)) : undefined
  if (made) {
    toast(`优惠“${disName}”已经创建好了`)
    // 本来就是为这个活动建的
    if (a) a.form.discountId = made.discount_id
    d = null
  }
  if (a) {
    actEditing.value = a.id as number | null
    Object.assign(act, a.form)
    // 正从活动里新建优惠：先接着填优惠，填完再回到活动
    if (d) fromAct.value = actTouched = true
    else {
      actOpen.value = true
      actMark()
    }
  }
  if (d) {
    disEditing.value = d.id as string | null
    Object.assign(dis, d.form)
    disOpen.value = true
    disMark()
  }
  return !!(a || d)
})
</script>

<template>
  <!-- 标题和按钮先摆好，数据到了只换下面的列表 -->
  <div v-if="loading && !activities.length" class="stack sections">
    <section>
      <div class="toolbar">
        <h2>活动</h2>
        <span class="spacer" />
        <button type="button" class="btn btn-primary" disabled>新增活动</button>
      </div>
      <Loading :rows="3" :height="[125, 65]" />
    </section>
    <section>
      <div class="toolbar">
        <h2>优惠规则</h2>
        <span class="spacer" />
        <button type="button" class="btn btn-secondary" disabled>新增优惠</button>
      </div>
      <Loading quiet :rows="2" :height="[73, 53]" />
    </section>
  </div>
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <div v-else class="stack sections">
    <section>
      <div class="toolbar">
        <h2>活动</h2>
        <span class="spacer" />
        <button v-if="activities.length" type="button" class="btn btn-primary" :disabled="!discounts.length" @click="newActivity">新增活动</button>
      </div>
      <StateNote v-if="!activities.length" title="还没有活动" :detail="discounts.length ? '绑上商品，买家才能拼团。' : '先在下面建一条优惠规则，再来新增活动。'">
        <button v-if="discounts.length" type="button" class="btn btn-primary" @click="newActivity">新增活动</button>
      </StateNote>
      <!-- 手机：点整行就编辑，删除在编辑弹窗里 -->
      <div v-else-if="phone" class="feed">
        <ul>
          <li v-for="a in activities" :key="a.activity_id" class="act" :class="{ saved: savedId === `a${a.activity_id}` }">
            <button type="button" class="feed-row" aria-haspopup="dialog" @click="editActivity(a)">
              <strong class="feed-title">{{ a.activity_name }}</strong>
              <Badge class="feed-end" :tone="activityView(a, now).tone" :label="activityView(a, now).label" />
              <span class="feed-line"><b>{{ describe(a.market_plan, a.market_expr) }}</b><span>{{ a.target }} 人团，限时 {{ duration(a.valid_time) }}，每人 {{ a.take_limit_count }} 次</span></span>
              <span class="feed-meta num">{{ fmtShortTime(a.start_time) }} 至 {{ fmtShortTime(a.end_time) }}<span v-if="activityView(a, now).when" class="when" :class="{ soon: activityView(a, now).soon }">{{ activityView(a, now).when }}</span></span>
              <span class="feed-meta"><span v-if="activityProblem(a, now)" class="problem">{{ activityProblem(a, now) }}</span><template v-else>{{ fmtCount(a.sku_count) }} 件商品<template v-if="!a.team_count">，还没有队伍</template></template></span>
            </button>
            <RouterLink v-if="a.team_count" :to="{ path: '/teams', query: { keyword: String(a.activity_id) } }" class="act-teams">{{ fmtCount(a.team_count) }} 支队伍</RouterLink>
            <button v-else-if="canBind(a)" type="button" class="act-teams" aria-haspopup="dialog" @click="bindTo(a)">选商品</button>
          </li>
        </ul>
      </div>
      <!-- 平板：两行一格的紧凑表格，点整行也能编辑 -->
      <div v-else-if="tablet" class="table-wrap mid">
        <table v-fit>
          <thead>
            <tr>
              <th>活动和状态</th>
              <th>优惠和成团</th>
              <th>有效期</th>
              <th>商品和队伍</th>
              <th><span class="visually-hidden">操作</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in activities" :key="a.activity_id" class="go" :class="{ saved: savedId === `a${a.activity_id}` }" @click="onRow($event, () => editActivity(a))">
              <td class="name">
                <b>{{ a.activity_name }}</b> <span class="muted num">#{{ a.activity_id }}</span>
                <small class="when now" :class="{ soon: activityView(a, now).soon || activityProblem(a, now) }"><Badge :tone="activityView(a, now).tone" :label="activityView(a, now).label" /><span v-for="part in aside(a).match(/[^，]+，?/g)" :key="part" class="part">{{ part }}</span></small>
              </td>
              <td>
                <b>{{ describe(a.market_plan, a.market_expr) }}</b>，{{ a.target }} 人团
                <small>限时 {{ duration(a.valid_time) }}，每人 {{ a.take_limit_count }} 次</small>
              </td>
              <td>
                {{ fmtShortTime(a.start_time) }}
                <small>至 {{ fmtShortTime(a.end_time) }}</small>
              </td>
              <td>
                {{ fmtCount(a.sku_count) }} 件商品
                <small><RouterLink v-if="a.team_count" :to="{ path: '/teams', query: { keyword: String(a.activity_id) } }" title="查看这个活动的队伍">{{ fmtCount(a.team_count) }} 支队伍</RouterLink><template v-else>没有队伍</template></small>
              </td>
              <td>
                <button v-if="canBind(a)" type="button" class="btn btn-link" @click="bindTo(a)">选商品</button>
                <button type="button" class="btn btn-link" @click="editActivity(a)">编辑</button>
                <button
                  type="button"
                  class="btn btn-link danger"
                  :aria-disabled="a.team_count > 0 || undefined"
                  @click="deleteActivity(a)"
                >
                  删除
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="table-wrap">
        <table v-cards>
          <thead>
            <tr>
              <th>活动</th>
              <th class="state">状态</th>
              <th>优惠</th>
              <th class="num">成团人数</th>
              <th class="num">拼团时长</th>
              <th class="num">每人限参</th>
              <th>有效期</th>
              <th class="num">商品 / 队伍</th>
              <th><span class="visually-hidden">操作</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in activities" :key="a.activity_id" :class="{ saved: savedId === `a${a.activity_id}` }">
              <td class="long">{{ a.activity_name }} <span class="muted num">#{{ a.activity_id }}</span></td>
              <td><Badge :tone="activityView(a, now).tone" :label="activityView(a, now).label" /></td>
              <td>{{ describe(a.market_plan, a.market_expr) }}</td>
              <td class="num">{{ a.target }}</td>
              <td class="num">{{ duration(a.valid_time) }}</td>
              <td class="num">{{ a.take_limit_count }} 次</td>
              <td>
                <span class="muted">{{ fmtShortTime(a.start_time) }} 至 {{ fmtShortTime(a.end_time) }}</span>
                <span v-if="aside(a)" class="sub when" :class="{ soon: activityView(a, now).soon || activityProblem(a, now) }">{{ aside(a) }}</span>
              </td>
              <td class="num">{{ fmtCount(a.sku_count) }} /
                <RouterLink v-if="a.team_count" :to="{ path: '/teams', query: { keyword: String(a.activity_id) } }" title="查看这个活动的队伍">{{
                  fmtCount(a.team_count)
                }}</RouterLink>
                <template v-else>0</template></td>
              <td>
                <button v-if="canBind(a)" type="button" class="btn btn-link" @click="bindTo(a)">选商品</button>
                <button type="button" class="btn btn-link" @click="editActivity(a)">编辑</button>
                <button
                  type="button"
                  class="btn btn-link danger"
                  :aria-disabled="a.team_count > 0 || undefined"
                  @click="deleteActivity(a)"
                >
                  删除
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section>
      <div class="toolbar">
        <h2>优惠规则</h2>
        <span class="spacer" />
        <button v-if="discounts.length" type="button" class="btn btn-secondary" @click="newDiscount">新增优惠</button>
      </div>
      <StateNote v-if="!discounts.length" title="还没有优惠规则" detail="活动要绑定一条优惠规则才能生效。">
        <button type="button" class="btn btn-primary" @click="newDiscount">新增优惠</button>
      </StateNote>
      <div v-else-if="phone" class="feed">
        <ul>
          <li v-for="d in discounts" :key="d.discount_id" :class="{ saved: savedId === `d${d.discount_id}` }">
            <button type="button" class="feed-row" aria-haspopup="dialog" @click="editDiscount(d)">
              <strong class="feed-title">{{ d.discount_name }}</strong>
              <b class="feed-end">{{ describe(d.market_plan, d.market_expr) }}</b>
              <span class="feed-meta">{{ d.activity_count ? `${fmtCount(d.activity_count)} 个活动在用` : '没有活动在用' }}<span v-if="d.discount_desc">{{ d.discount_desc }}</span></span>
            </button>
          </li>
        </ul>
      </div>
      <div v-else-if="tablet" class="table-wrap mid">
        <table v-fit>
          <thead>
            <tr>
              <th>名称</th>
              <th>规则</th>
              <th>使用中</th>
              <th><span class="visually-hidden">操作</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in discounts" :key="d.discount_id" class="go" :class="{ saved: savedId === `d${d.discount_id}` }" @click="onRow($event, () => editDiscount(d))">
              <td class="name">
                <b>{{ d.discount_name }}</b> <span class="muted num">#{{ d.discount_id }}</span>
                <small v-if="d.discount_desc">{{ d.discount_desc }}</small>
              </td>
              <td>{{ describe(d.market_plan, d.market_expr) }}</td>
              <td>{{ d.activity_count ? `${fmtCount(d.activity_count)} 个活动` : '没有活动' }}</td>
              <td>
                <button type="button" class="btn btn-link" @click="editDiscount(d)">编辑</button>
                <button
                  type="button"
                  class="btn btn-link danger"
                  :aria-disabled="d.activity_count > 0 || undefined"
                  @click="deleteDiscount(d)"
                >
                  删除
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="table-wrap">
        <table v-cards>
          <thead>
            <tr>
              <th>名称</th>
              <th>规则</th>
              <th>说明</th>
              <th class="num">使用中的活动</th>
              <th><span class="visually-hidden">操作</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in discounts" :key="d.discount_id" :class="{ saved: savedId === `d${d.discount_id}` }">
              <td class="long">{{ d.discount_name }} <span class="muted num">#{{ d.discount_id }}</span></td>
              <td>{{ describe(d.market_plan, d.market_expr) }}</td>
              <td class="muted long">{{ d.discount_desc }}</td>
              <td class="num">{{ d.activity_count }}</td>
              <td>
                <button type="button" class="btn btn-link" @click="editDiscount(d)">编辑</button>
                <button
                  type="button"
                  class="btn btn-link danger"
                  :aria-disabled="d.activity_count > 0 || undefined"
                  @click="deleteDiscount(d)"
                >
                  删除
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>

  <AdminModal :open="actOpen" :title="actEditing ? '编辑活动' : '新增活动'" :busy="busy" :dirty="actDirty" wide form @close="actOpen = false">
    <form id="act-form" class="stack" novalidate @submit.prevent="saveActivity" @change="actChange">
      <div class="grid-2 pairs">
        <label class="field full-sm c6">
          <span>活动名称</span>
          <input v-model="act.activityName" name="activityName" autocomplete="off" :aria-invalid="!!actErr.activityName" class="input" maxlength="128" :placeholder="actEditing ? undefined : suggested" :required="!!actEditing" />
          <small v-if="actErr.activityName" class="bad">{{ actErr.activityName }}</small>
          <small v-else-if="nameGap" class="doubt" role="status">名称里写的是 {{ nameGap }} 人团，成团人数填的是 {{ act.target }}。</small>
          <small v-else-if="!actEditing">不填就按人数和优惠起名。</small>
        </label>
        <div class="full-sm c6 with-new">
        <label class="field">
          <span>优惠规则</span>
          <select v-model="act.discountId" name="discountId" :aria-invalid="!!actErr.discountId" class="input" required>
            <option v-for="d in discounts" :key="d.discount_id" :value="d.discount_id">{{ ruleLabel(d) }}</option>
          </select>
          <small v-if="actErr.discountId" class="bad">{{ actErr.discountId }}</small>
          <small v-else-if="actDoubt" class="doubt" role="status">{{ actDoubt }}，看看是不是选错了。</small>
          <small v-else-if="actRows.length">{{ actRows.length }} 件商品的拼团价会跟着变，见下面。</small>
        </label>
          <button type="button" class="btn btn-link new-dis" :disabled="busy" @click="discountForAct">新建优惠</button>
        </div>
        <CountField v-model="act.target" class="c3" label="成团人数" name="target" :min="1" :max="20" :invalid="!!actErr.target">
          <small v-if="actErr.target" class="bad">{{ actErr.target }}</small>
          <small v-else-if="Number(act.target) === 1" class="doubt" role="status">1 人付款就成团。</small>
        </CountField>
        <CountField v-model="act.takeLimitCount" class="c3" label="每人参与次数" name="takeLimitCount" :min="1" :max="100" :invalid="!!actErr.takeLimitCount">
          <small v-if="actErr.takeLimitCount" class="bad">{{ actErr.takeLimitCount }}</small>
          <small v-else>取消和退款的也算。</small>
        </CountField>
        <div class="c3 spread">
        <label class="field">
          <span>拼团时长（分钟）</span>
          <input v-model.number="act.validTime" name="validTime" inputmode="numeric" :aria-invalid="!!actErr.validTime" class="input" type="number" min="1" max="10080" required />
          <small v-if="actErr.validTime" class="bad">{{ actErr.validTime }}</small>
          <small v-else>到期没凑齐自动退款。</small>
        </label>
          <!-- 常用的几档，不用自己换算成分钟 -->
          <div class="extend" role="group" aria-label="常用拼团时长">
            <button v-for="m in [60, 720, 1440]" :key="m" type="button" :aria-pressed="Number(act.validTime) === m" @click="act.validTime = m">{{ duration(m) }}</button>
          </div>
        </div>
        <label class="field c3 state">
          <span>状态</span>
          <select v-model.number="act.status" class="input">
            <option v-for="(s, k) in activityStatus" :key="k" :value="Number(k)">{{ s.label }}</option>
          </select>
        </label>
        <label class="field full-sm c6">
          <span>开始时间</span>
          <input v-model="act.startTime" name="startTime" :aria-invalid="!!actErr.startTime" class="input" type="datetime-local" required />
          <small v-if="actErr.startTime" class="bad">{{ actErr.startTime }}</small>
        </label>
        <div class="full-sm c6">
        <label class="field">
          <span>结束时间</span>
          <input v-model="act.endTime" name="endTime" :aria-invalid="!!actErr.endTime" class="input" type="datetime-local" required />
          <small v-if="actErr.endTime" class="bad">{{ actErr.endTime }}</small>
        </label>
          <!-- 日期一格格拨太慢：新建时从开始那天算，编辑时往后延 -->
          <div v-if="!actEditing" class="extend" role="group" aria-label="活动开多久">
            <button v-for="x in extensions" :key="x.label" type="button" :aria-label="`开 ${x.label}`" :aria-pressed="!!act.endTime && act.endTime === endAfter(act.startTime, x.days)" @click="act.endTime = endAfter(act.startTime, x.days)">{{ x.label }}</button>
          </div>
          <div v-else class="extend" role="group" aria-label="延长结束时间">
            <button v-for="x in extensions" :key="x.label" type="button" :aria-label="`结束时间延长 ${x.label}`" @click="act.endTime = extendEnd(act.endTime, x.days)">+ {{ x.label }}</button>
          </div>
        </div>
      </div>
      <!-- 边填边看：这些设置合起来是什么活动 -->
      <div class="preview" aria-live="polite">
        <span v-if="!activityErrors(act).target" class="seats" :class="{ few: Number(act.target) < 5 }" aria-hidden="true"><i v-for="n in Math.min(Math.max(Number(act.target) || 0, 0), 20)" :key="n" /></span>
        <p><strong>{{ preview.title }}</strong><br />{{ preview.detail }}</p>
      </div>
      <!-- 改了还没存就先不给走开的路 -->
      <button v-if="phone && !actDirty && editingActivity && canBind(editingActivity)" type="button" class="btn btn-secondary" @click="bindTo(editingActivity)">再选几件商品</button>
      <PriceImpact v-if="actRows.length" :rows="actRows" />
      <div v-if="conflict" ref="conflictBox" class="conflict" role="status">
        <p>{{ conflict.text }}</p>
        <button v-if="conflict.fix" type="button" class="btn" @click="act.status = 1">{{ conflict.back ? '改回生效中' : '改成生效中' }}</button>
      </div>
      <p v-if="actNote" class="sync-line" role="alert">{{ actNote }}</p>
      <p v-if="actError" class="error-line" role="alert">{{ actError }}</p>
    </form>
    <template #actions="{ close }">
      <button v-if="phone && editingActivity" type="button" class="btn btn-danger aside" :disabled="busy" :aria-disabled="editingActivity.team_count > 0 || undefined" @click="askDelete">删除</button>
      <button v-else type="button" class="btn btn-secondary" :disabled="busy" @click="close">取消</button>
      <button type="submit" form="act-form" class="btn btn-primary" :disabled="busy" :aria-busy="busy">{{ busy ? '正在保存' : '保存' }}</button>
    </template>
  </AdminModal>

  <BindSkus :activity="binding" :activities="activities" :fresh="justMade" @close="binding = null" @bound="onBound" />

  <AdminModal :open="disOpen" :title="disEditing ? '编辑优惠' : '新增优惠'" :busy="busy" :dirty="disDirty" form @close="closeDiscount">
    <form id="dis-form" class="stack pair-land" novalidate @submit.prevent="saveDiscount" @change="disChange">
      <label class="field">
        <span>优惠名称</span>
        <input v-model="dis.discountName" name="discountName" autocomplete="off" :aria-invalid="!!disErr.discountName" class="input" maxlength="64" :placeholder="autoName" :required="!!disEditing" />
        <small v-if="disErr.discountName" class="bad">{{ disErr.discountName }}</small>
        <small v-else-if="!disEditing">不填就按下面的规则起名。</small>
      </label>
      <label class="field">
        <span>优惠方式</span>
        <select v-model="marketPlan" name="marketPlan" class="input">
          <option v-for="(p, k) in plans" :key="k" :value="k">{{ p.label }}</option>
        </select>
      </label>
      <div v-if="dis.marketPlan === 'MJ'" class="field" role="group" aria-labelledby="mj-label">
        <span id="mj-label">{{ planInfo?.ask }}</span>
        <!-- 只填了前一格时先不说缺，等填到后一格 -->
        <span class="mj">
          <label>满 <input v-model="mjFull" name="marketExpr" class="input" inputmode="decimal" placeholder="100" maxlength="12" :aria-invalid="!!disErr.marketExpr && !(mjFull && !mjCut)" @change="!mjCut && $event.stopPropagation()" /></label>
          <label>减 <input v-model="mjCut" name="marketExpr" class="input" inputmode="decimal" placeholder="10" maxlength="12" :aria-invalid="!!disErr.marketExpr" /></label>
        </span>
        <small v-if="disErr.marketExpr" class="bad">{{ disErr.marketExpr }}</small>
        <small v-else-if="disDoubt" class="doubt" role="status">{{ disDoubt }}，看看是不是打错了。</small>
        <small v-else>{{ planInfo?.hint }}{{ disRows.length ? `；${disRows.length} 件商品在用` : '' }}</small>
      </div>
      <div v-else class="cell">
      <label class="field">
        <span>{{ planInfo?.ask }}</span>
        <input v-model="dis.marketExpr" name="marketExpr" :aria-invalid="!!disErr.marketExpr" class="input" inputmode="decimal" :placeholder="planInfo?.placeholder" maxlength="32" required />
        <small v-if="disErr.marketExpr" class="bad">{{ disErr.marketExpr }}</small>
        <small v-else-if="disDoubt" class="doubt" role="status">{{ disDoubt }}，看看是不是打错了。</small>
        <small v-else>{{ planInfo?.hint }}{{ disRows.length ? `；${disRows.length} 件商品在用` : '' }}</small>
      </label>
        <div v-if="rateFix" class="extend">
          <button type="button" class="suggest" @click="useRate">改成 {{ rateFix }}（{{ describe('ZK', rateFix) }}）</button>
        </div>
      </div>
      <label class="field">
        <span>说明（选填）</span>
        <input v-model="dis.discountDesc" autocomplete="off" enterkeyhint="done" class="input" maxlength="256" />
      </label>
      <PriceImpact v-if="disRows.length" :rows="disRows" />
      <div v-else class="preview" aria-live="polite">
        <p v-if="samplePrice !== null">原价 {{ fmtMoney(SAMPLE) }} 的商品，<span class="whole">拼团价 <b>{{ fmtMoney(samplePrice) }}</b></span></p>
        <p v-else class="muted">填好后，这里会算出拼团价。</p>
      </div>
      <p v-if="disNote" class="sync-line" role="alert">{{ disNote }}</p>
      <p v-if="disError" class="error-line" role="alert">{{ disError }}</p>
    </form>
    <template #actions="{ close }">
      <button v-if="phone && editingDiscount" type="button" class="btn btn-danger aside" :disabled="busy" :aria-disabled="editingDiscount.activity_count > 0 || undefined" @click="askDelete">删除</button>
      <button v-else type="button" class="btn btn-secondary" :disabled="busy" @click="close">{{ fromAct ? '返回' : '取消' }}</button>
      <button type="submit" form="dis-form" class="btn btn-primary" :disabled="busy" :aria-busy="busy">{{ busy ? '正在保存' : fromAct ? '存并选用' : '保存' }}</button>
    </template>
  </AdminModal>

  <AdminModal :open="!!confirm" :title="`删除“${confirm?.name}”？`" :busy="busy" @close="confirm = null">
    <p v-if="confirm?.kind === 'activity'"><template v-if="confirm.skus">绑着的 {{ confirm.skus }} 件商品会没有活动，买家就买不了了。最好先到商品页给它们换个活动。</template><template v-else>没有商品绑着它，删除后不可恢复。</template></p>
    <p v-else>这条优惠没有活动在使用，删除后不可恢复。</p>
    <p v-if="removeError" class="error-line failed" role="alert">{{ removeError }}</p>
    <template #actions>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="confirm = null">保留</button>
      <button type="button" class="btn btn-danger" :disabled="busy" :aria-busy="busy" @click="remove">{{ busy ? '正在删除' : confirm?.kind === 'discount' ? '删除优惠' : '删除活动' }}</button>
    </template>
  </AdminModal>
</template>

<style scoped>
/* 价格和它的名称不拆成两行 */
.whole {
  display: inline-block;
}

.field small.doubt {
  color: var(--warn);
  font-weight: 700;
}
.extend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.extend button {
  flex: 1;
  min-height: 36px;
  padding: 0 6px;
  border: 0;
  border-radius: 8px;
  background: var(--violet-mist);
  color: var(--violet);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
/* 在“优惠规则”这几个字的右边，不多占一行 */
.with-new {
  position: relative;
}
.new-dis {
  position: absolute;
  /* 点得到的地方往上放大，字还是和标签对齐 */
  top: -18px;
  right: 0;
  height: calc(1.25rem + 24px);
  padding: 12px 0 0 12px;
}
.extend button:active {
  transform: translateY(1px);
}
.extend button[aria-pressed='true'] {
  background: var(--violet-fill);
  color: #fff;
}
/* 半行宽的手机上三档要放得下 */
.c3 .extend {
  gap: 6px;
}
.c3 .extend button {
  padding: 0 2px;
  font-size: 0.8125rem;
}
/* 手机上时长和快捷档位并排，一看就是一回事；状态自己占一行 */
@media (max-width: 45em), (min-width: 540px) and (max-height: 500px) and (orientation: landscape) {
  .pairs > .spread,
  .pairs > .state {
    grid-column: 1 / -1;
  }
  .spread {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 4px 8px;
  }
  .spread .field {
    display: contents;
  }
  .spread .field > span,
  .spread .field > small {
    grid-column: 1 / -1;
  }
  .spread .extend {
    grid-row: 2;
    grid-column: 2;
    flex-wrap: nowrap;
    margin-top: 0;
  }
}
/* 横屏一行放得下四格，状态补到人数和次数的右边 */
@media (min-width: 540px) and (max-height: 500px) and (orientation: landscape) {
  .pairs {
    grid-auto-flow: row dense;
  }
  .pairs > .state {
    grid-column: span 6;
  }
}
/* 字调大后并排放不下，档位回到下一行 */
@media (max-width: 19.9em) {
  .spread .extend {
    grid-row: auto;
    grid-column: 1 / -1;
  }
  .spread .field > .input {
    grid-column: 1 / -1;
  }
}
@media (pointer: coarse) {
  .extend button {
    min-height: 44px;
  }
}
.mj {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  font-size: 0.875rem;
}
.mj label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}

.sections {
  gap: 36px;
}

.act {
  position: relative;
}

/* 盖在整行按钮的右下角，单独可点 */
.act-teams {
  border: 0;
  background: none;
  font-family: inherit;
  cursor: pointer;
  position: absolute;
  right: 4px;
  bottom: 2px;
  display: grid;
  place-items: center;
  height: 44px;
  padding: 0 10px;
  color: var(--violet);
  font-size: 0.8125rem;
  font-weight: 700;
}

.seats {
  display: grid;
  flex: none;
  grid-template-columns: repeat(5, 12px);
  gap: 4px;
}

.seats.few {
  grid-template-columns: none;
  grid-auto-flow: column;
  grid-auto-columns: 12px;
}

.seats i {
  height: 12px;
  border: 2px solid var(--violet);
  border-radius: 4px;
}

/* 发起人先占一个 */
.seats i:first-child {
  background: var(--violet-fill);
}
.when {
  color: var(--graphite);
}
/* 平板表格里状态跟在活动名下面，不单独占一列，活动名才有地方写 */
.when.now {
  margin-top: 4px;
}
.now .badge {
  margin-right: 8px;
}
/* 放不下时只在逗号后换行 */
.part {
  display: inline-block;
}
.mid .when.soon,
.when.soon,
.problem {
  color: var(--warn);
  font-weight: 700;
}
/* 规则很长时，人数和时限整句换到下一行 */
.feed-line {
  flex-wrap: wrap;
  gap: 0 10px;
}
</style>
