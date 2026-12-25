import { describe, expect, it, vi } from 'vitest'
import { AdminError } from '../src/api'
import { safeCreate, safeEdit, safeRemove, sameForm } from '../src/safeSave'

const lost = () => Promise.reject(new AdminError('x', 0, true))
const old = { id: 1, name: '五条悟 2 人团' }
const made = { id: 2, name: '五条悟 2 人团' }

describe('新增时没等到结果', () => {
  it('列表里多出同名的一条就当建好了；原来就有的同名不算', async () => {
    await expect(safeCreate(async () => [old, made]).run(made.name, [1], lost)).resolves.toBeUndefined()
    await expect(safeCreate(async () => [old]).run(made.name, [1], lost)).rejects.toThrow('还没有')
  })
  it('当时查不了：再点保存先核对，建好了就不再提交', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('断网')).mockResolvedValue([old, made])
    const post = vi.fn(lost)
    const c = safeCreate(list)
    await expect(c.run(made.name, [1], post)).rejects.toThrow('可能已经创建')
    // 列表这时已经刷新过，也不能把新的那条当成原来就有的
    await expect(c.run(made.name, [1, 2], post)).resolves.toBeUndefined()
    expect(post).toHaveBeenCalledTimes(1)
  })
  it('服务器明确拒绝时原样报错，不去核对', async () => {
    const list = vi.fn()
    await expect(safeCreate(list).run('a', [], () => Promise.reject(new AdminError('商品 ID 已存在。', 400)))).rejects.toThrow('已存在')
    expect(list).not.toHaveBeenCalled()
  })
})

describe('编辑时没等到结果', () => {
  it('已经改成了就当存好；没改成请再点；查不了就说清楚', async () => {
    await expect(safeEdit(lost, async () => true)).resolves.toBeUndefined()
    await expect(safeEdit(lost, async () => false)).rejects.toThrow('还没改成')
    await expect(safeEdit(lost, () => Promise.reject(new Error('断网')))).rejects.toThrow('不会重复')
  })
  it('服务器明确拒绝时原样报错，不去核对', async () => {
    const look = vi.fn()
    await expect(safeEdit(() => Promise.reject(new AdminError('填得不对', 400)), look)).rejects.toThrow('填得不对')
    expect(look).not.toHaveBeenCalled()
  })
  it('比较时不分数字和文字，也不管前后空格', () => {
    expect(sameForm({ target: 3, name: '两人团', desc: null }, { target: '3', name: ' 两人团 ', desc: '' })).toBe(true)
    expect(sameForm({ target: 3 }, { target: '2' })).toBe(false)
  })
})

describe('删除时没等到结果', () => {
  it('列表里没有了就当删好了；还在就请再点一次；查不了就说清楚', async () => {
    await expect(safeRemove(lost, async () => false)).resolves.toBeUndefined()
    await expect(safeRemove(lost, async () => true)).rejects.toThrow('还没删掉')
    await expect(safeRemove(lost, () => Promise.reject(new Error('断网')))).rejects.toThrow('可能已经删掉')
  })
  it('服务器明确拒绝时原样报错', async () => {
    await expect(safeRemove(() => Promise.reject(new AdminError('还有活动在用', 400)), async () => false)).rejects.toThrow('还有活动')
  })
})
