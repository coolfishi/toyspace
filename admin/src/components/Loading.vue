<script setup lang="ts">
import { useSlow } from '@/slow'

/** 首次加载占位，行高和真实内容一样，数据到了不跳：列表、概览、运行开关 */
withDefaults(
  defineProps<{
    kind?: 'list' | 'overview' | 'settings'
    rows?: number
    /** 列表每行带商品图 */
    pic?: boolean
    /** 手机上列表按天分组，上面有一行日期 */
    day?: boolean
    /** 同一页里第二块占位：不重复说“网络有点慢” */
    quiet?: boolean
    /** 上面是标题、每行两行字的小列表 */
    bare?: boolean
    /** 每行多高：手机、电脑；平板每格两行字，都是 65 */
    height?: [phone: number, wide: number]
  }>(),
  { kind: 'list', rows: 6 },
)

const slow = useSlow()
</script>

<template>
  <div class="loading" :class="[kind, { pic, day, bare }]" :style="height && { '--line-s': `${height[0]}px`, '--line-l': `${height[1]}px` }" role="status">
    <span class="visually-hidden">正在加载…</span>
    <p v-if="slow && !quiet" class="slow">网络有点慢，还在加载</p>
    <template v-if="kind === 'overview'">
      <div class="figures" aria-hidden="true">
        <div v-for="i in 3" :key="i" class="panel figure"><i /><i class="big" /><i /></div>
      </div>
      <div class="blocks" aria-hidden="true">
        <div v-for="(n, area) in { today: 5, todo: 3, teams: 3, setup: 6, orders: 5 }" :key="area" class="panel block" :class="area"><i class="title" /><i v-for="j in n" :key="j" /></div>
      </div>
    </template>
    <template v-else>
      <div v-if="kind === 'settings'" class="banner" aria-hidden="true"><i /></div>
      <div v-else class="thead" aria-hidden="true"><i /></div>
      <div class="sheet">
        <div v-for="i in rows" :key="i" class="line" aria-hidden="true"><i v-if="pic" class="shot" /><i /><i /><i /><i /></div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.loading {
  position: relative;
}
/* 浮在占位上面，出现时页面不跳 */
.slow {
  position: absolute;
  z-index: 1;
  top: 56px;
  left: 50%;
  margin: 0;
  padding: 6px 16px;
  border-radius: 999px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-size: 0.875rem;
  font-weight: 700;
  white-space: nowrap;
  transform: translateX(-50%);
}
.list,
.settings .sheet,
.panel {
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.list {
  padding: 0 16px;
}
/* 表头 */
.thead {
  display: flex;
  align-items: center;
  height: 43px;
  border-bottom: 1px solid var(--line);
}
.thead i {
  width: 64px;
  height: 10px;
}
.line {
  display: grid;
  grid-template-columns: 1.4fr 1.6fr 1fr 0.7fr;
  gap: 28px;
  align-items: center;
  min-height: var(--line-l, 65px);
}
.pic .line {
  grid-template-columns: 36px 1.4fr 1.6fr 1fr 0.7fr;
}
.line + .line {
  border-top: 1px solid var(--line);
}
i.shot {
  width: 36px;
  height: 44px;
}
i {
  display: block;
  height: 12px;
  border-radius: 6px;
  background: var(--plinth);
  animation: breathe 1.2s ease-in-out infinite alternate;
}
@keyframes breathe {
  to {
    opacity: 0.45;
  }
}

@media (min-width: 45.0625em) and (max-width: 78.75em) {
  .thead {
    height: 39px;
  }
  .list .line {
    min-height: 65px;
  }
}

/* 运行开关：上面一条总状态；左边名称和说明，右边控件，中间两项控件高 */
.banner {
  height: 46px;
  margin-bottom: 12px;
  padding: 17px 20px;
  border-radius: 12px;
  background: var(--panel);
}
.banner i {
  width: 200px;
}
.settings {
  max-width: 820px;
}
.settings .sheet {
  padding: 0 20px;
}
.settings .line {
  grid-template-columns: minmax(0, 1fr) 88px;
  gap: 12px 24px;
  align-content: center;
  min-height: 82px;
}
.settings .line:nth-child(2),
.settings .line:nth-child(3) {
  min-height: 107px;
}
.settings i:nth-child(1) {
  width: 120px;
}
.settings i:nth-child(2) {
  grid-area: 1 / 2 / 3 / 3;
  align-self: center;
  height: 24px;
  border-radius: 12px;
}
.settings i:nth-child(3) {
  max-width: 260px;
}
.settings i:nth-child(4) {
  display: none;
}

/* 触屏上加减、比例按钮更高，占位跟着高 */
@media (pointer: coarse) {
  .settings .line:nth-child(2) {
    min-height: 129px;
  }
}

/* 概览：三个数字，下面几块明细。分栏和每块的高度跟 OverviewView 一致，数据到了不跳 */
.overview {
  max-width: 1640px;
}
.figures {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr;
  gap: 14px;
}
.figure {
  padding: 24px 20px;
}
.figure:nth-of-type(1) {
  background: var(--bar);
}
.figure:nth-of-type(1) i {
  background: rgba(255, 255, 255, 0.18);
}
.figure i {
  width: 70%;
  max-width: 180px;
}
.figure .big {
  height: 38px;
  margin: 14px 0;
  max-width: 220px;
}
.blocks {
  display: grid;
  grid-template-areas:
    'today todo'
    'teams setup'
    'orders orders';
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 14px;
  margin-top: 14px;
}
.block {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 22px 20px 32px;
}
.block .title {
  width: 110px;
  height: 22px;
}
.today {
  grid-area: today;
  min-height: 242px;
}
.todo {
  grid-area: todo;
  min-height: var(--todo-h-wide, 0);
}
.teams {
  grid-area: teams;
}
.setup {
  grid-area: setup;
  min-height: 372px;
}
.orders {
  grid-area: orders;
  min-height: 428px;
}
@media (min-width: 78.8125em) {
  .blocks {
    grid-template-areas:
      'orders orders todo'
      'orders orders setup'
      'today teams setup';
    grid-template-rows: auto 1fr auto;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
  }
  .teams {
    min-height: 315px;
  }
}
/* 手机：一块一块往下排，待办在最上面，多半只有一行 */
@media (max-width: 45em) {
  .overview,
  .blocks {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin: 0;
  }
  .blocks {
    display: contents;
  }
  .overview .todo {
    order: -1;
    justify-content: center;
    min-height: var(--todo-h, 48px);
    padding-block: 0;
  }
  .todo i:not(.title) {
    display: none;
  }
  .figures {
    grid-template-columns: 1fr 1fr;
  }
  .figure:nth-of-type(1) {
    grid-column: 1 / -1;
  }
  .block.orders,
  .block.teams {
    display: none;
  }
  .today {
    min-height: 243px;
  }
  /* 接入状态平时收成一行 */
  .overview .setup {
    min-height: 56px;
    padding-block: 0;
    justify-content: center;
  }
  .setup i:not(.title) {
    display: none;
  }
}

/* 平板竖着、侧栏刚展开的窄窗口放不下一行说明，数字卡片高一些 */
@media (max-width: 55em), (min-width: 62.5625em) and (max-width: 68em) {
  .figure {
    min-height: 161px;
  }
}

/* 手机上是一条一行的列表：三行字，右边是价格和状态 */
@media (max-width: 45em) {
  .figure:nth-of-type(1) {
    min-height: 131px;
    padding-block: 20px;
  }
  .figure:not(:nth-of-type(1)) {
    min-height: 153px;
  }
  .thead {
    display: none;
  }
  .list {
    padding: 0 14px;
  }
  .list .line,
  .list.pic .line {
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 0.6fr);
    gap: 14px 40px;
    align-content: center;
    min-height: var(--line-s, 101px);
  }
  .list.pic .line {
    grid-template-columns: 52px minmax(0, 1.6fr) minmax(0, 0.6fr);
    column-gap: 14px;
  }
  .list i.shot {
    grid-row: 1 / span 2;
    width: 52px;
    height: 64px;
  }
  .list.day {
    margin-top: 37px;
  }
  .banner {
    height: 71px;
  }
  .settings .line {
    min-height: 110px;
  }
  .settings .line:nth-child(5) {
    min-height: 86px;
  }
  /* 开关和名称同一行，说明在下面 */
  .settings i:nth-child(2) {
    grid-row: 1;
  }
  .settings i:nth-child(3) {
    grid-column: 1 / -1;
  }
  .settings .line:nth-child(2),
  .settings .line:nth-child(3) {
    align-content: start;
    min-height: 179px;
    padding-top: 22px;
  }
  .settings .line:nth-child(2) {
    min-height: 204px;
  }
  /* 这两项的控件在手机上单独一行 */
  .settings .line:nth-child(2) i:nth-child(2),
  .settings .line:nth-child(3) i:nth-child(2) {
    grid-area: 3 / 1 / 4 / -1;
    height: 44px;
    margin-top: 40px;
    border-radius: 10px;
  }
  .settings .line:nth-child(2) i:nth-child(2) {
    height: 92px;
    margin-top: 16px;
  }
}
/* 和 base.css 里最窄手机上的缩略图一样大 */
@media (min-width: 18em) and (max-width: 21.5em) {
  .list.pic .line {
    grid-template-columns: 44px minmax(0, 1.6fr) minmax(0, 0.6fr);
    column-gap: 9px;
  }
  .list i.shot {
    width: 44px;
    height: 54px;
  }
}

