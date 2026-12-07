# -*- coding: utf-8 -*-
"""重排轨迹节点并在「开源 · 与这个站点」之前插入微信小程序全栈节点。"""
import re

p = 'index.html'
s = open(p, encoding='utf-8').read()

# 1) 重排 7 个既有节点（曲线由 data-x / data-y 驱动，会自动重算）
NEWPOS = [
    (8, 7, 79),
    (21, 18, 68),
    (34, 30, 73),
    (47, 41, 56),
    (60, 53, 61),
    (73, 64, 44),
    (88, 76, 33),
]
for oldx, nx, ny in NEWPOS:
    rx = re.compile(
        'style="left:[0-9]+%;top:[0-9]+%" data-t="[0-9.]+" '
        'data-x="' + str(oldx) + '" data-y="[0-9]+"'
    )
    m = rx.search(s)
    if not m:
        raise SystemExit('未找到 data-x=' + str(oldx) + ' 的节点')
    repl = ('style="left:' + str(nx) + '%;top:' + str(ny) + '%" data-t="0" '
            'data-x="' + str(nx) + '" data-y="' + str(ny) + '"')
    s = s[:m.start()] + repl + s[m.end():]

# 2) 插入微信小程序全栈节点（放在「开源 · 与这个站点」之前）
anchor = ('<article class="tr-node" style="left:76%;top:33%" data-t="0" '
          'data-x="76" data-y="33" data-side="up">')
if anchor not in s:
    raise SystemExit('未找到插入锚点')

newnode = '''<article class="tr-node" style="left:88%;top:20%" data-t="0" data-x="88" data-y="20" data-side="up">
          <span class="tr-year">2026.11</span>
          <h3 data-i18n data-en="WeChat mini program — full stack">微信小程序 · 全栈</h3>
          <p data-i18n data-en="Native WXML / WXSS / JS, no third-party UI or chart library. Four pages, two data paths (LAN TCP direct and cloud relay), dual-axis charts drawn on Canvas 2D, 37/37 protocol tests passing.">原生 WXML / WXSS / JS，不引第三方 UI 与图表库。四个页面，局域网 TCP 直连与云中转两条取数链路，Canvas 2D 自绘双 Y 轴折线，37 项协议单测全过。</p>
        </article>
        '''
s = s.replace(anchor, newnode + anchor, 1)

# 3) 毕业设计节点里的小程序移交给新节点，聚焦硬件与固件
old5 = ('data-i18n data-en="Hardware, firmware, cloud link, Android app and mini program '
        '— all verified on real devices.">硬件 → 固件 → 云端 → Android + 小程序，全部实机跑通并实测验证。</p>')
new5 = ('data-i18n data-en="Hardware, firmware, cloud link and Android client '
        '— all verified on real devices.">硬件 → 固件 → 云端 → Android 客户端，全部实机跑通并实测验证。</p>')
if old5 not in s:
    raise SystemExit('未找到毕业设计节点文案')
s = s.replace(old5, new5, 1)

# 4) 节点计数
if '<i></i>07 NODES · 2023—2026' not in s:
    raise SystemExit('未找到 NODES 计数')
s = s.replace('<i></i>07 NODES · 2023—2026', '<i></i>08 NODES · 2023—2026', 1)

open(p, 'w', encoding='utf-8').write(s)
print('OK：节点已重排，小程序节点已插入')
