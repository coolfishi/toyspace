/**
 * 刚看过的页面内容，只放在内存里：返回时先显示上次的，同时在后台换成最新的。
 * 下单、付款、退单、登录和退出时全部作废，刷新页面也就没了。
 */
const MAX_AGE = 5 * 60_000

const entries = new Map<string, { data: unknown; at: number }>()

export function recall<T>(key: string): T | undefined {
  const hit = entries.get(key)
  if (!hit) return undefined
  if (Date.now() - hit.at > MAX_AGE) {
    entries.delete(key)
    return undefined
  }
  return hit.data as T
}

export function remember(key: string, data: unknown) {
  entries.set(key, { data, at: Date.now() })
}

export function forgetAll() {
  entries.clear()
}
