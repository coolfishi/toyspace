<script setup lang="ts">
/** 整块区域没有内容可显示时：没数据，或者没加载出来 */
withDefaults(defineProps<{ kind?: 'empty' | 'error'; title: string; detail?: string }>(), { kind: 'empty' })
</script>

<template>
  <div class="state-note" :class="kind" :role="kind === 'error' ? 'alert' : 'status'">
    <span class="box" aria-hidden="true"><i /></span>
    <div class="copy">
      <p class="title">{{ title }}</p>
      <p v-if="detail" class="muted">{{ detail }}</p>
      <div v-if="$slots.default" class="acts"><slot /></div>
    </div>
  </div>
</template>

<style scoped>
/* 名字别太短：父页面里的同名样式会落到这个根节点上 */
.state-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  padding: 40px 24px;
  border-radius: 14px;
  background: var(--panel);
  box-shadow: var(--shadow-panel);
}

/* 小号空手办盒，和商城的空状态同一个形象 */
.box {
  flex: none;
  width: 72px;
  height: 100px;
  padding: 24px 8px 0;
  border-radius: 8px;
  background: linear-gradient(var(--sticker) 16px, var(--panel) 16px);
  box-shadow: 0 0 0 1px var(--line), 0 10px 18px -10px rgba(22, 26, 58, 0.45);
  transform: rotate(-4deg);
}

.box i {
  display: block;
  height: 58px;
  border-radius: 6px;
  background: linear-gradient(115deg, transparent 22%, rgba(255, 255, 255, 0.6) 22% 36%, transparent 36%), var(--plinth);
}

.error .box {
  background: linear-gradient(var(--danger) 16px, var(--panel) 16px);
}

.copy {
  min-width: 0;
}

.copy p {
  margin: 0;
}

.copy .title {
  margin-bottom: 4px;
  font-family: var(--font-title);
  font-size: 1.5rem;
  line-height: 1.2;
}

.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

@media (max-width: 720px) {
  .state-note {
    justify-content: flex-start;
    gap: 20px;
    padding: 28px 18px;
  }
}
</style>
