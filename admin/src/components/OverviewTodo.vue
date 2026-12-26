<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { fmtCount } from '@/api'

export interface Todo {
  key: string
  label: string
  /** 补一句情况，写在下面一行 */
  note?: string
  count: number
  /** 提个醒，不算急事 */
  soon?: boolean
  to: RouteLocationRaw
}
/** 概览的“需要处理”。手机上（brief）只列真有的；一件都没有时缩成一行 */
const props = defineProps<{ items: Todo[]; brief?: boolean }>()
const shown = computed(() => (props.brief ? props.items.filter((x) => x.count) : props.items))
</script>

<template>
  <p v-if="brief && !shown.length" class="clear">
    <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="M5.5 10.5l3 3 6-6.5" /></svg>
    没有要处理的事
  </p>
  <section v-else class="todo" :class="{ brief }" aria-labelledby="att-title">
    <h2 id="att-title">需要处理</h2>
    <ul :style="{ '--rows': shown.length }">
      <li v-for="x in shown" :key="x.key">
        <RouterLink :to="x.to" class="row">
          <span>{{ x.label }}<span v-if="x.note" class="visually-hidden">，</span><small v-if="x.note">{{ x.note }}</small></span>
          <span class="num count" :class="{ zero: !x.count, soon: x.soon }">{{ fmtCount(x.count) }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.clear {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 0 16px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
  font-weight: 700;
}
.clear svg {
  flex: none;
  width: 20px;
  height: 20px;
  fill: var(--ok);
}
.clear path {
  fill: none;
  stroke: #fff;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.todo {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 20px 20px 8px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
/* 旁边的卡片更高时把行距放宽，不在底下空一块；每行最多 80px，自己不把整排撑高。
   各行按自己的内容高：有一条说明折行时，别的行不跟着变高 */
ul {
  flex: 1;
  display: grid;
  grid-auto-rows: auto;
  min-height: min-content;
  max-height: calc(var(--rows) * 80px);
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
}
li + li {
  border-top: 1px solid var(--line);
}
/* 整行都能点，左右撑到卡片边 */
.row {
  display: grid;
  grid-template-columns: 1fr auto 8px;
  gap: 14px;
  align-items: center;
  min-height: 52px;
  margin: 0 -20px;
  padding: 6px 22px 6px 20px;
  color: inherit;
  text-decoration: none;
}
.row::after {
  content: '';
  width: 7px;
  height: 7px;
  border: solid var(--graphite);
  border-width: 2px 2px 0 0;
  transform: rotate(45deg);
}
.row:active {
  background: var(--violet-mist);
}
.row:focus-visible {
  outline-offset: -3px;
}
@media (hover: hover) {
  .row:hover {
    background: var(--row-hover);
  }
}
.row small {
  display: block;
  margin-top: 1px;
  color: var(--graphite);
  font-size: 0.8125rem;
}
.count {
  min-width: 36px;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--danger-bg);
  color: var(--danger);
  font-weight: 700;
  text-align: center;
}
.count.soon {
  background: var(--warn-bg);
  color: var(--warn);
}
.count.zero {
  background: var(--ok-bg);
  color: var(--ok);
}
.brief {
  padding: 14px 16px 4px;
}
.brief ul {
  grid-auto-rows: auto;
  align-content: start;
  margin-top: 2px;
}
.brief .row {
  min-height: 48px;
  margin-inline: -16px;
  padding-inline: 16px 18px;
}
</style>
