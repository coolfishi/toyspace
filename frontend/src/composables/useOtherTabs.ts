import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session'
import { useToastStore } from '@/stores/toast'
import { safeRedirect } from '@/utils/intent'
import { clearLoginScene } from '@/utils/loginScene'

const SAY = {
  out: () => '已在另一个页面退出登录',
  in: (name: string) => `已在另一个页面登录：${name}`,
  switch: (name: string) => `已在另一个页面换成：${name}`,
}

/**
 * 同时开着几个标签页时，别的页面退出、登录或换了账号，这一页跟着变。
 * 返回的数用作页面的 key：变了就按新账号重新打开这一页，不留上个账号的订单和开着的弹窗。
 */
export function useOtherTabs() {
  const session = useSessionStore()
  const toast = useToastStore()
  const router = useRouter()
  const round = ref(0)

  /** 多半是在后台变的，切回来才说，不然提示早就没了 */
  let waiting = false
  function say() {
    waiting = false
    if (session.shift) toast.show(SAY[session.shift.kind](session.user?.displayName ?? ''))
  }
  function sayWhenSeen() {
    if (!document.hidden) return say()
    if (waiting) return
    waiting = true
    document.addEventListener('visibilitychange', say, { once: true })
  }

  watch(
    () => session.shift,
    (shift) => {
      if (!shift) return
      const at = router.currentRoute.value
      if (shift.kind === 'out' && at.meta.requiresAuth) {
        router.replace({ name: 'login', query: { redirect: at.fullPath } })
      } else if (at.name === 'login' && session.user) {
        // 正等着扫码：别处登录好了，照样回到原来要去的地方
        clearLoginScene()
        router.replace(safeRedirect(at.query.redirect))
      } else if (at.name === 'orders' || at.name === 'product') {
        round.value += 1
      }
      sayWhenSeen()
    },
  )
  return round
}
