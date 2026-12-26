import { describe, expect, it } from 'vitest'
import { clampZoom, zoomAt, wheelFactor, usePhotoZoom } from '@/composables/usePhotoZoom'

const photo = { width: 390, height: 567 }
const room = { width: 390, height: 844 }

describe('大图放大', () => {
  it('放大时手指下面的点不动', () => {
    const at = { x: 100, y: -80 }
    const z = zoomAt({ scale: 1, x: 0, y: 0 }, 2, at)
    // 原来在 at 的那一点，放大后的位置 = 平移 + 原位置 × 倍数
    expect([z.x + at.x * 2, z.y + at.y * 2]).toEqual([at.x, at.y])
  })

  it('拖不出照片边缘，没超出屏幕的方向居中，倍数有上下限', () => {
    expect(clampZoom({ scale: 2, x: 999, y: -999 }, photo, room)).toEqual({ scale: 2, x: 195, y: -145 })
    expect(clampZoom({ scale: 1.2, x: 10, y: 50 }, photo, room)).toEqual({ scale: 1.2, x: 10, y: 0 })
    expect(clampZoom({ scale: 9, x: 0, y: 0 }, photo, room).scale).toBe(3)
    expect(clampZoom({ scale: 0.4, x: 5, y: 5 }, photo, room)).toEqual({ scale: 1, x: 0, y: 0 })
  })
})

it('滚轮：往上放大、往下缩小，来回一下回到原来；猛转一下也不会一步到顶', () => {
  const at = (deltaY: number, ctrlKey = false, deltaMode = 0) => wheelFactor({ deltaY, deltaMode, ctrlKey })
  expect(at(-100)).toBeGreaterThan(1)
  expect(at(-100) * at(100)).toBeCloseTo(1)
  expect(at(-5000)).toBe(at(-120))
  expect(at(-3, false, 1)).toBeCloseTo(at(-48))
  expect(at(-5, true)).toBeGreaterThan(at(-5))
})

it('鼠标双击是放大，不会放大后马上又缩回去；隔一会儿再点一下才还原', () => {
  const frame = document.createElement('div')
  const img = document.createElement('img')
  frame.append(img)
  const photo = usePhotoZoom(() => img, () => frame)
  const click = (timeStamp: number) => {
    const e = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 50, target: img, timeStamp }
    photo.down({ ...e, type: 'pointerdown' } as unknown as PointerEvent)
    photo.up({ ...e, type: 'pointerup' } as unknown as PointerEvent)
  }
  click(1000)
  click(1150)
  expect(photo.zoomed.value).toBe(true)
  click(2000)
  expect(photo.zoomed.value).toBe(false)
})
