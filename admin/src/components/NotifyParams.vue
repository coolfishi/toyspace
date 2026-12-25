<script setup lang="ts">
import { computed } from 'vue'
import { paramRows } from '@/notifyParams'

/** 通知带的参数：认得的写成名称和值，认不得的原样显示 */
const props = defineProps<{ json: string }>()
const rows = computed(() => paramRows(props.json))
</script>

<template>
  <dl v-if="rows" class="params">
    <div v-for="r in rows" :key="r.label">
      <dt>{{ r.label }}</dt>
      <dd class="num">
        <template v-for="v in r.values" :key="v">
          <RouterLink v-if="r.order && /^\d{12}$/.test(v)" :to="{ path: '/trace', query: { orderId: v } }">{{ v }}</RouterLink>
          <span v-else>{{ v }}</span>
        </template>
      </dd>
    </div>
  </dl>
  <pre v-else>{{ json }}</pre>
</template>

<style scoped>
.params {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
  margin: 0;
  white-space: normal;
}
.params > div {
  display: flex;
  gap: 12px;
}
.params dt {
  flex: none;
  color: var(--graphite);
}
.params dd {
  /* 号码多了在自己这一栏里换行，不退回到名称下面 */
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
/* 手机：名称一样宽，几行号码上下对齐 */
@media (max-width: 45em) {
  .params {
    display: grid;
  }
  .params dt {
    min-width: 4em;
  }
}
pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
  font-size: 0.75rem;
}
</style>
