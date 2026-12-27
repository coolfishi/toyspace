<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '@/services'
import { mechanismOf, stages, type Stage } from './mechanisms'
import { clearTrace, entries, setXray, xrayEnabled, type TraceEntry } from './trace'

const isDemo = api.mode === 'demo'
const expanded = ref(new Set<number>())
// 手机上默认收起成侧边小标签，展开后是底部抽屉，避免一打开就挡住页面
const minimized = ref(typeof window !== 'undefined' && window.matchMedia?.('(max-width: 68.6875em)').matches === true)

// 自己点“透视”打开的，手机上也直接展开：看得到六步流程和接下来做什么。刷新、从链接进来的仍然收着
watch(xrayEnabled, (on) => {
  if (on) minimized.value = false
})

// 新出现的关键步骤自动展开，让操作和后端链路一一对上
watch(
  () => entries[0]?.id,
  (id) => {
    const e = entries[0]
    if (id === undefined || !e || e.repeat) return
    const stage = mechanismOf(e.endpoint)?.stage
    // 交易步骤（锁单、支付、结算……）出现时展开它；价格查询只在没有展开项时展开，避免下单后的刷新把锁单链路挤下去
    if (stage && (stage !== 'trial' || expanded.value.size === 0)) expanded.value = new Set([id])
  },
)

function toggle(id: number) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}

const reached = computed(() => {
  const set = new Set<Stage>()
  for (const e of entries) {
    const stage = mechanismOf(e.endpoint)?.stage
    if (stage && e.status !== 'error') set.add(stage)
  }
  return set
})

// 当前步骤看最近一次交易动作；下单后页面刷新价格属于查询，不让流程条倒退回“试算”
const current = computed<Stage | undefined>(() => {
  let sawTrial = false
  for (const e of entries) {
    const stage = mechanismOf(e.endpoint)?.stage
    if (stage === 'trial') sawTrial = true
    else if (stage && e.status !== 'error') return stage
  }
  return sawTrial ? 'trial' : undefined
})

const sourceLabel: Record<TraceEntry['source'], string> = { live: '真实请求', demo: '本地模拟', server: '服务端事件' }

function titleOf(e: TraceEntry) {
  return mechanismOf(e.endpoint)?.title ?? e.endpoint
}

function json(v: unknown) {
  try {
    return JSON.stringify(v, null, 2)
  } catch {
    return String(v)
  }
}

