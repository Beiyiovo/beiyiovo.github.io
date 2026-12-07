# Beiyiovo · 个人作品集 / Portfolio

嵌入式 / IoT 全栈作品集网站（纯静态，零构建）。

- 中文 / English 双语切换（右上角）
- 访问线上版：https://beiyiovo.github.io/
- 本地预览：`python -m http.server 8787`

## 结构与约定

- 设计系统集中在 `assets/css/main.css` 顶部变量：`--bg / --ink / --acc / --grad / --radius`。
- 字体自托管：`assets/fonts/`（Noto Sans SC 可变字重 + Cascadia Code，均为 OFL，已子集化，约 245 KB）。
  新增文案若含生僻字，需重新子集化，见 `assets/fonts/LICENSE.txt`。
- 首页动效：`assets/js/planet.js`（three.js r170 星球渲染器 + 自托管 UnrealBloom）、`assets/js/cosmic.js`（星云、星流、轨道、档案预览、光标）、`assets/js/dome.js`（3D 球带照片画廊）、`assets/js/visuals.js`（「轨迹」滚动星轨，原交互保留）；实验室互动：`assets/js/lab.js`。
- 双语机制未变：所有可见文案 `data-i18n` + `data-en` 成对；JS 动态生成的文案要自己挂 `window.__onLangChange` 钩子（`app.js` 会以 `lang` 为参数调用它，钩子要链式保留前一个）。
- `?static=1` 会关闭全部过渡与动画，用于截图比对；`prefers-reduced-motion` 同样降级。
- 改 css/js 后请同步把各页 `?v=N` 加一：共享资源当前 v=25；首页专属资源：cosmic.css v=42 / planet.js v=102 / cosmic.js v=7 / dome.js v=7 / visuals.js v=30。
- 页面共 9 个：`index / lab / shorts / about`、4 个项目页、`404`。
- 短片页 `shorts.html`：自建弹层播放器，点击才注入 `src`、退出即卸载；卡片用 `data-src` / `data-dur` / `data-ratio`（竖屏写 `720/1140` 之类实际比例），加片复制一张 `article.vcard` 即可。
- 短片页结构：Hero 主推位放 EP.01（92 秒完整 AI 结对开发录屏）→ `01 片单` 三支分别介绍 → `02 制作全流程` 六步（`.steps`）→ `03 边界` 四条原则（`.rule-grid`）。封面统一为 16:9 / 16:10 合成图，制作方式见 `03_过程记录/短片素材/`。
- 项目卡封面：`photo` 类整幅铺图（配 `plate-cap on-photo` 角标）；`frame` 类为浏览器框网页截图；`plate` 类承托白底图纸。


## 首页视觉层（R8.0 · COSMOS）

首页是独立的一套视觉层，只由 `index.html` 引用，**不改动其余 8 个页面的样式**：

- `assets/css/cosmic.css`：宇宙版设计系统与版式（分栏 Hero、轨道、档案、3D 球带、技术栈、星轨、联系）。所有规则以 `.cosmic` / 新类名为作用域。
- `assets/js/planet.js`：**three.js r170 + 自托管 UnrealBloom** 的星球渲染器（不再手写 WebGL，不再用 SVG 星环）。经典脚本，用动态 `import()` 加载 three 与后处理插件，路径相对 `document.currentScript.src` 解析；`index.html` 的 `<head>` 里有 importmap 把裸 `three` 指到 `assets/vendor/three/three.module.min.js`。`Planet3D.create(canvas)` **返回 Promise**，`window.__planet` 在 resolve 后才可用。
  - **蓝超巨星**：完全程序化，不采样任何贴图。温度场 = 大尺度能量团 + Worley F1 米粒组织 + 三层域扭曲脊线等离子丝 + 活跃区 + 稀疏白热亮核；`starRamp()` 把温度映射到「近黑深蓝 → 深海军蓝 → 钴蓝 → 电光蓝 → 白热」五档色带，中位数压在 0.41 左右，所以球体主体是深钴蓝、只有丝与亮核才提亮。右上受光（`0.52 + 0.62 * key`）、临边昏暗、带 fbm 起伏的色球亮边。
  - **地球**：移植 Aceternity 3D Globe 的资产与大气方案。白天 / 夜面城市灯光 / 地形凹凸 / 水面遮罩 / 云层五张 NASA 贴图；凹凸用**切线空间解析差分**（不能用 `dFdx/dFdy`：GPU 屏幕空间导数按 2×2 像素块取值，会让法线与明暗整片呈现方块状）；云层独立漂移、晨昏线暖色带、海面高光、背面球 + 菲涅尔的瑞利蓝边。
  - **星环**：自研 3D 环带（`RingGeometry` + 自定义 shader），土星式环带剖面（C 环 / B 环 / 卡西尼缝 / A 环 / 外缘细环）、沿半径细环纹、行星投影（球面求交）、相位受光。靠**真实深度测试**实现「远侧在球后、近侧在球前」，天然是完整闭合的一圈。方位角调制必须低频低幅，否则会被读成「一串虚线 / 珠串」。
  - **日冕**：面向相机的加色面片，`CustomBlending` 只加 RGB 不动 alpha，圆周 3D 噪声避免 `atan` 接缝。
  - **模式切换**：同一套着色器用 `uMix` 原地混合（0.9 秒 + 白热闪光），按钮调 `setMode()`，**不跳页**；`?earth=1` 只作深链初始化。地球贴图就绪前 `uMix` 保持 0（继续显示蓝星），避免贴图未到时着色器输出纯黑球。
  - 交互：拖拽惯性、自转**按时间推进**（地球 0.30 rad/s ≈ 21 秒一圈，蓝星 0.16 rad/s）、`setZoom` / `setAuto` / `setMode` / `getMode`。
