<script setup lang="ts">
import { computed } from 'vue'
import { fmtMoney } from '@/api'
import type { PriceRow } from '@/price'

/** 改优惠前列出真正受影响的商品：现在卖多少、存了以后卖多少 */
const props = defineProps<{ rows: PriceRow[] }>()
const SHOW = 6
const changed = computed(() => props.rows.filter((r) => r.now !== null && r.now !== r.was).length)
</script>

<template>
  <div class="impact" aria-live="polite">
    <p class="head">{{ changed ? `存了以后，${changed} 件商品的拼团价会变` : `${rows.length} 件商品正在用` }}</p>
    <ul>
      <li v-for="r in rows.slice(0, SHOW)" :key="r.id">
        <span class="name">{{ r.name }}</span>
        <span class="num cost"><s v-if="r.now !== null && r.was !== null && r.now !== r.was">{{ fmtMoney(r.was) }}</s> <b>{{ fmtMoney(r.now ?? r.was) }}</b></span>
      </li>
    </ul>
    <p v-if="rows.length > SHOW" class="muted">还有 {{ rows.length - SHOW }} 件</p>
  </div>
</template>

<style scoped>
.impact {
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--violet-mist);
  font-size: 0.875rem;
}
.head {
  font-weight: 700;
}
ul {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}
li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
}
.name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cost {
  flex: none;
}
s {
  color: var(--graphite);
}
b {
  color: var(--violet);
}
</style>
