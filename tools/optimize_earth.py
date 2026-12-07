# -*- coding: utf-8 -*-
"""
压缩地球模式贴图。

原五张贴图 2048x1024 合计约 1.02 MB，国内访问 GitHub Pages 约 28 KB/s，
切到地球模式要等 36 秒以上，看起来就像「卡在进度条」。

球体在屏幕上直径约 530px（core-wrap 上限 680px），可见半球只占贴图的一半：
- 白天 / 云层：1536x768 -> 可见半球 768 texel 铺 530px ≈ 1.45 texel/px，够锐
- 夜面灯光 / 地形凹凸：1024x512 足够（都是低频或细节不敏感）
- 水面遮罩：512x256 足够（本来就是二值化的低频遮罩）

保留原文件作备份，输出到同目录的 earth_*.jpg（就地替换）。
"""
import os
import shutil
from PIL import Image

SRC = "assets/media/cosmos"
BACKUP = "assets/media/cosmos/_orig"

# (文件名, 目标宽, 目标高, JPEG quality)
PLAN = [
    ("earth_day.jpg", 1536, 768, 84),
    ("earth_clouds.jpg", 1536, 768, 82),
    ("earth_night.jpg", 1024, 512, 84),
    ("earth_bump.jpg", 1024, 512, 86),
    ("earth_water.jpg", 512, 256, 86),
]

os.makedirs(BACKUP, exist_ok=True)
total_before = 0
total_after = 0

for name, w, h, q in PLAN:
    src = os.path.join(SRC, name)
    bak = os.path.join(BACKUP, name)
    if not os.path.exists(src):
        print("MISSING", src)
        continue
    if not os.path.exists(bak):
        shutil.copy2(src, bak)

    im = Image.open(bak)
    if im.mode not in ("RGB", "L"):
        im = im.convert("RGB")
    before = os.path.getsize(src)
    im = im.resize((w, h), Image.LANCZOS)
    im.save(src, "JPEG", quality=q, optimize=True, progressive=True)
    after = os.path.getsize(src)

    total_before += before
    total_after += after
    print("%-18s %4dx%-4d q%-3d %5d KB -> %4d KB" % (
        name, w, h, q, before // 1024, after // 1024))

print("---")
print("合计 %d KB -> %d KB（%.0f%%，约 %.0f 秒 @28KB/s）" % (
    total_before // 1024, total_after // 1024,
    100.0 * total_after / max(total_before, 1),
    total_after / 1024 / 28))
