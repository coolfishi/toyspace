<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { AdminError, api } from '@/api'
import Loading from '@/components/Loading.vue'
import StateNote from '@/components/StateNote.vue'
import AdminModal from '@/components/AdminModal.vue'
import { useLoader } from '@/loader'
import { toast } from '@/toast'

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
const pending = ref<{ item: Item; value: string } | null>(null)

const dirty = (item: Item) => drafts.value[item.key] !== (item.value ?? '')

/** 换上新读到的值；还没保存的输入留着 */
function take(list: Item[]) {
  const kept = items.value.filter(dirty).map((i) => [i.key, drafts.value[i.key]])
  items.value = list
  drafts.value = { ...Object.fromEntries(list.map((i) => [i.key, i.value ?? ''])), ...Object.fromEntries(kept) }
}

const { loading, error, load } = useLoader(
  () => api<Item[]>('/dcc'),
  (list) => {
    if (!saving.value) take(list)
  },
)

let timer = 0
/** 保存后在后台核对一次；读不到就保持刚保存的样子，不把整页换成错误提示 */
function recheck() {
  clearTimeout(timer)
  timer = window.setTimeout(async () => {
    try {
      const list = await api<Item[]>('/dcc')
      if (!saving.value) take(list)
    } catch {
      /* 下次进入页面会重新读 */
    }
  }, 600)
}
onBeforeUnmount(() => clearTimeout(timer))

/** 正在影响用户的设置，写在那一行里，也汇总到最上面 */
function impact(item: Item) {
  if (item.key === 'downgradeSwitch' && item.value === item.on) return '所有用户都不能参与拼团'
  if (item.key === 'cutRange' && item.value && Number(item.value) < 100) return Number(item.value) <= 0 ? '所有用户都不能参与拼团' : `只有 ${item.value}% 的用户能参与拼团`
  if (item.key === 'rateLimiterSwitch' && item.value === item.off) return '拼团查询没有限速'
  return ''
}
const impacts = computed(() => items.value.filter(impact))

/** 弹窗的标题和按钮直接写会发生什么 */
const ask = computed(() => {
  const p = pending.value
  if (!p) return { title: '', action: '' }
  if (p.item.key === 'downgradeSwitch') return { title: '开启降级？', action: '开启降级' }
  if (p.item.key === 'cutRange') return { title: `切量比例改为 ${p.value}%？`, action: `改为 ${p.value}%` }
  return { title: '关闭限流？', action: '关闭限流' }
})

/** 降级开启、切量调低这类会直接影响用户的改动，先确认 */
function request(item: Item, value: string) {
  failed.value = ''
  const risky = (item.key === 'downgradeSwitch' && value === item.on) || (item.key === 'cutRange' && Number(value) < 100) || (item.key === 'rateLimiterSwitch' && value === item.off)
  if (risky) pending.value = { item, value }
  else apply(item, value)
}

async function apply(item: Item, value: string) {
  saving.value = item.key
  failed.value = ''
  try {
    await api(`/dcc/${item.key}`, { method: 'PUT', body: { value } })
    toast(`${item.label}已更新，立即生效`)
    pending.value = null
    // 配置通过消息下发，先显示新值，稍等再核对
    item.value = value
    drafts.value[item.key] = value
    recheck()
  } catch (e) {
    const why = e instanceof Error ? e.message : '更新失败'
    // 弹窗开着就写在弹窗里，离按钮近，可以直接重试
    const unsure = e instanceof AdminError && e.unsure
    if (pending.value) failed.value = unsure ? why : `没有改成：${why}`
    else toast(unsure ? `${item.label}：${why}` : `${item.label}没有改成：${why}`, 'error')
  } finally {
    saving.value = null
  }
}

/** 加减一格；没设置过的从 0 起 */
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

onMounted(load)
</script>

