import { ref } from 'vue'
import { api, type Page } from './api'

/** 某几种状态各有几条，显示在筛选按钮上；读不到就不显示数字，不影响列表 */
export function useTodoCounts(path: string, statuses: string[]) {
  const counts = ref<Record<string, number>>({})
  async function refresh() {
    await Promise.all(
      statuses.map(async (status) => {
        try {
          counts.value[status] = (await api<Page<unknown>>(`${path}?${new URLSearchParams({ page: '1', pageSize: '1', status })}`)).total
        } catch {
          delete counts.value[status]
        }
      }),
    )
  }
  return { counts, refresh }
}
