import type { CategoryId, Product } from '@/types'
import { asset } from '@/utils/asset'
import artPreviews from './artPreviews.json'

export const categories: { id: CategoryId; name: string }[] = [
  { id: 'naruto', name: '火影忍者' },
  { id: 'jjk', name: '咒术回战' },
]

export function categoryName(id: CategoryId): string {
  return categories.find((c) => c.id === id)?.name ?? ''
}

/** 图片的模糊小样，由 scripts/build-art-previews.py 生成 */
export function artPreview(name: string): string {
  const data = (artPreviews as Record<string, string>)[name]
  return data ? `url(data:image/webp;base64,${data})` : 'none'
}

const labels = ['正面', '侧面', '特写']
/** 照片原高一般是 800，只有这张不一样 */
const tall: Record<string, number> = { 'NR-02-3': 820 }

const images = (id: string, name: string) =>
  labels.map((label, i) => ({
    src: asset(`art/${id}-${i + 1}.webp`),
    alt: `${name}${label}图`,
    label,
    preview: artPreview(`${id}-${i + 1}`),
    width: id.startsWith('JJ') ? 570 : 550,
    height: tall[`${id}-${i + 1}`] ?? 800,
  }))

/** 图片与角色版权归原权利人，本站为演示项目，不是官方或授权销售渠道 */
export const copyrightNotice =
  '演示项目，非官方销售渠道。商品图片来自 Good Smile Company 官方产品页；《火影忍者》© 岸本齐史／集英社，《咒术回战》© 芥见下下／集英社。'

