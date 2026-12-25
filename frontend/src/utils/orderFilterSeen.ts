import { appConfig } from '@/config/env'

/**
 * 上次打开“我的订单”有没有筛选按钮。有的话加载时先把它摆出来，订单出来后整列不往下掉。
 * index.html 的启动画面也读这个键，要改一起改。
 */
const KEY = `toyspace.${appConfig.mode}.orderFilter`

export function hadOrderFilter(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function saveOrderFilter(shown: boolean) {
  try {
    if (shown) window.localStorage.setItem(KEY, '1')
    else window.localStorage.removeItem(KEY)
  } catch {
    /* 存不了：加载时不先摆出来，别的照常 */
  }
}
