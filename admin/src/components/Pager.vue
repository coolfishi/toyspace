<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { fmtCount } from '@/api'
import { usePhone } from '@/media'
import { pageChoices, pageSlots } from '@/pageList'

const props = defineProps<{ page: number; pageSize: number; total: number; busy?: boolean }>()
const emit = defineEmits<{ change: [page: number] }>()
const phone = usePhone()
const nav = ref<HTMLElement | null>(null)
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))

function go(page: number) {
  if (!props.busy && page !== props.page) emit('change', page)
}
function pick(e: Event) {
  const select = e.target as HTMLSelectElement
  const to = Number(select.value)
  // 新一页到了再变，没取到就还是原来的页码
  select.value = String(props.page)
  go(to)
}

// 新一页到了就回到顶部，从第一条看起
watch(
  () => props.page,
  () => {
    window.scrollTo({ top: 0 })
    // 翻到头那个按钮就禁用了，焦点接到另一头，不掉回页面开头
    const button = document.activeElement
    if (!nav.value?.contains(button)) return
    requestAnimationFrame(() => {
      const now = document.activeElement
      if (now === document.body || (now === button && button?.matches(':disabled'))) nav.value?.querySelector<HTMLElement>('.btn:not([disabled])')?.focus({ preventScroll: true })
    })
  },
)
</script>

<template>
  <nav v-if="total > 0" ref="nav" class="pager" :class="{ single: pages < 2 }" aria-label="分页">
    <span class="muted total">共 <span class="num">{{ fmtCount(total) }}</span> 条</span>
    <!-- 只有一页时不摆按不了的按钮 -->
    <template v-if="pages > 1 || page > 1">
      <button type="button" class="btn btn-secondary" :disabled="page <= 1" @click="go(page - 1)">上一页</button>
      <!-- 手机：点页码弹出系统选择器，直接跳 -->
      <span v-if="phone && pages > 2" class="jump num" :class="{ busy }">
        <span aria-hidden="true">{{ busy ? '加载中' : `${page} / ${pages}` }}</span>
        <select :value="page" :disabled="busy" aria-label="跳到第几页" @change="pick">
          <option v-for="n in pageChoices(page, pages)" :key="n" :value="n">第 {{ n }} 页</option>
        </select>
      </span>
      <span v-else-if="phone || pages < 2" class="num at">{{ busy ? '加载中' : `${page} / ${pages}` }}</span>
      <ol v-else class="nums num" :class="{ busy }">
        <li v-for="(n, i) in pageSlots(page, pages)" :key="i">
          <span v-if="!n" aria-hidden="true">…</span>
          <button v-else type="button" class="no" :aria-current="n === page ? 'page' : undefined" :aria-label="`第 ${n} 页`" @click="go(n)">{{ n }}</button>
        </li>
      </ol>
      <button type="button" class="btn btn-secondary" :disabled="page >= pages" @click="go(page + 1)">下一页</button>
    </template>
    <span class="visually-hidden" role="status">{{ busy ? '加载中' : `第 ${page} 页，共 ${pages} 页` }}</span>
  </nav>
</template>

<style scoped>
.pager {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}
.total {
  margin-right: auto;
  white-space: nowrap;
}
.at {
  min-width: 3.25em;
  white-space: nowrap;
  text-align: center;
}
.busy {
  opacity: 0.55;
}

.nums {
  display: flex;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.nums li {
  display: grid;
  place-items: center;
  min-width: 36px;
}
.no {
  min-width: 36px;
  height: 36px;
  padding: 0 8px;
  border: 0;
  border-radius: 9px;
  background: none;
  font: inherit;
  cursor: pointer;
}
.no[aria-current] {
  background: var(--solid);
  color: #fff;
  font-weight: 700;
  cursor: default;
}
@media (hover: hover) {
  .no:not([aria-current]):hover {
    background: var(--sticker);
    color: var(--on-sticker);
  }
}
@media (pointer: coarse) {
  .nums li,
  .no {
    min-width: 44px;
  }
  .no,
  .pager .btn {
    height: 44px;
  }
}

/* 选择框透明地盖在页码上，点哪里都能打开 */
.jump {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 5.25em;
  height: 44px;
  white-space: nowrap;
}
.jump::after {
  content: '';
  width: 7px;
  height: 7px;
  margin-top: -4px;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}
.jump select {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  font-size: 1rem;
  cursor: pointer;
}
.jump:focus-within {
  outline: 3px solid var(--violet);
  border-radius: 9px;
}

@media (max-width: 45em) {
  .pager {
    gap: 8px;
  }
}
/* 小手机，或字号调得很大：总数单独一行，按钮分在两边 */
@media (max-width: 374px), (max-width: 17em) {
  .pager {
    flex-wrap: wrap;
    justify-content: space-between;
  }
  .total {
    flex-basis: 100%;
  }
}
</style>
