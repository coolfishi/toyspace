import { ref } from 'vue'

/** 从订单列表点进链路时带上的一批：看完一笔直接看下一笔，不用退回列表再找 */
export interface TraceRun {
  /** 是哪一类，写在按钮旁边 */
  label: string
  /** 和列表里的先后一致，只有当前这一页的 */
  ids: string[]
  /** 从哪里来的，写在返回按钮上；不写就是列表 */
  from?: string
}

/** 正在看的这一批；不是从列表来的就是 null */
export const traceRun = ref<TraceRun | null>(null)

/** 这一批里最后看的是哪一笔：回到列表时标出来 */
let lastId = ''
export const markViewed = (orderId: string) => (lastId = orderId)
/** 取走就没了：只有从链路返回的那一次用得上 */
export function takeViewed(): string {
  const id = lastId
  lastId = ''
  return id
}

/** 放在浏览记录里：刷新、后退都还在，另开标签页就没有 */
export const runState = (label: string, ids: string[], from?: string) => ({ run: { label, ids: ids.map(String), ...(from && { from }) } })

/** 按地址和浏览记录认：这笔不在这一批里（自己改搜了别的）就不算 */
export function readRun(state: unknown, orderId: string): TraceRun | null {
  const run = (state as { run?: Partial<TraceRun> } | null)?.run
  if (!run || typeof run.label !== 'string' || !Array.isArray(run.ids)) return null
  return run.ids.includes(orderId) ? { label: run.label, ids: run.ids, ...(typeof run.from === 'string' && { from: run.from }) } : null
}
