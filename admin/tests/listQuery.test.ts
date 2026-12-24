import { describe, expect, it } from 'vitest'
import { isListChanged, queryText } from '@/listQuery'

describe('地址栏筛选条件', () => {
  it('只认单个文字', () => {
    expect(queryText(' 82345671 ')).toBe('82345671')
    expect(queryText(undefined)).toBe('')
    expect(queryText(null)).toBe('')
    expect(queryText(['1', '2'])).toBe('')
  })
})

describe('列表是不是动过', () => {
  it('筛选、搜索、翻页都算，刚打开的不算', () => {
    expect(isListChanged({ status: '', keyword: '', page: 1 })).toBe(false)
    expect(isListChanged({ status: 'CLOSE', keyword: '', page: 1 })).toBe(true)
    expect(isListChanged({ status: '', keyword: '9', page: 1 })).toBe(true)
    expect(isListChanged({ status: '', page: 2 })).toBe(true)
    expect(isListChanged(undefined)).toBe(false)
  })
})
