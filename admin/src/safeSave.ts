import { AdminError } from './api'

interface Item {
  id: string | number
  name: string
}

/**
 * 新增时断线：服务器可能已经建好，只是回信丢了，再点一次就会建出两个。
 * 没等到结果就去列表里找：多出一条同名的就当建好了；当时查不了，下次点保存时先查再建。
 */
export function safeCreate(list: () => Promise<Item[]>) {
  let before: Set<Item['id']> | null = null
  const made = async (name: string) => (await list()).some((x) => !before?.has(x.id) && x.name.trim() === name.trim())

  return {
    /** 每次打开新增表单时调用 */
    reset() {
      before = null
    },
    async run(name: string, known: Item['id'][], post: () => Promise<unknown>) {
      if (before && (await made(name))) return this.reset()
      before ??= new Set(known)
      try {
        await post()
      } catch (e) {
        // 服务器明确说了没成（比如填得不对），不用核对
        if (!(e instanceof AdminError && e.unsure)) {
          before = null
          throw e
        }
        const found = await made(name).catch(() => {
          throw new AdminError('没有等到服务器的结果，可能已经创建。网络恢复后再点保存，会先核对，不会建出两份。', 0, true)
        })
        if (!found) throw new AdminError('没有等到服务器的结果，列表里也还没有。可以再点一次保存。', 0, true)
      }
      before = null
    },
  }
}

/** 编辑时断线：去看是不是已经改成了，改成了就当存好；没改成再点一次也不会重复 */
export async function safeEdit(put: () => Promise<unknown>, landed: () => Promise<boolean>) {
  try {
    await put()
  } catch (e) {
    if (!(e instanceof AdminError && e.unsure)) throw e
    const ok = await landed().catch(() => {
      throw new AdminError('没有等到服务器的结果，可能已经改好。网络好了再点一次就行，不会重复。', 0, true)
    })
    if (!ok) throw new AdminError('没有等到服务器的结果，看起来还没改成。可以再点一次。', 0, true)
  }
}
/** 填的和查到的是不是一样：输入框里的数字可能是文字，前后空格后台会去掉 */
export function sameForm(a: object, b: object) {
  const text = (v: unknown) => String(v ?? '').trim()
  return Object.keys(a).every((k) => text(a[k as keyof typeof a]) === text(b[k as keyof typeof b]))
}

/** 删除时断线：去列表里看还在不在，不用人刷新核对 */
export async function safeRemove(del: () => Promise<unknown>, stillThere: () => Promise<boolean>) {
  try {
    await del()
  } catch (e) {
    if (!(e instanceof AdminError && e.unsure)) throw e
    const there = await stillThere().catch(() => {
      throw new AdminError('没有等到服务器的结果，可能已经删掉。网络好了再点一次就行，不会多删。', 0, true)
    })
    if (there) throw new AdminError('没有等到服务器的结果，看起来还没删掉。可以再点一次。', 0, true)
  }
}
