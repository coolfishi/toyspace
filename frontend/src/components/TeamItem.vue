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
  /** 自己占了名额还没付款，还能付几分钟 */
  payMinutes?: number
  /** 自己占了名额、付款时限已过；也可能刚付完还没到账，只说时限，去订单里看 */
  lapsed?: boolean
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
const canInvite = computed(() => !!props.team.isMine && !props.lapsed && !expired.value && !full.value && !done.value)

const blockedLabel = computed(() => {
  if (done.value) return '已成团'
  if (props.team.isMine) return '已参团'
  if (expired.value) return '已结束'
  if (full.value) return '已满员'
  if (props.disabledReason) return '不能参加'
  return null
})
</script>

<template>
  <li class="team" :class="{ inactive: expired || full }">
    <div class="seats" :class="{ crowd }" role="img" :aria-label="`${team.lockCount} / ${team.targetCount} 人`">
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
    <!-- 先说还差几人，谁开的团放小字 -->
    <p class="left">
      <template v-if="done">拼团成功</template>
      <template v-else-if="expired">拼团已结束</template>
      <template v-else-if="full">名额已满，等待付款</template>
      <span v-else class="keep">还差 <strong>{{ left }}</strong> 人</span>
      <span v-if="tag" class="tag">{{ tag }}</span>
    </p>
    <p class="meta">
      <span v-if="payMinutes" class="mine">等你付款</span>
      <span v-else-if="team.isMine && lapsed && !expired" class="mine">付款时限已过</span>
      <span v-else-if="team.isMine" class="mine">我的团</span>
      <span v-else>{{ team.ownerLabel }} 的团</span>
      <!-- 没付款的，时限以付款为准，不写拼团还剩几小时 -->
      <span v-if="payMinutes" class="countdown" :class="{ soon: payMinutes <= 5 }">还剩 {{ payMinutes }} 分钟</span>
      <span v-else-if="!done && !expired && !full && !(team.isMine && lapsed)"
        >{{ endsSoon(remaining) ? '快结束' : '剩余' }}
        <time class="num countdown" :class="{ soon: endsSoon(remaining) }" :datetime="new Date(team.validEndTime).toISOString()">{{ formatCountdown(remaining) }}</time></span
      >
    </p>
    <RouterLink v-if="payMinutes" to="/orders" class="btn btn-small btn-primary">去付款</RouterLink>
    <RouterLink v-else-if="team.isMine && lapsed && !expired" to="/orders" class="btn btn-small btn-secondary">看订单</RouterLink>
    <button v-else-if="canInvite" type="button" class="btn btn-small btn-secondary" @click="$emit('invite', team)">邀请朋友</button>
    <button
      v-else
      type="button"
      class="btn btn-small"
      :class="blockedLabel ? 'btn-secondary' : 'btn-primary'"
      :disabled="!!blockedLabel || busy"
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
  gap: 2px 16px;
  min-height: 80px;
  padding: 12px 0 12px 18px;
  border-radius: 12px;
  background: var(--card);
  mask: radial-gradient(circle 8px at calc(100% - var(--stub)) 0, transparent 98%, #000) top / 100% 51% no-repeat,
    radial-gradient(circle 8px at calc(100% - var(--stub)) 100%, transparent 98%, #000) bottom / 100% 51% no-repeat;
}

.team .btn {
  grid-column: 3;
  grid-row: 1 / 3;
  justify-self: center;
}

.inactive {
  background: var(--sunk);
  color: var(--graphite);
}

.seats {
  grid-row: 1 / 3;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  /* 大团每行 5 格，不把后面的文字和按钮挤出去 */
  max-width: 106px;
}
.seats.crowd {
  display: grid;
  gap: 2px;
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

.left {
  align-self: end;
  font-weight: 900;
}

.keep {
  white-space: nowrap;
}

.left strong {
  color: var(--violet);
  font-size: 1.15em;
}

.tag {
  display: inline-block;
  margin-left: 4px;
  padding: 0 7px;
  border-radius: 5px;
  background: var(--sticker);
  color: var(--on-sticker);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.7;
  white-space: nowrap;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 10px;
  align-self: start;
  font-size: var(--t-xs);
  color: var(--graphite);
}

.countdown {
  font-family: var(--font-num);
  font-size: 0.95rem;
  letter-spacing: 0.03em;
  color: var(--ink);
}

.mine {
  color: var(--violet);
  font-weight: 700;
}

.countdown.soon {
  color: var(--danger);
}

/* 小屏手机，以及平板和展开的折叠屏竖着拿、手机横屏的窄右栏：谁开的、剩多久放到第二行 */
@media (max-width: 420px), (min-width: 45.0625em) and (max-width: 53.75em), (min-width: 561px) and (max-width: 45em) and (orientation: landscape), (min-width: 40em) and (max-width: 45em) and (orientation: portrait) {
  .team {
    --stub: 7.25rem;
    /* 左边的字停在撕线前 10px，不顶到虚线上 */
    grid-template-columns: auto minmax(0, 1fr) var(--stub);
    gap: 6px 10px;
    padding-left: 14px;
  }
  .seats {
    grid-row: 1;
    gap: 3px;
    max-width: 92px;
  }
  .seat {
    width: 16px;
    height: 16px;
  }
  .left {
    align-self: center;
  }
  .meta {
    grid-column: 1 / 3;
  }
  .team .btn {
    padding: 0 12px;
  }
  .gauge {
    width: 72px;
  }
}

/* 展开的折叠屏右栏最窄，副券再收一点 */
@media (min-width: 40em) and (max-width: 45em) and (orientation: portrait) {
  .team {
    --stub: 6.75rem;
  }
}

/* 手机横屏右栏只有两百多宽：方格和“还差几人”上下放，不钻到按钮底下 */
@media (min-width: 36.0625em) and (max-width: 47em) and (orientation: landscape) {
  .team {
    row-gap: 4px;
  }
  .seats,
  .left {
    grid-column: 1 / 3;
  }
  .left {
    grid-row: 2;
  }
  .team .btn {
    grid-row: 1 / 4;
  }
}

/* 最窄的手机：座位每行三格，给“还差几人”留够一行 */
@media (max-width: 345px) {
  .seats,
  .gauge {
    max-width: 54px;
  }
}

/* 字号调得很大时：副券撕到下面，按钮占满一行，文字不再压到虚线上 */
@media (max-width: 17.4em), (max-width: 36em) and (max-height: 500px) and (orientation: landscape) {
  .team {
    grid-template-columns: auto minmax(0, 1fr);
    padding: 14px;
    mask: radial-gradient(circle 8px at 0 calc(100% - var(--foot)), transparent 98%, #000) left / 51% 100% no-repeat,
      radial-gradient(circle 8px at 100% calc(100% - var(--foot)), transparent 98%, #000) right / 51% 100% no-repeat;
    --foot: calc(max(2.75rem, 44px) + 30px);
  }
  .team .btn {
    grid-column: 1 / -1;
    grid-row: 3;
    justify-self: stretch;
    height: max(2.75rem, 44px);
    margin-top: 24px;
  }
  .team::after {
    top: auto;
    bottom: var(--foot);
    left: 14px;
    right: 14px;
    border-right: 0;
    border-bottom: 2px dashed var(--line);
  }
}
</style>
