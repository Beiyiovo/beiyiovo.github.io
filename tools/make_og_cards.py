# -*- coding: utf-8 -*-
"""
为四个项目页生成各自的社交分享卡片（og:image）。

全站共用一张 og.jpg 时，分享项目页链接预览出来的却是首页那张「测得准 传得稳」
的总卡片 —— 和被分享的页面内容对不上。这里按 1.91:1 居中裁切各项目自己的实拍图，
缩到 1200x630 存成 JPEG（微信、Twitter/X、Facebook、LinkedIn 都认 JPEG，WebP 仍有平台不认）。

图片全部取自 assets/media/ 下已有的真实项目照片，不新增、不生成任何画面内容。

同目录下的 christmas-tree.jpg 不由本脚本生成：圣诞树是 Canvas 现场画的，没有静态照片可裁，
那张卡是 christmas-tree.html?freeze=1 终幕状态（t=27.5）的 1200x630 页面截图缩放而来。
"""
import os
from PIL import Image

SRC = "assets/media"
DST = "assets/media/og"
W, H = 1200, 630
QUALITY = 82

CARDS = [
    ("p1-device-hero.webp", "health-assistant.jpg"),
    ("p2-cover.webp", "infusion-monitor.jpg"),
    ("iot-dashboard.webp", "iot-llm-platform.jpg"),
    ("sf-cover.webp", "smart-fridge.jpg"),
]


def main():
    os.makedirs(DST, exist_ok=True)
    for src, dst in CARDS:
        im = Image.open(os.path.join(SRC, src)).convert("RGB")
        w, h = im.size
        # 居中裁到 1200:630 的比例，再缩到目标尺寸；源图都是横图，只裁上下
        target = W / H
        if w / h > target:
            nw = round(h * target)
            left = (w - nw) // 2
            box = (left, 0, left + nw, h)
        else:
            nh = round(w / target)
            top = (h - nh) // 2
            box = (0, top, w, top + nh)
        im = im.crop(box).resize((W, H), Image.LANCZOS)
        out = os.path.join(DST, dst)
        im.save(out, "JPEG", quality=QUALITY, optimize=True, progressive=True)
        print("%-28s -> %-28s %4d KB" % (src, dst, os.path.getsize(out) // 1024))


if __name__ == "__main__":
    main()
