/** Code 39 条形码：每个字符 9 段，黑白相间，1 是宽段 */
const patterns: Record<string, string> = {
  '0': '000110100', '1': '100100001', '2': '001100001', '3': '101100000', '4': '000110001',
  '5': '100110000', '6': '001110000', '7': '000100101', '8': '100100100', '9': '001100100',
  A: '100001001', B: '001001001', C: '101001000', D: '000011001', E: '100011000',
  F: '001011000', G: '000001101', H: '100001100', I: '001001100', J: '000011100',
  K: '100000011', L: '001000011', M: '101000010', N: '000010011', O: '100010010',
  P: '001010010', Q: '000000111', R: '100000110', S: '001000110', T: '000010110',
  U: '110000001', V: '011000001', W: '111000000', X: '010010001', Y: '110010000',
  Z: '011010000', '-': '010000101', '*': '010010100',
}

export interface Barcode {
  /** 总宽，单位是一个窄段 */
  width: number
  bars: { x: number; w: number }[]
}

/** 首尾自动加起止符 *；有不支持的字符时返回 null */
export function code39(text: string): Barcode | null {
  const chars = [...`*${text.toUpperCase()}*`]
  if (text.includes('*') || chars.some((c) => !patterns[c])) return null
  const bars: Barcode['bars'] = []
  let x = 0
  for (const c of chars) {
    ;[...patterns[c]].forEach((wide, i) => {
      const w = wide === '1' ? 2 : 1
      if (i % 2 === 0) bars.push({ x, w })
      x += w
    })
    x += 1 // 字符间隔
  }
  return { width: x - 1, bars }
}
