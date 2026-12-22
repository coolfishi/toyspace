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
      <dd v-for="v in r.values" :key="v" class="num">
        <RouterLink v-if="r.order && /^\d{12}$/.test(v)" :to="{ path: '/trace', query: { orderId: v } }">{{ v }}</RouterLink>
        <template v-else>{{ v }}</template>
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
  flex-wrap: wrap;
  gap: 2px 12px;
}
.params dt {
  color: var(--graphite);
}
.params dd {
  margin: 0;
  overflow-wrap: anywhere;
}
pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
  font-size: 0.75rem;
}
</style>
