<script setup lang="ts">
import { computed } from 'vue'
import { useInvite } from '@/composables/useInvite'
import { useNow } from '@/composables/useNow'
import type { OrderTeam } from '@/types'
import { endsSoon, formatCountdown, openSeats } from '@/utils/format'
import XrayNote from '@/xray/XrayNote.vue'

const props = defineProps<{
  team: OrderTeam
  productId?: string
  /** 付的拼团价，邀请时告诉朋友 */
  price?: number
  /** 上次看过以后才付款加入的朋友 */
  fresh?: string[]
}>()
const isNew = (m: OrderTeam['members'][number]) => !m.isMe && m.paid && !!props.fresh?.includes(m.label)

const invite = useInvite()
const now = useNow()
const remaining = computed(() => props.team.validEndTime - now.value)
// 到期后即使接口还没刷新，也按已结束展示
const state = computed(() => (props.team.state === 'open' && remaining.value <= 0 ? 'failed' : props.team.state))
const left = computed(() => Math.max(0, props.team.targetCount - props.team.completeCount))
/** 空位数，和首页、商品页、发给朋友的话一致；谁还没付款在下面逐个标着 */
const open = computed(() => openSeats(props.team))
// 自己还没付款时，“去付款”才是主按钮
const mePaid = computed(() => props.team.members.some((m) => m.isMe && m.paid))
// 十人以上的大团排成一行：自己、团长、再一位，其余的合成一格，空位也只留一个；进度看进度条
const crowd = computed(() => props.team.targetCount > 10)
const shown = computed(() => {
  if (!crowd.value) return props.team.members
  const rank = (m: OrderTeam['members'][number]) => (m.isMe ? 0 : m.isLeader ? 1 : 2)
  return [...props.team.members].sort((a, b) => rank(a) - rank(b)).slice(0, 3)
})
const more = computed(() => props.team.members.length - shown.value.length)
/** 合成一格的人里还有几位没付款 */
const moreUnpaid = computed(
  () => props.team.members.filter((m) => !m.paid).length - shown.value.filter((m) => !m.paid).length,
)
/** 名额都占上了，只差有人没付款；再喊人也进不来 */
const full = computed(() => state.value === 'open' && left.value > 0 && props.team.lockCount >= props.team.targetCount)
/** 微信用户的编号都以 o 开头，取末两位才分得出是谁 */
const initial = (label: string) => (label.includes('*') ? label.slice(-2) : label.slice(0, 1).toUpperCase())
const empty = computed(() => Math.max(0, props.team.targetCount - props.team.members.length))
</script>

