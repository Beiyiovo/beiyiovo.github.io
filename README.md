# Beiyiovo · 个人作品集 / Portfolio

嵌入式 / IoT 全栈作品集网站（纯静态，零构建）。

- 中文 / English 双语切换（右上角）
- 访问线上版：https://beiyiovo.github.io/
- 本地预览：`python -m http.server 8787`

## 结构与约定

- 设计系统集中在 `assets/css/main.css` 顶部变量：`--bg / --ink / --acc / --grad / --radius`。
- 字体自托管：`assets/fonts/`（Noto Sans SC 可变字重 + Cascadia Code，均为 OFL，已子集化，约 245 KB）。
  新增文案若含生僻字，需重新子集化，见 `assets/fonts/LICENSE.txt`。
- 首页动效：`assets/js/planet.js`（WebGL 3D 恒星；星环是 `index.html` 里的土星环式 SVG 三层）+ `assets/js/cosmic.js`（星云、星流、轨道、档案预览、光标）+ `assets/js/visuals.js`（「轨迹」滚动星轨，原交互保留）；实验室互动：`assets/js/lab.js`。
- 双语机制未变：所有可见文案 `data-i18n` + `data-en` 成对；JS 新增 `window.__onLangChange` 钩子供动态区块重渲染。
- `?static=1` 会关闭全部过渡与动画，用于截图比对；`prefers-reduced-motion` 同样降级。
- 改 css/js 后请同步把各页 `?v=N` 加一：共享资源当前 v=25；首页专属资源：cosmic.css v=24 / planet.js v=52 / cosmic.js v=6 / visuals.js v=30。
- 页面共 9 个：`index / lab / shorts / about`、4 个项目页、`404`。
- 短片页 `shorts.html`：自建弹层播放器，点击才注入 `src`、退出即卸载；卡片用 `data-src` / `data-dur` / `data-ratio`（竖屏写 `720/1140` 之类实际比例），加片复制一张 `article.vcard` 即可。
- 短片页结构：Hero 主推位放 EP.01（92 秒完整 AI 结对开发录屏）→ `01 片单` 三支分别介绍 → `02 制作全流程` 六步（`.steps`）→ `03 边界` 四条原则（`.rule-grid`）。封面统一为 16:9 / 16:10 合成图，制作方式见 `03_过程记录/短片素材/`。
- 项目卡封面：`photo` 类整幅铺图（配 `plate-cap on-photo` 角标）；`frame` 类为浏览器框网页截图；`plate` 类承托白底图纸。


## 首页视觉层（R7.0 · COSMOS）

首页是独立的一套视觉层，只由 `index.html` 引用，**不改动其余 8 个页面的样式**：

- `assets/css/cosmic.css`：宇宙版设计系统与版式（分栏 Hero、轨道、档案、技术栈、星轨、联系）。所有规则以 `.cosmic` / 新类名为作用域。
- `assets/js/planet.js`：手写 WebGL 恒星。72×144 经纬球；表面贴图用 `assets/media/cosmos/sun_pot.jpg`（1024×512，重采样自原始太阳图；WebGL1 要求 2 的幂，否则 `TEXTURE_WRAP_S=REPEAT` 会让纹理 incomplete、采样全黑）；为压首屏体积，原 2048×1024 / 572KB 版本已移除；fbm 由 5 层降到 3 层。球体边缘另有一层很淡的加色火焰模拟日珥；45° 两极喷流恢复深度遮挡，只在球体两侧露出、不穿球面；左侧保留拖尾碎屑粒子。星环是土星环式的两层 SVG：`.star-ring`（远侧，z-index 1，画在球体之前、被球面自然遮挡）与 `.star-ring-front`（近侧，z-index 4，用 `clipPath` 只保留 y>110 的下半，横穿球面下部），两层共用 viewBox 220 与 -12° 倾斜椭圆，合起来才是完整闭合的一圈。环带用 `linearGradient` 描边（右上受光亮、左下渐暗）而不是固定色，6 条不同宽度/透明度的环带（rx 98~123.4）叠出冰环层次，最外两条宽描边套 `feGaussianBlur` 做柔光弥散；环上冰尘改为沿椭圆切向的细虚线（`stroke-dasharray` + `stroke-linecap: round`），静看是极细的尘线、动起来缓慢漂移（`ringDrift` 22s），已彻底不用圆点，避免读成「一串小卫星」。两层均与 `.planet-canvas` 同心，实测中心偏移 0px；原 WebGL 3D 环因透视投影偏左仍停用（`showRing=false`），SVG 星环只在 `has-3d` 下显示。球面有两个方案：默认蓝超巨星，用大尺度能量团（macro/cloud）+ 经域扭曲的等离子丝（vein/fil）+ 稀疏亮核（knot/flare）+ 网格微光点（sparkle）构成，最后整球做一次色相推蓝（r×0.84 / g×0.92 / b×1.08），边缘用带 fbm 起伏的 rim / arcA 表现燃烧；球心实测 B/R≈5.6，接近参考图的深蓝熔融质感而非平滑皮球；右下角 HUD 有地球模式按钮，点击在 / 与 ?earth=1 之间切换。地球模式同样跑 WebGL（早期用烘焙序列帧，已全部删除）：贴图 `earth_pot.jpg` 为 1024×512，**必须保持 2 的幂**——之前用 768×384，配 `TEXTURE_WRAP_S=REPEAT` 会被 WebGL1 判为纹理 incomplete、采样恒黑（页面上就是「深蓝空球」），这才是当时黑球的真正原因，与上传代码无关；着色器 `EFS` 走白天贴图 + 柔化晨昏线 + 海面镜面 + 大气蓝边 + 夜面微光；自转按时间推进（0.30 rad/s，约 21 秒一圈），不再按帧累加，避免高刷/低帧转速不一致自定义光标只在 `body.cursor-ready` 后隐藏系统光标，避免脚本未就绪时页面没有鼠标。首屏的圆是**封面级装饰大圆**（`.hero-ring`，圆心 47%/52%、约 760px，1px 细线，纵向渐变但整圈可见，右半被星球挡住），不属于星球本身；CSS 中该规则只保留一份主定义 + 移动端覆盖，已清掉历史重复块。45° 光柱是**一条**从左上横贯到右下的 CSS 柔光带（`.core-wrap.has-3d::before`，`linear-gradient(45deg)` 固定像素带宽）；球体不透明，中段被自然挡断，只在两侧露出。3D 锥形喷流只留极淡体积感。滚动推进由 `cosmic.js` 的 `warp` 驱动（随滚动进度加速星流并拉出拖尾），此前被写死为 0，现已恢复。星球容器 `justify-self:end; margin-right:-9%`，整体略偏右。可拖拽旋转（带惯性）、自动自转；自转按时间推进而非按帧，帧率不同也一致。
- `assets/js/cosmic.js`：Canvas 星流/曲速/爆炸、WebGL 星云、滚动驱动的 Hero 解体、可拖拽行星轨道（6 个项目）、作品档案跟随光标预览、自定义光标、卫星与计数器。
- 降级：无 WebGL 时自动回退为 `earth-disc.jpg` 静态地球（SVG 星环仅在 `has-3d` 下显示，降级时隐藏）；`?static=1` 或 `prefers-reduced-motion` 下关闭动画与 WebGL，内容全部可见。
- 版权：恒星纹理来自 Solar System Scope（CC BY 4.0），地球回退图来自 NASA / 阿波罗 17 号（公有领域），详见 `assets/media/cosmos/CREDITS.txt`，页脚已署名。

