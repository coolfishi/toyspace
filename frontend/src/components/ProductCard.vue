<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { appConfig } from '@/config/env'
import { categoryName } from '@/data/products'
import { recallPrice, recallShut } from '@/utils/pageCache'
import type { Product } from '@/types'
import { characterName, formatPrice } from '@/utils/format'

const props = defineProps<{ product: Product }>()
const isDemo = appConfig.mode === 'demo'
const cover = computed(() => props.product.images[0])
/** 正式模式要登录后一件一件查价：看过的写上刚查到的价，没看过的请人点进去看 */
const route = useRoute()
const price = computed(() => {
  if (isDemo) return props.product.demoPrice
  // 换一件商品看时，刚看过的那件跟着写上
  void route.path
  return recallPrice(props.product.id)
})
const shut = computed(() => {
  if (isDemo) return false
  void route.path
  return recallShut(props.product.id)
})
/** 带角分或四位数的价格，贴纸上字号小一些 */
const longPrice = computed(() => !!price.value && formatPrice(price.value.group).length > 4)
// 卡片上只留尺寸，括号里的说明在商品页看
const size = computed(() => props.product.size.replace(/（.*?）/g, ''))
</script>

<template>
  <article class="exhibit">
    <!-- 手办盒：顶部作品色条写系列名，中间开窗露出手办，侧边竖排作品名，拼团价贴纸压在窗口右下角，不挡手办的脸 -->
    <RouterLink :to="`/products/${product.id}`" class="box" :class="product.category">
      <p class="box-top">
        <span class="line">{{ product.line }}</span>
        <span v-if="isDemo" class="target">{{ product.demoTarget }} 人团</span>
      </p>
      <div class="window">
        <img :src="cover.src" :style="{ backgroundImage: cover.preview }" :alt="cover.alt" width="550" height="800" loading="lazy" />
      </div>
      <p class="side" aria-hidden="true">{{ categoryName(product.category) }}</p>
      <div class="nameplate">
        <h3 class="name" :title="product.name">{{ characterName(product) }}</h3>
        <p v-if="price" class="was">
          单买 <s class="num">¥{{ formatPrice(price.original) }}</s>
          <span v-if="price.original > price.group" class="save">省 ¥{{ formatPrice(price.original - price.group) }}</span>
        </p>
        <p v-else class="was">{{ size }}</p>
      </div>
      <p class="sticker" :class="{ shut }">
        <template v-if="price">
          <span class="wide">拼团价</span>
          <span class="narrow">{{ isDemo ? `${product.demoTarget} 人团` : '拼团价' }}</span>
          <b class="num" :class="{ long: longPrice }">¥{{ formatPrice(price.group) }}</b>
        </template>
        <!-- 刚点进去看过，现在没有活动 -->
        <template v-else-if="shut">
          <b class="more">暂无</b>
          <span class="see">拼团</span>
        </template>
        <!-- 还没看过的，货架上不写数字 -->
        <template v-else>
          <b class="more">拼团</b>
          <span class="see">看价格</span>
        </template>
      </p>
    </RouterLink>
  </article>
</template>

<style scoped>
/* 盒子大小由所在格子决定（主视觉三盒、货架、手机两列），所以按容器宽度适配 */
.exhibit {
  container-type: inline-size;
  height: 100%;
}

.box {
  --series: var(--naruto);
  --series-fg: var(--on-sticker);
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 32px;
  grid-template-rows: auto 1fr auto;
  height: 100%;
  border-radius: 12px;
  background: var(--card);
  box-shadow: var(--shadow-box);
  text-decoration: none;
  transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.25s;
}

.box.jjk {
  --series: var(--jjk);
  --series-fg: #fff;
}

.box-top {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 14px;
  border-radius: 12px 12px 0 0;
  background: var(--series);
  color: var(--series-fg);
  font-size: var(--t-xs);
  font-weight: 700;
  line-height: 1.5;
}

.target {
  flex: none;
}

.line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-line);
  font-weight: 400;
  font-size: 0.95rem;
  letter-spacing: 0.04em;
}

/* 开窗：官方图是 11:16 竖版棚拍，窗口略矮，按 cover 裁切 */
.window {
  position: relative;
  margin: 10px 0 0 10px;
  border-radius: 14px;
  overflow: hidden;
  background: var(--bar);
}

.window img {
  width: 100%;
  height: 100%;
  /* 手机货架收矮一点，一屏排得下两行（HomeView） */
  aspect-ratio: var(--cover, 11 / 14);
  object-fit: cover;
  background-size: cover;
  object-position: center 30%;
  background-position: center 30%;
  transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}

/* 吸塑窗的反光，悬停时从左扫到右 */
.window::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.2) 30% 42%, transparent 42% 46%, rgba(255, 255, 255, 0.12) 46% 50%, transparent 50%);
  background-size: 250% 100%;
  background-position: 88% 0;
  transition: background-position 0.7s cubic-bezier(0.2, 0.8, 0.2, 1);
  pointer-events: none;
}

.side {
  grid-row: 2 / 4;
  grid-column: 2;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  margin-top: 16px;
  writing-mode: vertical-rl;
  font-family: var(--font-display);
  font-size: min(1.0625rem, 22px);
  letter-spacing: 0.3em;
  /* 掺一点墨色，橙字在白底上才看得清 */
  color: color-mix(in srgb, var(--series) 75%, var(--ink));
}

