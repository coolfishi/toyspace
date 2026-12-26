import { computed, nextTick, reactive, ref, watch, type Ref } from 'vue'
import { AdminError } from './api'

const text = (v: unknown) => String(v ?? '').trim()
const same = (a: unknown, b: unknown) => text(a) === text(b)

/** 没动过的格子换成最新的；动过的不碰。返回换了哪些、哪些两边都改了 */
export function mergeLatest<F extends object>(form: F, base: F, latest: F) {
  const taken: (keyof F)[] = []
  const clash: (keyof F)[] = []
  for (const k of Object.keys(latest) as (keyof F)[]) {
    if (same(latest[k], base[k]) || same(latest[k], form[k])) continue
    if (same(form[k], base[k])) {
      form[k] = latest[k]
      taken.push(k)
    } else clash.push(k)
  }
  return { taken, clash }
}

/** 核对最多等这么久：网慢就直接存，不让人多等 */
const CHECK_MS = 3000

/** 保存前看一眼最新的列表；慢了或没连上返回 null，照常保存 */
export async function glance<R>(list: () => Promise<R[]>): Promise<R[] | null> {
  try {
    return await Promise.race([list(), new Promise<null>((done) => setTimeout(done, CHECK_MS, null))])
  } catch (e) {
    if (e instanceof AdminError && e.status === 401) throw e
    return null
  }
}

/** 把这一条的最新样子换进页面上的列表 */
export async function pullRow<R>(rows: Ref<R[]>, list: () => Promise<R[]>, mine: (r: R) => boolean) {
  const got = await glance(list)
  if (!got) return
  const latest = got.find(mine)
  rows.value = latest ? rows.value.map((r) => (mine(r) ? latest : r)) : rows.value.filter((r) => !mine(r))
}

/**
 * 编辑表单开着时别人改了同一条：整张表存回去会把人家刚改的盖掉。
 * latest 返回列表里现在的样子，新增时返回 null；names 是每一格的叫法，show 是值怎么写给人看。
 */
export function useFormSync<F extends object>(
  form: F,
  open: Ref<boolean>,
  o: { what: string; editing: () => boolean; latest: () => F | null; names: Partial<Record<keyof F, string>>; show: (k: keyof F, v: unknown) => string; rebase: (latest: F) => void },
) {
  let base: F | null = null
  const taken = reactive(new Set<string>())
  const theirs = reactive(new Map<string, unknown>())
  const gone = ref(false)
  /** 又有新的要人看一眼 */
  let fresh = false
  /** 点了保存，因为撞了先停下 */
  const paused = ref(false)

  watch(
    open,
    (on) => {
      taken.clear()
      theirs.clear()
      gone.value = paused.value = false
      base = on && o.editing() ? o.latest() : null
    },
    { flush: 'sync' },
  )
  watch(
    () => (open.value && o.editing() ? JSON.stringify(o.latest()) : ''),
    (now) => {
      if (!now || !base) return
      const latest = o.latest()
      gone.value = !latest
      if (!latest) return
      const r = mergeLatest(form, base, latest)
      r.taken.forEach((k) => taken.add(String(k)))
      r.clash.forEach((k) => theirs.set(String(k), latest[k]))
      if (r.clash.length) fresh = true
      base = latest
      o.rebase(latest)
    },
  )

  const nameOf = (k: string) => o.names[k as keyof F] ?? ''
  /** 没有要说的就是空 */
  const note = computed(() => {
    if (gone.value) return `刚刚有人删掉了这${o.what}，这里的改动存不了了。`
    const clash = [...theirs].filter(([k, v]) => nameOf(k) && !same(form[k as keyof F], v))
    const kept = clash.map(([k, v]) => `${nameOf(k)}改成了 ${o.show(k as keyof F, v)}`.replace(' “', '“'))
    const got = [...taken].map(nameOf).filter(Boolean)
    return [
      got.length ? `刚刚有人改过这${o.what}，${got.join('、')}已换成最新的。` : '',
      kept.length ? `${got.length ? '还' : '刚刚有人'}把${kept.join('，')}，${paused.value ? '所以还没保存。再点一次保存，就换成你填的' : '保存会换成你填的'}。` : '',
    ].join('')
  })
  /** 保存前核对：可以存返回 true；两边改了同一格、或已经被删，先停下让人看 */
  async function check(pull: () => Promise<void>) {
    if (!o.editing()) return true
    fresh = false
    await pull()
    await nextTick()
    paused.value = fresh
    return !gone.value && !fresh
  }
  return { note, gone, check }
}
