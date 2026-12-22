import { afterEach, describe, expect, it } from 'vitest'
import { AdminError } from '../src/api'
import { clearDrafts, keepDraft, takeDraft } from '../src/formDraft'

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