<template>
  <div class="panel" :class="[`state-${state}`, { soon: state === 'open' && endsSoon(remaining) }]">
    <p class="headline">
      <template v-if="state === 'done'">
        <strong>已成团</strong>，{{ team.targetCount }} 人全部付款
        <XrayNote
          label="成团回调"
          text="最后一人结算后，拼团服务在同一事务里写入回调任务并立即通知商城，商城把队伍里的订单改为拼团成功；回调失败由定时任务在分布式锁保护下重试。"
        />
      </template>
      <template v-else-if="state === 'failed'">
        <strong>拼团已结束</strong>，到期未凑齐 {{ team.targetCount }} 人，已付款的会自动原路退款
        <XrayNote
          label="自动退款"
          text="商城定时任务每 20 秒扫描，发现队伍过了截止时间还没凑齐，就调用拼团退单（退单责任链 + Paid2RefundStrategy），再向支付宝原路退款。"
        />
      </template>
      <template v-else>
        <!-- 只说最要紧的两件事；付了几人写在上面的状态行里 -->
        <span v-if="full"><strong class="keep">{{ !mePaid && left === 1 ? '就等你付款了' : `就等 ${left} 人付款了` }}</strong>{{ !mePaid && left > 1 ? '（含你）' : '' }}</span>
        <span v-else><strong class="keep">还差 <span class="num">{{ open }}</span> 人</strong></span>
        <span class="keep"
          >{{ endsSoon(remaining) ? '快结束' : '剩余' }}
          <time class="num countdown" :class="{ soon: endsSoon(remaining) }" :datetime="new Date(team.validEndTime).toISOString()">{{
            formatCountdown(remaining)
          }}</time></span
        >
        <XrayNote
          label="等待成团"
          text="付款后商城调用拼团结算：结算责任链校验渠道、交易单号和付款时间（必须早于截止时间），通过后完成人数加一；满员时触发成团回调。"
        />
      </template>
    </p>

    <span v-if="crowd && state !== 'done'" class="gauge" aria-hidden="true"><i :style="{ width: `${Math.min(100, (team.completeCount / team.targetCount) * 100)}%` }" /></span>

    <ul class="members" :class="{ many: team.targetCount > 3, trio: team.targetCount === 3, crowd }" :aria-label="`队伍成员 ${team.members.length}/${team.targetCount}`">
      <li
        v-for="(m, i) in shown"
        :key="i"
        class="member"
        :class="{ me: m.isMe, unpaid: !m.paid, fresh: isNew(m) }"
      >
        <span class="dot" aria-hidden="true">{{ m.isMe ? '我' : initial(m.label) }}</span>
        <span class="who">{{ m.isMe ? '我' : m.label }}</span>
        <span class="paid" :class="{ yes: m.paid }"><span class="word">{{ m.paid ? '已付款' : '待付款' }}</span> <em v-if="isNew(m)" class="tag new">新<span class="long">加入</span></em><em v-else-if="m.isLeader" class="tag">团长</em></span>
      </li>
      <li v-if="more" class="member more" :class="{ unpaid: moreUnpaid }">
        <span class="dot num" aria-hidden="true">+{{ more }}</span>
        <span class="who">还有 {{ more }} 人</span>
        <span class="paid" :class="{ yes: !moreUnpaid }"><span class="word">{{ moreUnpaid ? `${moreUnpaid} 人待付` : '已付款' }}</span></span>
      </li>
      <li v-for="i in state === 'open' ? (crowd ? Math.min(empty, 1) : empty) : 0" :key="`e${i}`" class="seat">
        <!-- 空位就是邀请入口 -->
        <button v-if="productId" type="button" class="member vacant" title="邀请朋友" @click="invite(productId, team.teamId, { ...team, price })">
          <span class="dot" aria-hidden="true">+</span>
          <span class="who">空位</span>
          <span class="paid yes"><span class="word">等人加入</span></span>
          <span class="visually-hidden">，邀请朋友</span>
        </button>
        <span v-else class="member vacant">
          <span class="dot" aria-hidden="true">?</span>
          <span class="who">虚位以待</span>
          <span class="paid yes"><span class="word">等人加入</span></span>
        </span>
      </li>
    </ul>
    <!-- 还差人时最该做的就是喊人，单独给一个按钮 -->
    <button v-if="state === 'open' && empty && !full && productId" type="button" class="btn btn-small call" :class="mePaid ? 'btn-primary' : 'btn-secondary'" @click="invite(productId, team.teamId, { ...team, price })">
      邀请朋友
    </button>

    <p class="foot">
      <span class="num">队伍号 {{ team.teamId }}</span>
    </p>
  </div>
</template>

<style scoped>
.panel {
  display: grid;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--violet-mist);
}

.state-done {
  background: var(--ok-bg);
}

.state-failed {
  background: var(--plinth);
}

.headline {
  font-size: var(--t-sm);
}

.headline strong {
  color: var(--violet);
}

.state-open .headline {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 14px;
}

.state-open .headline strong {
  font-size: var(--t-lg);
}

/* 半小时内到期：整块换暖色，不只是倒计时变红 */
.panel.soon {
  background: var(--warn-bg);
}

.state-done .headline strong {
  color: var(--ok);
}

.state-failed .headline strong {
  color: var(--graphite);
}

.headline .countdown.soon {
  color: var(--danger);
}

.headline .num {
  font-weight: 400;
  font-size: 1.05em;
}

.members {
  display: grid;
  /* 每个座位一样宽，窄屏两列，宽屏排成一行 */
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 8rem), 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.member {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: 8px;
  align-items: center;
  padding: 7px 10px 7px 8px;
  border: 1.5px solid transparent;
  border-radius: 12px;
  background: var(--card);
  font-size: var(--t-xs);
}

.dot {
  grid-row: 1 / 3;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--violet-fill);
  color: #fff;
  font-size: min(1em, 18px);
  font-weight: 700;
}

.me .dot {
  background: var(--me);
}

.unpaid .dot {
  background: var(--card);
  color: var(--violet);
  border: 2px solid var(--violet);
}

.keep {
  white-space: nowrap;
}

.more .dot,
.more.unpaid .dot {
  border: 0;
  background: var(--violet-mist);
  color: var(--violet);
  font-size: min(var(--t-xs), 16px);
}

.state-done .more .dot {
  background: var(--ok-bg);
  color: var(--ok);
}

.state-failed .more .dot {
  background: var(--plinth);
  color: var(--graphite);
}

/* 和拼团列表里的大团同一种进度条 */
.gauge {
  height: 12px;
  overflow: hidden;
  border: 2px solid var(--violet);
  border-radius: 5px;
  background: var(--card);
}

.gauge i {
  display: block;
  height: 100%;
  background: var(--violet);
}

.state-failed .gauge {
  border-color: var(--graphite);
}

.state-failed .gauge i {
  background: var(--graphite);
}

.seat {
  display: grid;
}

