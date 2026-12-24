"""把标题字体（ZCOOL QingKe HuangYou）里实际用到的字合成一个小文件。

原字体按 unicode-range 切成一百多片，手机首屏要下载十几片；合成后只下载一个文件。
没收进来的字：单测 titleFont.test.ts 会报出来；后端给的陌生商品名由 @fontsource 的分片临时兜底。
改了标题、按钮文案或商品名之后重新运行：

    pip install fonttools brotli
    python3 frontend/scripts/build-title-font.py

商城和管理台各生成一份。
"""
import glob
import io
import os
import re

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SLICES = f'{REPO}/frontend/node_modules/@fontsource/zcool-qingke-huangyou/files/*-400-normal.woff2'
PRODUCTS = f'{REPO}/frontend/src/data/products.ts'

# 不在标题标签里、但也用标题字体的文字
EXTRA = '¥玩集拼团暂无价去参团火影忍者咒术回战，。：、！？（）“”《》…·—'


def used_chars(app):
    products = open(PRODUCTS, encoding='utf-8').read()
    text = EXTRA + ''.join(re.findall(r'(?:name|line): \'([^\']*)\'', products))
    for path in glob.glob(f'{app}/src/**/*.*', recursive=True):
        if not path.endswith(('.vue', '.ts')):
            continue
        src = open(path, encoding='utf-8').read()
        text += ''.join(re.findall(r'<h[1-3][^>]*>(.*?)</h[1-3]>', src, flags=re.S))
        text += ''.join(re.findall(r'title="([^"]*)"', src))
        # title: '甲'、title: 条件 ? '甲' : '乙'，以及算出标题的 xxxTitle = computed(...)
        for expr in re.findall(r'\btitle: ([^,\n]*)', src) + re.findall(r'\b\w*[tT]itle = computed\((.*?)\n?\}?\)\n', src, flags=re.S):
            text += ''.join(re.findall(r'["\'`]([^"\'`]*)["\'`]', expr))
    return {ord(c) for c in text if c == '¥' or c > '\u2010'} | set(range(0x20, 0x7F))


def build(app):
    out = f'{app}/src/assets/fonts/title-subset.woff2'
    css = f'{app}/src/assets/fonts/title-subset.css'
    want = used_chars(app)
    parts = []
    for path in sorted(glob.glob(SLICES)):
        font = TTFont(path)
        hit = want & set(font.getBestCmap())
        if not hit:
            continue
        want -= hit
        options = subset.Options(layout_features=[], hinting=False, notdef_outline=True)
        s = subset.Subsetter(options)
        s.populate(unicodes=hit)
        s.subset(font)
        font.flavor = None
        buf = io.BytesIO()
        font.save(buf)
        buf.seek(0)
        parts.append(buf)
    merged = Merger().merge(parts)
    merged.flavor = 'woff2'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    merged.save(out)

    codes = sorted(merged.getBestCmap())
    ranges, start = [], 0
    for i, c in enumerate(codes):
        if i + 1 == len(codes) or codes[i + 1] != c + 1:
            a = codes[start]
            ranges.append(f'U+{a:X}' if a == c else f'U+{a:X}-{c:X}')
            start = i + 1
    with open(css, 'w', encoding='utf-8') as f:
        f.write(
            '/* 由 frontend/scripts/build-title-font.py 生成，不要手改 */\n'
            "@font-face {\n  font-family: 'Toyspace Title';\n  font-weight: 400;\n  font-display: swap;\n"
            "  src: url('./title-subset.woff2') format('woff2');\n"
            f"  unicode-range: {', '.join(ranges)};\n}}\n"
        )
    print(f'{os.path.basename(app)}：{len(codes)} 字，{os.path.getsize(out) // 1024} KB；字体里没有：{"".join(map(chr, sorted(want)))}')


for name in ('frontend', 'admin'):
    build(f'{REPO}/{name}')