function time(ms: number) {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// 桌面宽屏时给页面右侧让出面板宽度，不遮挡内容
watch(
  () => xrayEnabled.value && !minimized.value,
  (open) => document.documentElement.classList.toggle('xray-open', open),
  { immediate: true },
)

// 手机抽屉按内容伸缩，把实际高度告诉页面，底部购买栏跟着停在抽屉上沿
const panel = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const root = document.documentElement

/** 手机竖屏抽屉有两档：半屏能边看边操作，拉高后专心读步骤。横屏和电脑是侧栏，没有这两档 */
const tall = ref(false)
const dragH = ref<number | null>(null)
const isSheet = () => window.matchMedia('(max-width: 68.6875em) and (min-height: 501px), (max-width: 35em)').matches
const halfHeight = () => Math.min(window.innerHeight * 0.58, 520)
const tallHeight = () => window.innerHeight - 72
let grab: { y: number; h: number; trail: { y: number; at: number }[] } | null = null

function onGrab(e: PointerEvent) {
  if (e.button !== 0 || !panel.value || !isSheet() || (e.target as HTMLElement).closest('button')) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  grab = { y: e.clientY, h: panel.value.offsetHeight, trail: [{ y: e.clientY, at: e.timeStamp }] }
}
function onPull(e: PointerEvent) {
  if (!grab) return
  grab.trail.push({ y: e.clientY, at: e.timeStamp })
  const h = grab.h + grab.y - e.clientY
  dragH.value = Math.max(64, Math.min(tallHeight(), h))
}
function onDrop(e: PointerEvent) {
  if (!grab) return
  const from = grab.trail.find((t) => e.timeStamp - t.at <= 100)
  const speed = from ? (e.clientY - from.y) / Math.max(16, e.timeStamp - from.at) : 0
  const h = dragH.value ?? grab.h
  const moved = h - grab.h
  grab = null
  dragH.value = null
  if (e.type !== 'pointerup' || Math.abs(moved) < 8) return
  const flick = Math.abs(speed) > 0.4 && Math.abs(moved) > 24
  if (!flick && Math.abs(moved) < 60) return
  // 往上到拉高；往下退一档，从拉高一口气拖到底就直接收起
  if (moved > 0) tall.value = true
  else if (tall.value && h > halfHeight() * 0.65) tall.value = false
  else minimized.value = true
}

const eye = ref<HTMLElement | null>(null)
const foldBtn = ref<HTMLElement | null>(null)
/** 收起、展开互换的两个按钮：点完一个就没了，焦点接到另一个上 */
async function fold(off: boolean) {
  minimized.value = off
  await nextTick()
  ;(off ? eye : foldBtn).value?.focus({ preventScroll: true })
}

/** “清空”和关闭也是点完就没了：留在面板里，或回到顶栏的“透视” */
async function clear() {
  clearTrace()
  await nextTick()
  foldBtn.value?.focus({ preventScroll: true })
}
async function quit() {
  setXray(false)
  await nextTick()
  document.querySelector<HTMLElement>('.xray-toggle')?.focus({ preventScroll: true })
}

/** 手机横屏时面板压着右半边页面，底下的按钮点不到：点了页面就收起来，那一下照常生效 */
const coversPage = () => window.matchMedia('(min-width: 35.0625em) and (max-width: 68.6875em) and (max-height: 500px)').matches
function onPageClick(e: MouseEvent) {
  const on = e.target as Element
  if (coversPage() && !panel.value?.contains(on) && !on.closest('.xray-toggle')) minimized.value = true
}
watch(
  () => xrayEnabled.value && !minimized.value,
  (open) => (open ? document.addEventListener('click', onPageClick) : document.removeEventListener('click', onPageClick)),
  { immediate: true, flush: 'post' },
)

// 打开时翻到刚做的那一步，它后面可能又跟了几条价格查询
watch(minimized, async (off) => {
  if (off) {
    tall.value = false
    return
  }
  await nextTick()
  const open = list.value?.querySelector<HTMLElement>('.row[aria-expanded="true"]')?.parentElement
  if (open && list.value) list.value.scrollTop = open.offsetTop - list.value.offsetTop - 8
})
const observer =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(() => {
        if (panel.value) root.style.setProperty('--xray-h', isSheet() ? `${Math.min(panel.value.offsetHeight, halfHeight())}px` : '0px')
      })
watch(
  panel,
  (el) => {
    observer?.disconnect()
    if (el) observer?.observe(el)
    else root.style.removeProperty('--xray-h')
  },
  { flush: 'post' },
)
onBeforeUnmount(() => {
  document.removeEventListener('click', onPageClick)
  observer?.disconnect()
  root.style.removeProperty('--xray-h')
  root.classList.remove('xray-open')
})
</script>

<template>
  <!-- 收起时只留右侧一个小标签，尽量不挡页面 -->
  <button
    v-if="xrayEnabled && minimized"
    ref="eye"
    type="button"
    class="tab"
    :aria-label="entries.length ? `展开透视面板，${entries.length} 条记录` : '展开透视面板'"
    title="展开透视面板"
    @click="fold(false)"
  >
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" fill="currentColor" />
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2" />
    </svg>
    <span v-if="entries.length" class="count num">{{ entries.length }}</span>
  </button>
  <aside
    v-if="xrayEnabled && !minimized"
    ref="panel"
    class="xray"
    :class="{ tall, pulling: dragH !== null }"
    :style="dragH !== null ? { height: `${dragH}px`, maxHeight: 'none' } : undefined"
    aria-labelledby="xray-title"
  >
    <header class="head" @pointerdown="onGrab" @pointermove="onPull" @pointerup="onDrop" @pointercancel="onDrop">
      <div>
        <h2 id="xray-title">透视</h2>
        <p class="sub">{{ isDemo ? '演示站：请求在本地模拟，链路按真实后端说明' : '真实站：下面是浏览器发出的真实请求' }}</p>
      </div>
      <div class="tools">
        <button v-if="entries.length" type="button" class="tool" @click="clear">清空</button>
        <button type="button" class="tool size" :aria-pressed="tall" @click="tall = !tall">{{ tall ? '半屏' : '拉高' }}</button>
        <button ref="foldBtn" type="button" class="tool" @click="fold(true)">收起</button>
        <button type="button" class="tool close" aria-label="关闭透视模式" @click="quit">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </header>

      <!-- 拼团交易的真实先后顺序，所以用编号 -->
      <ol class="flow" aria-label="交易流程">
        <li
          v-for="(s, i) in stages"
          :key="s.id"
          :class="{ reached: reached.has(s.id), current: current === s.id }"
          :aria-current="current === s.id ? 'step' : undefined"
        >
          <span class="num">{{ i + 1 }}</span>{{ s.label }}
        </li>
      </ol>

      <p v-if="!entries.length" class="empty">
        在页面上操作试试：打开一件商品看拼团价，发起拼团，再付款。每一步背后的处理链会出现在这里。
        <span class="tip">挡住了就点“收起”，再点屏幕右边的眼睛打开。</span>
      </p>

      <ul v-else ref="list" class="list" aria-live="polite">
        <li v-for="e in entries" :key="e.id" class="entry" :class="[e.source, e.status]">
          <button type="button" class="row" :aria-expanded="expanded.has(e.id)" @click="toggle(e.id)">
            <span class="badge">{{ sourceLabel[e.source] }}</span>
            <span class="title">
              {{ titleOf(e) }}
              <small>{{ e.method === 'EVENT' ? e.detail : e.endpoint }}</small>
            </span>
            <span class="meta">
              <span v-if="e.repeat" class="repeat">×{{ e.repeat }}</span>
              <span v-if="e.status === 'pending'" class="spinner" aria-label="处理中" />
              <span v-else-if="e.method !== 'EVENT'" class="num ms">{{ e.durationMs }}ms</span>
              <span v-if="e.status === 'error'" class="err">{{ e.code }}</span>
            </span>
          </button>

          <div v-if="expanded.has(e.id)" class="body">
            <template v-if="mechanismOf(e.endpoint)">
              <p class="svc">{{ mechanismOf(e.endpoint)!.service }}，{{ time(e.at) }}</p>
              <p class="summary">{{ mechanismOf(e.endpoint)!.summary }}</p>
              <ol class="steps">
                <li v-for="st in mechanismOf(e.endpoint)!.steps" :key="st.name">
                  <b>{{ st.name }}</b>
                  <span>{{ st.what }}</span>
                  <code v-if="st.where">{{ st.where }}</code>
                </li>
              </ol>
            </template>
            <details v-if="e.request !== undefined && json(e.request) !== '{}' && json(e.request) !== '[]'">
              <summary>请求参数（已脱敏）</summary>
              <pre>{{ json(e.request) }}</pre>
            </details>
            <details v-if="e.response !== undefined">
              <summary>{{ e.status === 'error' ? '错误信息' : '返回数据（已脱敏）' }}</summary>
              <pre>{{ json(e.response) }}</pre>
            </details>
          </div>
        </li>
      </ul>
  </aside>
</template>

<style scoped>
.xray {
  position: fixed;
  /* 高于弹窗遮罩（100），下单弹窗打开时也能看着链路一步步出现；低于提示（200） */
  z-index: 150;
  top: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  width: var(--xray-w);
  background: var(--bar);
  color: #fff;
  box-shadow: -12px 0 30px -18px rgba(0, 0, 0, 0.6);
  animation: panel-in 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
}

@keyframes panel-in {
  from {
    transform: var(--from, translateX(100%));
  }
}

/* 收起后的小标签 */
.tab {
  position: fixed;
  z-index: 150;
  top: 38%;
  right: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 48px;
  border: 0;
  border-radius: 12px 0 0 12px;
  background: var(--sticker);
  color: var(--on-sticker);
  /* 深色描边：首页的黄底上也看得出是个按钮 */
  box-shadow: 0 0 0 2px var(--bar), 0 8px 18px -8px rgba(22, 26, 58, 0.6);
  cursor: pointer;
}

.tab .count {
  position: absolute;
  top: -6px;
  left: -6px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--bar);
  color: #fff;
  font-size: 0.75rem;
  line-height: 20px;
}