.nameplate {
  grid-row: 3;
  grid-column: 1;
  padding: 12px 84px 16px 14px;
  margin-right: -32px;
}

.name {
  font-size: 1.625rem;
  line-height: 1.2;
}

.was {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 6px;
  margin-top: 2px;
  font-size: var(--t-xs);
  color: var(--graphite);
}

.was s {
  font-size: 0.95rem;
}

.save {
  color: var(--danger);
  font-weight: 700;
}

/* 拼团价贴纸：黄色爆炸贴。贴纸大小固定，里面的字最多放大到不出边 */
.sticker {
  position: absolute;
  z-index: 1;
  right: 8px;
  bottom: 28px;
  display: grid;
  place-content: center;
  width: 92px;
  height: 92px;
  background: var(--sticker);
  color: var(--on-sticker);
  text-align: center;
  line-height: 1.05;
  transform: rotate(10deg);
  transition: transform 0.3s cubic-bezier(0.3, 1.8, 0.5, 1);
  clip-path: polygon(50% 0, 61% 12%, 76% 6%, 79% 22%, 94% 25%, 89% 40%, 100% 50%, 89% 60%, 94% 75%, 79% 78%, 76% 94%, 61% 88%, 50% 100%, 39% 88%, 24% 94%, 21% 78%, 6% 75%, 11% 60%, 0 50%, 11% 40%, 6% 25%, 21% 22%, 24% 6%, 39% 12%);
}

.sticker span {
  font-size: min(0.75rem, 15px);
  font-weight: 900;
}

.sticker.shut {
  background: var(--plinth-deep);
  color: var(--ink);
  color: var(--graphite);
}

.sticker .narrow {
  display: none;
}

.sticker b {
  font-size: min(1.75rem, 32px);
  font-weight: 400;
}

.sticker b.long {
  font-size: min(1.25rem, 22px);
}

.sticker .more {
  font-family: var(--font-display);
  font-size: min(1.75rem, 32px);
  line-height: 1;
}

.sticker .see {
  margin-top: 2px;
}

@media (hover: hover) {
  .box:hover {
    transform: translateY(-6px);
    box-shadow: 0 1px 0 rgba(22, 26, 58, 0.06), 0 26px 34px -18px rgba(22, 26, 58, 0.5);
  }
  .box:hover .window img {
    transform: scale(1.04);
  }
  .box:hover .window::after {
    background-position: 0 0;
  }
  .box:hover .sticker {
    transform: rotate(-4deg) scale(1.08);
  }
}

.box:active {
  transform: scale(0.98);
}

/* 手机两列、主视觉三盒 */
@container (max-width: 240px) {
  .box {
    grid-template-columns: minmax(0, 1fr) 8px;
  }
  .side {
    display: none;
  }
  /* 色条放不下人数，写到贴纸上 */
  .target,
  .sticker .wide {
    display: none;
  }
  .sticker .narrow {
    display: inline;
  }
  .box-top {
    padding: 5px 10px;
  }
  .line {
    font-size: clamp(0.6875rem, 8.4cqi, 0.95rem);
  }
  .window {
    margin: 8px 0 0 8px;
    border-radius: 10px;
  }
  .nameplate {
    margin-right: 0;
    padding: 8px 4px 12px 10px;
  }
  .name {
    font-size: clamp(0.9375rem, 12cqi, 1.375rem);
  }
  .sticker {
    right: 2px;
    bottom: 54px;
    width: clamp(54px, 42cqi, 76px);
    height: clamp(54px, 42cqi, 76px);
  }
  .sticker span {
    font-size: min(0.625rem, 12px);
  }
  .sticker b {
    font-size: min(clamp(1rem, 12cqi, 1.375rem), max(16px, 13cqi));
  }
  .sticker b.long {
    font-size: min(clamp(0.6875rem, 7cqi, 0.9375rem), max(11px, 9cqi));
  }
  .sticker .more {
    font-size: min(clamp(1.0625rem, 14cqi, 1.5rem), max(17px, 14cqi));
  }
}

/* 不支持容器查询的旧系统（iOS 16 以前）：手机上的窄卡片用固定字号兜底 */
@supports not (container-type: inline-size) {
  @media (max-width: 35em) {
    .box {
      grid-template-columns: minmax(0, 1fr) 8px;
    }
    .side,
    .target,
    .sticker .wide {
      display: none;
    }
    .sticker .narrow {
      display: inline;
    }
    .box-top {
      padding: 5px 10px;
    }
    .line {
      font-size: 0.8125rem;
    }
    .window {
      margin: 8px 0 0 8px;
      border-radius: 10px;
    }
    .nameplate {
      margin-right: 0;
      padding: 8px 4px 12px 10px;
    }
    .name {
      font-size: 1.125rem;
    }
    .sticker {
      right: 2px;
      bottom: 54px;
      width: 62px;
      height: 62px;
    }
    .sticker span {
      font-size: 0.625rem;
    }
    .sticker b,
    .sticker .more {
      font-size: 1.0625rem;
    }
  }
}

@container (max-width: 150px) {
  .was {
    display: none;
  }
  .sticker {
    bottom: 26px;
  }
}

/* 字号调大后名字会折行、占满整行：贴纸挪到照片下沿，不挡名字（贴纸按照片那一格定位） */
@container (max-width: 5.45em) {
  .nameplate {
    padding-right: 6px;
  }
  .sticker {
    grid-row: 2 / 3;
    grid-column: 1 / -1;
    bottom: -6px;
  }
}
</style>
