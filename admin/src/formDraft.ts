import { onBeforeUnmount, onMounted, shallowReactive } from 'vue'
import { AdminError, session } from './api'
import { toast } from './toast'

interface Draft<T> {
  id: string | number | null
  form: T
}

// 只放在内存里：重新登录不刷新页面，够用；关掉标签页或主动退出就没了
const drafts = shallowReactive(new Map<string, Draft<object>>())

export const hasDraft = () => drafts.size > 0

export function clearDrafts() {
  drafts.clear()
}

/** 保存时登录失效，会被带去登录页，表单跟着消失；先记下来 */
export function keepDraft(key: string, error: unknown, id: string | number | null, form: object) {
  if (error instanceof AdminError && error.status === 401) drafts.set(key, { id, form: { ...form } })
}

export function takeDraft<T extends object>(key: string): Draft<T> | null {
  const draft = drafts.get(key)
  drafts.delete(key)
  return (draft as Draft<T> | undefined) ?? null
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
