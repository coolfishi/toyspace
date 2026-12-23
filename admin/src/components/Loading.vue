<script setup lang="ts">
/** 首次加载占位，行高和真实内容一样，数据到了不跳：列表、概览、运行开关 */
withDefaults(
  defineProps<{
    kind?: 'list' | 'overview' | 'settings'
    rows?: number
    /** 列表每行带商品图 */
    pic?: boolean
    /** 手机上列表按天分组，上面有一行日期 */
    day?: boolean
    /** 上面是标题、每行两行字的小列表 */
    bare?: boolean
  }>(),
  { kind: 'list', rows: 6 },
)
</script>

<template>
  <div class="loading" :class="[kind, { pic, day, bare }]" role="status">
    <span class="visually-hidden">正在加载…</span>
    <template v-if="kind === 'overview'">
      <div v-for="i in 3" :key="i" class="panel figure" aria-hidden="true"><i /><i class="big" /><i /></div>
      <div v-for="i in 3" :key="`b${i}`" class="panel block" aria-hidden="true"><i class="title" /><i v-for="j in 4" :key="j" /></div>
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
  min-height: 65px;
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

@media (min-width: 721px) and (max-width: 1260px) {
  .thead {
    height: 39px;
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

/* 概览：三个数字，下面两块明细 */
.overview {
  display: grid;
  grid-template-columns: repeat(17, minmax(0, 1fr));
  gap: 14px;
  max-width: 1640px;
}
.figure {
  grid-column: span 5;
  padding: 24px 20px;
}
.figure:nth-of-type(1) {
  grid-column: span 7;
  background: var(--ink);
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
.block {
  grid-column: span 7;
  padding: 22px 20px;
}
.figure + .block {
  grid-column: span 10;
}
.block:last-child {
  display: none;
}
.block i + i {
  margin-top: 24px;
}
.block .title {
  width: 110px;
  height: 22px;
}

/* 宽屏下面是三块，和上面三个数字对齐 */
@media (min-width: 1261px) {
  .figure + .block {
    grid-column: span 7;
  }
  .block {
    grid-column: span 5;
  }
  .block:last-child {
    display: block;
  }
}

@media (max-width: 720px) {
  .overview {
    grid-template-columns: 1fr 1fr;
  }
  .figure,
  .figure:nth-of-type(1),
  .block,
  .figure + .block {
    grid-column: 1 / -1;
  }
  .figure:not(:nth-of-type(1)) {
    grid-column: auto;
  }
}

/* 平板竖着放不下一行说明时，数字卡片高一些 */
@media (max-width: 800px) {
  .figure {
    min-height: 161px;
  }
}

/* 手机上是一条一行的列表：三行字，右边是价格和状态 */
@media (max-width: 720px) {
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
    min-height: 101px;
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
    height: 48px;
  }
  .settings .line {
    min-height: 78px;
  }
  .settings .line:nth-child(2),
  .settings .line:nth-child(3) {
    align-content: start;
    min-height: 181px;
    padding-top: 22px;
  }
  /* 这两项的控件在手机上单独一行 */
  .settings .line:nth-child(2) i:nth-child(2),
  .settings .line:nth-child(3) i:nth-child(2) {
    grid-area: 3 / 1 / 4 / -1;
    height: 44px;
    margin-top: 16px;
    border-radius: 10px;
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
</style>