// 六款 Good Smile Company 手办，规格按官方产品页整理；售价为演示价
export const products: Product[] = [
  {
    id: 'NR-01',
    name: 'POP UP PARADE 漩涡鸣人',
    category: 'naruto',
    tagline: '双手握苦无、压低重心冲出来的鸣人',
    description: [
      '出自《火影忍者疾风传》。鸣人身体前倾，两手各握一把苦无，是准备突进的一瞬间。',
      'POP UP PARADE 是 Good Smile Company 主打平价、出货快的系列，这款附展示底座。',
    ],
    size: '全高约 140 mm（含底座）',
    material: '塑料，已涂装完成品',
    scale: '无比例',
    maker: 'Good Smile Company',
    line: 'POP UP PARADE',
    officialPriceJpy: 3900,
    sourceUrl: 'https://www.goodsmile.info/en/product/12629/POP+UP+PARADE+Naruto+Uzumaki.html',
    images: images('NR-01', '漩涡鸣人'),
    demoPrice: { original: 199, group: 169 },
    demoTarget: 3,
  },
  {
    id: 'NR-02',
    name: 'POP UP PARADE 宇智波佐助',
    category: 'naruto',
    tagline: '疾风传装束，拉开架势的佐助',
    description: [
      '出自《火影忍者疾风传》，佐助穿着经典的疾风传服装，站姿动感。',
      '原型 REIKO，涂装 Tomofumi（WATANA BOX），附展示底座。',
    ],
    size: '全高约 170 mm（含底座）',
    material: '塑料，已涂装完成品',
    scale: '无比例',
    maker: 'Good Smile Company',
    line: 'POP UP PARADE',
    officialPriceJpy: 4800,
    sourceUrl: 'https://www.goodsmile.info/en/product/13469/POP+UP+PARADE+Sasuke+Uchiha.html',
    images: images('NR-02', '宇智波佐助'),
    demoPrice: { original: 239, group: 209 },
    demoTarget: 3,
  },
  {
    id: 'NR-03',
    name: '粘土人 旗木卡卡西',
    category: 'naruto',
    tagline: '可动 Q 版卡卡西，附雷切特效和《亲热天堂》',
    description: [
      '出自《火影忍者疾风传》的粘土人，关节可动，附三种替换表情和两种护额，可以遮住或露出左眼。',
      '配件有雷切特效件和《亲热天堂》小书，可以摆出战斗和日常两种场景。',
    ],
    size: '全高约 100 mm',
    material: 'ABS、PVC，已涂装可动完成品',
    scale: '无比例（Q 版）',
    maker: 'Good Smile Company',
    line: '粘土人（Nendoroid）',
    officialPriceJpy: 5300,
    sourceUrl: 'https://www.goodsmile.info/en/product/6174/Nendoroid+Kakashi+Hatake.html',
    images: images('NR-03', '旗木卡卡西'),
    demoPrice: { original: 269, group: 229 },
    demoTarget: 2,
  },
  {
    id: 'JJ-01',
    name: 'POP UP PARADE 五条悟',
    category: 'jjk',
    tagline: '蒙眼结印的五条悟，附摘下眼罩的替换头',
    description: [
      '出自《咒术回战》。五条悟双手结印站立，气场十足。',
      '附可替换的头部零件，可以换成不戴眼罩的样子。原型 HIROHITO，附展示底座。',
    ],
    size: '全高约 185 mm（含底座）',
    material: '塑料，已涂装完成品',
    scale: '无比例',
    maker: 'Good Smile Company',
    line: 'POP UP PARADE',
    officialPriceJpy: 3900,
    sourceUrl: 'https://www.goodsmile.info/en/product/12126/POP+UP+PARADE+Satoru+Gojo.html',
    images: images('JJ-01', '五条悟'),
    demoPrice: { original: 199, group: 169 },
    demoTarget: 2,
  },
  {
    id: 'JJ-02',
    name: 'POP UP PARADE 虎杖悠仁',
    category: 'jjk',
    tagline: '稳稳站定的虎杖，附宿傩上身的替换头',
    description: [
      '出自《咒术回战》，虎杖悠仁以有力的站姿登场。',
      '附替换头部零件，可以展示被两面宿傩附身时的样子。原型 HIROHITO，附展示底座。',
    ],
    size: '全高约 175 mm（含底座）',
    material: 'ABS、PVC，已涂装完成品',
    scale: '无比例',
    maker: 'Good Smile Company',
    line: 'POP UP PARADE',
    officialPriceJpy: 3900,
    sourceUrl: 'https://www.goodsmile.info/en/product/11205/POP+UP+PARADE+Yuji+Itadori.html',
    images: images('JJ-02', '虎杖悠仁'),
    demoPrice: { original: 199, group: 169 },
    demoTarget: 3,
  },
  {
    id: 'JJ-03',
    name: 'POP UP PARADE 伏黑惠',
    category: 'jjk',
    tagline: '沉着站立的伏黑惠',
    description: [
      '出自《咒术回战》，伏黑惠以坚定的站姿呈现。',
      '原型 Magical Girl☆Haruyuki，附展示底座。',
    ],
    size: '全高约 175 mm（含底座）',
    material: 'ABS、PVC，已涂装完成品',
    scale: '无比例',
    maker: 'Good Smile Company',
    line: 'POP UP PARADE',
    officialPriceJpy: 3900,
    sourceUrl: 'https://www.goodsmile.info/en/product/11817/POP+UP+PARADE+Megumi+Fushiguro.html',
    images: images('JJ-03', '伏黑惠'),
    demoPrice: { original: 199, group: 169 },
    demoTarget: 3,
  },
]

export function findProduct(id: string): Product | undefined {
  return products.find((p) => p.id === id)
}

/** 链接里的编号大小写不对，或从聊天里连着后面的话一起复制了：“nr-02”“NR-02，快来”都认得出 */
export function guessProduct(raw: string): Product | undefined {
  const text = raw.trim().toUpperCase()
  return products.find((p) => text.startsWith(p.id) && !/[\w-]/.test(text.charAt(p.id.length)))
}

