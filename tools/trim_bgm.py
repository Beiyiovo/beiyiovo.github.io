# -*- coding: utf-8 -*-
"""
截取 BGM 的前 N 秒（不重编码：MP3 是帧流，按帧边界截断即可得到合法 MP3）。

原文件 6.47 MB / 320 kbps。本机没有 ffmpeg 无法转码降码率，
所以改用按帧截断：保留前 60 秒左右，约 2.4 MB，浏览器 <audio loop> 循环播放。
"""
import os
import shutil

SRC = r'T:/AS/AndroidProjects/SmartFridge/元力WY@3448037641@We Never(若如初见)氛围版@秋成(1).mp3'
DST = 'assets/media/bgm/we-never.mp3'
TARGET_SEC = 60

# MPEG1 Layer III 帧头表
BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
SAMPLES = [44100, 48000, 32000, 0]

data = open(SRC, 'rb').read()
n = len(data)

# 跳过 ID3v2 头
pos = 0
if data[:3] == b'ID3':
    size = 0
    for b in data[6:10]:
        size = (size << 7) | (b & 0x7F)
    pos = 10 + size

frames = 0
total_samples = 0
sr = 44100
out = bytearray(data[:pos])
i = pos

while i + 4 <= n:
    if data[i] != 0xFF or (data[i + 1] & 0xE0) != 0xE0:
        i += 1
        continue
    h = data[i:i + 4]
    ver = (h[1] >> 3) & 0x03          # 3 = MPEG1
    layer = (h[1] >> 1) & 0x03        # 1 = Layer III
    br_i = (h[2] >> 4) & 0x0F
    sr_i = (h[2] >> 2) & 0x03
    pad = (h[2] >> 1) & 0x01
    if ver != 3 or layer != 1 or br_i in (0, 15) or sr_i == 3:
        i += 1
        continue
    br = BITRATES[br_i] * 1000
    sr = SAMPLES[sr_i]
    flen = (144 * br) // sr + pad
    if flen < 24 or i + flen > n:
        break
    # 跳过 Xing / Info 这类 VBR 帧头：它声明的是原文件的帧数，
    # 截断后浏览器会据此把时长报成原长度（实测 169.5s 而不是 60s）。
    if frames < 2 and (b'Xing' in data[i:i + 40] or b'Info' in data[i:i + 40]):
        i += flen
        continue
    out += data[i:i + flen]
    frames += 1
    total_samples += 1152
    i += flen
    if total_samples / sr >= TARGET_SEC:
        break

os.makedirs(os.path.dirname(DST), exist_ok=True)
with open(DST, 'wb') as f:
    f.write(bytes(out))

src_kb = os.path.getsize(SRC) // 1024
dst_kb = os.path.getsize(DST) // 1024
print('帧数 %d  采样率 %d  时长 %.1f 秒' % (frames, sr, total_samples / sr))
print('体积 %d KB -> %d KB（%.0f%%）' % (src_kb, dst_kb, 100.0 * dst_kb / src_kb))