button.vacant {
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

button.vacant .who {
  color: var(--violet);
}

@media (hover: hover) {
  button.vacant:hover {
    border-style: solid;
    background: var(--card);
  }
}

.vacant {
  background: transparent;
  border: 1.5px dashed var(--violet);
  border-color: color-mix(in srgb, var(--violet) 45%, transparent);
  color: var(--graphite);
}

.vacant .dot {
  background: transparent;
  border: 1.5px dashed var(--violet);
  border-color: color-mix(in srgb, var(--violet) 60%, transparent);
  color: var(--violet);
}

.who {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 700;
  white-space: nowrap;
}

.tag {
  /* 贴在座位右上角，不和付款状态挤一行 */
  position: absolute;
  top: -12px;
  right: 8px;
  white-space: nowrap;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--violet-fill);
  color: #fff;
  font-style: normal;
  font-size: 11px;
}

.tag.new {
  background: var(--sticker);
  color: var(--on-sticker);
  font-weight: 700;
}

.fresh .dot {
  animation: arrive 0.45s cubic-bezier(0.3, 1.5, 0.5, 1) both;
}
@keyframes arrive {
  from {
    transform: scale(0.3);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .fresh .dot {
    animation: none;
  }
}

.paid {
  color: var(--graphite);
}

.unpaid .paid {
  color: var(--warn);
}

/* 放得下时队伍号收到右上角，不单独占一行 */
@media (min-width: 45.0625em) {
  .panel {
    position: relative;
  }
  .headline {
    padding-right: 15em;
  }
  .foot {
    position: absolute;
    top: 15px;
    right: 16px;
  }
}

.foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  font-size: var(--t-xs);
  color: var(--graphite);
}

/* 座位在左，邀请按钮在右 */
@media (min-width: 37.5625em) {
  .panel {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 16px;
  }
  .headline,
  .gauge,
  .members:nth-last-child(2) {
    grid-column: 1 / -1;
  }
}
/* 按钮占了右边，座位窄一点，五人团才排得进一行 */
@media (min-width: 53.8125em) {
  .members:not(:nth-last-child(2)) {
    grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
  }
}
@media (min-width: 37.5625em) and (max-width: 45em) {
  .foot {
    grid-column: 1 / -1;
  }
}

@media (max-width: 37.5em) {
  .panel {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 8px;
    padding: 12px 14px;
  }
  .headline,
  .gauge,
  .foot {
    grid-column: 1 / -1;
  }
  .members {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: 10px 6px;
    font-size: var(--t-xs);
  }
  /* 人多时按钮放下面，座位每行五个 */
  .members.many {
    grid-column: 1 / -1;
    max-width: calc(5 * max(40px, 3em) + 4 * 8px);
    column-gap: 8px;
  }
  .members.many + .call {
    grid-column: 1 / -1;
  }
  .member,
  button.vacant {
    grid-template-columns: max(40px, 3em);
    justify-items: center;
    gap: 3px;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: none;
    text-align: center;
  }
  /* 圆点之间的空隙也能点到 */
  button.vacant::after {
    content: '';
    position: absolute;
    inset: -5px -4px;
  }
  /* 在手机的底色上垫白，才看得出是一格 */
  .more .dot,
  .more.unpaid .dot,
  .state-done .more .dot,
  .state-failed .more .dot {
    background: var(--card);
  }
  /* 下面就有邀请按钮 */
  .crowd .seat {
    display: none;
  }
  .dot {
    grid-row: auto;
    width: 38px;
    height: 38px;
  }
  /* 圆点里已经有“我”或编号；付没付款看实心空心，只有没付的才写字 */
  .who,
  .tag .long,
  .yes .word {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .paid {
    white-space: nowrap;
  }
  .tag {
    top: -5px;
    right: -6px;
    padding: 0 4px;
    font-size: 10px;
    line-height: 1.5;
  }
  /* 没有邀请按钮时，队伍号收到座位右边 */
  .members:nth-last-child(2):not(.many) + .foot {
    grid-column: auto;
    justify-self: end;
  }
}
/* 有邀请按钮时，队伍号收到第一行右边，不单独占一行 */
@media (min-width: 23.4em) and (max-width: 37.5em) {
  .state-open:has(.call) .headline {
    grid-column: 1;
  }
  .state-open .call ~ .foot {
    grid-row: 1;
    grid-column: 2;
    justify-self: end;
  }
}
/* 最窄的手机右边放不下队伍号 */
@media (max-width: 345px) {
  .members:nth-last-child(2) {
    grid-column: 1 / -1;
  }
  .members:nth-last-child(2):not(.many) + .foot {
    grid-column: 1 / -1;
    justify-self: start;
  }
}
/* 字号调得很大：座位横着排满一行，邀请按钮放下面，不把座位挤成一列 */
@media (max-width: 17.4em) {
  .members,
  .members + .call {
    grid-column: 1 / -1;
  }
}
</style>
