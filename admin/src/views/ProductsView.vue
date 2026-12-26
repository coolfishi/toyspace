<script setup lang="ts">
import { serverNow } from '@/serverClock'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { AdminError, api, fmtMoney, fmtShortTime } from '@/api'
import GoodsThumb from '@/components/GoodsThumb.vue'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import AdminModal from '@/components/AdminModal.vue'
import Badge from '@/components/Badge.vue'
import { priceRefused, skuErrors, useFormCheck } from '@/formCheck'
import { useFlash } from '@/flash'
import { pullRow, useFormSync } from '@/formSync'
import { keepDraft, takeDraft, useAutoDraft, useDrafts } from '@/formDraft'
import { lastTrouble, saveTrouble } from '@/lastTrouble'
import { useLoader } from '@/loader'
import { usePhone, useTablet } from '@/media'
import { onRow } from '@/rowClick'
import { activityView, hasPrice, sellRank, troubleFirst, whyNoTeam } from '@/activityStatus'
import { groupPrice, priceDoubt } from '@/price'
import { safeCreate, safeEdit, safeRemove } from '@/safeSave'
import { toast } from '@/toast'

interface Sku {
  goods_id: string
  goods_name: string
  original_price: number
  source: string
  channel: string
  activity_id: number | null
  activity_name: string | null
  update_time: string
}
interface Activity {
  activity_id: number
  activity_name: string
  status: number
  start_time?: string
  end_time?: string
  market_plan?: string | null
  market_expr?: string | null
}

const rows = ref<Sku[]>([])
const activities = ref<Activity[]>([])
const now = ref(serverNow())

const editing = ref<string | null>(null)
const open = ref(false)
const busy = ref(false)
const formError = ref('')
const form = reactive({ goodsId: '', goodsName: '', originalPrice: '', activityId: '' as string | number })

const { errors: err, dirty, onChange, pass, markDirty, rebase } = useFormCheck(form, open, () => skuErrors(form, editing.value ? [] : rows.value.map((r) => r.goods_id)))

/** 没填对的原价不拿去算，免得把 19.999 写成 ¥20.00，像是替人改好了 */
const goodPrice = computed(() => (skuErrors(form).originalPrice ? NaN : Number(form.originalPrice)))
const preview = computed(() => {
  const price = goodPrice.value
  const activity = activities.value.find((a) => a.activity_id === form.activityId)
  return {
    single: price > 0 ? fmtMoney(price) : '—',
    group: activity ? groupPrice(price, activity.market_plan ?? null, activity.market_expr ?? null) : null,
    note: whyNoTeam(activity, now.value),
  }
})
/** 编辑时现在卖的样子：改了什么、差多少，都和它比 */
const was = computed(() => {
  const s = rows.value.find((r) => r.goods_id === editing.value)
  return s ? { single: Number(s.original_price), group: teamPrice(s), sellable: hasPrice(activityOf(s)) } : null
})
const next = computed(() => {
  const activity = activities.value.find((a) => a.activity_id === form.activityId)
  const live = !!activity && activityView(activity, now.value).live
  return { single: goodPrice.value, group: live ? preview.value.group : null, sellable: hasPrice(activity) }
})
const doubt = computed(() => priceDoubt(next.value, was.value))
/** 正在卖的商品改完就买不了了 */
const stops = computed(() => !!was.value?.sellable && !next.value.sellable)
const moved = (a: number | null | undefined, b: number | null) => a !== null && a !== undefined && b !== a

const { savedId, flash } = useFlash()
/** 存好后说清楚：买家能不能买了、改成了多少 */
function savedText() {
  const n = next.value
  if (stops.value) return '商品已保存，买家现在买不了它'
  const single = moved(was.value?.single, n.single) ? `原价 ${fmtMoney(was.value!.single)} 改为 ${fmtMoney(n.single)}` : ''
  const before = was.value?.group ?? null
  const group = n.group === null || n.group === before ? '' : before === null ? `拼团价 ${fmtMoney(n.group)}` : `拼团价 ${fmtMoney(before)} 改为 ${fmtMoney(n.group)}`
  const changes = [single, group].filter(Boolean).join('\n').replace(/\.00/g, '')
  const opened = !was.value?.sellable && n.sellable
  const head = !opened ? (changes ? '已保存' : '商品已保存') : unlisted.has(form.goodsId.trim()) ? '已保存，商城里还看不到它' : '已保存，买家现在能买了'
  return [head, changes].filter(Boolean).join('\n')
}

