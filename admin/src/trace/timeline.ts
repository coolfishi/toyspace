import { seats } from '@/seats'
import { serverNow } from '../serverClock'
/**
 * 订单全链路：把商城库的订单、拼团库的队伍与成员、通知任务拼成一条时间线。
 * 纯函数，只依赖传入的数据，便于测试。
 */
import { fmtMoney } from '@/api'
import { refundReason } from '@/orderStatus'

export interface TraceOrder {
  order_id: string
  user_id?: string
  product_id?: string
  product_name: string
  order_time: string
  pay_amount: number | string
  market_type: number
  team_id: string | null
  status: string
  pay_time: string | null
  trade_no: string | null
  settle_status: number
  close_reason: string | null
  refund_time: string | null
}

export interface TraceTeam {
  team_id: string
  activity_name: string | null
  target_count: number
  lock_count: number
  complete_count: number
  /** 0 拼团中、1 成团、2 失败、3 成团含退单 */
  status: number
  valid_start_time: string
  valid_end_time: string
  notify_type: string | null
  create_time: string
}

export interface TraceMember {
  user_id: string
  order_id: string
  /** 0 已锁单、1 已付款结算、2 已退单 */
  status: number
  out_trade_no: string
  out_trade_time: string | null
  create_time: string
}

export interface TraceNotify {
  id: number
  team_id: string
  notify_category: string | null
  notify_type: string | null
  notify_count: number
  /** 0 待发送、1 已送达、2 待重试、3 失败 */
  notify_status: number
  parameter_json: string | null
  create_time: string
  update_time: string
}

import { resendMode } from '@/notifyStatus'
import { sinceText } from './gap'

/** 商城后台自动处理通常几分钟内完成，超过这么久就该去看看 */
export const STUCK_MS = 30 * 60_000

/**
 * 成团通知标着已送达，订单却还是“已付款”：拼团服务只看发没发出去，不看商城回了什么；算送达后不再补发，等不来。
 * 刚送达的给 5 分钟，可能只是还没读到新状态
 */
export function callbackLost(order: Pick<TraceOrder, 'status'>, settle: TraceNotify | undefined, now: Date): boolean {
  return order.status === 'PAY_SUCCESS' && settle?.notify_status === 1 && now.getTime() - new Date(settle.update_time).getTime() > 5 * 60_000
}

/** off：买家没付款或自己取消，正常了结，不算出错 */
export type Tone = 'ok' | 'wait' | 'warn' | 'fail' | 'off'
export type Source = '商城库' | '拼团库' | '通知任务'

export interface Step {
  key: string
  title: string
  detail: string
  /** 系统里具体做了什么，排查时才看 */
  tech?: string
  at: string | null
  source: Source
  tone: Tone
  /** 还在等的步骤：已经等了多久 */
  waited?: string
  /** 这一步能靠重发处理时，要重发的那条通知 */
  resend?: TraceNotify
}

export interface Timeline {
  summary: string
  summaryTone: Tone
  steps: Step[]
}

const REFUND_CATEGORY: Record<string, string> = {
  trade_unpaid2refund: '未付款退单',
  trade_paid2refund: '已付款、未成团退单',
  trade_paid_team2refund: '已成团退单',
}

function notifyResult(n: TraceNotify): { text: string; tone: Tone } {
  const via = n.notify_type === 'MQ' ? 'MQ 消息' : 'HTTP 回调'
  if (n.notify_status === 1) return { text: `${via}已送达（共发送 ${n.notify_count} 次）`, tone: 'ok' }
  if (n.notify_status === 3) return { text: `${via}发送失败（已尝试 ${n.notify_count} 次）`, tone: 'fail' }
  if (n.notify_status === 2) return { text: `${via}发送失败，每天 0 点自动重试（已尝试 ${n.notify_count} 次）`, tone: 'warn' }
  return { text: `${via}待发送`, tone: 'wait' }
}

/** 点了有用的才给入口：待重试的 MQ 本来就在排队 */
function needsResend(n: TraceNotify | undefined) {
  return n && n.notify_status > 1 && resendMode(n) ? n : undefined
}

function params(n: TraceNotify): Record<string, unknown> {
  try {
    return JSON.parse(n.parameter_json ?? '{}') as Record<string, unknown>
  } catch {
    return {}
  }
}