.tab:focus-visible {
  outline: 3px solid var(--ink);
  outline-offset: 2px;
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}

.head h2 {
  font-size: 1.5rem;
  line-height: 1.1;
  color: var(--sticker);
}

.sub {
  margin-top: 6px;
  font-size: var(--t-xs);
  color: rgba(255, 255, 255, 0.7);
}

.tools {
  display: flex;
  gap: 4px;
  flex: none;
}

.tool {
  display: grid;
  place-items: center;
  min-width: 32px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: var(--t-xs);
  font-weight: 700;
  cursor: pointer;
}

@media (hover: hover) {
  .tool:hover {
    background: rgba(255, 255, 255, 0.2);
  }
}

.tool.close {
  padding: 0;
}

/* 只有手机竖屏的抽屉能拉高 */
.tool.size {
  display: none;
}

/* 六步排成一行，连线把先后顺序串起来 */
.flow {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  margin: 0;
  padding: 14px 8px 12px;
  list-style: none;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}

.flow li {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 5px;
  color: rgba(255, 255, 255, 0.62);
  font-size: 0.75rem;
  line-height: 1.3;
  white-space: nowrap;
}

.flow li:not(:first-child)::before {
  content: '';
  position: absolute;
  top: 12px;
  right: calc(50% + 16px);
  width: calc(100% - 32px);
  height: 2px;
  background: rgba(255, 255, 255, 0.2);
}

