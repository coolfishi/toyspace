import { computed, ref, watch, type Ref } from 'vue'
import { api } from '@/services'
import type { Order, User } from '@/types'
import { joinedNote } from '@/utils/joinedTeam'
import { within } from '@/utils/myTeams'

/** 最多等这么久，还没查到就先按不认识的团处理 */
const WAIT_MS = 2500

/**
 * 朋友的团加不进去时，先看是不是自己早就在里面。平时没有订单在等就不查订单，
 * 成团以后再从群里点链接回来，正好是这种情况，所以这里单独查一次。
 */
export function useJoinedTeam(user: () => User | null, teamId: Ref<string | null>, gone: Ref<boolean>, orders: Ref<Order[]>, now: Ref<number>) {
  const found = ref<Order>()
  const asked = ref('')
  const key = computed(() => `${user()?.userId ?? ''}:${teamId.value ?? ''}`)
  const order = computed(() => {
    const mine = (o?: Order) => !!teamId.value && o?.team?.teamId === teamId.value
    return orders.value.find(mine) ?? (asked.value === key.value && mine(found.value) ? found.value : undefined)
  })
  const checking = computed(() => gone.value && !!user() && !!teamId.value && !order.value && asked.value !== key.value)
  watch(
    [checking, key],
    async ([yes, k]) => {
      const who = user()
      if (!yes || !who) return
      const id = teamId.value
      const looked = api.listOrders(who, null, 20).then(
        (page) => {
          // 等不及先当没找到的，晚到了也补上
          if (k === key.value) found.value = page.orders.find((o) => o.team?.teamId === id)
        },
        () => undefined,
      )
      await within(looked, WAIT_MS)
      if (k === key.value) asked.value = k
    },
    { immediate: true },
  )
  const joined = computed(() => (gone.value && order.value ? joinedNote(order.value, now.value) : null))
  return { checking, joined }
}
