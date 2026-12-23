export type ResendResult = 'success' | 'failed' | 'queued'

export interface ResendTally {
  done: number
  success: number
  queued: number
  failed: number
  /** 提前停下的原因；全部发完时没有 */
  stopped?: 'user' | 'unreachable' | 'error'
  /** stopped 为 error 时，接口给的说明 */
  message?: string
}

/** 连着这么多条都没送达，多半是对方服务没起来，再发也是白等 */
const GIVE_UP_AFTER = 3

/** 一条发完再发下一条，不会一下子压过去；请求本身出错就停，免得同一个错报很多遍 */
export async function resendAll<T>(
  tasks: T[],
  send: (t: T) => Promise<ResendResult>,
  opts: { cancelled: () => boolean; onProgress?: (t: ResendTally) => void },
): Promise<ResendTally> {
  const tally: ResendTally = { done: 0, success: 0, queued: 0, failed: 0 }
  let inRow = 0
  for (const t of tasks) {
    if (opts.cancelled()) return { ...tally, stopped: 'user' }
    let result: ResendResult
    try {
      result = await send(t)
    } catch (e) {
      return { ...tally, stopped: 'error', message: e instanceof Error ? e.message : '请稍后再试' }
    }
    tally.done++
    tally[result]++
    opts.onProgress?.({ ...tally })
    inRow = result === 'failed' ? inRow + 1 : 0
    if (inRow >= GIVE_UP_AFTER && tally.done < tasks.length) return { ...tally, stopped: 'unreachable' }
  }
  return tally
}

/** 一句话说清结果 */
export function tallyText(t: ResendTally, total: number): string {
  const parts = [t.success && `${t.success} 条已送达`, t.queued && `${t.queued} 条排到 0 点`, t.failed && `${t.failed} 条没送达`].filter(Boolean)
  const said = parts.join('，')
  if (!t.stopped) return said
  const rest = `还有 ${total - t.done} 条没发`
  if (t.stopped === 'unreachable') return `${said}。对方一直没有回应，先停下了，${rest}`
  if (t.stopped === 'error') return [said, `停在第 ${t.done + 1} 条：${t.message}`].filter(Boolean).join('，')
  return [said, `已停下，${rest}`].filter(Boolean).join('，')
}
