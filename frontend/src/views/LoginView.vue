<script setup lang="ts">
import { isWechat } from '@/utils/wechat'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBackOnline } from '@/composables/useBackOnline'
import { RETRY_AWAY_MS, useFreshOnReturn } from '@/composables/useFreshOnReturn'
import { useLocalNow } from '@/composables/useNow'
import { usePolling } from '@/composables/usePolling'
import { api, errorMessage, isApiError } from '@/services'
import { useSessionStore } from '@/stores/session'
import { useToastStore } from '@/stores/toast'
import type { User } from '@/types'
import { artPreview, findProduct } from '@/data/products'
import { asset } from '@/utils/asset'
import { characterName } from '@/utils/format'
import { peekIntent, safeRedirect } from '@/utils/intent'
import { invitedTeamId } from '@/utils/invite'
import { MIN_AWAY_MS, scanBack } from '@/utils/scanBack'
import { clearLoginScene, newSceneStr, QR_TTL_MS, readLoginScene, saveLoginScene, SCENE_LIFE_MS, sceneTag, type LoginScene } from '@/utils/loginScene'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const toast = useToastStore()

const isDemo = api.mode === 'demo'
const redirect = computed(() => safeRedirect(route.query.redirect))
// 从哪件商品过来，就放哪件的特写
const fromProduct = computed(() => findProduct(/^\/products\/([\w-]+)/.exec(redirect.value)?.[1] ?? ''))
// 朋友的邀请链接：回去就是加入那个团
const invited = computed(() => !!fromProduct.value && !!invitedTeamId(new URL(redirect.value, window.location.origin).searchParams.get('team')))
/** 点了参团、开团才来登录的：回去接着确认 */
const intent = computed(() => (fromProduct.value ? peekIntent(fromProduct.value.id) : null))
const toOrders = computed(() => /^\/orders\b/.test(redirect.value))
/** 付完款跳回来，却开在支付宝里或别的浏览器，那里没登录：先让人安心，别又付一次。参数谁都能写，不说“已付款” */
const afterPay = computed(() => toOrders.value && !!new URL(redirect.value, window.location.origin).searchParams.get('out_trade_no'))
// 各张特写里脸的高低不同，手机上横幅很扁，要对准脸
const facePosition: Record<string, string> = { 'NR-01': '15%', 'NR-02': '10%', 'NR-03': '38%', 'JJ-01': '13%', 'JJ-02': '16%', 'JJ-03': '9%' }
const artId = computed(() => fromProduct.value?.id ?? 'JJ-01')

const busy = ref(false)
const error = ref('')

function finish(user: User) {
  clearLoginScene()
  session.login(user)
  // 回到朋友的团时加入按钮就在页面顶部，接着确认下单时弹窗会打开，提示条会盖住它们；右上角变成“退出”已经看得出登录了
  if (!invited.value && !intent.value) toast.show(`已登录：${user.displayName}`, 'success')
  // 就是从那一页点过来的：退回去，停在原来的位置，也不多留一条重复的浏览记录
  if (window.history.state?.back === redirect.value) router.back()
  else router.replace(redirect.value)
}

async function demoLogin() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    finish(await api.demoLogin())
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}

// 真实模式：微信扫码。在手机微信里打开时可以直接长按识别
const touch = !!window.matchMedia?.('(pointer: coarse)').matches
const inWechat = isWechat() && touch
const OPEN = '打开微信'
/** 手机浏览器：点一下直接切到微信。平板上多半没装，不给 */
const canOpenWechat = touch && !inWechat && Math.min(window.screen.width, window.screen.height) < 600
const steps = inWechat
  ? ['长按二维码，选“识别图中二维码”', '回到这个页面，会自动登录']
  : touch
    ? // 手机上没法扫自己的屏幕
      ['截屏，存下这个二维码', '打开微信，用“扫一扫”从相册选这张截图', '回到这里，会自动登录']
    : ['打开手机微信“扫一扫”', '扫上面的二维码', '网页会自动登录']
