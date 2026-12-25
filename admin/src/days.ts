import { serverNow } from './serverClock'
import { fmtShortTime } from './api'

export interface DayGroup<T> {
  day: string
  items: { row: T; time: string }[]
}

/** 按日期把相邻的记录分到一起，日期只在组头写一次；今天和昨天直接写出来 */
export function groupByDay<T>(rows: T[], timeOf: (row: T) => unknown, now = new Date(serverNow())): DayGroup<T>[] {
  const today = fmtShortTime(now).split(' ')[0]
  const yesterday = fmtShortTime(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)).split(' ')[0]
  const groups: DayGroup<T>[] = []
  for (const row of rows) {
    const [date, time = ''] = fmtShortTime(timeOf(row)).split(' ')
    const day = date === today ? '今天' : date === yesterday ? '昨天' : date === '—' ? '没有时间' : date
    const last = groups[groups.length - 1]
    if (last?.day === day) last.items.push({ row, time })
    else groups.push({ day, items: [{ row, time }] })
  }
  return groups
}
