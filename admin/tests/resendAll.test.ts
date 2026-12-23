import { describe, expect, it } from 'vitest'
import { resendAll, tallyText, type ResendResult } from '@/resendAll'

const run = (results: (ResendResult | Error)[], cancelled = () => false) => {
  const sent: number[] = []
  const send = async (i: number) => {
    sent.push(i)
    const r = results[i]
    if (r instanceof Error) throw r
    return r
  }
  return resendAll(results.map((_, i) => i), send, { cancelled }).then((tally) => ({ tally, sent }))
}

describe('全部重发', () => {
  it('一条条发完，分别计数', async () => {
    const { tally } = await run(['success', 'queued', 'failed', 'success'])
    expect(tallyText(tally, 4)).toBe('2 条已送达，1 条排到 0 点，1 条没送达')
  })
  it('连着三条没送达就停，不一直等', async () => {
    const { tally, sent } = await run(['success', 'failed', 'failed', 'failed', 'success'])
    expect(sent).toHaveLength(4)
    expect(tallyText(tally, 5)).toBe('1 条已送达，3 条没送达。对方一直没有回应，先停下了，还有 1 条没发')
  })
  it('最后三条没送达不算提前停下', async () => {
    expect((await run(['failed', 'failed', 'failed'])).tally.stopped).toBeUndefined()
  })
  it('请求出错就停，写明原因', async () => {
    const { tally, sent } = await run([new Error('网络不通'), 'success'])
    expect(sent).toEqual([0])
    expect(tallyText(tally, 2)).toBe('停在第 1 条：网络不通')
  })
  it('点了停下，发完手上这条就停', async () => {
    let n = 0
    const { tally } = await run(['success', 'success', 'success'], () => n++ >= 1)
    expect(tallyText(tally, 3)).toBe('1 条已送达，已停下，还有 2 条没发')
  })
})
