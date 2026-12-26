/**
 * 一个团还空几个位子、几个人占了位没付款。
 * “还差几人”只算空位，和商城里买家看到的一致；占了位没付款的另外说，再喊人也补不上。
 */
export function seats(t: { target_count: number; lock_count: number; complete_count: number }) {
  const taken = Math.max(t.lock_count || 0, t.complete_count)
  return { vacant: Math.max(0, t.target_count - taken), unpaid: taken - t.complete_count }
}
