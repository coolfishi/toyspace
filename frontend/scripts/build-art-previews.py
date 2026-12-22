"""给每张商品图生成一个 12×18 像素的模糊小样，写进 src/data/artPreviews.json。

小样随脚本一起下载，图片还没到时先铺在底下，不再是一块深色。
换了 public/art 里的图片之后重新运行：

    pip install pillow
    python3 frontend/scripts/build-art-previews.py
"""
import base64
import glob
import io
import json
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

previews = {}
for path in sorted(glob.glob(f'{ROOT}/public/art/*.webp')):
    small = Image.open(path).convert('RGB').resize((12, 18), Image.LANCZOS)
    out = io.BytesIO()
    small.save(out, 'WEBP', quality=30, method=6)
    name = os.path.splitext(os.path.basename(path))[0]
    previews[name] = base64.b64encode(out.getvalue()).decode()

with open(f'{ROOT}/src/data/artPreviews.json', 'w', encoding='utf-8') as f:
    json.dump(previews, f, indent=2)
    f.write('\n')
print(len(previews), '张')
