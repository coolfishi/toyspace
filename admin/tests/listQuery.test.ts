import { describe, expect, it } from 'vitest'
import { queryText } from '@/listQuery'

describe('地址栏筛选条件', () => {
  it('只认单个文字', () => {
    expect(queryText(' 82345671 ')).toBe('82345671')
    expect(queryText(undefined)).toBe('')
    expect(queryText(null)).toBe('')
    expect(queryText(['1', '2'])).toBe('')
  })
})
