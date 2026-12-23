<script setup lang="ts">
import { computed } from 'vue'
import { useNow } from '@/composables/useNow'
import type { Team } from '@/types'
import { endsSoon, formatCountdown } from '@/utils/format'

const props = defineProps<{
  team: Team
  /** 提交中：禁止重复点击 */
  busy?: boolean
  disabledReason?: string
  /** 标出想看的那个团，例如“朋友的团” */
  tag?: string
}>()
defineEmits<{ join: [team: Team]; invite: [team: Team] }>()

const now = useNow()
const remaining = computed(() => props.team.validEndTime - now.value)
const expired = computed(() => remaining.value <= 0)
const full = computed(() => props.team.lockCount >= props.team.targetCount)
const done = computed(() => props.team.completeCount >= props.team.targetCount)
const left = computed(() => Math.max(0, props.team.targetCount - props.team.lockCount))

/** 十人以上的大团：一格一格数不过来，换成进度条 */
const crowd = computed(() => props.team.targetCount > 10)

/** 自己的团还缺人：按钮换成喊朋友来 */
const canInvite = computed(() => !!props.team.isMine && !expired.value && !full.value && !done.value)

const blockedLabel = computed(() => {
  if (done.value) return '已成团'
  if (props.team.isMine) return '已参团'
  if (expired.value) return '已结束'
  if (full.value) return '已满员'
  return null
})
</script>

<template>
  <li class="team" :class="{ inactive: expired || full }">
    <div class="seats" role="img" :aria-label="`${team.lockCount} / ${team.targetCount} 人`">
      <span
        v-for="i in crowd ? 0 : team.targetCount"
        :key="i"
        class="seat"
        :class="{ taken: i <= team.lockCount }"
        aria-hidden="true"
      />
      <span v-if="crowd" class="gauge" aria-hidden="true"><i :style="{ width: `${(team.lockCount / team.targetCount) * 100}%` }" /></span>
      <span v-if="crowd" class="num" aria-hidden="true">{{ team.lockCount }}/{{ team.targetCount }}</span>
    </div>
    <div class="info">
      <p class="owner">
        {{ team.isMine ? '我的拼团' : `${team.ownerLabel} 的拼团` }}
        <span v-if="tag" class="tag">{{ tag }}</span>
      </p>
      <p class="meta">
        <template v-if="done">人已凑齐，拼团成功</template>
        <template v-else-if="expired">拼团已结束</template>
        <template v-else-if="full">名额已满，等待付款</template>
        <template v-else>
          还差 <strong>{{ left }}</strong> 人，剩余
          <time class="num countdown" :class="{ soon: endsSoon(remaining) }" :datetime="new Date(team.validEndTime).toISOString()">{{
            formatCountdown(remaining)
          }}</time>
        </template>
      </p>
    </div>
    <button v-if="canInvite" type="button" class="btn btn-small btn-secondary" @click="$emit('invite', team)">邀请朋友</button>
    <button
      v-else
      type="button"
      class="btn btn-small"
      :class="blockedLabel ? 'btn-secondary' : 'btn-primary'"
      :disabled="!!blockedLabel || busy || !!disabledReason"
      :title="disabledReason"
      @click="$emit('join', team)"
    >
      {{ blockedLabel ?? '参与拼团' }}
    </button>
  </li>
</template>

<style scoped>
/* 拼团票：右侧副券撕线，上下各咬一个半圆缺口；名额用方格表示 */
.team {
  /* 跟着字号走，用户调大字体时按钮也放得下 */
  --stub: 8.25rem;
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) calc(var(--stub) - 16px);
  align-items: center;
  gap: 16px;
  min-height: 80px;
  padding: 12px 0 12px 18px;
  border-radius: 12px;
  background: var(--card);
  mask: radial-gradient(circle 8px at calc(100% - var(--stub)) 0, transparent 98%, #000) top / 100% 51% no-repeat,
    radial-gradient(circle 8px at calc(100% - var(--stub)) 100%, transparent 98%, #000) bottom / 100% 51% no-repeat;
}

.team .btn {
  justify-self: center;
}

.inactive {
  background: var(--plinth);
  color: var(--graphite);
}

.seats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  /* 大团每行 5 格，不把后面的文字和按钮挤出去 */
  max-width: 106px;
}

.seat {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 2px solid var(--violet);
  background: var(--card);
}

.seat.taken {
  background: var(--violet);
}

.gauge {
  width: 106px;
  height: 12px;
  border: 2px solid var(--violet);
  border-radius: 5px;
  background: var(--card);
}

.gauge i {
  display: block;
  height: 100%;
  background: var(--violet);
}

.seats .num {
  font-size: var(--t-xs);
  font-weight: 700;
  line-height: 1.3;
}

.inactive .gauge {
  border-color: var(--graphite);
  background: transparent;
}

.inactive .gauge i {
  background: var(--graphite);
}

.inactive .seat {
  border-color: var(--graphite);
  background: transparent;
}

.inactive .seat.taken {
  background: var(--graphite);
}

.team::after {
  content: '';
  position: absolute;
  top: 12px;
  bottom: 12px;
  right: var(--stub);
  border-right: 2px dashed var(--line);
}

.inactive::after {
  border-color: var(--plinth-deep);
}

.owner {
  font-weight: 900;
  font-size: var(--t-sm);
}

.tag {
  display: inline-block;
  margin-left: 4px;
  padding: 0 7px;
  border-radius: 5px;
  background: var(--sticker);
  color: var(--ink);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.7;
  white-space: nowrap;
}

.meta {
  font-size: var(--t-xs);
  color: var(--graphite);
}

.meta strong {
  color: var(--violet);
}

.countdown {
  font-family: var(--font-num);
  font-size: 0.95rem;
  letter-spacing: 0.03em;
  color: var(--ink);
}

.countdown.soon {
  color: var(--danger);
}

/* 小屏手机，以及平板竖屏、手机横屏的窄右栏：座位和文字上下排 */
@media (max-width: 420px), (min-width: 721px) and (max-width: 860px), (min-width: 561px) and (max-width: 720px) and (orientation: landscape) {
  .team {
    --stub: 7.25rem;
    grid-template-columns: minmax(0, 1fr) calc(var(--stub) - 12px);
    gap: 6px 12px;
    padding-left: 14px;
  }
  .seats {
    grid-row: 1;
  }
  .info {
    grid-row: 2;
  }
  .team .btn {
    grid-column: 2;
    grid-row: 1 / 3;
    padding: 0 12px;
  }
}
</style>
