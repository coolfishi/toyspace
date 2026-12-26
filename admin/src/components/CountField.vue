<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'

/** 填小整数的一格；触屏上两边有加减，不用唤起键盘。下面的提示放在默认插槽 */
const props = defineProps<{ label: string; name: string; min: number; max: number; invalid?: boolean }>()
const value = defineModel<number | string>({ required: true })

const id = useId()
const input = ref<HTMLInputElement | null>(null)
const n = computed(() => Math.round(Number(value.value) || 0))

/** 到头了只标成不可用，不真的禁用：禁用会丢焦点 */
async function step(by: 1 | -1) {
  if (by < 0 ? n.value <= props.min : n.value >= props.max) return
  value.value = Math.min(props.max, Math.max(props.min, n.value + by))
  // 和自己填完一样，让表单检查这一格
  await nextTick()
  input.value?.dispatchEvent(new Event('change', { bubbles: true }))
}
</script>

<template>
  <div class="field">
    <span><label :for="id">{{ label }}</label></span>
    <div class="box">
      <input :id="id" ref="input" v-model.number="value" :name="name" inputmode="numeric" :aria-invalid="invalid" class="input" type="number" :min="min" :max="max" required />
      <button type="button" :aria-label="`${label}减 1`" :aria-disabled="n <= min" @click="step(-1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" /></svg>
      </button>
      <button type="button" class="more" :aria-label="`${label}加 1`" :aria-disabled="n >= max" @click="step(1)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M12 6v12" /></svg>
      </button>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.box {
  position: relative;
  min-width: 0;
}
button {
  display: none;
}
@media (pointer: coarse) {
  .input {
    padding-inline: 44px;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .input::-webkit-inner-spin-button {
    display: none;
  }
  button {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    display: grid;
    place-items: center;
    width: 44px;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--violet);
    cursor: pointer;
    touch-action: manipulation;
  }
  button.more {
    right: 0;
    left: auto;
  }
  button:active:not([aria-disabled='true']) {
    background: var(--violet-mist);
  }
  button[aria-disabled='true'] {
    color: var(--graphite);
    opacity: 0.45;
  }
}
svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
}
</style>