const qrState = ref<'loading' | 'ready' | 'expired' | 'error' | 'unavailable'>('loading')
const qrSrc = ref('')
/** 图片要再从微信取一次，没出来之前也算在取，不留一个空框 */
const qrShown = ref(false)
const fetching = computed(() => qrState.value === 'loading' || (qrState.value === 'ready' && !qrShown.value))
/** 几秒还没取到，和别的页面一样说一声 */
const slow = ref(false)
let slowTimer: ReturnType<typeof setTimeout> | undefined
watch(
  fetching,
  (on) => {
    slow.value = false
    clearTimeout(slowTimer)
    if (on && !isDemo) slowTimer = setTimeout(() => (slow.value = true), 4000)
  },
  { immediate: true },
)
const scene = ref<LoginScene | null>(null)
/** 连着两次没连上才说，偶尔一次不打扰 */
const misses = ref(0)
const now = useLocalNow()
// now 一秒一跳，会比刚取到的二维码早一点，封顶免得显示成 6 分钟
const secondsLeft = computed(() => (scene.value ? Math.max(0, Math.ceil(Math.min(QR_TTL_MS, scene.value.at + QR_TTL_MS - now.value) / 1000)) : 0))
/** 手机上要切到微信去扫：切回来还没登录上时说一声，别让人干等 */
const returnedAt = ref(0)
let leftAt = 0
function onVisible() {
  if (!touch || qrState.value !== 'ready') return
  if (document.hidden) leftAt = Date.now()
  else if (leftAt && Date.now() - leftAt >= MIN_AWAY_MS) {
    returnedAt.value = Date.now()
    showQr()
  }
}
const qrBox = ref<HTMLElement | null>(null)
/** 小屏要往下滑才点得到“打开微信”：切回来时把二维码带回屏幕里，结果和“重新截屏”都看得到 */
function showQr() {
  const box = qrBox.value
  const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
  if (!box || box.getBoundingClientRect().top >= header) return
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: box.getBoundingClientRect().top + window.scrollY - Math.max(0, header) - 12, behavior: smooth ? 'smooth' : 'auto' })
}
const back = computed(() => scanBack(returnedAt.value, now.value))
let expireTimer: ReturnType<typeof setTimeout> | undefined

/** 电脑上看不出人扫了没有：等得久了，说说扫完没反应怎么办 */
const stuck = computed(() => !touch && qrState.value === 'ready' && qrShown.value && misses.value < 2 && !!scene.value && now.value - scene.value.at >= 40_000)

const tag = computed(() => sceneTag(fromProduct.value?.id, invited.value))

const poller = usePolling(async () => {
  const s = scene.value
  if (!s) return true
  let user: User | null
  try {
    user = await api.wechatCheckLogin(s.ticket, s.sceneStr)
  } catch {
    if (s === scene.value) misses.value += 1
    return false
  }
  // 等结果时换过二维码了，旧的不算
  if (s !== scene.value) return false
  misses.value = 0
  if (user) {
    finish(user)
    return true
  }
  // 二维码过期后再多等一会儿：最后几秒扫的，微信里已经说登录成功了
  return Date.now() - s.at >= SCENE_LIFE_MS
}, 3000)

/** 显示二维码并开始等；resumed 是页面重新加载后接着等，先马上查一次 */
function wait(s: LoginScene, resumed = false) {
  scene.value = s
  misses.value = 0
  qrShown.value = false
  qrSrc.value = `https://mp.weixin.qq.com/cgi-bin/showqrcode?ticket=${encodeURIComponent(s.ticket)}`
  const left = s.at + QR_TTL_MS - Date.now()
  qrState.value = left > 0 ? 'ready' : 'expired'
  poller.start(resumed)
  if (left > 0) expireTimer = setTimeout(() => qrState.value === 'ready' && !session.isLoggedIn && (qrState.value = 'expired'), left)
}

