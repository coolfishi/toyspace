<script setup lang="ts">
import { useSlow } from '@/slow'

/** 链路页的占位，放在真实的摘要卡片和时间线里，数据一样样到、位置不变 */
defineProps<{ part: 'about' | 'advice' | 'steps' }>()

const slow = useSlow()
</script>

<template>
  <template v-if="part === 'about'">
    <i class="shot" aria-hidden="true" />
    <div class="about" aria-hidden="true"><i /><i class="name" /><i /></div>
  </template>
  <div v-else-if="part === 'advice'" class="advice" aria-hidden="true"><i class="now" /><i class="act" /><i class="reply" /></div>
  <div v-else class="steps" role="status">
    <span class="visually-hidden">正在查询…</span>
    <p v-if="slow" class="slow">网络有点慢，还在查询</p>
    <div v-for="n in 5" :key="n" class="step" aria-hidden="true"><i class="dot" /><i class="head" /><i /></div>
  </div>
</template>

<style scoped>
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
.shot {
  width: 56px;
  height: 72px;
  border-radius: 8px;
}
.about {
  display: grid;
  flex: 1 1 0;
  gap: 12px;
}
.about i {
  width: 60%;
}
.about .name {
  width: 85%;
  height: 20px;
}
.advice {
  display: grid;
  flex: 1 0 100%;
  gap: 18px;
}
.advice .now {
  height: 40px;
  border-radius: 10px;
}
.advice .act {
  width: 60%;
}
.advice .reply {
  height: 44px;
  border-radius: 10px;
}

/* 和时间线同一个位置：左边时间，中间序号，右边内容 */
.steps {
  position: relative;
  padding: 16px 20px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}
.step {
  position: relative;
  display: grid;
  gap: 14px;
  align-content: start;
  min-height: 82px;
  padding: 14px 0 0 calc(max(108px, 6.75rem) + 56px);
}
.step i {
  max-width: 320px;
}
.step .head {
  width: 120px;
  height: 16px;
}
.step .dot {
  position: absolute;
  top: 8px;
  left: calc(max(108px, 6.75rem) + 12px);
  width: 28px;
  height: 28px;
  border-radius: 50%;
}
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
@media (max-width: 78.75em) {
  .steps {
    margin-top: 14px;
  }
}
@media (max-width: 600px) {
  .step {
    padding-left: 44px;
  }
  .step .dot {
    left: 0;
  }
}
/* 手机和宽屏的摘要都是窄窄一栏，字折得多，高度接近 */
@media (max-width: 600px), (min-width: 78.8125em) {
  .about {
    align-content: space-between;
    min-height: 130px;
    padding-block: 6px;
  }
  .advice {
    align-content: start;
    min-height: 270px;
  }
  .advice .reply {
    height: 92px;
    margin-top: 60px;
  }
}
/* 中间宽度：状态在商品名右边，不单占一行 */
@media (min-width: 600.1px) and (max-width: 78.75em) {
  .about {
    min-height: 88px;
    align-content: center;
  }
  .advice {
    align-content: start;
    min-height: 134px;
  }
  .advice .now {
    display: none;
  }
}
</style>
