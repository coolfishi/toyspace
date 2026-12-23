import { afterEach, describe, expect, it } from 'vitest'
import { clearLoginScene, QR_TTL_MS, readLoginScene, saveLoginScene, SCENE_LIFE_MS } from '@/utils/loginScene'

const at = 1_800_000_000_000
const scene = { sceneStr: 'ABC', ticket: 'tk', at }

describe('等扫码的二维码', () => {
  afterEach(() => window.sessionStorage.clear())

  it('页面重新加载后接着等，二维码刚过期的一小会儿也还能等到', () => {
    saveLoginScene(scene)
    expect(readLoginScene(at + 60_000)).toEqual(scene)
    expect(readLoginScene(at + QR_TTL_MS + 1000)).toEqual(scene)
    expect(readLoginScene(at + SCENE_LIFE_MS)).toBeNull()
  })

  it('登录后清掉；内容坏了或时间不对就当没有', () => {
    saveLoginScene(scene)
    expect(readLoginScene(at - 1000)).toBeNull()
    clearLoginScene()
    expect(readLoginScene(at)).toBeNull()
    window.sessionStorage.setItem('toyspace.loginScene', '{"sceneStr":1}')
    expect(readLoginScene(at)).toBeNull()
    window.sessionStorage.setItem('toyspace.loginScene', '坏的')
    expect(readLoginScene(at)).toBeNull()
  })
})