### 首页结构

1. Hero：100vh，45° 倾斜的 3D 恒星 + 两极喷流，左侧主张与实测数据。页面正常向下滚动，不缩放、不变形；星球只在拖拽/点击时旋转。
2. `01 ORBIT`：六颗行星对应六个项目，可拖动旋转、悬停切换信息、点击进入详情。
3. `02 ARCHIVE`：作品档案列表，桌面悬停跟随大图预览，移动端收为纯文字行。
4. `03 STACK`：四层技术栈，悬停高亮；技术滚动带。
5. `04 TRACE`：滚动星轨。进度改为「整条星轨完整进入视野时进度为 0（正看到第一条），继续下滑立即推进；最后一站快要离场（舞台顶部到 -18% 高度）时正好走完」，避免刚露头就点满、后段过于灵敏；原版光点/节点/信息卡逻辑保留。
6. `05 TRANSMIT`：联系卡与页脚大字。

### 新增素材

- `assets/media/cosmos/2k_sun.jpg`（222 KB，1536×768 太阳表面纹理）
- `assets/media/cosmos/earth-disc.jpg`（598 KB，无 WebGL 回退）
- 注意：首页新增约 1.4 MB 素材，均为本地文件，无外部 CDN 依赖。

## 访问统计（百度统计已启用）

- `assets/js/analytics.js` 已全站接入（9 个页面），**默认三个接收端全空 = 完全静默**：零外部请求、零 DOM 注入、页面无任何可见变化、访客无需填写任何信息。
- 采集内容：页面浏览、停留时长、滚动深度、点击热区、视频观看进度、邮箱复制、语言切换；只用随机匿名 ID（localStorage）区分独立访客，不含任何身份信息。
- **启用方法**（按需选其一，填入即生效，无需改其他代码）：
  - 百度统计：把 `analytics.js` 顶部 CONFIG 的 `baiduId` 填上站点 ID（hm.js? 后面那串）。
  - Google Analytics 4：填 `gaId`（`G-XXXXXXXXXX`）。
  - 自建上报：填 `endpoint`（一个能收 `application/json` 的地址，用 `sendBeacon` 发）。
  - 也可在页面 `<head>` 里、加载 analytics.js **之前**写 `window.SITE_TRACK = { baiduId: '...' };` 覆盖配置。
- 调试：URL 加 `?track-debug=1`，事件打印到控制台并写入 `window.__trackLog`；`?static=1` 下不采集。
- 纯静态站无后端，不启用接收端就看不到数据（GitHub Pages 只提供仓库 Traffic 的聚合数字，不含访客行为）。

> 本仓库即网站源码；所有页面数据均来自真实项目记录，可溯源。
