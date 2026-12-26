<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { runState, type TraceRun } from '@/traceRun'

/** 一批订单一笔笔往下看：返回列表、第几笔、上一笔、下一笔 */
const props = defineProps<{ run: TraceRun; id: string }>()
const router = useRouter()
const at = computed(() => props.run.ids.indexOf(props.id))
const back = ref<HTMLElement | null>(null)
const last = computed(() => at.value === props.run.ids.length - 1)

/** 换掉当前这条浏览记录：看了几笔，按一次返回都是回到列表 */
async function go(step: number) {
  const orderId = props.run.ids[at.value + step]
  if (!orderId) return
  const pressed = document.activeElement
  await router.replace({ query: { orderId }, state: runState(props.run.label, props.run.ids, props.run.from) })
  window.scrollTo({ top: 0 })
  // 看到头那个按钮就禁用了：焦点落到“返回”上，不掉回页面开头
  await nextTick()
  if (pressed instanceof HTMLButtonElement && pressed.disabled) back.value?.focus({ preventScroll: true })
}
</script>

<template>
  <nav class="run" aria-label="这一批订单">
    <button ref="back" type="button" class="btn btn-secondary back" @click="router.back()">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>返回{{ run.from ?? '列表' }}
    </button>
    <p class="where" role="status">
      <span class="label">{{ run.label }}</span> <span class="num"><span class="visually-hidden">第 </span>{{ at + 1 }} / {{ run.ids.length }}</span>
    </p>
    <template v-if="run.ids.length > 1">
      <button type="button" class="btn btn-secondary prev" aria-label="上一笔" title="上一笔" :disabled="at <= 0" @click="go(-1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-7 6 7" /></svg>
      </button>
      <button type="button" class="btn btn-primary next" :disabled="last" @click="go(1)">下一笔</button>
    </template>
  </nav>
</template>

<style scoped>
.run {
  display: flex;
  align-items: center;
  gap: 8px;
}

.where {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: 0 6px;
  margin: 0 6px;
  font-size: 0.875rem;
  color: var(--graphite);
}
.where .num {
  color: var(--ink);
  font-weight: 700;
  white-space: nowrap;
}

svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.back {
  gap: 2px;
  padding-left: 8px;
}
.prev {
  width: 44px;
  padding: 0;
}
.next {
  min-width: 6em;
}

/* 手机：贴在标签栏上面，读完一笔拇指就在“下一笔”上 */
@media (max-width: 45em) {
  .run {
    margin-bottom: 14px;
  }
  .where {
    flex: 1;
    margin: 0;
  }
}
@media (max-width: 45em) and (min-height: 501px) {
  .run {
    position: fixed;
    z-index: 40;
    right: 0;
    bottom: calc(max(58px, 0.975rem + 42px) + env(safe-area-inset-bottom, 0px));
    left: 0;
    margin: 0;
    padding: 8px var(--page-x);
    background: var(--panel);
    box-shadow: 0 -1px 0 var(--line), 0 -10px 24px -16px rgba(22, 26, 58, 0.45);
  }
}
/* 放不下时先去掉是哪一类，再把返回收成一个箭头 */
@media (max-width: 21em) {
  .label {
    display: none;
  }
}
@media (max-width: 17.4em) {
  .back {
    width: 44px;
    padding: 0;
    overflow: hidden;
    font-size: 0;
  }
  .next {
    min-width: 0;
    padding: 0 10px;
    font-size: min(1em, 24px);
  }
  .where {
    font-size: min(0.875rem, 24px);
  }
}
</style>
