import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { AdminError } from '../src/api'
import { clearDrafts, keepDraft, takeDraft, useAutoDraft } from '../src/formDraft'

const box = new Map<string, string>()
vi.stubGlobal('sessionStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) })

afterEach(clearDrafts)

describe('登录失效时保留表单', () => {
  it('只在登录失效时记下，取一次就清掉，之后改表单不影响记下的内容', () => {
    const form = { name: '测试' }
    keepDraft('sku', new AdminError('登录已失效', 401), 'JJ-01', form)
    form.name = '改了'
    expect(takeDraft('sku')).toEqual({ id: 'JJ-01', form: { name: '测试' } })
    expect(takeDraft('sku')).toBeNull()
  })

  it('其他错误时表单还在屏幕上，不用记', () => {
    keepDraft('sku', new AdminError('无法连接服务', 0), null, { name: '测试' })
    expect(takeDraft('sku')).toBeNull()
  })

  it('主动退出后不留', () => {
    keepDraft('sku', new AdminError('登录已失效', 401), null, { name: '测试' })
    clearDrafts()
    expect(takeDraft('sku')).toBeNull()
  })
})

describe('页面被浏览器回收后接着填', () => {
  const setup = () => {
    const form = reactive({ goodsName: '' })
    const open = ref(true)
    const sent = ref(0)
    const scope = effectScope()
    scope.run(() => useAutoDraft('sku', form, { keep: () => open.value && !!form.goodsName, id: () => 'JJ-01', sent }))
    return { form, open, sent, scope }
  }

  it('边填边存，取一次就清掉；关掉表单就不留', async () => {
    const { form, open, sent, scope } = setup()
    form.goodsName = '五条悟'
    sent.value = 1
    await nextTick()
    expect(takeDraft('sku')).toEqual({ id: 'JJ-01', form: { goodsName: '五条悟' }, sent: 1 })
    expect(takeDraft('sku')).toBeNull()
    form.goodsName = '改了'
    await nextTick()
    open.value = false
    await nextTick()
    expect(takeDraft('sku')).toBeNull()
    scope.stop()
  })

  it('隔了半天以上的、坏掉的都不恢复', async () => {
    const { form, scope } = setup()
    form.goodsName = '五条悟'
    await nextTick()
    vi.useFakeTimers({ now: Date.now() + 13 * 3600_000 })
    expect(takeDraft('sku')).toBeNull()
    vi.useRealTimers()
    sessionStorage.setItem('toyspace.admin.draft.sku', '{坏')
    expect(takeDraft('sku')).toBeNull()
    scope.stop()
  })
})
