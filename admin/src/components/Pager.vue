<script setup lang="ts">
import { computed, watch } from 'vue'
import { fmtCount } from '@/api'

const props = defineProps<{ page: number; pageSize: number; total: number; busy?: boolean }>()
const emit = defineEmits<{ change: [page: number] }>()
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))

function go(page: number) {
  if (!props.busy) emit('change', page)
}

// 新一页到了就回到顶部，从第一条看起
watch(
  () => props.page,
  () => window.scrollTo({ top: 0 }),
)
</script>

<template>
  <nav v-if="total > 0" class="pager" aria-label="分页">
    <span class="muted">共 <span class="num">{{ fmtCount(total) }}</span> 条</span>
    <button type="button" class="btn btn-secondary" :disabled="page <= 1" @click="go(page - 1)">上一页</button>
    <span class="num at" role="status">{{ busy ? '加载中' : `${page} / ${pages}` }}</span>
    <button type="button" class="btn btn-secondary" :disabled="page >= pages" @click="go(page + 1)">下一页</button>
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
.at {
  min-width: 3.25em;
  white-space: nowrap;
  text-align: center;
}
@media (max-width: 720px) {
  .pager {
    flex-wrap: wrap;
  }
  .pager > .muted {
    white-space: nowrap;
    margin-right: auto;
  }
}
</style>
