import { defineStore } from 'pinia'
import { onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useBackOnline } from '@/composables/useBackOnline'
import { api } from '@/services'
import { readAwaited, settledSince } from '@/utils/orderNews'
import { useSessionStore } from './session'

const EVERY_MS = 60_000

/**
 * 导航“订单”上的小标记：等着的订单有了结果（成团、退款）还没去看。
 * 只有真的有订单在等时才查，最多一分钟一次；进了订单页就由那边说，不再标。
 */
export const useOrderBadgeStore = defineStore('orderBadge', () => {
  const session = useSessionStore()
  const route = useRoute()
  const count = ref(0)
  let checkedAt = 0
  let round = 0

  async function check() {
    const user = session.user
    const onOrders = route.path === '/orders'
    if (!user || onOrders) {
      round++
      count.value = 0
      return
    }
    // 别的标签页可能已经看过，每次都重新读
    if (!Object.keys(readAwaited()).length) {
      count.value = 0
      return
    }
    if (document.hidden || Date.now() - checkedAt < EVERY_MS - 1000) return
    checkedAt = Date.now()
    const mine = ++round
    try {
      const page = await api.listOrders(user, null, 20)
      if (mine === round) count.value = settledSince(readAwaited(), page.orders, true).length
    } catch {
      /* 查不到就不标，登录失效也留给用户自己操作时再说 */
    }
  }

  const timer = setInterval(check, EVERY_MS)
  watch([() => route.path, () => session.user?.userId], ([path, id], old) => {
    // 刚从订单页出来或换了账号，下次马上可以查
    if (old && (old[0] === '/orders' || id !== old[1])) checkedAt = path === '/orders' ? checkedAt : 0
    check()
  }, { immediate: true })
  document.addEventListener('visibilitychange', check)
  useBackOnline(check)
  onScopeDispose(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', check)
  })

  return { count }
})
