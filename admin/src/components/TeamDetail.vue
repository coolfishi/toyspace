<script setup lang="ts">
import { computed } from 'vue'
import { copyText } from '@/copy'
import TeamMembers, { type Member } from '@/components/TeamMembers.vue'
import { teamReply, teamStatus, teamView, type TeamLike } from '@/teamStatus'
import { toast } from '@/toast'

/** 展开的一个队伍：先是能直接回给买家的话，再是成员 */
const props = defineProps<{
  team: TeamLike
  now: number
  rows?: Member[]
  /** 按订单号查过来的那一笔 */
  order?: string
  error?: string
}>()
defineEmits<{ retry: [] }>()

const over = computed(() => teamView(props.team, props.now).label === teamStatus.timeout.label)
const own = computed(() => (props.order ? props.rows?.find((m) => m.out_trade_no === props.order)?.status : undefined))
/** 查的是某一笔时，等成员出来知道它付没付，再给话 */
const reply = computed(() => (props.order && !props.rows && !props.error ? '' : teamReply(props.team, props.now, own.value === undefined ? undefined : Number(own.value))))

async function copy(e: MouseEvent) {
  const ok = await copyText(reply.value, e.currentTarget as HTMLElement)
  toast(ok ? '已复制，可以直接发给买家' : '没能复制，请手动选中文字', ok ? undefined : 'error')
}
</script>

<template>
  <div class="reply">
    <b>可以这样回买家</b>
    <p v-if="reply">{{ reply }}</p>
    <p v-else class="muted">正在看这笔付没付款…</p>
    <button type="button" class="btn btn-secondary" :disabled="!reply" @click="copy">复制</button>
  </div>
  <TeamMembers :rows="rows" :over="over" :order="order" :error="error" @retry="$emit('retry')" />
</template>

<style scoped>
/* 按钮和小标题同一行，话占满整行 */
.reply {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 16px;
  max-width: 760px;
  margin: 4px 0 8px;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  font-size: 0.875rem;
  line-height: 1.6;
}

.reply p {
  grid-column: 1 / -1;
  grid-row: 2;
  margin: 0;
}

.reply b {
  color: var(--graphite);
  font-size: 0.8125rem;
}

/* 宽屏上一句话放得下，按钮靠右居中 */
@media (min-width: 721px) {
  .reply p {
    grid-column: 1;
  }
  .reply .btn {
    grid-row: 1 / span 2;
    grid-column: 2;
  }
}
</style>
