import { reactive } from 'vue'

type Tone = 'ok' | 'error'
export const toasts = reactive<{ id: number; text: string; tone: Tone }[]>([])
let seq = 0
const timers = new Map<number, ReturnType<typeof setTimeout>>()

/** 停多久看字数：一句话读得完，出错的再多留一会儿；和商城一致 */
export function readingTime(text: string, tone: Tone) {
  return Math.min(9000, Math.max(3200, 1800 + text.length * 130)) + (tone === 'error' ? 1800 : 0)
}

let held = false
function stop(id: number) {
  clearTimeout(timers.get(id))
  timers.delete(id)
}
function start(id: number, ms: number) {
  stop(id)
  timers.set(
    id,
    setTimeout(() => dismissToast(id), ms),
  )
}

/** 鼠标停在上面、手指按着或焦点在里面时，整组都不消失（只留一条的话，别的走了它会移位） */
export function holdToasts() {
  held = true
  toasts.forEach((t) => stop(t.id))
}
export function releaseToasts() {
  if (!held) return
  held = false
  toasts.forEach((t) => start(t.id, 2000))
}
export function dismissToast(id: number) {
  stop(id)
  const i = toasts.findIndex((t) => t.id === id)
  if (i >= 0) toasts.splice(i, 1)
  // 最后一条关掉时鼠标不会再发“离开”
  if (!toasts.length) held = false
}

export function toast(text: string, tone: Tone = 'ok') {
  // 同一句话还在屏幕上：沿用那一条、重新计时，不叠两条也不闪；最多留三条
  const same = toasts.findIndex((t) => t.text === text && t.tone === tone)
  const id = same >= 0 ? toasts[same].id : ++seq
  if (same >= 0) toasts.splice(same, 1)
  while (toasts.length > 2) dismissToast(toasts[0].id)
  toasts.push({ id, text, tone })
  if (!held) start(id, readingTime(text, tone))
}
