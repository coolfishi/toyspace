import { onBeforeUnmount, onMounted, onScopeDispose, shallowReactive, watch, type Ref } from 'vue'
import { AdminError, session } from './api'
import { toast } from './toast'

interface Draft<T> {
  id: string | number | null
  form: T
  /** 点过保存还没等到结果：同名的有这么多条时，就是已经建好了；0 是没点过 */
  sent?: number
}

// 只放在内存里：重新登录不刷新页面，够用；关掉标签页或主动退出就没了
const drafts = shallowReactive(new Map<string, Draft<object>>())

export const hasDraft = () => drafts.size > 0

export function clearDrafts() {
  drafts.clear()
  for (const key of KEYS) drop(key)
}

// 手机上切去别的应用，浏览器常会把页面回收掉；边填边存在这个标签页里，回来接着填
const KEYS = ['sku', 'activity', 'discount'] as const
export type DraftKey = (typeof KEYS)[number]
const slot = (key: string) => `toyspace.admin.draft.${key}`
/** 隔太久的不恢复：价格、活动多半已经变了 */
const KEEP_MS = 12 * 3600_000

function drop(key: string) {
  try {
    sessionStorage.removeItem(slot(key))
  } catch {
    /* 存不了就只在页面没被回收时有用 */
  }
}

function stored<T extends object>(key: string): Draft<T> | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(slot(key)) ?? 'null') as (Draft<T> & { at: number }) | null
    return raw?.form && typeof raw.form === 'object' && Date.now() - raw.at < KEEP_MS ? { id: raw.id, form: raw.form, sent: raw.sent } : null
  } catch {
    return null
  }
}

/** 表单开着、改过，就一直存着最新的样子；存好、放弃或去了别的页面就删掉 */
export function useAutoDraft(key: DraftKey, form: object, from: { keep: () => boolean; id: () => string | number | null; sent: Ref<number> }) {
  watch(
    () => (from.keep() ? JSON.stringify({ id: from.id(), form, sent: from.sent.value }) : ''),
    (now) => {
      if (!now) return drop(key)
      try {
        sessionStorage.setItem(slot(key), JSON.stringify({ ...JSON.parse(now), at: Date.now() }))
      } catch {
        /* 同上 */
      }
    },
  )
  // 登录失效被带走的留着，重新登录还要用
  onScopeDispose(() => drafts.has(key) || drop(key))
}

/** 保存时登录失效，会被带去登录页，表单跟着消失；先记下来 */
export function keepDraft(key: DraftKey, error: unknown, id: string | number | null, form: object) {
  if (error instanceof AdminError && error.status === 401) drafts.set(key, { id, form: { ...form } })
}

export function takeDraft<T extends object>(key: DraftKey): Draft<T> | null {
  const draft = (drafts.get(key) as Draft<T> | undefined) ?? stored<T>(key)
  drafts.delete(key)
  drop(key)
  return draft
}

/** 重新登录回到页面、列表加载完以后，把表单按原样打开 */
export function useDrafts(load: () => Promise<void>, reopen: () => boolean) {
  let gone = false
  onBeforeUnmount(() => (gone = true))
  onMounted(async () => {
    await load()
    // 登录失效、还没跳到登录页的一瞬间页面会重挂一次，这时不能把草稿取走
    if (gone || !session.token) return
    if (reopen()) toast('已恢复刚才没保存的内容，请核对后再保存')
  })
}
