/**
 * 刚看过的页面数据，只放在内存里：切回来先显示上次的内容，同时在后台更新。
 * 退出登录、有任何改动（非 GET 请求）时全部作废，刷新页面也就没了。
 */
const MAX_AGE = 5 * 60_000
const MAX_ENTRIES = 30

/** 每次作废加一 */
let generation = 0
const entries = new Map<string, { data: unknown; at: number }>()

export function recall<T>(key: string): { data: T; at: number } | undefined {
  const hit = entries.get(key)
  if (!hit) return undefined
  if (Date.now() - hit.at > MAX_AGE) {
    entries.delete(key)
    return undefined
  }
  return hit as { data: T; at: number }
}

/** born：发请求时的 cacheGeneration()；这期间作废过的话，结果可能是改动前的，不记 */
export function remember(key: string, data: unknown, born: number) {
  if (born !== generation) return
  entries.delete(key)
  entries.set(key, { data, at: Date.now() })
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!)
}

export const cacheGeneration = () => generation

export function forgetAll() {
  generation++
  entries.clear()
}