/**
 * 商城的商品写在前端配置里，图片也在那边：取不到图，就是商城里还没有这件，买家看不到。
 */
const unlisted = reactive(new Set<string>())
const onArt = (id: string, found: boolean) => (found ? unlisted.delete(id) : unlisted.add(id))
// 正在打 ID 时先不说，停下来再看
const typedId = ref('')
let typing: ReturnType<typeof setTimeout> | undefined
watch(
  () => form.goodsId.trim(),
  (id) => {
    typedId.value = ''
    clearTimeout(typing)
    typing = setTimeout(() => (typedId.value = id), editing.value ? 0 : 600)
  },
)
onBeforeUnmount(() => clearTimeout(typing))
const hidden = computed(() => !!typedId.value && !skuErrors(form, editing.value ? [] : rows.value.map((r) => r.goods_id)).goodsId && unlisted.has(typedId.value))

const activityOf = (s: Sku) => activities.value.find((x) => x.activity_id === s.activity_id)

const confirmDelete = ref<Sku | null>(null)
const deleteError = ref('')
/** 有过拼团订单的永远删不掉，再点也没用，换成能停卖的办法 */
const keepsOrders = computed(() => deleteError.value.includes('拼团订单'))
watch(confirmDelete, () => (deleteError.value = ''))
/** 删的只是价格和活动，商城的图片和介绍在前端配置里：那边还有，货架上就还摆着 */
const onShelf = computed(() => !!confirmDelete.value && !unlisted.has(confirmDelete.value.goods_id))
/** 买家现在买得到它：想停卖不一定要删 */
const selling = computed(() => onShelf.value && !!confirmDelete.value && hasPrice(activityOf(confirmDelete.value)))
/** 解绑活动后买家看不到价格，等于停卖 */
function unbind() {
  const s = confirmDelete.value
  if (!s) return
  confirmDelete.value = null
  edit(s)
  form.activityId = ''
}
const phone = usePhone()
const tablet = useTablet()

/** 现在拼不了：写明原因 */
const blocked = (s: Sku) => whyNoTeam(activityOf(s), now.value)
/** 列表里直接写出拼团价，不用点进去算；现在不能拼就不写 */
function teamPrice(s: Sku) {
  const a = activityOf(s)
  return a && activityView(a, now.value).live ? groupPrice(Number(s.original_price), a.market_plan ?? null, a.market_expr ?? null) : null
}

/** 手机上从编辑弹窗里删除：先关掉编辑，再确认 */
function askDelete() {
  confirmDelete.value = rows.value.find((s) => s.goods_id === editing.value) ?? null
  open.value = false
}

/** 保存、删除后的重新加载 */
let stay = false
async function reload() {
  stay = true
  await load()
  stay = false
}
/** 买不了的、只能单独买的各几件，没有就不说 */
const trouble = computed(() => {
  const count = (r: number) => rows.value.filter((s) => sellRank(activityOf(s), now.value) === r).length
  return [count(0) && `${count(0)} 件买家买不了`, count(1) && `${count(1)} 件只能单独买`].filter(Boolean).join('\n')
})

const troubleBefore = lastTrouble()

const { loading, error, load } = useLoader(
  () => Promise.all([api<Sku[]>('/skus'), api<Activity[]>('/activities')]),
  (d) => {
    now.value = serverNow()
    activities.value = d[1]
    // 刚改完的留在原位，不从手指底下挪走；下次打开或刷新再重排
    const at = new Map(stay ? rows.value.map((s, i) => [s.goods_id, i]) : [])
    rows.value = at.size ? [...d[0]].sort((a, b) => (at.get(a.goods_id) ?? -1) - (at.get(b.goods_id) ?? -1)) : troubleFirst(d[0], activityOf, now.value)
    saveTrouble(trouble.value)
  },
  { cacheKey: () => 'products' },
)

