<script setup lang="ts">
import { computed } from 'vue'
import type { SetupStep } from '@/setupSteps'

/** 新店开张前要做的几步：做完的打勾，只在眼下这一步放按钮 */
const props = defineProps<{ steps: SetupStep[]; /** 卖过东西的店，不说“开张” */ reopen?: boolean }>()
const current = computed(() => props.steps.find((s) => !s.done)?.key)
const left = computed(() => props.steps.filter((s) => !s.done).length)
</script>

<template>
  <section class="guide" aria-labelledby="guide-title">
    <h2 id="guide-title">还差 {{ left }} 步{{ reopen ? '恢复开卖' : '开张' }}</h2>
    <p class="lead">{{ reopen ? '商城里现在什么都买不了，做完这几步就能接着卖。' : '做完这几步，商城里才有东西可买。' }}</p>
    <ol>
      <li v-for="(s, i) in steps" :key="s.key" :class="{ done: s.done, now: s.key === current }" :aria-current="s.key === current ? 'step' : undefined">
        <span class="mark" aria-hidden="true">
          <svg v-if="s.done" viewBox="0 0 16 16" width="16" height="16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          <template v-else>{{ i + 1 }}</template>
        </span>
        <div class="what">
          <strong>{{ s.title }}<span v-if="s.done" class="visually-hidden">，已完成</span></strong>
          <p>{{ s.done ? '已完成' : s.detail }}</p>
        </div>
        <RouterLink v-if="s.key === current" :to="s.to" class="btn btn-primary">{{ s.action }}</RouterLink>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.guide {
  padding: 20px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.lead {
  margin-top: 4px;
  color: var(--graphite);
  font-size: 0.875rem;
}
ol {
  /* 屏幕再宽，按钮也不离文字太远 */
  max-width: 760px;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}
li {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  padding: 14px 0;
}
/* 把几步连成一条线 */
li:not(:last-child)::after {
  content: '';
  position: absolute;
  top: calc(50% + 20px);
  bottom: calc(-50% + 20px);
  left: 15px;
  width: 2px;
  background: var(--violet-mist);
}
.mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--violet-mist);
  color: var(--violet);
  font-weight: 700;
}
.now .mark {
  background: var(--sticker);
  color: var(--on-sticker);
}
.done .mark {
  background: var(--ok-bg);
  color: var(--ok);
}
.what {
  flex: 1;
  min-width: 0;
}
.what p {
  margin-top: 2px;
  color: var(--graphite);
  font-size: 0.875rem;
}
.done strong {
  font-weight: 500;
}
/* 手机上按钮单独一行，和文字左边对齐，拇指好点 */
@media (max-width: 45em) {
  .guide {
    padding: 18px;
  }
  li {
    align-items: flex-start;
  }
  li:not(:last-child)::after {
    top: 52px;
    bottom: -8px;
  }
  li .btn {
    flex: 0 0 calc(100% - 46px);
    margin-left: 46px;
  }
}
</style>
