import { describe, expect, it } from 'vitest'
import { notifyNote, resendMode, undelivered } from '@/notifyStatus'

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
    expect(notifyNote(task(3))).toMatchObject({ effect: expect.stringContaining('已付款'), next: expect.stringContaining('手动重发') })
    expect(notifyNote(task(3, 'MQ', 6, 'trade_paid2refund'))?.effect).toContain('名额')
    expect(notifyNote(task(0))?.effect).toBe('')
    expect(notifyNote(task(1))).toBeNull()
    const three = { ...task(3), parameter_json: '{"outTradeNoList":["100000000001","100000000002","100000000003"]}' }
    expect(notifyNote(three)?.effect).toBe('队伍已成团，3 笔订单还停在“已付款”')
    // 同一笔订单不重复数；退单的不算在内
    const at = { create_time: '2026-12-22T10:00:00Z' }
    expect(undelivered([{ ...three, ...at }, { ...three, ...at }, { ...task(3, 'MQ', 6, 'trade_paid2refund'), ...at }])?.stuck).toBe(3)
  })
})

describe('一串没送达的合起来看', () => {
  const t = (notify_type: string, create_time: string) => ({ notify_type, create_time, notify_status: 3, notify_count: 6, notify_category: 'trade_settlement' })
  it('都发给同一处时说清楚，同一天只写一次日期', () => {
    expect(undelivered([t('HTTP', '2026-12-22T11:05:00+08:00'), t('HTTP', '2026-12-22T10:20:00+08:00')])).toEqual({
      stuck: 0,
      where: '点了马上发给商城',
      when: '12-22 10:20 到 11:05 产生',
      check: '先确认商城服务正常，再重发',
    })
  })
  it('两边都有就分开数；只有一条不用合起来说', () => {
    const r = undelivered([t('HTTP', '2026-12-21T10:20:00+08:00'), t('MQ', '2026-12-22T10:20:00+08:00'), t('MQ', '2026-12-22T10:20:00+08:00')])
    expect(r).toMatchObject({ where: '1 条马上发给商城，2 条 0 点发给消息队列', when: '12-21 到 12-22 产生' })
    expect(undelivered([t('MQ', '2026-12-22T10:20:00+08:00'), t('MQ', '2026-12-22T10:20:00+08:00')])?.where).toBe('点了排到 0 点，发给消息队列')
    expect(undelivered([t('MQ', '2026-12-22T10:20:00+08:00')])).toBeNull()
  })
})
