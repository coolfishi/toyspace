<script setup lang="ts">
import { computed, ref } from 'vue'
import { fmtMoney } from '@/api'
import { byConcern, type PriceRow } from '@/price'

/** 改优惠前列出真正受影响的商品：现在卖多少、存了以后卖多少 */
const props = defineProps<{ rows: PriceRow[] }>()
const SHOW = 6
const changed = computed(() => props.rows.filter((r) => r.now !== null && r.now !== r.was).length)
const sorted = computed(() => byConcern(props.rows))
const doubtful = computed(() => sorted.value.filter((r) => r.doubt).length)
const all = ref(false)
</script>

<template>
  <div class="impact">
    <p class="head" aria-live="polite">{{ changed ? `存了以后，${changed} 件商品的拼团价会变` : `${rows.length} 件商品正在用` }}<span v-if="doubtful" class="flag">{{ doubtful }} 件看着不对</span></p>
    <ul>
      <li v-for="r in all ? sorted : sorted.slice(0, SHOW)" :key="r.id" :class="{ off: r.doubt }">
        <span class="name">{{ r.name }}</span>
        <span class="num cost"><s v-if="r.now !== null && r.was !== null && r.now !== r.was">{{ fmtMoney(r.was) }}</s> <b>{{ fmtMoney(r.now ?? r.was) }}</b></span>
      </li>
    </ul>
    <button v-if="rows.length > SHOW" type="button" class="more" :aria-expanded="all" @click="all = !all">{{ all ? '收起' : `看全部 ${rows.length} 件` }}</button>
  </div>
</template>

<style scoped>
.impact {
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--violet-mist);
  font-size: 0.875rem;
}
/* 间距放在父级，折到下一行时左边对齐 */
.head {
  display: flex;
  flex-wrap: wrap;
  column-gap: 8px;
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
.flag {
  color: var(--warn);
}
.off .name,
.off b {
  color: var(--warn);
  font-weight: 700;
}
.more {
  min-height: 44px;
  margin: 0 -8px -8px;
  padding: 0 8px;
  border: 0;
  background: none;
  color: var(--violet);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
@media (hover: hover) {
  .more:hover {
    text-decoration: underline;
  }
}
</style>
