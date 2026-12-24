import { onScopeDispose, readonly, ref } from 'vue'
import { serverNow } from '@/utils/serverClock'

/** 同一个钟的倒计时共用一个 1 秒节拍，无订阅者时自动停止 */
function ticking(read: () => number) {
  const now = ref(read())
  let subscribers = 0
  let timer: ReturnType<typeof setInterval> | null = null

  return () => {
    subscribers += 1
    if (!timer) {
      now.value = read()
      timer = setInterval(() => (now.value = read()), 1000)
    }
    onScopeDispose(() => {
      subscribers -= 1
      if (subscribers <= 0 && timer) {
        clearInterval(timer)
        timer = null
        subscribers = 0
      }
    })
    return readonly(now)
  }
}

/** 服务器的现在：拼团倒计时、付款时限 */
export const useNow = ticking(serverNow)
/** 这台设备的现在：起点也是本机记下的（登录二维码） */
export const useLocalNow = ticking(() => Date.now())
