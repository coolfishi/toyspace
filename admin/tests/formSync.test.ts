import { nextTick, reactive, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { mergeLatest, useFormSync } from '../src/formSync'

const old = { name: '五条悟', price: '199', act: 1 }

describe('编辑时别人改了同一条', () => {
  it('没动过的格子换成最新的，动过的留着', () => {
    const form = { ...old, name: '五条悟 新版' }
    expect(mergeLatest(form, old, { name: '悟', price: '189', act: 1 })).toEqual({ taken: ['price'], clash: ['name'] })
    expect(form).toEqual({ name: '五条悟 新版', price: '189', act: 1 })
  })

  function setup() {
    const row = ref<typeof old | null>({ ...old })
    const form = reactive({ ...old })
    const open = ref(false)
    let base = old
    const s = useFormSync(form, open, {
      what: '件商品',
      editing: () => true,
      latest: () => row.value && { ...row.value },
      names: { name: '名称', price: '原价' },
      show: (_, v) => String(v),
      rebase: (l) => (base = l),
    })
    open.value = true
    return { row, form, open, ...s, base: () => base }
  }

  it('说清换了什么、什么会被自己的盖掉；改成一样就不说', async () => {
    const t = setup()
    t.form.price = '159'
    t.row.value = { name: '悟', price: '189', act: 1 }
    await nextTick()
    expect(t.note.value).toBe('刚刚有人改过这件商品，名称已换成最新的。还把原价改成了 189，保存会换成你填的。')
    expect(t.base().price).toBe('189')
    t.form.price = '189'
    expect(t.note.value).toBe('刚刚有人改过这件商品，名称已换成最新的。')
    t.open.value = false
    expect(t.note.value).toBe('')
  })
  it('内容没变的刷新不打扰；被删掉了要说', async () => {
    const t = setup()
    t.row.value = { ...old }
    await nextTick()
    expect(t.note.value).toBe('')
    t.row.value = null
    await nextTick()
    expect(t.note.value).toContain('删掉了这件商品')
  })
})