.flow .num {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 0.875rem;
  transition: background-color 0.25s, color 0.25s;
}

.flow li.reached {
  color: #fff;
}

.flow li.reached .num {
  background: rgba(255, 217, 46, 0.28);
  color: var(--sticker);
}

.flow li.current {
  color: var(--sticker);
  font-weight: 900;
}

.flow li.current .num {
  background: var(--sticker);
  color: var(--on-sticker);
}

.empty {
  padding: 20px 16px;
  font-size: var(--t-sm);
  color: rgba(255, 255, 255, 0.75);
}

.tip {
  display: none;
}

.list {
  flex: 1;
  overflow-y: auto;
  margin: 0;
  padding: 8px 10px 16px;
  list-style: none;
  overscroll-behavior: contain;
}

.entry {
  margin-bottom: 8px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.07);
  animation: arrive 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
}

/* 新请求从上方落进列表 */
@keyframes arrive {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
}

.entry.error {
  background: rgba(255, 122, 102, 0.16);
}

.row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 10px;
  border: 0;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.badge {
  padding: 1px 6px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 0.6875rem;
  white-space: nowrap;
}

.live .badge {
  background: #7d80e6;
  color: var(--on-sticker);
  font-weight: 900;
}

.server .badge {
  background: var(--sticker);
  color: var(--on-sticker);
  font-weight: 900;
}

.title {
  display: grid;
  min-width: 0;
  font-size: var(--t-sm);
  font-weight: 700;
  line-height: 1.35;
}

.title small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 400;
  font-size: 0.6875rem;
  color: rgba(255, 255, 255, 0.6);
}

.meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--t-xs);
  color: rgba(255, 255, 255, 0.7);
}

.meta .spinner {
  width: 14px;
  height: 14px;
}

.repeat {
  padding: 0 5px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.12);
}

.err {
  color: #ffb3a6;
  font-weight: 700;
}

.body {
  padding: 0 12px 12px;
  font-size: var(--t-xs);
}

.svc {
  color: rgba(255, 255, 255, 0.6);
}

.summary {
  margin-top: 4px;
  font-size: var(--t-sm);
  color: #fff;
}

.steps {
  display: grid;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
}

.steps li {
  position: relative;
  display: grid;
  gap: 1px;
  padding-left: 26px;
  counter-increment: step;
}

/* 竖线把步骤串起来，编号表示真实执行顺序 */
.steps li::before {
  content: counter(step);
  position: absolute;
  left: 0;
  top: 1px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--sticker);
  color: var(--on-sticker);
  font-weight: 900;
  font-size: 0.6875rem;
}

.steps li:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 8.5px;
  top: 21px;
  bottom: -9px;
  width: 1px;
  background: rgba(255, 217, 46, 0.4);
}

.steps b {
  color: #fff;
}

.steps span {
  color: rgba(255, 255, 255, 0.78);
}

