import { reactive, ref } from 'vue'
import { api, type Page } from './api'

/** 导航上的待办数：退款处理中的订单、发送失败的通知。哪一页查到新数都写到这里 */
export const navTodo = reactive({ refunds: 0, notifies: 0 })

const countOf = async (path: string, status: string) =>
  (await api<Page<unknown>>(`${path}?${new URLSearchParams({ page: '1', pageSize: '1', status })}`)).total

function share(path: string, status: string, total: number) {
  if (path === '/orders' && status === 'WAIT_REFUND') navTodo.refunds = total
  if (path === '/notify-tasks' && status === '3') navTodo.notifies = total
}

let checkedAt = 0
/** 换页、回到页面时顺便数一下，两分钟内不重复查；查不到就留着原来的数 */
export async function refreshNavTodo(minGap = 120_000) {
  if (document.hidden || Date.now() - checkedAt < minGap) return
  checkedAt = Date.now()
  await Promise.all(
    [
      ['/orders', 'WAIT_REFUND'],
      ['/notify-tasks', '3'],
    ].map(([path, status]) => countOf(path, status).then((n) => share(path, status, n)).catch(() => undefined)),
  )
}

/** 概览接口里已经有这两个数，直接用，不再另查 */
export function setNavTodo(refunds: number, notifies: number) {
  navTodo.refunds = refunds
  navTodo.notifies = notifies
  checkedAt = Date.now()
}

/** 退出登录后不留上一个人看到的数 */
export function clearNavTodo() {
  navTodo.refunds = navTodo.notifies = 0
  checkedAt = 0
}

export const todoText = (n: number) => (n > 99 ? '99+' : String(n))

/** 某几种状态各有几条，显示在筛选按钮上；读不到就不显示数字，不影响列表 */
export function useTodoCounts(path: string, statuses: string[]) {
  const counts = ref<Record<string, number>>({})
  async function refresh() {
    await Promise.all(
      statuses.map(async (status) => {
        try {
          counts.value[status] = await countOf(path, status)
          share(path, status, counts.value[status])
        } catch {
          delete counts.value[status]
        }
      }),
    )
  }
  return { counts, refresh }
}
