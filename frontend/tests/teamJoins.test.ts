import { afterEach, describe, expect, it } from 'vitest'
import type { Order } from '@/types'
import { inviteText } from '@/utils/invite'
import { joinedSince, nextJoined, readJoined, saveJoined } from '@/utils/teamJoins'

const m = (label: string, paid = true, isMe = false) => ({ label, paid, isMe, isLeader: isMe })
const order = (orderId: string, members: ReturnType<typeof m>[], x: Partial<Order> = {}) =>
  ({ orderId, status: 'PAY_SUCCESS', team: { teamId: '1', state: 'open', targetCount: 5, members }, ...x }) as Order

describe('朋友加入了', () => {
  afterEach(() => window.localStorage.clear())
  const me = m('我', true, true)

  it('只算新付款的朋友：自己、没付款的、第一次见到的订单都不算', () => {
    const before = nextJoined({}, [order('1', [me]), order('2', [me, m('oF***1')])])
    expect(before).toEqual({ '1': [], '2': ['oF***1'] })
    const list = [order('1', [me, m('oF***2'), m('oF***3', false)]), order('2', [me, m('oF***1'), m('oF***1')]), order('3', [me, m('oF***9')])]
    expect(joinedSince(before, list).map((j) => [j.order.orderId, j.labels])).toEqual([
      ['1', ['oF***2']],
      ['2', ['oF***1']],
    ])
  })

  it('凑齐了走成团提示；没加载到的沿用', () => {
    expect(joinedSince({ '1': [] }, [order('1', [me, m('a')], { status: 'DEAL_DONE' })])).toEqual([])
    expect(nextJoined({ '1': [], '9': ['a'] }, [order('1', [me], { status: 'CLOSE' })])).toEqual({ '9': ['a'] })
  })

  it('存的内容坏了当没有', () => {
    saveJoined({ '1': ['a'] })
    expect(readJoined()).toEqual({ '1': ['a'] })
    window.localStorage.setItem(window.localStorage.key(0)!, '{"1":3}')
    expect(readJoined()).toEqual({})
  })
})

it('分享的话写明几人团、还差几个、几点截止', () => {
  const end = new Date(2026, 11, 23, 8, 5).getTime()
  expect(inviteText('五条悟', { targetCount: 3, lockCount: 1, validEndTime: end })).toBe('一起拼「五条悟」，3 人成团，还差 2 人，12 月 23 日 08:05 截止。')
  expect(inviteText('五条悟', { targetCount: 3, lockCount: 1, validEndTime: end, price: 169 })).toBe('一起拼「五条悟」，拼团价 ¥169，3 人成团，还差 2 人，12 月 23 日 08:05 截止。')
  expect(inviteText('五条悟')).toBe('一起拼「五条悟」，人齐就成团。')
})
