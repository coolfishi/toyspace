/** 存储被浏览器禁用时先记在内存里：刷新后不保留，但页面照常能用 */
export function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, String(value)),
  }
}

/** 有的浏览器设置下，光是读 window.localStorage 就会报错 */
export function safeLocalStorage(): Storage {
  try {
    return window.localStorage ?? memoryStorage()
  } catch {
    return memoryStorage()
  }
}