/** 这笔订单相关的通知：成团结算任务按队伍 + 出单列表匹配，退单任务按外部交易单号匹配 */
export function relatedNotifies(orderId: string, teamId: string | null, tasks: TraceNotify[]) {
  const settle = tasks.find((t) => {
    if (t.notify_category !== 'trade_settlement' || t.team_id !== teamId) return false
    const list = params(t).outTradeNoList
    return !Array.isArray(list) || list.map(String).includes(orderId)
  })
  const refund = tasks.find((t) => t.notify_category !== 'trade_settlement' && String(params(t).outTradeNo ?? '') === orderId)
  return { settle, refund }
}

/**
 * 系统该自己做完、还没做完的那件事，从什么时候开始等的。
 * 查不到准确时间就是 null，不猜。
 */
export function waitingSince(order: TraceOrder, team: TraceTeam | null, tasks: TraceNotify[], now = new Date(serverNow())): string | null {
  const isGroup = Number(order.market_type) === 1
  const end = team && time(team.valid_end_time)
  const over = !!end && end.getTime() <= now.getTime()
  if (order.status === 'WAIT_REFUND') {
    const { refund } = relatedNotifies(order.order_id, order.team_id, tasks)
    if (refund) return refund.create_time
    // 到期自动退的，从截止时间算
    return over && /未成团/.test(order.close_reason ?? '') ? team!.valid_end_time : null
  }
  if (order.status !== 'PAY_SUCCESS' || !isGroup) return null
  if (Number(order.settle_status) === 0) return order.pay_time
  return over && team!.status !== 1 && team!.status !== 3 ? team!.valid_end_time : null
}

function isStuck(since: string | null, now: Date) {
  const t = time(since)
  return !!t && now.getTime() - t.getTime() > STUCK_MS
}

/** 没付款就关闭的：买家没付或取消了是常事，只有系统没建成支付单才算失败 */
const closedTone = (order: Pick<TraceOrder, 'close_reason'>): Tone => (/失败/.test(order.close_reason ?? '') ? 'fail' : 'off')