async function loadQr() {
  poller.stop()
  clearTimeout(expireTimer)
  clearLoginScene()
  scene.value = null
  returnedAt.value = 0
  leftAt = 0
  qrState.value = 'loading'
  error.value = ''
  try {
    const sceneStr = newSceneStr(tag.value)
    const ticket = await api.wechatQrTicket(sceneStr)
    const s = { sceneStr, ticket, at: Date.now() }
    saveLoginScene(s)
    wait(s)
  } catch (e) {
    // 服务端还没配置微信公众号：不是临时故障，不提示重试
    if (isApiError(e) && e.code === 'WECHAT_UNCONFIGURED') {
      qrState.value = 'unavailable'
      return
    }
    error.value = errorMessage(e)
    qrState.value = 'error'
  }
}
/** 自己点的换新：点过的按钮随即没了，焦点交给二维码框，不掉回页面开头 */
async function renewQr() {
  void loadQr()
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) qrBox.value?.focus({ preventScroll: true })
}
// 断网时没加载出来的，网络恢复后自己再取一次
useBackOnline(() => {
  if (!isDemo && qrState.value === 'error') loadQr()
})
useFreshOnReturn(() => !isDemo && qrState.value === 'error' && loadQr(), RETRY_AWAY_MS)

// 过期后离开过，再回来直接换好新的；刚过期的那一分钟还可能登录上，不换
useFreshOnReturn(() => {
  if (!isDemo && qrState.value === 'expired' && scene.value && Date.now() - scene.value.at >= SCENE_LIFE_MS) loadQr()
}, RETRY_AWAY_MS)

// 二维码图片来自微信，接口成功但图片没加载出来时同样提示重试
function onQrImageError() {
  poller.stop()
  clearLoginScene()
  error.value = '请检查网络后重试。'
  qrState.value = 'error'
}

// 横屏手机上二维码和文字左右排，用类名而不用 :has，旧系统也认识
const showsQr = computed(() => !isDemo && qrState.value !== 'unavailable')

onMounted(() => {
  if (isDemo) return
  const saved = readLoginScene()
  document.addEventListener('visibilitychange', onVisible)
  // 换了一件商品再来登录的重新取一张，免得公众号回的是上一件的图
  if (saved && saved.sceneStr.slice(24) === tag.value) {
    wait(saved, true)
    // 切去微信时浏览器把页面收走了，回来是重新打开的，一样算切回来
    if (touch) returnedAt.value = Date.now()
  } else loadQr()
})
onBeforeUnmount(() => {
  clearTimeout(slowTimer)
  clearTimeout(expireTimer)
  document.removeEventListener('visibilitychange', onVisible)
})
</script>