const sent = ref(0)
useAutoDraft('sku', form, { keep: () => dirty.value, id: () => editing.value, sent })

function create() {
  sent.value = 0
  newSku.reset()
  editing.value = null
  Object.assign(form, { goodsId: '', goodsName: '', originalPrice: '', activityId: '' })
  formError.value = ''
  open.value = true
}

const skuForm = (s: Sku) => ({ goodsId: s.goods_id, goodsName: s.goods_name, originalPrice: String(s.original_price), activityId: s.activity_id ?? '' })
const { note: syncNote, check } = useFormSync<ReturnType<typeof skuForm>>(form, open, {
  what: '件商品',
  editing: () => !!editing.value,
  latest: () => {
    const s = rows.value.find((r) => r.goods_id === editing.value)
    return s ? skuForm(s) : null
  },
  names: { goodsName: '名称', originalPrice: '原价', activityId: '活动' },
  show: (k, v) => (k === 'originalPrice' ? fmtMoney(Number(v)) : k === 'activityId' ? (v ? `“${activities.value.find((a) => a.activity_id === v)?.activity_name ?? v}”` : '不绑活动') : `“${v}”`),
  rebase,
})
function edit(s: Sku) {
  sent.value = 0
  editing.value = s.goods_id
  Object.assign(form, skuForm(s))
  formError.value = ''
  open.value = true
}

let alive = true
onBeforeUnmount(() => (alive = false))
const bodyOf = (s: Sku) => ({ goodsId: s.goods_id, goodsName: s.goods_name, originalPrice: Number(s.original_price), activityId: s.activity_id })
type Body = ReturnType<typeof bodyOf>
const sameSku = (a: Body, b: Body) => a.goodsName === b.goodsName && a.originalPrice === b.originalPrice && a.activityId === b.activityId
/** 改一件商品；没等到结果就去列表里看有没有改成 */
const putSku = (id: string, body: Body) =>
  safeEdit(
    () => api(`/skus/${encodeURIComponent(id)}`, { method: 'PUT', body }),
    async () => {
      const now = (await api<Sku[]>('/skus')).find((s) => s.goods_id === id)
      return !!now && sameSku(bodyOf(now), { ...body, goodsName: body.goodsName.trim() })
    },
  )
/** 撤销刚才的保存：先看它是不是还是刚存的样子，又被改过就不动 */
async function undo(before: Body, saved: Body) {
  const about = `sku${saved.goodsId}`
  try {
    const latest = (await api<Sku[]>('/skus')).find((s) => s.goods_id === saved.goodsId)
    // 上次没等到结果，其实已经改回去了
    const back = !!latest && sameSku(bodyOf(latest), before)
    if (!back && (!latest || !sameSku(bodyOf(latest), saved))) toast('没有撤销：这件商品后来又改过，请打开看看', 'error', undefined, about)
    else {
      if (!back) await putSku(saved.goodsId, before)
      toast(`已撤销，${before.goodsName}改回原来的样子`, 'ok', undefined, about)
    }
  } catch (e) {
    const unsure = e instanceof AdminError && e.unsure
    toast(`${unsure ? '撤销' : '没有撤销成功'}：${(e as Error).message}`, 'error', { label: '再撤销', run: () => void undo(before, saved) }, about)
  }
  if (!alive) return
  await reload()
  flash(saved.goodsId)
}

