<script setup lang="ts">
/**
 * 按钮里的字。忙的时候原来的字隐形占着位置，进行中的字盖在上面：
 * 按钮不变宽变窄，旁边的按钮和弹窗高度也就不跳。
 */
defineProps<{
  busy: boolean
  /** 忙的时候写什么 */
  text: string
  /** 小按钮放不下字，只转圈；字留给读屏 */
  compact?: boolean
}>()
</script>

<template>
  <span class="label">
    <span :class="{ ghost: busy }"><slot /></span>
    <span v-if="busy" class="now">
      <span class="spinner" aria-hidden="true" />
      <span :class="{ 'visually-hidden': compact }">{{ text }}</span>
    </span>
  </span>
</template>

<style scoped>
.label {
  display: inline-grid;
  justify-items: center;
  align-items: center;
}
.label > * {
  grid-area: 1 / 1;
}
.ghost {
  visibility: hidden;
}
.now {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
</style>