<template>
  <section class="container login">
    <div class="card" :class="{ live: !isDemo }">
      <div class="art" :class="{ short: !isDemo, slim: !isDemo && inWechat }" aria-hidden="true">
        <img :src="asset(`art/${artId}-3.webp`)" :style="{ '--face': facePosition[artId], backgroundImage: artPreview(`${artId}-3`) }" alt="" width="550" height="800" />
      </div>

      <div class="panel" :class="{ 'with-qr': showsQr }">
        <h1>登录玩集</h1>
        <p class="lead">
          <template v-if="fromProduct && invited && intent?.type === 'join'">登录后接着加入朋友的“{{ characterName(fromProduct) }}”拼团，确认后再下单。</template>
          <template v-else-if="fromProduct && invited">登录后回到朋友发来的“{{ characterName(fromProduct) }}”。</template>
          <template v-else-if="fromProduct && intent">登录后接着{{ { join: '加入', open: '发起', single: '购买' }[intent.type] }}“{{ characterName(fromProduct) }}”{{ intent.type === 'single' ? '' : '的拼团' }}，确认后再下单。</template>
          <template v-else-if="fromProduct">登录后回到“{{ characterName(fromProduct) }}”，确认后再下单。</template>
          <template v-else-if="afterPay"><b>刚付完款？不用再付一次。</b>回到下单时的浏览器就能看到结果，也可以在这里登录查看。</template>
          <template v-else-if="toOrders">登录后就能看到你的订单和拼团进度。</template>
          <template v-else>登录后可以开团、参团和查看订单。</template>
        </p>

        <div v-if="isDemo" class="method">
          <div class="account">
            <p class="acc-name">体验账号：体验玩家</p>
            <p class="acc-note">演示专用账号，订单只保存在这台设备上，可随时在页面顶部重置。</p>
          </div>
          <button type="button" class="btn btn-primary btn-block" :disabled="busy" :aria-busy="busy" @click="demoLogin">
            <span v-if="busy" class="spinner" aria-hidden="true" />
            {{ busy ? '正在登录' : '用体验账号登录' }}
          </button>
        </div>

        <div v-else-if="qrState === 'unavailable'" class="method">
          <div class="account">
            <p class="acc-name">微信登录暂未开通</p>
            <p class="acc-note">商城正在接入微信公众号，开通后就可以扫码登录下单。现在可以先在演示站体验完整的拼团流程，演示站的订单不会真实扣款。</p>
          </div>
          <a :href="asset('demo/')" class="btn btn-primary btn-block">打开演示站</a>
        </div>

        <div v-else class="method with-qr">
          <div ref="qrBox" class="qr" tabindex="-1" role="group" aria-label="微信登录二维码">
            <img v-if="qrState === 'ready' || qrState === 'expired'" :src="qrSrc" alt="用微信扫一扫登录" width="220" height="220" :class="{ pending: !qrShown }" @load="qrShown = true" @error="onQrImageError" />
            <span v-if="fetching" class="spinner" aria-hidden="true" />
            <div v-if="qrState === 'expired'" class="qr-mask">
              <p>二维码已过期</p>
              <button type="button" class="btn btn-primary btn-small" @click="renewQr">刷新二维码</button>
            </div>
            <div v-else-if="qrState === 'error'" class="qr-mask none">
              <p>没有加载出来</p>
              <button type="button" class="btn btn-primary btn-small" @click="renewQr">重新获取</button>
            </div>
          </div>
          <!-- 这一行和下面的步骤一直都在，正在扫的时候二维码不会挪位置 -->
          <p v-if="qrState === 'error'" class="qr-state bad" role="alert">{{ error }}</p>
          <p v-else-if="fetching && !back && misses < 2" class="qr-state" :class="{ calm: !slow }" role="status">{{ slow ? '网络有点慢，还在取' : '正在取二维码' }}<button v-if="slow && qrState === 'ready'" type="button" class="swap" @click="renewQr">换一个</button></p>
          <p v-else-if="qrState === 'expired'" class="qr-state">刷新后要重新扫一次</p>
          <p v-else-if="misses >= 2" class="qr-state" role="status">没连上服务器，恢复后自动接着等。</p>
          <p v-else-if="secondsLeft <= 60" class="qr-state">二维码 {{ secondsLeft }} 秒后过期<button type="button" class="swap" @click="renewQr">换一个</button></p>
          <p v-else-if="back === 'checking'" class="qr-state calm" role="status">正在确认有没有登录</p>
          <p v-else-if="back === 'missed'" class="qr-state" role="status">{{ inWechat ? '没登录上？再长按识别一次' : '没登录上？重新截屏再扫一次' }}</p>
          <p v-else class="qr-state calm">二维码 {{ Math.ceil(secondsLeft / 60) }} 分钟后过期</p>
          <div class="qr-tip">
            <ol class="steps">
              <li v-for="step in steps" :key="step">
                <span v-if="canOpenWechat && step.startsWith(OPEN)"><a href="weixin://" class="swap">{{ OPEN }}</a>{{ step.slice(OPEN.length) }}</span>
                <template v-else>{{ step }}</template>
              </li>
            </ol>
            <!-- 换了一句，占的行数不变，二维码不挪 -->
            <p v-if="stuck" class="other">扫了没反应？确认微信里点了“关注”，或<button type="button" class="swap" @click="renewQr">换一个</button></p>
            <p v-else class="other">第一次要先关注公众号。<template v-if="touch && !inWechat">用另一台手机扫也行。</template></p>
          </div>
        </div>

        <p v-if="error && isDemo" class="error" role="alert">{{ error }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 一张大卡片：左边手办特写，右边登录 */
.login {
  padding-top: clamp(16px, 4vw, 48px);
}

.card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  max-width: 980px;
  margin-inline: auto;
  border-radius: var(--r-dialog);
  background: var(--card);
  box-shadow: var(--shadow-box);
  overflow: hidden;
}

.art {
  position: relative;
  min-height: 560px;
  background: var(--bar);
}

.art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background-size: cover;
  object-position: center 15%;
  background-position: center 15%;
}

.panel {
  align-self: center;
  padding: clamp(28px, 5vw, 64px);
}

h1 {
  /* 字号调大时标题仍是一行，二维码才留得在第一屏 */
  font-size: min(clamp(2.75rem, 5vw, 4rem), 14.5vw);
}