const newSku = safeCreate(async () => (await api<Sku[]>('/skus')).map((s) => ({ id: s.goods_id, name: s.goods_name })))
async function save(ev: Event) {
  if (busy.value) return
  if (!pass(ev.target as Element)) return
  busy.value = true
  sent.value = 1
  formError.value = ''
  try {
    if (!(await check(() => pullRow(rows, () => api<Sku[]>('/skus'), (s) => s.goods_id === editing.value)))) {
      sent.value = 0
      return
    }
    const id = form.goodsId.trim()
    const body = { ...form, originalPrice: Number(form.originalPrice), activityId: form.activityId === '' ? null : Number(form.activityId) }
    if (editing.value) await putSku(editing.value, body)
    else await newSku.run(form.goodsName, rows.value.map((s) => s.goods_id), () => api('/skus', { method: 'POST', body }))
    const old = editing.value && rows.value.find((s) => s.goods_id === editing.value)
    const before = old ? bodyOf(old) : null
    const saved = { ...body, goodsId: id, goodsName: form.goodsName.trim() }
    const action = before && !sameSku(before, saved) ? { label: '撤销', run: () => void undo(before, saved) } : undefined
    if (editing.value) toast(savedText(), 'ok', action, `sku${id}`)
    else toast(unlisted.has(form.goodsId.trim()) ? '商品已创建，商城里还看不到' : '商品已创建')
    open.value = false
    await reload()
    flash(id)
  } catch (e) {
    if (!(e instanceof AdminError && e.unsure)) sent.value = 0
    keepDraft('sku', e, editing.value, form)
    formError.value = priceRefused(Number(form.originalPrice), (e as Error).message)
  } finally {
    busy.value = false
  }
}

async function remove() {
  if (busy.value) return
  const s = confirmDelete.value
  if (!s) return
  busy.value = true
  deleteError.value = ''
  try {
    await safeRemove(
      () => api(`/skus/${encodeURIComponent(s.goods_id)}`, { method: 'DELETE' }),
      async () => (await api<Sku[]>('/skus')).some((x) => x.goods_id === s.goods_id),
    )
    toast(onShelf.value ? '商品已删除，商城货架上还会摆着' : '商品已删除')
    confirmDelete.value = null
    await reload()
  } catch (e) {
    deleteError.value = e instanceof Error ? e.message : '删除失败'
  } finally {
    busy.value = false
  }
}

useDrafts(load, () => {
  const draft = takeDraft<typeof form>('sku')
  if (!draft) return false
  // 上次点了保存没等到结果，其实已经建好了：再存一次只会报重复
  if (draft.sent && draft.id === null && rows.value.some((s) => s.goods_id === draft.form.goodsId.trim())) {
    toast(`“${draft.form.goodsName.trim()}”已经创建好了`)
    flash(draft.form.goodsId.trim())
    return false
  }
  editing.value = draft.id as string | null
  Object.assign(form, draft.form)
  open.value = true
  markDirty()
  return true
})
</script>

