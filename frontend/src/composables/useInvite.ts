import { ref } from 'vue'
import { findProduct } from '@/data/products'
import { api } from '@/services'
import { useToastStore } from '@/stores/toast'
import { copyText, inviteText, inviteUrl, type InviteTeam } from '@/utils/invite'

/** 复制不了时，把要发的话摆出来让人自己选中（InviteSheet） */
export const inviteByHand = ref('')

/** 邀请朋友参团：手机调起系统分享，其他情况复制链接 */
export function useInvite() {
  const toast = useToastStore()

  return async function invite(productId: string, teamId: string, team?: InviteTeam | null) {
    const url = inviteUrl(productId, teamId)
    const text = inviteText(findProduct(productId)?.name ?? '手办', team)
    // 演示数据只在自己的浏览器里，朋友打开看不到这个团，不调起分享
    const demo = api.mode === 'demo'
    if (!demo && 'share' in navigator && window.matchMedia?.('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: '玩集 TOYSPACE', text, url })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    const words = demo ? url : `${text}${url}`
    if (await copyText(words)) {
      toast.show(demo ? '邀请链接已复制。演示的拼团只存在这个浏览器里，朋友打开看不到。' : '邀请链接已复制，发给朋友吧。', 'success')
    } else {
      // 地址栏里没有队伍号，不能让人去那里复制
      inviteByHand.value = words
    }
  }
}
