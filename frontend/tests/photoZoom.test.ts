import { describe, expect, it } from 'vitest'
import { clampZoom, zoomAt } from '@/composables/usePhotoZoom'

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
