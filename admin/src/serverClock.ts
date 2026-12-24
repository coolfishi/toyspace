import { computed, onScopeDispose, ref } from 'vue'

/**
 * 以服务器的时间为准。活动几点结束、付款多久、有没有到期，和服务器给的时间比，电脑自己的钟快了慢了
 * 会把好好的单子说成卡住了。接口的回信头里带着服务器的时间，拿来算出差多少。
 */
const offset = ref(0)
/** 差得不多当作没差：回信路上要花时间，头里也只精确到秒 */
const IGNORE_MS = 30_000

/** 每次收到接口的回信都对一次 */
export function syncClock(headers: Headers, received = Date.now()) {
  // 缓存里拿出来的是当时的时间，不能用
  if (headers.has('age')) return
  const at = Date.parse(headers.get('date') ?? '')
  if (Number.isNaN(at)) return
  const diff = at - received
  offset.value = Math.abs(diff) > IGNORE_MS ? diff : 0
}

/** 和服务器给的时间比较时用它，不直接用 Date.now() */
export const serverNow = () => Date.now() + offset.value

/** 一直开着的页面，半分钟走一下；第一次收到回信对准时也马上跟着变 */
export function useServerNow() {
  const tick = ref(Date.now())
  const timer = window.setInterval(() => (tick.value = Date.now()), 30_000)
  onScopeDispose(() => window.clearInterval(timer))
  return computed(() => tick.value + offset.value)
}
