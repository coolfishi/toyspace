<script setup lang="ts">
import { serverNow } from '@/serverClock'
import { computed, ref, watch } from 'vue'
import { AdminError, api, fmtMoney } from '@/api'
import AdminModal from '@/components/AdminModal.vue'
import GoodsThumb from '@/components/GoodsThumb.vue'
import StateNote from '@/components/StateNote.vue'
import { bindRows, bulkPick, type BindActivity, type BindSku } from '@/bindSkus'
import { priceRefused } from '@/formCheck'
import { safeEdit } from '@/safeSave'
import { toast } from '@/toast'

/** 一次给活动选好几件商品，不用去“商品”页一件一件改 */
const props = defineProps<{ activity: BindActivity | null; activities: BindActivity[]; /** 刚建好就接着选 */ fresh?: boolean }>()
const emit = defineEmits<{ close: []; /** 至少绑上了一件 */ bound: [] }>()

const skus = ref<BindSku[] | null>(null)
const failed = ref('')
const picked = ref<string[]>([])
const busy = ref(false)
const error = ref('')
let changed = false

async function load() {
  const id = props.activity?.activity_id
  failed.value = ''
  skus.value = null
  try {
    const list = await api<BindSku[]>('/skus')
    if (props.activity?.activity_id === id) skus.value = list
  } catch (e) {
    if (props.activity?.activity_id === id) failed.value = e instanceof Error ? e.message : '商品没有加载出来'
  }
}
watch(
  () => props.activity,
  (a) => {
    if (!a) return
    picked.value = []
    error.value = ''
    changed = false
    void load()
  },
)

const rows = computed(() => (props.activity && skus.value ? bindRows(skus.value, props.activities, props.activity, serverNow()) : []))
const already = computed(() => (skus.value ?? []).length - rows.value.length)
const bulk = computed(() => bulkPick(rows.value))
const idle = computed(() => bulk.value.sure)
const allIdle = computed(() => idle.value.every((id) => picked.value.includes(id)))
const toggleIdle = () => (picked.value = allIdle.value ? picked.value.filter((id) => !idle.value.includes(id)) : [...new Set([...picked.value, ...idle.value])])
/** 满减没满到时，拼团价和原价一样：不划掉原价，免得看着像有优惠 */
const cheaper = (r: { price: number | null; sku: BindSku }) => r.price === null || r.price < Number(r.sku.original_price)
/** 从别的活动换过来的 */
const moving = computed(() => rows.value.filter((r) => r.from && picked.value.includes(r.sku.goods_id)))
/** 勾上了但价格看着不对的 */
const doubtful = computed(() => rows.value.filter((r) => r.doubt && picked.value.includes(r.sku.goods_id)))

function close() {
  emit('close')
  if (changed) emit('bound')
}

async function save() {
  if (busy.value || !props.activity || !picked.value.length) return
  busy.value = true
  error.value = ''
  const id = props.activity.activity_id
  let done = 0
  // 一件一件存：中途断了，存好的算数，没存的还勾着
  for (const { sku } of rows.value.filter((r) => picked.value.includes(r.sku.goods_id))) {
    const originalPrice = Number(sku.original_price)
    try {
      await safeEdit(
        () => api(`/skus/${encodeURIComponent(sku.goods_id)}`, { method: 'PUT', body: { goodsId: sku.goods_id, goodsName: sku.goods_name, originalPrice, activityId: id } }),
        async () => (await api<BindSku[]>('/skus')).some((s) => s.goods_id === sku.goods_id && s.activity_id === id),
      )
    } catch (e) {
      busy.value = false
      // 可能已经绑上了：关掉时一样重新查
      if (e instanceof AdminError && e.unsure) changed = true
      error.value = `${done ? `前 ${done} 件已经绑好。` : ''}“${sku.goods_name}”${e instanceof AdminError && e.unsure ? '' : '没有绑上'}：${priceRefused(originalPrice, (e as Error).message)}`
      return
    }
    done++
    changed = true
    sku.activity_id = id
    picked.value = picked.value.filter((x) => x !== sku.goods_id)
  }
  busy.value = false
  toast(`${done} 件商品已经用上“${props.activity.activity_name}”`)
  close()
}
</script>

