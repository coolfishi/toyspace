import { computed, nextTick, onBeforeUnmount, reactive, ref, watch, type Ref } from 'vue'

export type Errors<F> = Partial<Record<keyof F, string>>

const blank = (v: unknown) => v === '' || v === null || v === undefined || (typeof v === 'string' && !v.trim())
const inRange = (v: unknown, min: number, max: number) => !blank(v) && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max
/** 和后端一致：大于 0，最多两位小数 */
const isMoney = (v: unknown) => /^\d+(\.\d{1,2})?$/.test(String(v ?? '').trim()) && Number(v) > 0

export interface ActivityForm {
  activityName: string
  discountId: string
  takeLimitCount: number | string
  target: number | string
  validTime: number | string
  startTime: string
  endTime: string
}
export function activityErrors(f: ActivityForm): Errors<ActivityForm> {
  const e: Errors<ActivityForm> = {}
  if (blank(f.activityName)) e.activityName = '还没填活动名称'
  if (blank(f.discountId)) e.discountId = '还没选优惠规则'
  if (!inRange(f.target, 1, 20)) e.target = '填 1 到 20 的整数'
  if (!inRange(f.takeLimitCount, 1, 100)) e.takeLimitCount = '填 1 到 100 的整数'
  if (!inRange(f.validTime, 1, 10080)) e.validTime = '填 1 到 10080 的整数（最长 7 天）'
  if (blank(f.startTime)) e.startTime = '还没选开始时间'
  if (blank(f.endTime)) e.endTime = '还没选结束时间'
  else if (f.startTime && new Date(f.endTime) <= new Date(f.startTime)) e.endTime = '要晚于开始时间'
  return e
}

const numerals = '一二三四五六七八九十'
/** 名称里写着“2 人团”，成团人数却填了别的：返回名称里的人数；对得上或看不出来返回 null */
export function namedTarget(name: string, target: number | string): number | null {
  const word = /(\d+|[一二两三四五六七八九十]+)\s*人[团拼]/.exec(name)?.[1]
  if (!word || !inRange(target, 1, 20)) return null
  const n = /^\d/.test(word) ? Number(word) : word.length === 1 ? numerals.indexOf(word.replace('两', '二')) + 1 : null
  return n === null || n === Number(target) ? null : n
}

export interface DiscountForm {
  discountName: string
  marketPlan: string
  marketExpr: string
}
export function exprError(plan: string, expr: string): string | undefined {
  if (plan === 'MJ') {
    const [full = '', cut = ''] = expr.split(',')
    if (blank(full) || blank(cut)) return '满多少、减多少都要填'
    if (!isMoney(full) || !isMoney(cut)) return '填大于 0 的数字，最多两位小数'
    return Number(cut) >= Number(full) ? '减的要比满的少' : undefined
  }
  if (blank(expr)) return '还没填'
  if (plan === 'ZK') return /^0?\.\d{1,2}$/.test(expr.trim()) && Number(expr) > 0 ? undefined : '填 0 到 1 之间的小数，八折写 0.8'
  return isMoney(expr) ? undefined : '填大于 0 的数字，最多两位小数'
}
/** 打折按平时的说法填了 8、8.5、85 或“8折”：换成后端要的 0.8、0.85；看不出来的不猜 */
export function meantRate(expr: string): string | null {
  const t = expr.trim().replace(/\s*折$/, '')
  const cents = /^[1-9](\.\d)?$/.test(t) ? Math.round(Number(t) * 10) : /^[1-9]\d$/.test(t) ? Number(t) : 0
  return cents ? String(cents / 100) : null
}

const fieldNames: [keyof ActivityForm, string][] = [
  ['target', '成团人数'],
  ['takeLimitCount', '每人参与次数'],
  ['validTime', '拼团时长'],
  ['startTime', '开始时间'],
  ['endTime', '结束时间'],
]
/** 有数字或时间没填对时，不拿它们去拼“这是个什么活动”那句话；都对返回空 */
export function previewGap(f: ActivityForm): string {
  const e = activityErrors(f)
  const names = fieldNames.filter(([k]) => e[k]).map(([, name]) => name)
  if (!names.length) return ''
  const last = names.pop()
  return `${names.length ? `${names.join('、')}和${last}` : last}填对后，这里会写出活动怎么进行。`
}