.lead {
  margin-top: 10px;
  color: var(--graphite);
}

.lead b {
  display: block;
  color: var(--ink);
}

.method {
  display: grid;
  gap: 16px;
  margin-top: 28px;
}

.account {
  padding: 18px 20px;
  border-radius: var(--r-plinth);
  background: var(--violet-mist);
}

.acc-name {
  font-weight: 700;
}

.acc-note {
  margin-top: 4px;
  font-size: var(--t-sm);
  color: var(--graphite);
}

.qr {
  position: relative;
  display: grid;
  place-items: center;
  width: 240px;
  height: 240px;
  border-radius: var(--r-plinth);
  background: #fff;
  border: 1.5px solid var(--line);
}

.qr img {
  width: 220px;
  height: 220px;
}

.qr img,
.qr .spinner {
  grid-area: 1 / 1;
}

.qr img.pending {
  visibility: hidden;
}

.qr .spinner {
  width: 28px;
  height: 28px;
  color: var(--jjk);
}

.qr-mask {
  position: absolute;
  /* 连边框一起盖住，四角不漏白边 */
  inset: -1.5px;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 10px;
  padding: 8px;
  text-align: center;
  line-height: 1.4;
  /* 框还在，提示和按钮不悬在空白里 */
  border: 1.5px solid var(--line);
  border-radius: inherit;
  background: var(--veil);
  font-weight: 700;
}
/* 没取到：里面本来就没有东西，铺一层浅底 */
.qr-mask.none {
  border: 1.5px dashed var(--graphite);
  background: var(--sunk);
}

.qr-tip {
  padding: 14px 16px;
  border-radius: var(--r-plinth);
  background: var(--violet-mist);
  font-size: var(--t-sm);
  color: var(--graphite);
}