@media (max-width: 23em) {
  .settings .line:nth-child(n) {
    min-height: 125px;
  }
  .settings .line:nth-child(2) {
    min-height: 204px;
  }
  .settings .line:nth-child(3) {
    min-height: 179px;
  }
}

/* 小列表：上面是标题，不是表头 */
.list.bare {
  padding: 20px;
}
.bare .thead {
  display: flex;
  height: auto;
  margin-bottom: 12px;
  border: 0;
}
.bare .thead i {
  width: 110px;
  height: 22px;
}
.list.bare .line {
  grid-template-columns: 36px minmax(0, 1.6fr) minmax(0, 0.6fr);
  gap: 8px 12px;
  align-content: center;
  min-height: 60px;
}
.list.bare .line i:last-child {
  display: none;
}
.list.bare i.shot {
  grid-row: 1 / span 2;
  width: 36px;
  height: 44px;
}
/* 展开的折叠屏、横屏手机：三个数字排一行 */
@media (min-width: 40em) and (max-width: 45em) {
  .figures {
    grid-template-columns: 1.4fr 1fr 1fr;
  }
  .figure:nth-of-type(1),
  .figure:not(:nth-of-type(1)) {
    grid-column: auto;
    min-height: 144px;
    padding-block: 18px;
  }
}
</style>
