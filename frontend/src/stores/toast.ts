import { defineStore } from 'pinia'
import { ref } from 'vue'

/** 跟在提示后面的一个按钮，如“撤销”；点了提示就收起 */
export interface ToastAction {
  label: string
  run: () => void
}

export interface Toast {
  id: number
  text: string
  tone: 'info' | 'success' | 'error'
  action?: ToastAction
  about?: string
}

/** 停多久看字数：一句话读得完，出错的再多留一会儿 */
export function readingTime(text: string, tone: Toast['tone']) {
  return Math.min(9000, Math.max(3200, 1800 + text.length * 130)) + (tone === 'error' ? 1800 : 0)
}

export const useToastStore = defineStore('toast', () => {
  const items = ref<Toast[]>([])
  let seq = 0
  let held = false
  const timers = new Map<number, ReturnType<typeof setTimeout>>()

  function stop(id: number) {
    clearTimeout(timers.get(id))
    timers.delete(id)
  }
  function start(id: number, ms: number) {
    stop(id)
    timers.set(
      id,
      setTimeout(() => dismiss(id), ms),
    )
  }

  function dismiss(id: number) {
    items.value = items.value.filter((t) => t.id !== id)
    stop(id)
    // 最后一条关掉时鼠标不会再发“离开”
    if (!items.value.length) held = false
  }

  /** about：说的是哪件事，如“去付款”。重新去做这件事时把上次的结果收掉，不和新的摆在一起 */
  function clear(about: string) {
    items.value.filter((t) => t.about === about).forEach((t) => dismiss(t.id))
  }

  function show(text: string, tone: Toast['tone'] = 'info', action?: ToastAction, about?: string) {
    // 同一句话还在屏幕上：沿用那一条、重新计时，不叠两条也不闪
    const same = items.value.find((t) => t.text === text && t.tone === tone)
    const rest = items.value.filter((t) => t !== same).slice(-2)
    items.value.filter((t) => t !== same && !rest.includes(t)).forEach((t) => stop(t.id))
    const id = same?.id ?? ++seq
    items.value = [...rest, { id, text, tone, action, about }]
    // 要点的多留一会儿，来得及反应
    if (!held) start(id, readingTime(text, tone) + (action ? 3000 : 0))
  }

  /** 鼠标停在上面、手指按着或焦点在里面时，整组都不消失（只留一条的话，别的走了它会移位） */
  function hold() {
    held = true
    items.value.forEach((t) => stop(t.id))
  }
  function release() {
    if (!held) return
    held = false
    items.value.forEach((t) => start(t.id, 2000))
  }

  return { items, show, clear, dismiss, hold, release }
})
