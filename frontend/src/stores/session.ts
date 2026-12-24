import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'
import { appConfig } from '@/config/env'
import type { User } from '@/types'
import { forgetAll } from '@/utils/pageCache'

// 演示账号与真实账号分别存储，切换模式不会串号
export const SESSION_KEY = appConfig.mode === 'demo' ? 'toyspace.demo.session' : 'toyspace.live.session'

function readSession(): User | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as User
    return parsed && typeof parsed.userId === 'string' ? parsed : null
  } catch {
    return null
  }
}

/** 别的标签页动了登录：退出了、登录了，或换成了另一个账号 */
export type SessionShift = 'out' | 'in' | 'switch'

export const useSessionStore = defineStore('session', () => {
  const user = ref<User | null>(readSession())
  const isLoggedIn = computed(() => user.value !== null)

  /** 存不进去的（隐私模式）只在这一页登录，不和别的页面对 */
  let stored = true
  const shift = ref<{ kind: SessionShift } | null>(null)

  function login(next: User) {
    forgetAll()
    user.value = next
    stored = true
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(next))
    } catch {
      stored = false
    }
  }

  function logout() {
    forgetAll()
    user.value = null
    stored = true
    try {
      window.localStorage.removeItem(SESSION_KEY)
    } catch {
      /* ignore */
    }
  }

  /** 和存着的对一次，免得这一页还拿着已经退出的账号 */
  function sync() {
    if (!stored) return
    const next = readSession()
    const before = user.value
    if (next?.userId === before?.userId) {
      // 同一个账号重新登录过：换上新令牌，页面不用动
      if (next && next.token !== before?.token) user.value = next
      return
    }
    forgetAll()
    user.value = next
    shift.value = { kind: !next ? 'out' : before ? 'switch' : 'in' }
  }
  const onStorage = (e: StorageEvent) => (e.key === null || e.key === SESSION_KEY) && sync()
  // 睡着的页面、后退缓存里的页面收不到通知，醒来时补一次
  const onWake = () => document.hidden || sync()
  window.addEventListener('storage', onStorage)
  window.addEventListener('pageshow', onWake)
  document.addEventListener('visibilitychange', onWake)
  onScopeDispose(() => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('pageshow', onWake)
    document.removeEventListener('visibilitychange', onWake)
  })

  return { shift, user, isLoggedIn, login, logout }
})