export function discountErrors(f: DiscountForm): Errors<DiscountForm> {
  const e: Errors<DiscountForm> = {}
  if (blank(f.discountName)) e.discountName = '还没填优惠名称'
  const expr = exprError(f.marketPlan, f.marketExpr)
  if (expr) e.marketExpr = expr
  return e
}

export interface SkuForm {
  goodsId: string
  goodsName: string
  originalPrice: string | number
}
/** taken 是已有的商品 ID，编辑时不传 */
export function skuErrors(f: SkuForm, taken: string[] = []): Errors<SkuForm> {
  const e: Errors<SkuForm> = {}
  const id = f.goodsId.trim()
  if (!id) e.goodsId = '还没填商品 ID'
  else if (!/^[A-Za-z0-9_-]+$/.test(id)) e.goodsId = '只能用字母、数字和横线'
  else if (taken.some((t) => t.toLowerCase() === id.toLowerCase())) e.goodsId = '这个 ID 已经有商品了'
  if (blank(f.goodsName)) e.goodsName = '还没填商品名称'
  if (!isMoney(f.originalPrice)) e.originalPrice = blank(f.originalPrice) ? '还没填原价' : '填大于 0 的数字，最多两位小数'
  // 商品表存得下更大的，订单表只放得下这么多
  else if (Number(f.originalPrice) > 999_999.99) e.originalPrice = '最多 999999.99'
  return e
}

/**
 * 后端按 价格×100 是不是整数来判断小数位数，69.9、19.99 这样的会算出零头，误判成“超过两位小数”。
 * 自己查过没问题、后端却这么说时，告诉人不是填错了，并给出两边最近的能存的价格
 */
export function priceRefused(price: number, message: string): string {
  if (!isMoney(price) || !message.includes('最多两位小数')) return message
  const cents = Math.round(price * 100)
  const near = (step: 1 | -1) => {
    for (let c = cents + step; c > 0 && c < cents + 100; c += step) if (Math.round((c / 100) * 100) === (c / 100) * 100) return `¥${(c / 100).toFixed(2)}`
    return ''
  }
  const others = [near(-1), near(1)].filter(Boolean).join(' 或 ')
  return `你没有填错，是后台暂时存不了 ¥${price.toFixed(2)} 这个数。可以先用 ${others}。`
}

/**
 * 弹窗表单：填完一格就在那一格下面说哪里不对，保存时跳到第一处；记住打开时的样子，改过才拦着不让误关。
 * 输入框的 name 就是字段名，整张表单上接 @change="onChange"。
 */
export function useFormCheck<F extends object>(form: F, open: Ref<boolean>, check: () => Errors<F>, linked: Partial<Record<keyof F, keyof F>> = {}) {
  const seen = reactive(new Set<string>())
  const start = ref('')
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const cancel = () => {
    timers.forEach(clearTimeout)
    timers.clear()
  }

  watch(
    open,
    (o) => {
      cancel()
      seen.clear()
      if (o) start.value = JSON.stringify(form)
    },
    { flush: 'sync' },
  )
  onBeforeUnmount(cancel)

  const errors = computed(() => Object.fromEntries(Object.entries(check()).filter(([k]) => seen.has(k))) as Errors<F>)
  const dirty = computed(() => open.value && JSON.stringify(form) !== start.value)

  function onChange(e: Event) {
    const name = (e.target as HTMLInputElement).name as keyof F & string
    if (!name) return
    // 晚一点再插入提示：正好在点“保存”时按钮不会从手指下移开
    const timer = setTimeout(() => {
      timers.delete(timer)
      seen.add(name)
      const other = linked[name]
      if (other) seen.add(String(other))
    }, 180)
    timers.add(timer)
  }

  /** 保存前查一遍；有问题就跳到第一处，返回 false */
  function pass(root: Element | null): boolean {
    const bad = Object.keys(check())
    bad.forEach((k) => seen.add(k))
    if (!bad.length) return true
    void nextTick(() => root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    return false
  }

  /** 恢复出来的草稿本来就没保存 */
  const markDirty = () => (start.value = '')

  /** 别人刚改过：“没改过”的样子换成最新的 */
  const rebase = (latest: F) => {
    if (start.value) start.value = JSON.stringify({ ...JSON.parse(start.value), ...latest })
  }

  return { errors, dirty, onChange, pass, markDirty, rebase }
}