<template>
  <p class="muted intro">改动通过拼团服务的动态配置中心下发，所有实例立即生效，不需要重启。</p>
  <Loading v-if="loading && !items.length" kind="settings" :rows="4" />
  <StateNote v-else-if="error" kind="error" title="没有加载出来" :detail="error">
    <button type="button" class="btn btn-primary" @click="load">重新加载</button>
  </StateNote>
  <template v-else>
  <p class="now" :class="{ alert: impacts.length }" role="status">
    <template v-if="impacts.length"><b>拼团受影响</b><span v-for="i in impacts" :key="i.key">{{ i.label }}：{{ impact(i) }}</span></template>
    <template v-else><b>拼团正常开放</b><span>所有用户都能参与，限流已开启</span></template>
  </p>
  <ul class="list">
    <li v-for="item in items" :key="item.key" :class="{ hot: impact(item) }">
      <div class="text">
        <p class="name">{{ item.label }} <code>{{ item.key }}</code></p>
        <p class="muted">{{ item.hint }}</p>
      </div>
      <div class="control" :class="{ wide: item.kind !== 'switch' }" :aria-busy="saving === item.key">
        <template v-if="item.kind === 'switch'">
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="item.value === item.on"
            :aria-label="item.label"
            :disabled="saving === item.key"
            @click="request(item, item.value === item.on ? item.off! : item.on!)"
          >
            <span class="knob" />
          </button>
          <span class="state">{{ saving === item.key ? '保存中' : item.value === item.on ? '开启' : '关闭' }}</span>
        </template>
        <form v-else class="inline" :class="{ ranged: item.kind === 'range' }" @submit.prevent="request(item, drafts[item.key])">
          <template v-if="item.kind === 'range'">
            <button type="button" class="nudge" aria-label="减 1%" :disabled="Number(drafts[item.key] || 0) <= 0" @click="nudge(item, -1)">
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
            <button type="button" class="nudge" aria-label="加 1%" :disabled="Number(drafts[item.key] || 0) >= 100" @click="nudge(item, 1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M12 6v12" /></svg>
            </button>
            <output class="percent num">{{ drafts[item.key] === '' ? '未设置' : `${drafts[item.key]}%` }}</output>
          </template>
          <input v-else v-model="drafts[item.key]" class="input" type="text" :aria-label="item.label" />
          <div v-if="item.kind === 'range'" class="presets" role="group" aria-label="常用比例">
            <button v-for="n in ['0', '10', '50', '100']" :key="n" type="button" :aria-pressed="drafts[item.key] === n" @click="drafts[item.key] = n">{{ n }}%</button>
          </div>
          <button type="submit" class="btn btn-secondary" :disabled="saving === item.key || !dirty(item)">{{ saving === item.key ? '保存中' : '保存' }}</button>
          <p v-if="dirty(item) && saving !== item.key" class="unsaved">
            还没保存，现在是 {{ item.value ? `${item.value}${item.kind === 'range' ? '%' : ''}` : '空' }}
            <button type="button" class="btn btn-link" @click="drafts[item.key] = item.value ?? ''">还原</button>
          </p>
        </form>
      </div>
    </li>
  </ul>
  </template>

  <AdminModal :open="!!pending" :title="ask.title" :busy="!!saving" @close="pending = null">
    <p v-if="pending?.item.key === 'downgradeSwitch'">开启降级后，所有用户都无法查看拼团价和参与拼团，直到手动关闭。</p>
    <p v-else-if="pending?.item.key === 'cutRange'">切量比例现在是 {{ pending?.item.value || '未设置' }}{{ pending?.item.value ? '%' : '' }}。改为 {{ pending?.value }}% 后，{{ Number(pending?.value) <= 0 ? '所有用户都无法参与拼团' : '其余用户将无法参与拼团' }}。</p>
    <p v-else>关闭限流后，拼团查询接口不再按用户限速。</p>
    <p v-if="failed" class="error-line failed" role="alert">{{ failed }}</p>
    <template #actions>
      <button type="button" class="btn btn-secondary" :disabled="!!saving" @click="pending = null">取消</button>
      <button type="button" class="btn btn-danger" :disabled="!!saving" @click="pending && apply(pending.item, pending.value)">{{ saving ? '保存中' : ask.action }}</button>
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
.failed {
  margin-top: 12px;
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
.nudge:disabled {
  opacity: 0.4;
  cursor: default;
}
.presets {
  display: flex;
  grid-column: 1 / 4;
  gap: 6px;
}
.presets button {
  position: relative;
  min-width: 48px;
  height: 30px;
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
.unsaved {
  grid-column: 1 / -1;
  color: var(--warn);
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
}
.inline .btn-secondary {
  min-width: 68px;
}
.slider {
  width: 200px;
  height: 32px;
  margin: 0;
  touch-action: pan-y;
  appearance: none;
  background: linear-gradient(90deg, var(--violet) var(--at), var(--plinth) var(--at)) center / 100% 6px no-repeat;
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
  box-shadow: 0 0 0 4px var(--sticker);
}
.slider:focus-visible::-moz-range-thumb {
  box-shadow: 0 0 0 4px var(--sticker);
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
  background: var(--violet);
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
  font-size: 0.8125rem;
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
    flex: 1;
    min-width: 0;
    height: 44px;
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
