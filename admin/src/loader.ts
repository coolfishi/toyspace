import { onWake } from './onWake'
import { serverNow } from './serverClock'
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { cacheGeneration, recall, remember } from './pageCache'
import { shielded } from './router/doubleTap'

/** 顶栏上的“几点更新 · 刷新”，由当前页面登记 */
export const freshness = reactive<{
  at: number
  busy: boolean
  /** 换条件、翻页，正在等结果：顶上走一条进度线 */
  loading: boolean
  failed: boolean
  run: (() => unknown) | null
}>({
  at: 0,
  busy: false,
  loading: false,
  failed: false,
  run: null,
})

interface Options {
  /** 停在页面上时每隔多久悄悄更新一次；不填就只在回来时更新 */
  every?: number
  /** 离开多久再回来才更新 */
  stale?: number
  /** 整块报错时调用 */
  onError?: (e: unknown) => void
  /** 这次查询的唯一名字。给了就记住结果：再打开页面时先显示上次的，再悄悄更新 */
  cacheKey?: () => string
}

/**
 * 页面数据的加载：
 * - load：换条件、翻页时用，出错整块提示；
 * - 刚看过的页面再打开：先显示上次的结果，同时悄悄更新；
 * - 悄悄更新：放久了回来、点顶栏刷新时用，失败就留着原来的数据。
 * 连着点筛选时，先发的请求后回来也不会盖掉新结果。
 */
export function useLoader<T>(fetcher: () => Promise<T>, apply: (data: T) => void, options: Options = {}) {
  const loading = ref(true)
  const error = ref('')
  let seq = 0

  async function run(quiet: boolean) {
    const mine = ++seq
    const key = options.cacheKey?.()
    const born = cacheGeneration()
    if (quiet) freshness.busy = true
    else {
      loading.value = true
      freshness.loading = true
      error.value = ''
    }
    try {
      const data = await fetcher()
      if (mine !== seq) return
      if (key) remember(key, data, born)
      apply(data)
      // 等得着急又点了一下“下一页”“清除筛选”：这时手指底下已经换成了某一条，不能点进去
      if (!quiet) shielded()
      error.value = ''
      freshness.at = serverNow()
      freshness.failed = false
    } catch (e) {
      if (mine !== seq) return
      if (quiet && !error.value) freshness.failed = true
      else {
        error.value = e instanceof Error ? e.message : '请稍后再试。'
        options.onError?.(e)
      }
    } finally {
      if (mine === seq) {
        loading.value = false
        freshness.busy = false
        freshness.loading = false
      }
    }
  }

  /** 只有打开页面后的第一次用上次的结果；之后换条件、保存完重新加载都直接查 */
  let opening = true
  async function load() {
    const hit = opening && options.cacheKey ? recall<T>(options.cacheKey()) : undefined
    opening = false
    if (!hit) return run(false)
    apply(hit.data)
    loading.value = false
    error.value = ''
    // 记的时候用的是本机时间
    freshness.at = hit.at + serverNow() - Date.now()
    freshness.failed = false
    void run(true)
  }

  /** 丢掉还没回来的请求，回到什么都没查的状态 */
  function reset() {
    seq++
    loading.value = false
    error.value = ''
    Object.assign(freshness, { at: 0, busy: false, loading: false, failed: false })
  }

  const refresh = () => {
    // 正在换条件，结果马上就来，不用再查一遍
    if (loading.value) return Promise.resolve()
    // 还什么都没查（链路追踪的起始页）
    if (!freshness.at && !error.value) return Promise.resolve()
    return run(!error.value)
  }

  const { every = 0, stale = 60_000 } = options
  let timer = 0
  let leftAt = 0
  function onVisible() {
    if (document.hidden) {
      leftAt = Date.now()
      return
    }
    // 没加载出来时去换网络，几秒就回来了：回来就重试
    if (leftAt && Date.now() - leftAt >= (error.value ? 2_000 : stale)) refresh()
    leftAt = 0
  }
  let stopWake = () => {}
  const onOnline = () => {
    if (error.value || freshness.failed) refresh()
  }
  onMounted(() => {
    Object.assign(freshness, { at: 0, busy: false, loading: false, failed: false, run: refresh })
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    // 休眠醒来，或列表开着跨过了半夜（“今天、昨天”要重新分）
    stopWake = onWake(refresh, serverNow)
    if (every) timer = window.setInterval(() => !document.hidden && !error.value && refresh(), every)
  })
  onBeforeUnmount(() => {
    seq++
    if (freshness.run === refresh) Object.assign(freshness, { at: 0, busy: false, loading: false, failed: false, run: null })
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', onOnline)
    clearInterval(timer)
    stopWake()
  })

  return { loading, error, load, refresh, reset }
}