.steps code {
  width: fit-content;
  max-width: 100%;
  padding: 0 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.1);
  color: #c7c9ff;
  font-size: 0.6875rem;
  overflow-wrap: anywhere;
}

details {
  margin-top: 10px;
}

summary {
  cursor: pointer;
  color: rgba(255, 255, 255, 0.75);
}

pre {
  max-height: 220px;
  overflow: auto;
  margin: 6px 0 0;
  padding: 8px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.3);
  color: #e6e7ff;
  font-size: 0.6875rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.row:focus-visible,
.tool:focus-visible {
  outline: 2px solid var(--sticker);
  outline-offset: -2px;
}

/* 手机：底部抽屉，占下半屏 */
@media (max-width: 68.6875em) {
  .xray {
    /* 手机上弹窗也是底部抽屉，面板要让在弹窗下面，不能挡住付款按钮 */
    z-index: 90;
    top: auto;
    left: 0;
    width: auto;
    max-height: var(--xray-max);
    padding: 0 var(--edge) env(safe-area-inset-bottom);
    --from: translateY(100%);
    border-radius: 16px 16px 0 0;
    box-shadow: 0 -12px 30px -12px rgba(0, 0, 0, 0.5);
  }
  /* 窄到只占页面边距和卡片内边距，不压住文字；步骤数放在图标下面 */
  .tab {
    z-index: 90;
    align-content: center;
    gap: 3px;
    width: 28px;
    height: 64px;
    border-radius: 10px 0 0 10px;
  }
  .tab::before {
    content: '';
    position: absolute;
    inset: -6px 0 -6px -3px;
  }
  .tab .count {
    position: static;
    min-width: 20px;
    height: 18px;
    padding: 0 3px;
    line-height: 18px;
  }
  .empty {
    padding-block: 14px 18px;
  }
  .tip {
    display: block;
    margin-top: 6px;
  }
  .list {
    flex: 0 1 auto;
    min-height: 0;
  }
  /* 说明单独占一行，不和按钮挤 */
  .head {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .head > div:first-child {
    display: contents;
  }
  .sub {
    order: 1;
    flex: 1 0 100%;
  }
}

@media (max-width: 68.6875em) {
  .tool {
    min-width: 44px;
    height: 44px;
  }
}

/* 手机竖屏抽屉：顶部有提手，按住头部上拉变高、下拉收起 */
@media (max-width: 68.6875em) and (min-height: 501px), (max-width: 35em) {
  .tool.size {
    display: grid;
  }
  .xray.tall {
    height: calc(100vh - 72px);
    height: calc(100dvh - 72px);
    max-height: none;
    /* 和同色的顶栏分开 */
    box-shadow: 0 -1px 0 rgba(255, 255, 255, 0.28), 0 -14px 30px -6px rgba(0, 0, 0, 0.6);
  }
  .head {
    position: relative;
    align-items: center;
    padding-top: 18px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .head::before {
    content: '';
    position: absolute;
    top: 7px;
    left: 50%;
    width: 40px;
    height: 4px;
    margin-left: -20px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.35);
  }
}

/* 矮屏：每条记录上已经标了“本地模拟”或“真实请求”，这句说明让给步骤 */
@media (max-width: 68.6875em) and (max-height: 700px) {
  .sub {
    display: none;
  }
  .head {
    padding-bottom: 6px;
  }
  .flow {
    padding-block: 8px;
  }
}

/* 最窄的手机：相邻两步的字会贴在一起 */
@media (max-width: 22em) {
  .flow {
    padding-inline: 4px;
  }
  .flow li {
    font-size: 0.6875rem;
  }
}

/* 手机横屏：放右侧，左边还能看着页面 */
@media (min-width: 35.0625em) and (max-width: 68.6875em) and (max-height: 500px) {
  .xray {
    top: 0;
    left: auto;
    width: var(--xray-side);
    max-height: none;
    padding: 0 env(safe-area-inset-right, 0px) 0 0;
    border-radius: 0;
    box-shadow: -12px 0 30px -18px rgba(0, 0, 0, 0.6);
    --from: translateX(100%);
  }
  .head {
    align-items: center;
    padding: 6px 12px;
  }
  .list {
    flex: 1;
  }
}
</style>
