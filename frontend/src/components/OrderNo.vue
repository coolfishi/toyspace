<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/invite'

/** 订单号：点一下就复制，找人核对时不用手抄 */
const props = defineProps<{ value: string }>()
const toast = useToastStore()
const done = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  if (!(await copyText(props.value))) return toast.show('没能复制，请手动选中订单号', 'error')
  toast.show('订单号已复制', 'success')
  done.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (done.value = false), 1600)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <span class="order-no">
    订单号 <span class="num">{{ value }}</span>
    <button type="button" class="order-no-copy" :class="{ done }" :aria-label="`复制订单号 ${value}`" title="复制订单号" @click="copy">
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path v-if="done" d="M5 12.5l4.5 4.5L19 7.5" />
        <path v-else d="M9 9h10v11H9zM15 9V4H5v11h4" />
      </svg>
    </button>
  </span>
</template>

<style scoped>
.order-no {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  /* 字号很大、一行放不下时，编号换到下一行 */
  flex-wrap: wrap;
  max-width: 100%;
  white-space: nowrap;
}

/* 核对时才用得到，不和状态、价格抢眼；手机上仍用窄字，和日期放得进一行 */
@media (min-width: 45.0625em) {
  .order-no .num {
    font-family: inherit;
    letter-spacing: 0;
  }
}

.order-no-copy {
  position: relative;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  /* 不撑高所在的行 */
  margin-block: -4px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--violet);
  cursor: pointer;
}

/* 图标小，可点的范围放大 */
.order-no-copy::after {
  content: '';
  position: absolute;
  inset: -11px;
}

.order-no-copy svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.order-no-copy.done {
  color: var(--ok);
}

@media (hover: hover) {
  .order-no-copy:hover {
    background: var(--violet-mist);
  }
}
</style>
