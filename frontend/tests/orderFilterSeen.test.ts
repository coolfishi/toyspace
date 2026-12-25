import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'
import { hadOrderFilter, saveOrderFilter } from '@/utils/orderFilterSeen'

beforeEach(() => localStorage.clear())

it('记住上次有没有筛选按钮；没有了就忘掉', () => {
  expect(hadOrderFilter()).toBe(false)
  saveOrderFilter(true)
  expect(hadOrderFilter()).toBe(true)
  saveOrderFilter(false)
  expect(hadOrderFilter()).toBe(false)
})

it('启动画面读的是同一个键', () => {
  const set = vi.spyOn(Storage.prototype, 'setItem')
  saveOrderFilter(true)
  const key = set.mock.calls[0][0]
  set.mockRestore()
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8')
  expect(html).toContain(`'${key}'`)
  expect(html).toContain(`'${key.replace('demo', 'live')}'`)
})
