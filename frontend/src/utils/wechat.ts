/** 是否在微信内置浏览器里：支付宝页面在微信里通常会被拦下 */
export function isWechat(ua = navigator.userAgent): boolean {
  return /MicroMessenger/i.test(ua)
}
