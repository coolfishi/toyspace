import { seats } from '@/seats'
import { serverNow } from '../serverClock'
/**
 * 买家来问时，客服最想知道的两件事：我要不要做什么、怎么回买家。
 * 只说后台确实会做的事；拿不准的写清去哪里看。
 */
import { resendMode } from '@/notifyStatus'
import { fmtMoney } from '@/api'
import { refundReason } from '@/orderStatus'
import { callbackLost, relatedNotifies, STUCK_MS, waitingSince, type TraceNotify, type TraceOrder, type TraceTeam } from './timeline'

export interface Advice {
  /** 要不要处理 */
  act: string
  /** 需要人动手 */
  todo: boolean
  /** 重发就能处理时，要重发的那条通知 */
  resend?: TraceNotify
  /** 可以直接发给买家的话 */
  reply: string
}

function day(v: string) {
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function adviceFor(order: TraceOrder, team: TraceTeam | null, tasks: TraceNotify[], now = new Date(serverNow())): Advice {
  const money = fmtMoney(order.pay_amount)
  const group = Number(order.market_type) === 1
  const end = team ? new Date(team.valid_end_time).getTime() : NaN
  const over = end <= now.getTime()
  const { settle, refund } = relatedNotifies(order.order_id, order.team_id, tasks)
  /** 退单通知没送到：不影响退款，但队伍里的名额还占着 */
  const seatStuck = refund?.notify_status === 3 && !!resendMode(refund)

  if (order.refund_time) {
    const why = refundReason(order.close_reason)
    return {
      act: seatStuck ? '钱已经退了，但退单通知没送到，队伍名额还占着，要手动重发。' : '不用处理，钱已经退回买家的付款账户。',
      todo: seatStuck,
      resend: seatStuck ? refund : undefined,
      reply: `您好，这笔订单${why ? `因为${why}，` : ''}已在 ${day(order.refund_time)} 退款 ${money}，原路退回您的付款账户，可以在支付宝账单里查看。`,
    }
  }
  switch (order.status) {
    case 'WAIT_REFUND': {
      const since = waitingSince(order, team, tasks, now)
      if (since && now.getTime() - new Date(since).getTime() > STUCK_MS)
        return {
          act: '退款超过 30 分钟还没完成。系统会一直重试，请到支付宝商家后台核对这笔交易，看看是不是账户余额不够。',
          todo: true,
          reply: `您好，这笔退款比平时慢，我们正在核对。${money} 会原路退回您的付款账户。`,
        }
      // 单独购买的没有退单通知，查不到哪天申请的：付款已经很久，就不能当成刚申请，也不答应“几分钟到”
      if (!since && order.pay_time && now.getTime() - new Date(order.pay_time).getTime() > STUCK_MS)
        return {
          act: '查不到是什么时候申请的。刚申请的先不用处理，系统会自动重试；超过 30 分钟还停在这里，请到支付宝商家后台核对这笔交易。',
          todo: false,
          reply: `您好，${money} 会原路退回您的付款账户，银行卡付的可能晚几天。退款完成后，“我的订单”里会显示已退款。`,
        }
      return {
        act: '先不用处理，退款没成功时系统会自动重试。如果一直停在这里，请到支付宝商家后台核对这笔交易。',
        todo: false,
        reply: `您好，${money} 正在原路退回您的付款账户，一般几分钟到，银行卡付的可能晚几天。退款完成后，“我的订单”里会显示已退款。`,
      }
    }
    case 'DEAL_DONE':
      return {
        act: '不用处理，订单正常完成。',
        todo: false,
        reply: group ? '您好，您的拼团已经成功，正在等待发货。' : '您好，您的订单已付款成功，正在等待发货。',
      }
    case 'CLOSE':
      if (order.close_reason?.includes('失败'))
        return {
          act: '下单时没能打开支付宝付款，没有扣款。只有这一笔可以不管；接连出现时，请检查支付宝配置和商城后台日志。',
          todo: false,
          reply: '您好，这笔订单当时没能打开付款页，没有扣款，已经关闭。请重新下单试试。',
        }
      return {
        act: '不用处理，这笔订单没有付款记录。',
        todo: false,
        reply: '您好，这笔订单没有付款，已经关闭。如果还想要，可以重新下单。',
      }
    case 'CREATE':
    case 'PAY_WAIT':
      return {
        act: '不用处理，买家超时没付款，订单会自动关闭。',
        todo: false,
        reply:
          group && over
            ? '您好，这个拼团已经截止，这笔订单请不要再付款。想要的话，先在“我的订单”里取消这笔，再重新下单，自己开团或加入别的拼团。'
            : '您好，这笔订单还没有付款。可以打开“我的订单”，点“去付款”继续；超时没付会自动关闭。',
      }
    case 'PAY_SUCCESS':
      break
    default:
      return { act: '没有见过的订单状态，请查看商城后台日志。', todo: true, reply: '您好，正在为您核对这笔订单，稍后回复您。' }
  }

  if (!group) return { act: '不用处理，已收到付款。', todo: false, reply: '您好，已收到您的付款，正在等待发货。' }
  if (Number(order.settle_status) === 0) {
    const stuck = !!order.pay_time && now.getTime() - new Date(order.pay_time).getTime() > STUCK_MS
    return {
      act: stuck ? '付款超过 30 分钟还没计入拼团，请检查拼团服务和商城后台日志。' : '先不用处理，付款还没计入拼团，系统会自动重试。',
      todo: stuck,
      reply: '您好，已收到您的付款，正在更新拼团进度，请稍后在“我的订单”里查看。',
    }
  }
  if (!team) return { act: '没有查到这笔订单的队伍，请到“拼团队伍”里核对。', todo: true, reply: '您好，正在为您核对拼团进度，稍后回复您。' }
  if (team.status === 1 || team.status === 3) {
    const reply = '您好，您的拼团已经成功，正在等待发货。'
    const mode = settle ? resendMode(settle) : null
    if (settle?.notify_status === 3)
      return { act: mode === 'queue' ? '需要处理：重新发送后，会在下一次 0 点送出。' : '需要处理：重新发送成团通知，订单就会更新。', todo: true, resend: mode ? settle : undefined, reply }
    if (settle?.notify_status === 2)
      return { act: `每天 0 点会自动重试${mode === 'now' ? '；想现在更新，可以手动重发' : ''}。`, todo: false, resend: mode === 'now' ? settle : undefined, reply }
    if (callbackLost(order, settle, now))
      return {
        act: '队伍已经成团，但商城没有更新这笔订单，系统不会再补。请照常发货，并让技术把订单改成“拼团成功”。',
        todo: true,
        reply: '您好，您的拼团已经成功，正在等待发货。',
      }
    return { act: '先等几分钟，成团通知送到后订单会自动更新。一直没变就查看商城后台日志。', todo: false, reply }
  }
  if (over || team.status === 2) {
    const stuck = now.getTime() - end > STUCK_MS
    return {
      // 买家自己申请走的是另一条路，不等定时任务
      act: stuck ? `${team.complete_count > 1 ? `队里 ${team.complete_count} 人都还没退。` : ''}可以先让买家在“我的订单”里点“申请退单”，不用等自动退款；再让技术检查商城后台的定时任务。` : '先不用处理，系统会自动退款，一般几分钟内开始。',
      todo: stuck,
      reply: stuck
        ? `您好，这个拼团到期没有凑齐，自动退款比平时慢。您可以打开“我的订单”，在这笔订单上点“申请退单”，${money} 会原路退回您的付款账户。`
        : `您好，这个拼团到期没有凑齐，${money} 会原路退回您的付款账户。`,
    }
  }
  const { vacant, unpaid } = seats(team)
  return {
    act: '不用处理，等人凑齐。到期没凑齐，系统会自动退款。',
    todo: false,
    reply: `您好，您的拼团${vacant ? `还差 ${vacant} 人${unpaid ? `，另有 ${unpaid} 人占了名额还没付款` : ''}` : `名额已经占满，就等 ${unpaid} 人付款`}，${day(team.valid_end_time)} 截止${vacant ? '，可以把拼团链接发给朋友' : '，不用再喊人'}。到期没凑齐，${money} 会原路退回。`,
  }
}

/** 订单列表的搜索词：贴进来一整句话时只留订单号；队伍号、商品编号、用户编号原样查 */
export function pickKeyword(text: string): string {
  const t = text.trim()
  if (/^[\w-]*$/.test(t)) return t
  const id = pickOrderId(t)
  return /^\d{12}$/.test(id) ? id : t
}

/** 从买家发来的一段话里找出订单号：“订单号：1000 0000 0001”这样也认 */
export function pickOrderId(text: string): string {
  const one = text.split(/\D+/).find((x) => x.length === 12)
  if (one) return one
  const digits = text.replace(/\D/g, '')
  return digits.length === 12 ? digits : text.trim()
}

/** 队伍列表的搜索词：一整句话里先找订单号，再找 8 位的队伍号 */
export function pickTeamKeyword(text: string): string {
  const t = pickKeyword(text)
  if (/^[\w-]*$/.test(t)) return t
  return t.split(/\D+/).find((x) => x.length === 8) ?? t
}
