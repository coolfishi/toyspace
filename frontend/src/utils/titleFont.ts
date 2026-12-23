import subsetCss from '@/assets/fonts/title-subset.css?raw'

/** 小字体文件收录的字，从生成的 css 里读，不另存一份 */
const ranges = (/unicode-range:([^;]+)/.exec(subsetCss)?.[1] ?? '')
  .split(',')
  .map((r) => r.trim().slice(2).split('-').map((h) => parseInt(h, 16)))
  .map(([from, to]) => [from, to ?? from] as const)

/** 标题小字体里没有的字（控制字符和空白不算） */
export function missingGlyphs(text: string): string[] {
  return [...new Set(text)].filter((c) => {
    const code = c.codePointAt(0)!
    return code > 0x20 && !ranges.some(([from, to]) => code >= from && code <= to)
  })
}

let loaded = false
/**
 * 页面自己的标题和商品名都收在小字体里；只有后端返回的陌生商品名可能缺字，
 * 缺了才下载整套字体的清单（光声明就有近 60 KB）
 */
export function ensureTitleFont(text: string) {
  if (loaded || !missingGlyphs(text).length) return
  loaded = true
  import('@fontsource/zcool-qingke-huangyou/400.css').catch(() => {
    loaded = false
  })
}
