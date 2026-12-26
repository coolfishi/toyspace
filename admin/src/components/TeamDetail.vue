<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { copyText } from '@/copy'
import TeamMembers, { type Member } from '@/components/TeamMembers.vue'
import { teamInvite, teamReply, teamStatus, teamView, type TeamLike } from '@/teamStatus'
import { usePhone } from '@/media'
import { toast } from '@/toast'

/** 展开的一个队伍：先是能直接回给买家的话，再是成员 */
const props = defineProps<{
  team: TeamLike & { team_id: string }
  now: number
  rows?: Member[]
  /** 按订单号查过来的那一笔 */
  order?: string
  error?: string
}>()
defineEmits<{ retry: [] }>()
const phone = usePhone()

const over = computed(() => teamView(props.team, props.now).label === teamStatus.timeout.label)
const own = computed(() => (props.order ? props.rows?.find((m) => m.out_trade_no === props.order)?.status : undefined))
/** 查的是某一笔时，等成员出来知道它付没付，再给话 */
const reply = computed(() => (props.order && !props.rows && !props.error ? '' : teamReply(props.team, props.now, own.value === undefined ? undefined : Number(own.value))))

// 商城里没有这件商品，链接打开是空的，就不给
const goodsId = computed(() => props.rows?.[0]?.goods_id)
const listed = ref(false)
watch(
  goodsId,
  (id) => {
    listed.value = false
    if (!id) return
    const img = new Image()
    img.onload = () => {
      if (goodsId.value === id) listed.value = true
    }
    img.src = `/art/${encodeURIComponent(id)}-1.webp`
  },
  { immediate: true },
)
/** 还差人：买家下一步就是拉朋友，链接一起给 */
const invite = computed(() => (listed.value && reply.value ? teamInvite(props.team, props.now, goodsId.value, window.location.origin) : ''))
const INVITE = '想快点成团，把这个链接发给朋友，点开就能看到您的拼团：'

async function copy(e: MouseEvent) {
  const ok = await copyText(invite.value ? `${reply.value}\n${INVITE}\n${invite.value}` : reply.value, e.currentTarget as HTMLElement)
  toast(ok ? '已复制，可以直接发给买家' : '没能复制，请手动选中文字', ok ? undefined : 'error')
}
</script>

<template>
  <div class="reply">
    <b>可以这样回复买家</b>
    <p v-if="reply">
      {{ reply }}
      <!-- 手机上链接要占好几行，把成员挤到下一屏：说一声会带上就行 -->
      <span v-if="invite && phone" class="invite muted">复制时会带上这个团的邀请链接。</span>
      <span v-else-if="invite" class="invite">{{ INVITE }}<span class="url">{{ invite }}</span></span>
    </p>
    <p v-else class="muted">正在看这笔付没付款…</p>
    <button type="button" class="btn btn-secondary" :disabled="!reply" @click="copy">复制回复</button>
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

.invite,
.url {
  display: block;
}
.url {
  color: var(--graphite);
  overflow-wrap: anywhere;
}

.reply b {
  color: var(--graphite);
  font-size: 0.8125rem;
}

/* 宽屏上一句话放得下，按钮靠右居中 */
@media (min-width: 45.0625em) {
  .reply p {
    grid-column: 1;
  }
  .reply .btn {
    grid-row: 1 / span 2;
    grid-column: 2;
  }
}
</style>
