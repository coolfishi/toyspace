import { serverNow } from './serverClock'
import { api } from '@/api'
import type { ResendResult } from '@/resendAll'
import { toast } from '@/toast'

export const sendNotify = async (id: number) => (await api<{ result: ResendResult }>(`/notify-tasks/${id}/retry`, { method: 'POST' })).result

/** 重发一条并说明结果；通知任务页和链路追踪共用 */
export async function resendOne(id: number) {
  const result = await sendNotify(id)
  const about = `notify${id}`
  if (result === 'success') toast('已重新发送，对方已确认收到', 'ok', undefined, about)
  else if (result === 'queued') toast('已排队，0 点会重新发送', 'ok', undefined, about)
  else toast('还是没有送达，0 点会自动再试', 'error', undefined, about)
  return result
}

/** 发完把这条改成新的样子，和后台记的一致：真发了一次才加次数，没送达的回到待重试 */
export function settle(t: { notify_status: number; notify_count: number; update_time?: string }, result: ResendResult) {
  t.notify_status = result === 'success' ? 1 : 2
  if (result !== 'queued') t.notify_count++
  t.update_time = new Date(serverNow()).toISOString()
}
