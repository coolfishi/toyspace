import { describe, expect, it } from 'vitest'
import { centerBy, revealBy } from '../src/revealRow'

describe('点开一条后滚多少', () => {
  const area = { top: 56, bottom: 786 }
  it('都看得见就不动', () => expect(revealBy({ top: 100, bottom: 400 }, area)).toBe(0))
  it('下半截被底栏挡住：刚好露出来', () => expect(revealBy({ top: 600, bottom: 900 }, area)).toBe(122))
  it('比屏幕还高：开头停在顶栏下面', () => expect(revealBy({ top: 600, bottom: 2000 }, area)).toBe(536))
  it('开头已经滚过去了：不往回拉', () => expect(revealBy({ top: 20, bottom: 2000 }, area)).toBe(0))
})

describe('回到列表时滚多少', () => {
  const area = { top: 56, bottom: 786 }
  it('看得见就不动', () => expect(centerBy({ top: 100, bottom: 180 }, area)).toBe(0))
  it('在下面：放到中间', () => expect(centerBy({ top: 981, bottom: 1061 }, area)).toBe(600))
  it('在上面：往回放到中间', () => expect(centerBy({ top: -219, bottom: -139 }, area)).toBe(-600))
})
