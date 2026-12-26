import { computed, reactive } from 'vue'

export interface Zoom {
  scale: number
  x: number
  y: number
}
interface Point {
  x: number
  y: number
}
interface Box {
  width: number
  height: number
}

export const MAX_SCALE = 3
export const TAP_SCALE = 2.2
/** 放大后按一次方向键移动多少 */
const PAN_STEP = 120

/** 照片边缘不离开屏幕边：放大后超出的部分才能拖，没超出的方向居中 */
export function clampZoom(z: Zoom, photo: Box, room: Box): Zoom {
  const scale = Math.min(MAX_SCALE, Math.max(1, z.scale))
  const limit = (v: number, size: number, space: number) => {
    const max = Math.max(0, (size * scale - space) / 2)
    return Math.min(max, Math.max(-max, v)) || 0
  }
  return { scale, x: limit(z.x, photo.width, room.width), y: limit(z.y, photo.height, room.height) }
}

/** 换倍数时，at（离照片原本中心的距离）下面的那一点留在原处 */
export function zoomAt(z: Zoom, scale: number, at: Point): Zoom {
  const k = scale / z.scale
  return { scale, x: at.x - (at.x - z.x) * k, y: at.y - (at.y - z.y) * k }
}

/** 滚轮转一下放大多少倍。触控板捏合也走滚轮事件（带 ctrlKey），每次的数很小，要灵敏些 */
export function wheelFactor(e: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>): number {
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
  return Math.exp(-Math.min(120, Math.max(-120, px)) * (e.ctrlKey ? 0.01 : 0.0022))
}

/**
 * 大图放大：双指捏合、双击、鼠标点一下、滚轮、按钮都能用，放大后单指或鼠标拖动。
 * 没放大时的单指滑动不管，留给翻页和下划关闭。
 */
export function usePhotoZoom(photo: () => HTMLElement | null | undefined, room: () => HTMLElement | null) {
  const zoom = reactive<Zoom>({ scale: 1, x: 0, y: 0 })
  const zoomed = computed(() => zoom.scale > 1.01)
  const pointers = new Map<number, Point>()
  let moved = false
  let pinched = false
  let lastTap: (Point & { at: number }) | null = null
  let lastClick: (Point & { at: number }) | null = null

  function set(next: Zoom) {
    const el = photo()
    const box = room()
    if (!el || !box) return reset()
    Object.assign(
      zoom,
      clampZoom(next, { width: el.offsetWidth, height: el.offsetHeight }, { width: box.clientWidth, height: box.clientHeight }),
    )
  }
  function reset() {
    Object.assign(zoom, { scale: 1, x: 0, y: 0 })
  }
  /**
   * 屏幕上的点换成离照片原本中心的距离。
   * 照片居中放在外框里，中心从外框算：连着滚时照片自己还在过渡动画里，量它会偏
   */
  function fromCenter(p: Point): Point {
    const frame = photo()?.parentElement
    if (!frame) return { x: 0, y: 0 }
    const r = frame.getBoundingClientRect()
    const css = getComputedStyle(frame)
    const pad = (side: 'Top' | 'Bottom' | 'Left' | 'Right') => parseFloat(css[`padding${side}`]) || 0
    return {
      x: p.x - (r.left + pad('Left') + r.right - pad('Right')) / 2,
      y: p.y - (r.top + pad('Top') + r.bottom - pad('Bottom')) / 2,
    }
  }
  function toggle(at?: Point) {
    if (zoomed.value) reset()
    else set(zoomAt(zoom, TAP_SCALE, at ? fromCenter(at) : { x: 0, y: 0 }))
  }
  function step(by: number) {
    set(zoomAt(zoom, Math.min(MAX_SCALE, Math.max(1, zoom.scale * by)), { x: 0, y: 0 }))
  }

  /** 方向键：看照片的那一边，照片往反方向走。已经到边、挪不动了返回 false */
  function pan(right: number, below: number): boolean {
    const { x, y } = zoom
    set({ ...zoom, x: x - right * PAN_STEP, y: y - below * PAN_STEP })
    return zoom.x !== x || zoom.y !== y
  }

  /** 上下滚是放大缩小，鼠标指着的地方不动；没放大时左右滚留给翻页 */
  function wheel(e: WheelEvent) {
    const sideways = !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)
    if (sideways && !zoomed.value) return
    e.preventDefault()
    if (sideways) set({ ...zoom, x: zoom.x - e.deltaX })
    else set(zoomAt(zoom, Math.min(MAX_SCALE, Math.max(1, zoom.scale * wheelFactor(e))), fromCenter({ x: e.clientX, y: e.clientY })))
  }

  function down(e: PointerEvent) {
    if (e.button) return
    if (!pointers.size) moved = pinched = false
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 2) pinched = true
    if (e.pointerType === 'mouse' && zoomed.value) (e.target as Element).setPointerCapture?.(e.pointerId)
  }
  /** 处理了就返回 true，翻页和下划关闭不用再管 */
  function move(e: PointerEvent): boolean {
    const before = pointers.get(e.pointerId)
    if (!before) return pinched
    const now = { x: e.clientX, y: e.clientY }
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1]
    if (other) {
      const gap = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y))
      const mid = (p: Point) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 })
      const a = mid(before)
      const b = mid(now)
      const next = zoomAt(zoom, Math.min(MAX_SCALE, Math.max(1, (zoom.scale * gap(now)) / gap(before))), fromCenter(a))
      set({ ...next, x: next.x + b.x - a.x, y: next.y + b.y - a.y })
      pointers.set(e.pointerId, now)
      return (moved = true)
    }
    if (!moved && Math.hypot(now.x - before.x, now.y - before.y) < 6) return pinched || zoomed.value
    moved = true
    if (!zoomed.value) return pinched
    set({ ...zoom, x: zoom.x + now.x - before.x, y: zoom.y + now.y - before.y })
    pointers.set(e.pointerId, now)
    return true
  }
  function up(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return
    if (e.type !== 'pointerup' || moved || pinched || e.target !== photo()) {
      lastTap = null
      return
    }
    const p = { x: e.clientX, y: e.clientY }
    if (e.pointerType === 'mouse') {
      // 习惯双击的人：第一下已经放大了，紧跟着的第二下不再缩回去
      const twice = !!lastClick && e.timeStamp - lastClick.at < 400 && Math.hypot(p.x - lastClick.x, p.y - lastClick.y) < 10
      lastClick = twice ? null : { ...p, at: e.timeStamp }
      if (!twice) toggle(p)
      return
    }
    if (lastTap && e.timeStamp - lastTap.at < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
      lastTap = null
      toggle(p)
    } else lastTap = { ...p, at: e.timeStamp }
  }

  return { zoom, zoomed, reset, toggle, step, pan, wheel, down, move, up, dragged: () => moved || pinched }
}