<template>
  <div class="toolbar">
    <p class="muted intro">这里管价格和拼团活动。图片和介绍在前端商品配置里，两边的商品 ID 要一致。</p>
    <!-- 一件都没有时，按钮在下面的提示里 -->
    <button v-if="rows.length || loading || error" type="button" class="btn btn-primary" @click="create">新增商品</button>
  </div>

  <p v-if="trouble && !error" class="trouble" role="status"><b>{{ trouble }}</b><span>绑上“生效中”的活动，或者给活动延期，就能照常拼团。</span></p>
  <!-- span 里再套一层，灰条才跟着每行字走 -->
  <p v-else-if="troubleBefore && loading && !rows.length" class="trouble wait" aria-hidden="true"><b>{{ troubleBefore }}</b><span><i>绑上“生效中”的活动，或者给活动延期，就能照常拼团。</i></span></p>

  <Loading v-if="loading && !rows.length" pic />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <StateNote v-else-if="!rows.length" title="还没有商品" detail="放上第一件，商城里才有东西可买。">
    <button type="button" class="btn btn-primary" @click="create">新增商品</button>
  </StateNote>
  <!-- 手机：点整行就编辑，删除在编辑弹窗里 -->
  <div v-else-if="phone" class="feed">
    <ul>
      <li v-for="s in rows" :key="s.goods_id">
        <button type="button" class="feed-row with-thumb" :class="{ saved: savedId === s.goods_id }" aria-haspopup="dialog" @click="edit(s)">
          <GoodsThumb :id="s.goods_id" @art="onArt" />
          <strong class="feed-title clip2">{{ s.goods_name }}</strong>
          <b class="feed-end num">{{ fmtMoney(s.original_price) }}</b>
          <span class="feed-sub" :class="s.activity_id ? 'clip2' : 'blocked'">{{ s.activity_id ? s.activity_name : blocked(s) }}</span>
          <Badge v-if="s.activity_id && blocked(s)" class="feed-state" :tone="activityView(activityOf(s)!, now).tone" :label="activityView(activityOf(s)!, now).label" />
          <span v-if="teamPrice(s) !== null" class="feed-state team-price">拼团 {{ fmtMoney(teamPrice(s)) }}</span>
          <span class="feed-meta num">{{ s.goods_id }}<span v-if="unlisted.has(s.goods_id)" class="blocked">商城里看不到</span><span v-else-if="s.activity_id && blocked(s).includes('，')" class="blocked">{{ blocked(s).split('，')[1] }}</span><span v-else>更新 {{ fmtShortTime(s.update_time) }}</span></span>
        </button>
      </li>
    </ul>
  </div>
  <!-- 平板：两行一格的紧凑表格，点整行也能编辑 -->
  <div v-else-if="tablet" class="table-wrap mid">
    <table v-fit>
      <thead>
        <tr>
          <th>商品</th>
          <th class="num">原价</th>
          <th>拼团活动</th>
          <th>渠道和更新</th>
          <th><span class="visually-hidden">操作</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="s in rows" :key="s.goods_id" class="go" :class="{ saved: savedId === s.goods_id }" @click="onRow($event, () => edit(s))">
          <td class="with-pic">
            <GoodsThumb :id="s.goods_id" @art="onArt" />
            <b class="clip2" :title="s.goods_name">{{ s.goods_name }}</b>
            <small class="num">{{ s.goods_id }}<span v-if="unlisted.has(s.goods_id)" class="blocked">，商城里看不到</span></small>
          </td>
          <td class="num"><b>{{ fmtMoney(s.original_price) }}</b></td>
          <td class="name">
            <template v-if="s.activity_id">{{ s.activity_name }} <span class="muted num">#{{ s.activity_id }}</span>
              <small v-if="blocked(s)" class="blocked">{{ blocked(s) }}</small>
              <small v-else-if="teamPrice(s) !== null" class="team-price">拼团价 {{ fmtMoney(teamPrice(s)) }}</small></template>
            <span v-else class="blocked">{{ blocked(s) }}</span>
          </td>
          <td>
            {{ s.source }} / {{ s.channel }}
            <small>{{ fmtShortTime(s.update_time) }} 更新</small>
          </td>
          <td>
            <button type="button" class="btn btn-link" @click="edit(s)">编辑</button>
            <button type="button" class="btn btn-link danger" @click="confirmDelete = s">删除</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <div v-else class="table-wrap">
    <table v-cards>
      <thead>
        <tr>
          <th>商品</th>
          <th class="num">原价</th>
          <th>拼团活动</th>
          <th>渠道</th>
          <th>更新时间</th>
          <th><span class="visually-hidden">操作</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="s in rows" :key="s.goods_id" :class="{ saved: savedId === s.goods_id }">
          <td class="goods">
            <GoodsThumb :id="s.goods_id" @art="onArt" /><span class="goods-name"><span class="clip2" :title="s.goods_name">{{ s.goods_name }}</span> <span class="muted num sub">{{ s.goods_id }}<span v-if="unlisted.has(s.goods_id)" class="blocked">，商城里看不到</span></span></span>
          </td>
          <td class="num">{{ fmtMoney(s.original_price) }}</td>
          <td class="long">
            <template v-if="s.activity_id">{{ s.activity_name }} <span class="muted num">#{{ s.activity_id }}</span>
              <span v-if="blocked(s)" class="sub blocked">{{ blocked(s) }}</span>
              <span v-else-if="teamPrice(s) !== null" class="sub team-price">拼团价 {{ fmtMoney(teamPrice(s)) }}</span></template>
            <span v-else class="blocked">{{ blocked(s) }}</span>
          </td>
          <td class="muted">{{ s.source }} / {{ s.channel }}</td>
          <td class="muted">{{ fmtShortTime(s.update_time) }}</td>
          <td>
            <button type="button" class="btn btn-link" @click="edit(s)">编辑</button>
            <button type="button" class="btn btn-link danger" @click="confirmDelete = s">删除</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <AdminModal :open="open" :title="editing ? '编辑商品' : '新增商品'" :busy="busy" :dirty="dirty" form @close="open = false">
    <form id="sku-form" class="stack pair-land" novalidate @submit.prevent="save" @change="onChange">
      <!-- 编辑时 ID 改不了，写成一行，不占一格 -->
      <p v-if="editing" class="fixed-id">商品 ID <b class="num">{{ form.goodsId }}</b><span v-if="hidden" class="unlisted" role="status">商城里还没有这个 ID，买家看不到这件商品</span></p>
      <label v-else class="field">
        <span>商品 ID</span>
        <input v-model="form.goodsId" name="goodsId" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" :aria-invalid="!!err.goodsId" class="input" maxlength="16" placeholder="例如 JJ-01" required />
        <small v-if="err.goodsId" class="bad">{{ err.goodsId }}</small>
        <!-- 说的是这个 ID，就写在这一格下面，小屏上也看得到 -->
        <small v-else-if="hidden" class="unlisted" role="status">商城里还没有这个 ID，存了买家也看不到。要先在前端商品配置里加上图片和介绍。</small>
        <small v-else>字母、数字、横线，最多 16 位；创建后不能修改。</small>
      </label>
      <label class="field">
        <span>商品名称</span>
        <input v-model="form.goodsName" name="goodsName" autocomplete="off" :aria-invalid="!!err.goodsName" class="input" maxlength="128" required />
        <small v-if="err.goodsName" class="bad">{{ err.goodsName }}</small>
      </label>
      <label class="field">
        <span>原价（元）</span>
        <input v-model="form.originalPrice" name="originalPrice" inputmode="decimal" enterkeyhint="done" :aria-invalid="!!err.originalPrice" class="input" type="number" min="0.01" step="0.01" required />
        <small v-if="err.originalPrice" class="bad">{{ err.originalPrice }}</small>
        <!-- 写在这一格下面，手机键盘弹着也看得到 -->
        <small v-else-if="doubt" class="unlisted" role="status">{{ doubt }}，看看是不是打错了。</small>
      </label>
      <label class="field">
        <span>拼团活动</span>
        <select v-model="form.activityId" class="input">
          <option value="">不绑活动</option>
          <option v-for="a in activities" :key="a.activity_id" :value="a.activity_id">
            {{ a.activity_name }}（#{{ a.activity_id }}{{ activityView(a, now).live ? '' : `，${activityView(a, now).label}` }}）
          </option>
        </select>
        <small v-if="!hasPrice(activities.find((a) => a.activity_id === form.activityId))" :class="{ unlisted: dirty }" role="status">{{ stops ? '保存后，买家就买不了这件商品了。' : '要绑“生效中”的活动，商城里才有价格、才能买。' }}</small>
        <!-- 满减没满到之类：绑了活动也不便宜 -->
        <small v-else-if="next.group !== null && next.single > 0 && next.group >= next.single" class="unlisted" role="status">拼团价不比原价便宜，买家没有理由拼团。</small>
      </label>
      <!-- 边填边看：ID 对应哪张图、绑了活动后卖多少 -->
      <div class="preview" aria-live="polite">
        <GoodsThumb v-if="form.goodsId.trim()" :id="form.goodsId.trim()" @art="onArt" />
        <span v-else class="blank" aria-hidden="true" />
        <p>
          <strong>{{ form.goodsName || '商品名称' }}</strong><br />
          <span class="cost">单买 <s v-if="next.single > 0 && moved(was?.single, next.single)">{{ fmtMoney(was!.single) }}</s> {{ preview.single }}<template v-if="preview.group !== null">，</template></span>
          <span v-if="preview.group !== null" class="cost">拼团价 <s v-if="next.group !== null && moved(was?.group, next.group)">{{ fmtMoney(was!.group) }}</s> <b>{{ fmtMoney(preview.group) }}</b></span>
          <span v-if="preview.note" class="muted">（{{ preview.note }}）</span>
        </p>
      </div>
      <p v-if="syncNote" class="sync-line" role="alert">{{ syncNote }}</p>
      <p v-if="formError" class="error-line" role="alert">{{ formError }}</p>
    </form>
    <template #actions="{ close }">
      <button v-if="phone && editing" type="button" class="btn btn-danger aside" :disabled="busy" @click="askDelete">删除</button>
      <button v-else type="button" class="btn btn-secondary" :disabled="busy" @click="close">取消</button>
      <button type="submit" form="sku-form" class="btn btn-primary" :disabled="busy" :aria-busy="busy">{{ busy ? '正在保存' : '保存' }}</button>
    </template>
  </AdminModal>

  <AdminModal :open="!!confirmDelete" title="删除商品？" :busy="busy" @close="confirmDelete = null">
    <div v-if="!keepsOrders" class="facts">
      <p>
        删除“{{ confirmDelete?.goods_name }}”{{ !onShelf ? '不影响买家，商城里本来就看不到它。' : selling ? '后，买家就买不了它了。' : '不影响买家，它现在就买不了。' }}删了不能恢复；有过拼团订单的删不掉。
      </p>
      <p v-if="onShelf">商城货架上<b>还会摆着它</b>，点进去写着“现在买不了”。要一起撤下，得从前端商品配置里拿掉。</p>
      <p v-if="selling">只是暂时不卖，把活动解绑就行，以后绑上还能接着卖。</p>
      <button v-if="selling" type="button" class="btn btn-secondary" :disabled="busy" @click="unbind">改为解绑活动</button>
    </div>
    <p v-else class="error-line" role="alert">
      “{{ confirmDelete?.goods_name }}”有过拼团订单，不能删除。{{ confirmDelete?.activity_id ? '想停卖的话，把活动解绑就行：买家看不到价格，买不了，还没凑齐的团也加不进新人。' : '它没绑活动，买家现在已经买不了。' }}
    </p>
    <p v-if="deleteError && !keepsOrders" class="error-line failed" role="alert">{{ deleteError }}</p>
    <template #actions>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="confirmDelete = null">{{ keepsOrders ? '关闭' : '保留' }}</button>
      <button v-if="!keepsOrders" type="button" class="btn btn-danger" :disabled="busy" :aria-busy="busy" @click="remove">{{ busy ? '正在删除' : '删除商品' }}</button>
      <button v-else-if="confirmDelete?.activity_id" type="button" class="btn btn-primary" @click="unbind">去解绑活动</button>
    </template>
  </AdminModal>
