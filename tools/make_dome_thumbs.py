# -*- coding: utf-8 -*-
"""
为 3D 球带照片画廊生成专用缩略图。

瓦片在屏幕上约 204px（桌面）/ 130px（移动），原图 1200~1638px 宽直接铺上去
是 5 MB 级负载，慢网下球带会长时间空白。缩略图按 2x 显示尺寸取 420x420，
裁切锚点与 CSS 的 object-position: 50% 18% 一致（竖屏小程序截图保住标题栏）。

放大层仍然用原图，不受影响。
"""
import os
from PIL import Image

SRC = "assets/media"
DST = "assets/media/dome"
SIZE = 420
ANCHOR_X = 0.50
ANCHOR_Y = 0.18
QUALITY = 80

PHOTOS = [
    "p1-device-hero.jpg", "p1-device.jpg", "p1-pcb.jpg", "p1-block.png",
    "p1-system.jpg", "p1-flow.png", "p1-algo.png", "p1-measure.jpg",
    "p1-app-main.png", "p1-app-history.png", "p1-app-hero.webp",
    "mp-live.jpg", "mp-device.jpg", "mp-history.jpg", "mp-about.jpg",
    "p2-cover.jpg", "p2-app.png", "p2-oled.png", "p2-schematic.jpg",
    "iot-dashboard.jpg", "iot-ai.jpg", "iot-api.jpg", "oa-cover.jpg",
    "sf-cover.jpg", "sf-arch.jpg", "sf-1.png", "sf-2.png", "sf-3.png", "sf-4.png",
    "ep01-cover.jpg", "interview-30.jpg", "letter-30.jpg", "loading-30.jpg",
]

os.makedirs(DST, exist_ok=True)
total_src = 0
total_dst = 0
for name in PHOTOS:
    src = os.path.join(SRC, name)
    if not os.path.exists(src):
        print("MISSING", src)
        continue
    im = Image.open(src).convert("RGB")
    w, h = im.size
    side = min(w, h)
    x = int(round((w - side) * ANCHOR_X))
    y = int(round((h - side) * ANCHOR_Y))
    im = im.crop((x, y, x + side, y + side)).resize((SIZE, SIZE), Image.LANCZOS)
    out = os.path.join(DST, os.path.splitext(name)[0] + ".webp")
    im.save(out, "WEBP", quality=QUALITY, method=6)
    s_src = os.path.getsize(src)
    s_dst = os.path.getsize(out)
    total_src += s_src
    total_dst += s_dst
    print("%-24s %5d KB -> %4d KB" % (name, s_src // 1024, s_dst // 1024))

print("---")
print("原图合计 %d KB -> 缩略图合计 %d KB（%.1f%%）" % (
    total_src // 1024, total_dst // 1024, 100.0 * total_dst / max(total_src, 1)))