/* 状态做成小标签，颜色跟着状态走 */
.qr-state {
  justify-self: start;
  padding: 3px 12px;
  /* 折成两行时也不是个椭圆 */
  border-radius: 14px;
  background: var(--warn-bg);
  color: var(--warn);
  font-size: var(--t-sm);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.other .swap {
  margin-left: 2px;
}

.qr-state.bad {
  background: var(--danger-bg);
  color: var(--danger);
}

.qr-state.calm {
  background: var(--ok-bg);
  color: var(--ok);
}

.swap {
  position: relative;
  margin-left: 10px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--violet);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

/* 点击区域外扩，视觉大小不变 */
.swap::after {
  content: '';
  position: absolute;
  inset: -12px -10px;
}

.steps {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
  color: var(--ink);
  text-align: left;
}

.steps li {
  display: grid;
  grid-template-columns: min(1.375rem, 36px) minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  counter-increment: step;
}

.steps .swap {
  margin-left: 0;
  font-weight: 700;
}

.steps li::before {
  content: counter(step);
  display: grid;
  place-items: center;
  width: min(1.375rem, 36px);
  height: min(1.375rem, 36px);
  border-radius: 50%;
  background: var(--sticker);
  color: var(--on-sticker);
  font-family: var(--font-num);
  font-size: min(0.8125rem, 21px);
}

.other {
  margin-top: 8px;
  text-align: left;
}

.error {
  margin-top: 16px;
  padding: 10px 14px;
  border-radius: var(--r-field);
  background: var(--danger-bg);
  color: var(--danger);
  font-size: var(--t-sm);
}

@media (max-width: 47.5em) {
  .card {
    grid-template-columns: 1fr;
  }
  .art {
    min-height: 0;
    aspect-ratio: 16 / 11;
  }
  /* 二维码要在第一屏里完整露出来 */
  .art.short {
    aspect-ratio: 16 / 6;
  }
  /* 微信里顶部多一条换浏览器的提醒，照片再压扁些 */
  .art.short.slim {
    aspect-ratio: 16 / 4.4;
  }
  .art img {
    object-position: center calc(var(--face, 12%) * 0.7);
    background-position: center calc(var(--face, 12%) * 0.7);
  }
  .art.short img {
    object-position: center var(--face, 13%);
    background-position: center var(--face, 13%);
  }
  .panel {
    padding: 24px 20px 28px;
  }
  .method {
    margin-top: 20px;
  }
  .qr,
  .qr-state {
    justify-self: center;
  }
  .method.with-qr {
    gap: 12px;
  }
  /* 手机上不加底色，步骤才能完整留在第一屏 */
  .qr-tip {
    padding: 0;
    background: none;
  }
}
/* 展开的折叠屏、小平板竖着拿：二维码在左、步骤在右，整张卡片都在第一屏 */
@media (min-width: 40em) and (max-width: 47.5em) and (orientation: portrait) {
  .method.with-qr {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: 1fr auto auto 1fr;
    column-gap: 28px;
  }
  .with-qr .qr {
    grid-row: 1 / -1;
  }
  .with-qr .qr-state {
    grid-area: 2 / 2;
    justify-self: start;
  }
  .with-qr .qr-tip {
    grid-area: 3 / 2;
  }
}
/* 演示登录：矮屏和小平板先压扁照片，再矮就不放，登录按钮始终在第一屏 */
@media (max-width: 47.5em) and (max-height: 720px), (min-width: 32.5em) and (max-width: 47.5em) {
  .art:not(.short) {
    aspect-ratio: 16 / 6;
  }
  .art:not(.short) img {
    object-position: center var(--face, 13%);
    background-position: center var(--face, 13%);
  }
}
@media (max-width: 47.5em) and (max-height: 640px) and (orientation: portrait) {
  .qr {
    width: 196px;
    height: 196px;
  }
  .qr img {
    width: 180px;
    height: 180px;
  }
}
@media (max-width: 47.5em) and (max-height: 640px) {
  .art:not(.short) {
    display: none;
  }
}
/* 矮一些的手机不放照片，二维码和步骤都在第一屏 */
@media (max-width: 47.5em) and (max-height: 760px) {
  .art.short {
    display: none;
  }
}

/* 手机横屏：压掉上下留白，登录按钮留在第一屏 */
@media (max-height: 500px) and (orientation: landscape) {
  .login {
    padding-top: 12px;
  }
  .art {
    min-height: 0;
  }
  .panel {
    padding: 16px 28px 20px;
  }
  h1 {
    font-size: 2.25rem;
  }
  .lead {
    margin-top: 4px;
    font-size: var(--t-sm);
  }
  .method {
    gap: 12px;
    margin-top: 12px;
  }
  .account {
    padding: 10px 14px;
  }
  /* 加载失败时按钮放到提示右边，不被底部导航压住 */
  /* 二维码完整露出，说明放到右边 */
  .method.with-qr {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
  }
  .qr {
    width: 196px;
    height: 196px;
  }
  .qr img {
    width: 180px;
    height: 180px;
  }
  .qr-state {
    justify-self: start;
  }
  /* 横屏太矮，说明不加底色，省下留白 */
  .qr-tip {
    padding: 0;
    background: none;
  }
}

/* 横屏手机放不下照片、二维码和步骤三样，只留登录；演示登录没有二维码，宽一些的横屏还放得下照片 */
@media (max-width: 51.25em) and (max-height: 500px) and (orientation: landscape) {
  .art:not(.short) {
    display: none;
  }
  .card {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 60em) and (max-height: 500px) and (orientation: landscape) {
  .card.live {
    grid-template-columns: 1fr;
    max-width: 640px;
  }
  .art.short {
    display: none;
  }
  /* 二维码在左，标题和说明在右 */
  .panel.with-qr {
    position: relative;
    align-content: center;
    min-height: 212px;
    padding: 10px 24px 10px 224px;
  }
  .panel.with-qr .method {
    display: block;
  }
  .panel.with-qr .qr-state {
    width: fit-content;
    margin-bottom: 6px;
    padding-block: 0;
  }
  .panel.with-qr .other {
    margin-top: 4px;
  }
  .panel .qr {
    position: absolute;
    top: 8px;
    left: 12px;
  }
}
@media (max-height: 345px) and (max-width: 60em) and (orientation: landscape) {
  .panel.with-qr {
    min-height: 190px;
  }
  .panel .qr {
    width: 174px;
    height: 174px;
  }
  .panel .qr img {
    width: 158px;
    height: 158px;
  }
}
</style>
