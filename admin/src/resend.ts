import { api } from '@/api'
import type { ResendResult } from '@/resendAll'
import { toast } from '@/toast'

export const sendNotify = async (id: number) => (await api<{ result: ResendResult }>(`/notify-tasks/${id}/retry`, { method: 'POST' })).result

/** 重发一条并说明结果；通知任务页和链路追踪共用 */
export async function resendOne(id: number) {
  const result = await sendNotify(id)
  if (result === 'success') toast('已重新发送，对方已确认收到')
  else if (result === 'queued') toast('已排队，0 点会重新发送')
  else toast('还是没有送达，0 点会自动再试', 'error')
}