/** 拼音、首字母、英文和日文里的叫法；字母的按开头对，“wutiao”也找得到 */
const aliases: Record<string, string> = {
  naruto: 'naruto huoying huoyingrenzhe hyrz ナルト 火影忍者疾风传 火影疾风传',
  jjk: 'jjk jujutsu kaisen zhoushu zhoushuhuizhan zshz 呪術廻戦 咒術迴戰 咒回',
  'NR-01': 'uzumaki xuanwo xuanwomingren mingren xwmr うずまきナルト 漩渦鳴人',
  'NR-02': 'sasuke uchiha yuzhibo yuzhibozuozhu zuozhu yzbzz うちはサスケ',
  'NR-03': 'kakashi hatake qimu qimukakaxi kakaxi qmkkx niantu nianturen はたけカカシ 黏土人',
  'JJ-01': 'gojo satoru wutiao wutiaowu wtw 五條悟',
  'JJ-02': 'itadori yuji huzhang huzhangyouren youren hzyr 虎杖悠仁 两面宿傩',
  'JJ-03': 'fushiguro megumi fuheihui fhh 伏黒恵 伏黑恵',
}
/** 六款都是这一家的，常用简称搜 */
const maker = 'gsc goodsmile smile company'
const aliasesOf = (p: Product) => `${aliases[p.category] ?? ''} ${aliases[p.id] ?? ''} ${maker} ${p.line.startsWith('POP') ? 'pup' : ''}`.toLowerCase().split(' ').filter(Boolean)

/** 标点和连字符不影响搜索：“NR-01”“pop-up”“《火影忍者》” */
const squash = (s: string) => s.toLowerCase().replace(/[\s\-_.,，。、！!？?·《》“”"'（）()【】]+/g, '')
/** 顺口带上的词，对找哪一款没有帮助：“鸣人手办”“五条老师” */
const FILLER = /手办|模型|公仔|周边|正版|老师/g
/** 只搜“手办”就是想看全部，不留下词；只有标点的留着，搜不到 */
const wordsOf = (query: string) =>
  query
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => squash(w) || w)
    .map((w) => w.replace(FILLER, ''))
    .filter(Boolean)
const isLatin = (w: string) => /^[a-z]+$/.test(w)
function hits(p: Product, w: string): boolean {
  const text = [p.id, p.name, p.tagline, p.material, p.line, categoryName(p.category)].map(squash).join('\n')
  return text.includes(w) || aliasesOf(p).some((a) => (isLatin(w) ? a.startsWith(w) : a.includes(w)))
}

export function filterProducts(list: Product[], query: string, category: CategoryId | 'all'): Product[] {
  // 空格隔开的几个词都要对上，先后不论：“五条悟 pop”也找得到
  const words = wordsOf(query)
  return list.filter((p) => (category === 'all' || p.category === category) && words.every((w) => hits(p, w)))
}

/** 多打、少打、打错几个字母 */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/** 名字里到处都有的字，对上了也不说明什么 */
const COMMON = '人的之手办'
function closeness(p: Product, w: string): number {
  if (hits(p, w)) return 10
  if (isLatin(w)) {
    if (w.length < 4) return 0
    return aliasesOf(p).some((a) => a.length >= 4 && editDistance(a, w) <= (w.length >= 7 ? 2 : 1)) ? 8 : 0
  }
  const same = (name: string) => [...new Set(w)].filter((ch) => !COMMON.includes(ch) && name.includes(ch)).length
  const length = [...w].length
  if (length < 2) return 0
  const n = same(p.name.replace(p.line, ''))
  if (n / length >= 0.5) return 4 + n
  const c = same(categoryName(p.category))
  return c >= 2 && c / length >= 0.5 ? 3 : 0
}

/** 一件都没对上时，找相近的：打错一两个字，或把两件的词混在一起搜；最像的在前 */
export function nearProducts(list: Product[], query: string): Product[] {
  const words = wordsOf(query)
  return list
    .map((p) => ({ p, score: words.reduce((sum, w) => sum + closeness(p, w), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p)
}
