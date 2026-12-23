import { describe, expect, it } from 'vitest'
import { notifyNote, resendMode } from '@/notifyStatus'

const task = (notify_status: number, notify_type = 'HTTP', notify_count = 1, notify_category = 'trade_settlement') => ({
  notify_status,
  notify_type,
  notify_count,
  notify_category,
})

describe('通知任务要不要人处理', () => {
  it('HTTP 没送达就能马上重发', () => {
    expect(resendMode(task(0))).toBe('now')
    expect(resendMode(task(2))).toBe('now')
    expect(resendMode(task(3))).toBe('now')
    expect(resendMode(task(1))).toBeNull()
  })

  it('MQ 只有停止重试后才需要点，点了是排队', () => {
    expect(resendMode(task(3, 'MQ'))).toBe('queue')
    expect(resendMode(task(2, 'MQ'))).toBeNull()
    expect(resendMode(task(0, 'MQ'))).toBeNull()
  })

  it('待重试写还剩几次，手动排回来的至少还有 1 次', () => {
    expect(notifyNote(task(2, 'HTTP', 3))?.next).toContain('还剩 3 次')
    expect(notifyNote(task(2, 'MQ', 6))?.next).toContain('还剩 1 次')
  })

  it('写清没送达的影响；已送达不写', () => {
    expect(notifyNote(task(3))).toMatchObject({ effect: expect.stringContaining('支付完成'), next: expect.stringContaining('手动重发') })
    expect(notifyNote(task(3, 'MQ', 6, 'trade_paid2refund'))?.effect).toContain('名额')
    expect(notifyNote(task(0))?.effect).toBe('')
    expect(notifyNote(task(1))).toBeNull()
  })
})
