<script setup lang="ts">
import { computed } from 'vue'
import { useInvite } from '@/composables/useInvite'
import { findProduct } from '@/data/products'
import type { Order } from '@/types'
import { characterName, endsSoon, formatCountdown } from '@/utils/format'

/** 首页主视觉里的“我的团”：开过团的人回来，不用去订单里找，一眼看到还差几人，当场接着喊人 */
const props = defineProps<{ order: Order; /** 一共有几个团在等 */ count: number; /** 还剩几分钟付款；付过了不传 */ payMinutes?: number; now: number }>()

const invite = useInvite()
const product = computed(() => findProduct(props.order.productId ?? ''))
const team = computed(() => props.order.team!)
const left = computed(() => team.value.validEndTime - props.now)
</script>

<template>
  <div v-if="product" class="mine" role="group" aria-label="我的拼团">
    <RouterLink to="/orders" class="go">
      <img :src="product.images[0].src" :style="{ backgroundImage: product.images[0].preview }" alt="" width="52" height="60" />
      <span class="text">
        <strong>{{ characterName(product) }} <span class="lack">{{ payMinutes ? '等你付款' : `还差 ${team.targetCount - team.lockCount} 人` }}</span></strong>
        <span class="time" :class="{ soon: payMinutes ? payMinutes <= 5 : endsSoon(left) }">
          <template v-if="payMinutes">还剩 <b class="num">{{ payMinutes }}</b> 分钟</template>
          <template v-else>剩余 <b class="num">{{ formatCountdown(left) }}</b></template>
          <span v-if="count > 1" class="more">，共 {{ count }} 个团</span>
        </span>
      </span>
    </RouterLink>
    <RouterLink v-if="payMinutes" to="/orders" class="btn btn-primary btn-small">去付款</RouterLink>
    <button v-else type="button" class="btn btn-primary btn-small" @click="invite(product.id, team.teamId, { ...team, price: order.payAmount })">邀请朋友</button>
  </div>
</template>

<style scoped>
.mine {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 27rem;
  padding: 6px 12px 6px 6px;
  border-radius: 14px;
  background: var(--card);
  box-shadow: var(--shadow-box);
  animation: in 0.25s ease-out both;
}

@keyframes in {
  from {
    opacity: 0;
  }
}

.go {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

img {
  flex: none;
  width: 52px;
  height: 60px;
  border-radius: 9px;
  background: var(--bar) center 15% / cover;
  object-fit: cover;
  object-position: center 15%;
}

.text {
  display: grid;
  min-width: 0;
  line-height: 1.45;
}

strong {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  font-weight: 900;
}

.lack {
  color: var(--violet);
  white-space: nowrap;
}

.time {
  color: var(--graphite);
  font-size: var(--t-sm);
}

.time b {
  color: var(--ink);
  font-weight: 400;
}

.soon,
.soon b {
  color: var(--danger);
}

.more {
  white-space: nowrap;
}

.btn {
  flex: none;
  min-height: 44px;
  padding-inline: 14px;
}

/* 放不下时先舍小图和团数，名字、人数、时间各占一行 */
@media (max-width: 22.5em), (max-width: 45em) and (max-height: 500px) and (orientation: landscape) {
  .mine {
    padding-left: 14px;
  }
  img,
  .more {
    display: none;
  }
}
</style>
