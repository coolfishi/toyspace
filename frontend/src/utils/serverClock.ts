/**
 * 以服务器的时间为准。拼团几点结束、付款时限都是服务器定的，手机自己的钟快了慢了，
 * 会把还在拼的团说成结束了。接口的回信头里带着服务器的时间，拿来算出差多少。
 */
let offset = 0
/** 差得不多当作没差：回信路上要花时间，头里也只精确到秒 */
const IGNORE_MS = 30_000

/** 每次收到商城接口的回信都对一次 */
export function syncClock(headers: Headers, received = Date.now()) {
  // 缓存里拿出来的是当时的时间，不能用
  if (headers.has('age')) return
  const at = Date.parse(headers.get('date') ?? '')
  if (Number.isNaN(at)) return
  const diff = at - received
  offset = Math.abs(diff) > IGNORE_MS ? diff : 0
}

/** 和服务器给的时间比较时用它，不直接用 Date.now() */
export const serverNow = () => Date.now() + offset