function time(v: string | null | undefined) {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

export function buildTimeline(
  order: TraceOrder,
  team: TraceTeam | null,
  members: TraceMember[],
  tasks: TraceNotify[],
  now = new Date(serverNow()),
): Timeline {
  const steps: Step[] = []
  const isGroup = Number(order.market_type) === 1
  const paid = !!order.pay_time
  const refunded = !!order.refund_time || order.status === 'WAIT_REFUND'
  const since = waitingSince(order, team, tasks, now)
  const waited = sinceText(since, now)
  const stuck = isStuck(since, now)

  steps.push({
    key: 'create',
    title: '下单',
    detail: `${order.product_name}，${isGroup ? '拼团' : '单独购买'}，实付 ${fmtMoney(order.pay_amount)}`,
    at: order.order_time,
    source: '商城库',
    tone: 'ok',
  })

  // ---------- 拼团侧：锁单 ----------
  const memberIndex = members.findIndex((m) => m.out_trade_no === order.order_id)
  const member = memberIndex >= 0 ? members[memberIndex] : undefined
  if (isGroup) {
    if (member) {
      steps.push({
        key: 'lock',
        title: memberIndex === 0 ? '锁单：开团' : `锁单：参团（第 ${memberIndex + 1} 人）`,
        detail: `队伍 ${order.team_id}${team ? `，${team.target_count} 人团，截止 ${fmt(team.valid_end_time)}` : ''}`,
        tech: '锁单责任链校验通过，Redis 占用组队名额',
        at: member.create_time,
        source: '拼团库',
        tone: 'ok',
      })
    } else {
      steps.push({
        key: 'lock',
        title: '锁单',
        detail: order.team_id ? `拼团库里没有找到这笔订单的锁单记录（队伍 ${order.team_id}），可能已被清理` : '没有锁单记录：下单时锁单失败',
        at: null,
        source: '拼团库',
        tone: order.team_id ? 'warn' : 'fail',
      })
    }
  }

  // ---------- 付款 ----------
  if (paid) {
    steps.push({
      key: 'pay',
      title: '付款到账',
      detail: order.trade_no ? `支付宝交易号 ${order.trade_no}` : '已确认到账',
      at: order.pay_time,
      source: '商城库',
      tone: 'ok',
    })
  } else if (order.status === 'CLOSE') {
    steps.push({ key: 'pay', title: '未付款，订单关闭', detail: order.close_reason ?? '已关闭', at: null, source: '商城库', tone: closedTone(order) })
  } else {
    steps.push({ key: 'pay', title: '等待付款', detail: '用户还没有完成支付宝付款', at: null, source: '商城库', tone: 'wait' })
  }

  // ---------- 拼团侧：结算、成团 ----------
  const { settle: settleTask, refund: refundTask } = relatedNotifies(order.order_id, order.team_id, tasks)
  if (isGroup && paid) {
    if (Number(order.settle_status) === 2) {
      steps.push({
        key: 'settle',
        title: '结算被拒',
        detail: '拼团没有接受这笔付款（例如付款时已过截止时间），商城自动原路退款',
        tech: '结算责任链拒绝',
        at: null,
        source: '商城库',
        tone: 'fail',
      })
    } else if (member?.out_trade_time || Number(order.settle_status) === 1) {
      steps.push({
        key: 'settle',
        title: '拼团结算',
        detail: '付款已计入队伍人数',
        tech: '结算责任链：渠道黑名单 → 外部交易单号 → 付款时间早于截止 → 完成人数加一',
        at: member?.out_trade_time ?? null,
        source: '拼团库',
        tone: 'ok',
      })
    } else {
      steps.push({ key: 'settle', title: '拼团结算', detail: '已付款，还没计入队伍人数，定时任务会重试', at: null, source: '商城库', tone: stuck ? 'warn' : 'wait', waited })
    }

    const formed = team && (team.status === 1 || team.status === 3)
    if (formed) {
      const r = settleTask ? notifyResult(settleTask) : null
      steps.push({
        key: 'team',
        title: '成团',
        detail: `${team!.target_count} 人全部付款，拼团成功${r ? `；${r.text}` : ''}`,
        at: settleTask?.create_time ?? null,
        source: settleTask ? '通知任务' : '拼团库',
        tone: r?.tone ?? 'ok',
        resend: needsResend(settleTask),
      })
      if (settleTask && settleTask.notify_status === 1) {
        steps.push({
          key: 'callback',
          title: '商城收到成团回调',
          detail: order.status === 'DEAL_DONE' || refunded ? '队伍内已付款订单改为拼团成功' : callbackLost(order, settleTask, now) ? '通知发到了，但商城没有更新这笔订单，系统也不会再发' : '通知刚发到，订单状态稍后更新',
          at: settleTask.update_time,
          source: '通知任务',
          tone: order.status === 'DEAL_DONE' || refunded ? 'ok' : callbackLost(order, settleTask, now) ? 'fail' : 'warn',
        })
      }
    } else if (team) {
      const expired = (time(team.valid_end_time)?.getTime() ?? 0) <= now.getTime()
      if (expired) {
        steps.push({
          key: 'team',
          title: '到期未凑齐',
          detail: `截止时只有 ${team.complete_count}/${team.target_count} 人付款，${refunded ? '商城定时任务随后自动退单退款' : '商城定时任务会自动退单退款'}`,
          at: team.valid_end_time,
          source: '拼团库',
          tone: 'warn',
          waited: refunded ? '' : waited,
        })
      } else if (!refunded) {
        steps.push({
          key: 'team',
          title: '等待成团',
          detail: `已付款 ${team.complete_count}/${team.target_count} 人，截止 ${fmt(team.valid_end_time)}`,
          at: null,
          source: '拼团库',
          tone: 'wait',
        })
      }
    }
  }

  // ---------- 退单与退款 ----------
  if (refundTask || member?.status === 2) {
    const r = refundTask ? notifyResult(refundTask) : null
    steps.push({
      key: 'unlock',
      title: '拼团退单',
      detail: `${refundTask ? REFUND_CATEGORY[refundTask.notify_category ?? ''] ?? '退单' : '名额已经让出来'}${r ? `；${r.text}` : ''}`,
      tech: '退单责任链 + 对应策略，释放组队名额',
      at: refundTask?.create_time ?? null,
      source: refundTask ? '通知任务' : '拼团库',
      tone: r?.tone ?? 'ok',
      resend: needsResend(refundTask),
    })
  }
  if (paid && refunded) {
    const done = !!order.refund_time
    const why = refundReason(order.close_reason)
    steps.push({
      key: 'refund',
      title: done ? '原路退款' : '退款处理中',
      detail: done ? `${why ? `${why}，` : ''}${fmtMoney(order.pay_amount)} 已退回买家的付款账户` : '支付宝退款失败时由定时任务重试',
      at: order.refund_time,
      source: '商城库',
      tone: done ? 'ok' : stuck ? 'warn' : 'wait',
      waited: done ? '' : waited,
    })
  }

  return { steps: sortSteps(steps), ...summarize(order, team, refunded, now, settleTask, stuck ? waited : '') }
}

/**
 * 按时间排序。节点是按业务先后插入的；没有时间的节点（例如结算被拒、等待成团）
 * 沿用前一个节点的时间，保持在它的逻辑位置上，不会被排到后面发生的退款之后。
 */
function sortSteps(steps: Step[]): Step[] {
  let last = 0
  const keyed = steps.map((s, i) => {
    const own = time(s.at)?.getTime()
    if (own !== undefined) last = Math.max(last, own)
    return { s, i, at: own ?? last }
  })
  keyed.sort((a, b) => a.at - b.at || a.i - b.i)
  return keyed.map((k) => k.s)
}

/** 最该看的一步：有失败看最后一个失败，其次是注意，再次是还在进行的；都完成了就没有 */
export function focusStep(steps: Step[]): number {
  for (const tone of ['fail', 'warn', 'wait'] as const) {
    const hits = steps.map((_, i) => i).filter((i) => steps[i].tone === tone)
    // 同样严重时，先指向能动手处理的
    const i = hits.filter((i) => steps[i].resend).pop() ?? hits.pop()
    if (i !== undefined) return i
  }
  return -1
}

function summarize(
  order: TraceOrder,
  team: TraceTeam | null,
  refunded: boolean,
  now: Date,
  settleTask: TraceNotify | undefined,
  /** 等太久时才有 */
  waited: string,
): { summary: string; summaryTone: Tone } {
  if (refunded) {
    const why = refundReason(order.close_reason)
    const head = order.refund_time ? '已退款' : waited ? `退款等了 ${waited}还没完成` : '退款处理中'
    return { summary: why ? `${head}：${why}` : head, summaryTone: order.refund_time ? 'ok' : waited ? 'warn' : 'wait' }
  }
  switch (order.status) {
    case 'DEAL_DONE':
      return { summary: Number(order.market_type) === 1 ? '拼团成功，等待发货' : '已付款，等待发货', summaryTone: 'ok' }
    case 'CLOSE':
      return { summary: `已关闭：${order.close_reason ?? '未付款'}`, summaryTone: closedTone(order) }
    case 'CREATE':
    case 'PAY_WAIT':
      return { summary: '等待付款', summaryTone: 'wait' }
    case 'PAY_SUCCESS': {
      if (!team || Number(order.market_type) !== 1) return { summary: '已付款', summaryTone: 'ok' }
      if (Number(order.settle_status) === 0 && waited) return { summary: `付款 ${waited}了，还没计入拼团`, summaryTone: 'warn' }
      // 人已经凑齐、只是商城还没收到成团通知：和“没凑齐”是两回事
      if (team.status === 1 || team.status === 3) {
        return settleTask?.notify_status === 3
          ? { summary: '已成团，但没能通知到商城', summaryTone: 'fail' }
          : callbackLost(order, settleTask, now)
            ? { summary: '已成团，但商城没有更新订单', summaryTone: 'fail' }
          : { summary: '已成团，等待商城更新订单', summaryTone: settleTask?.notify_status === 2 ? 'warn' : 'wait' }
      }
      const { vacant, unpaid } = seats(team)
      const expired = (time(team.valid_end_time)?.getTime() ?? 0) <= now.getTime()
      return expired
        ? { summary: waited ? `队伍到期 ${waited}了，还没自动退款` : '队伍已到期未凑齐，等待自动退款', summaryTone: 'warn' }
        : { summary: `拼团进行中，${vacant ? `还差 ${vacant} 人${unpaid ? `，${unpaid} 人待付` : ''}` : `名额占满，等 ${unpaid} 人付款`}，截止 ${fmt(team.valid_end_time)}`, summaryTone: 'wait' }
    }
    default:
      return { summary: order.status, summaryTone: 'wait' }
  }
}

function fmt(v: string) {
  const d = time(v)
  if (!d) return '—'
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