</template>

<style scoped>
/* 删除前要知道的几件事，一件一段 */
.facts {
  display: grid;
  gap: 10px;
}

.facts .btn {
  justify-self: start;
}

.preview s {
  color: var(--graphite);
}
.cost {
  display: inline-block;
}
.trouble {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  margin-bottom: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--warn-bg);
  color: var(--warn);
  font-size: 0.875rem;
}
/* 占位：字在，只是看不见 */
.trouble.wait {
  background: var(--panel);
  color: transparent;
  user-select: none;
}
.trouble.wait b,
.trouble.wait i {
  font-style: normal;
  opacity: 0.6;
  border-radius: 6px;
  background: var(--plinth);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
.team-price.team-price {
  color: var(--violet);
  font-size: 0.8125rem;
  font-weight: 700;
}
/* 活动名折成两行时，拼团价对着第一行，和上面的原价挨着 */
.feed-state.team-price {
  align-self: start;
}
/* 文字自己换行，按钮留在右边；字号调大放不下时按钮才换行 */
.intro {
  flex: 1 1 12em;
  min-width: 0;
}
.blank {
  flex: none;
  width: 36px;
  height: 44px;
  border: 1.5px dashed var(--field-line);
  border-radius: 6px;
}
.fixed-id {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  color: var(--graphite);
  font-size: 0.8125rem;
}
.fixed-id b {
  color: var(--ink);
}
.fixed-id .unlisted,
.field .unlisted {
  color: var(--warn);
  font-weight: 600;
}
.blocked.blocked {
  color: var(--warn);
  font-size: 0.75rem;
  font-weight: 700;
}
</style>