<template>
  <AdminModal :open="!!activity" title="给哪些商品用？" :busy="busy" :dirty="picked.length > 0" form @close="close">
    <form id="bind-form" @submit.prevent="save">
      <p class="lead">{{ fresh ? `“${activity?.activity_name}”建好了，绑上商品买家才看得到。` : `选好的商品会用上“${activity?.activity_name}”。` }}<template v-if="already">已经绑着 {{ already }} 件。</template></p>
      <StateNote v-if="failed" kind="error" title="商品没有加载出来" :detail="failed">
        <button type="button" class="btn btn-primary" @click="load">重新加载</button>
      </StateNote>
      <div v-else-if="!skus" class="wait" role="status"><span class="visually-hidden">正在加载商品</span><i v-for="n in 3" :key="n" /></div>
      <p v-else-if="!rows.length" class="muted">{{ skus.length ? '所有商品都已经用着这个活动。' : '还没有商品，先去“商品”页新增一件。' }}</p>
      <template v-else>
        <button v-if="idle.length > 1" type="button" class="all" :aria-pressed="allIdle" :disabled="busy" @click="toggleIdle">{{ allIdle ? '不选这' : '全选还不能拼团的' }} {{ idle.length }} 件</button>
        <p v-if="idle.length > 1 && bulk.held" class="held">另有 {{ bulk.held }} 件价格看着不对，没算在内，核对后再自己勾。</p>
        <ul>
          <li v-for="r in rows" :key="r.sku.goods_id">
            <label class="pick">
              <input v-model="picked" type="checkbox" :value="r.sku.goods_id" :disabled="busy" />
              <GoodsThumb :id="r.sku.goods_id" />
              <span class="what">
                <b>{{ r.sku.goods_name }}</b>
                <small :class="{ warn: !r.from }">{{ r.state }}</small>
                <small v-if="r.doubt" class="warn">{{ r.doubt }}</small>
                <small v-else-if="!cheaper(r)" class="warn">拼团价不比原价便宜</small>
              </span>
              <span class="cost num"><s v-if="cheaper(r)">{{ fmtMoney(r.sku.original_price) }}</s><b :class="{ flat: !cheaper(r) }">{{ r.price === null ? '—' : fmtMoney(r.price) }}</b></span>
            </label>
          </li>
        </ul>
        <!-- 商品多时也看得见：贴在按钮上方，不跟着列表滑走 -->
        <div v-if="moving.length || doubtful.length" class="moving" role="status">
          <p v-if="doubtful.length"><b>勾上的有 {{ doubtful.length }} 件价格看着不对</b>，最低 {{ fmtMoney(Math.min(...doubtful.map((r) => r.price ?? 0))) }}，核对后再绑。</p>
          <p v-if="moving.length">有 {{ moving.length }} 件从别的活动换过来：拼团价会变，没凑齐的团不再进新人，到期退款。</p>
        </div>
      </template>
      <p v-if="error" class="error-line" role="alert">{{ error }}</p>
    </form>
    <template #actions="{ close: leave }">
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="leave">{{ skus && !rows.length ? '关闭' : fresh ? '以后再选' : '取消' }}</button>
      <button v-if="rows.length" type="submit" form="bind-form" class="btn btn-primary" :disabled="busy || !picked.length" :aria-busy="busy">{{ busy ? '正在保存' : picked.length ? `绑上 ${picked.length} 件` : '绑上商品' }}</button>
    </template>
  </AdminModal>
</template>

<style scoped>
.lead {
  margin: 0 0 12px;
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

li + li {
  border-top: 1px solid var(--line);
}

.pick {
  display: grid;
  grid-template-columns: 22px auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 8px 0;
  cursor: pointer;
}

.pick input {
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--violet);
  /* 用键盘走到这一件时，不藏在贴底的提醒后面 */
  scroll-margin-bottom: 150px;
}

.what,
.cost {
  display: grid;
  gap: 2px;
}

.what b {
  font-size: 0.9375rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.what small {
  color: var(--graphite);
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
}

.what .warn {
  color: var(--warn);
  font-weight: 700;
}

.cost {
  justify-items: end;
}

.cost s {
  color: var(--graphite);
  font-size: 0.8125rem;
}

.cost b {
  color: var(--violet);
}

.cost b.flat {
  color: var(--ink);
}

.all {
  min-height: 44px;
  margin-bottom: 4px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  background: var(--violet-mist);
  color: var(--violet);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.held {
  margin: 4px 0 8px;
  color: var(--graphite);
  font-size: 0.8125rem;
}

.moving {
  position: sticky;
  bottom: calc(var(--foot, 0px) + 8px);
  box-shadow: 0 6px 18px rgba(5, 7, 28, 0.14);
  margin: 12px 0 0;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--warn-bg);
  color: var(--warn);
  font-size: 0.875rem;
}

.moving p {
  margin: 0;
}
.moving p + p {
  margin-top: 4px;
}
@media (max-height: 500px) {
  .moving {
    padding-block: 6px;
    font-size: 0.8125rem;
  }
}

.error-line {
  margin-top: 12px;
}

.wait i {
  display: block;
  height: 48px;
  margin: 8px 0;
  border-radius: 8px;
  background: var(--plinth);
}
/* 字号调得很大：价格放到名字下面，不把名字挤成一竖条 */
@media (max-width: 17.4em) {
  .pick {
    grid-template-columns: 22px auto minmax(0, 1fr);
    align-items: start;
  }
  .cost {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    grid-column: 3;
    gap: 0 8px;
  }
}
</style>
