import { describe, expect, it } from 'vitest'
import { settle } from '../src/resend'

describe('重发一条之后', () => {
  it('和后台记的一致', () => {
    const after = (result: 'success' | 'failed' | 'queued') => {
      const t = { notify_status: 3, notify_count: 6 }
      settle(t, result)
      return [t.notify_status, t.notify_count]
    }
    expect(after('success')).toEqual([1, 7])
    expect(after('failed')).toEqual([2, 7])
    expect(after('queued')).toEqual([2, 6])
  })
})