- `assets/js/cosmic.js`：Canvas 星流/曲速/爆炸、WebGL 星云、可拖拽行星轨道（6 个项目）、作品档案跟随光标预览、自定义光标、卫星与计数器。语言切换钩子链式挂载在 `window.__onLangChange`。
- `assets/js/dome.js`：**3D 球带照片画廊**（原生移植自 ReactBits DomeGallery，纯 CSS 3D，无 WebGL / 无 three.js / 无 React）。16 列 × 4 行经纬瓦片贴在半径 R 的球面上，`perspective = 2R`，瓦片取弧长的 0.88 倍留缝；`backface-visibility: hidden` 只露出朝向观众的前半球。可拖拽旋转 + 惯性 + 空闲自转（5.2°/秒）；点击瓦片弹出放大层（项目标签 + 标题 + 「打开完整拆解」链接，Esc 关闭）。33 张真实项目照片循环铺满 64 个槽位。
  - 瓦片用 `assets/media/dome/` 下的 420×420 WebP 缩略图（合计约 376 KB），放大层用 `assets/media/` 原图。缩略图由 `tools/make_dome_thumbs.py` 生成（裁切锚点与 CSS 的 `object-position: 50% 18%` 一致）。
  - 图片**不能**用 `loading="lazy"`：瓦片布局位置在 -999px，靠 3D 变换才上屏，浏览器会判定为远离视口而永不加载。改为 `IntersectionObserver` 在球带进入视口前 600px 注入 `src`，并按列离镜头中心的角度排序，由正面向外铺开。
- 降级：无 WebGL2 时星球回退为 `.core` 的 CSS 渐变蓝超巨星；球带在 `?static=1` / `prefers-reduced-motion` / 无 CSS 3D 时退化为纯照片网格（同一批 DOM，内容完整可点）。
- 版权与授权：three.js r170（MIT）、NASA Blue Marble / Black Marble 贴图（公有领域）、ReactBits DomeGallery（MIT + Commons Clause）、Aceternity 3D Globe（Aceternity License），详见 `assets/media/cosmos/CREDITS.txt`，页脚已署名。旧版太阳贴图 `sun_pot.jpg` 与 `earth_pot.jpg` 已无引用并删除。

### 首页结构

1. Hero：100vh，45° 倾斜的 3D 恒星 + 星环 + 日冕，左侧主张与实测数据。页面正常向下滚动，不缩放、不变形；星球只在拖拽/点击时旋转。右下角 HUD 有地球模式按钮，可与蓝星双向切换。
2. `01 ORBIT`：六颗行星对应六个项目，可拖动旋转、悬停切换信息、点击进入详情。
3. `02 ARCHIVE`：顶部是 **3D 球带照片画廊**（可拖拽、点击进项目），下面是作品档案列表，桌面悬停跟随大图预览，移动端收为纯文字行。
4. `03 STACK`：四层技术栈，悬停高亮；技术滚动带。
5. `04 TRACE`：滚动星轨。进度改为「整条星轨完整进入视野时进度为 0（正看到第一条），继续下滑立即推进；最后一站快要离场（舞台顶部到 -18% 高度）时正好走完」，避免刚露头就点满、后段过于灵敏；原版光点/节点/信息卡逻辑保留。
6. `05 TRANSMIT`：联系卡与页脚大字。

### 首页素材

- `assets/media/cosmos/`：五张地球贴图（`earth_day` / `earth_night` / `earth_bump` / `earth_clouds` 各 2048×1024，`earth_water` 1024×512，合计约 1.0 MB，仅在切到地球模式时才加载，不拖慢首屏）+ `earth-disc.jpg`（768×768，保留的静态兜底资产，当前无页面引用）+ `CREDITS.txt`。
- `assets/vendor/three/`：three.js r170 单文件 ES 模块（691 KB）+ 后处理 addons，合计约 733 KB，全部自托管，**无外部 CDN 依赖**。
- 3D 球带复用 `assets/media/` 里已有的真实项目照片，不新增图片。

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
