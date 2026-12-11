/* ============================================================
   NOËL 单文件版生成器
   ------------------------------------------------------------
   projects/christmas-tree.html 是站内页：带「返回 AI 实验室」、百度统计和
   Service Worker。发给别人看的时候这些都不该跟着走；对方的电脑上更没有
   assets/ 目录，样式、脚本、字体、音乐一样都打不开。

   这个脚本把那张页面搬成一个自带全部资源的单文件 noel.html：CSS、两个脚本、
   两套字体、背景音乐全部内联，运行时不发任何网络请求。
   页面结构直接从源文件改出来，不另写一份 —— 源页改了文案或控件，重跑一遍
   就跟上，不会两边各写一套。

   音乐整首以 base64 挂在文档最后：排在两个脚本之后，页面先出来、音频后解析，
   不会为了 4 MB 的音频把首屏堵住。

   用法：node tools/build-noel-standalone.mjs
   ============================================================ */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const text = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const b64 = (p) => readFileSync(join(ROOT, p)).toString('base64');

/* 下面三个改写器都带断言：源页一改就报错，而不是悄悄生成一份缺胳膊少腿的文件 */
function rep(src, find, to, what) {
  const n = src.split(find).length - 1;
  if (n !== 1) throw new Error(`${what}：期望命中 1 处，实际 ${n} 处`);
  return src.replace(find, () => to);
}
function span(src, start, end, what) {
  const a = src.indexOf(start);
  if (a < 0 || src.indexOf(start, a + 1) >= 0) throw new Error(`${what}：起点缺失或不唯一`);
  const b = src.indexOf(end, a + start.length);
  if (b < 0) throw new Error(`${what}：找不到终点`);
  return [src.slice(0, a).replace(/[ \t]*$/, ''), src.slice(b + end.length)];
}
/* 从 start 删到 end（含），连同这一行后面的换行。带 ?v= 的标签用这个，避免写死版本号 */
function cut(src, start, end, what) {
  const [head, tail] = span(src, start, end, what);
  return head + tail.replace(/^\n/, '');
}
function swap(src, start, end, to, what) {
  const [head, tail] = span(src, start, end, what);
  return head + to + tail;
}

/* ---------- 样式：两套自托管字体换成内联 ---------- */
let css = text('assets/css/noel.css');
css = rep(css, 'url("../fonts/noto-sans-sc-vf.woff2")',
  `url("data:font/woff2;base64,${b64('assets/fonts/noto-sans-sc-vf.woff2')}")`, 'NotoSC 字体');
css = rep(css, 'url("../fonts/cascadia-code.woff2")',
  `url("data:font/woff2;base64,${b64('assets/fonts/cascadia-code.woff2')}")`, 'Cascadia 字体');

/* ---------- 场景脚本：自包含，原样内联 ---------- */
const scene = text('assets/js/noel/noel-scene.js');

/* ---------- 界面脚本：音乐从「边下边播」改成「本地解码」 ---------- */
let ui = text('assets/js/noel/noel-ui.js');

ui = rep(ui,
  `  /* ---------- music：Last Christmas ----------
     曲子已压到 98 kbps（3.3 MB，原 325 kbps / 10.8 MB），播起来只占 12 KB/s。
     页面一出来就把 audio 的 preload 打开，让浏览器自己边下边缓冲；点「开始演示」
     那一刻通常已经缓冲好几秒，play() 立刻就响。
     不再「整首取成 Blob 再播」：那套在 40 KB/s 的链路上要等 4 分钟才下完，
     按钮就一直停在「载入中」。选「静音开始」则把 src 摘掉，不白下 3.3 MB。 */`,
  `  /* ---------- music：Last Christmas ----------
     曲子整首内联在这个文件里，点「开始演示」时解码成 Blob 直接播，不走网络。
     选「静音开始」就不解码，那 3 MB 的 base64 留在文档里不动。 */`,
  '音乐说明');

ui = rep(ui,
  `  var MUSIC_SRC = '../assets/media/noel/last-christmas.m4a';`,
  `  /* 音乐整首以 base64 内联在文档最后（<script id="bgm">）。它排在两个脚本之后，
     页面先出来、音频后解析。文档还在解析时那块 base64 可能只到了一半，
     这时候解码拿到的是一段截断的音频，所以没解析完就先返回 null，
     toggleMusic 记下这次请求，等 DOMContentLoaded 再补播。 */
  var bgmUrl = null, bgmPending = false;
  function loadBgm() {
    if (bgmUrl) return bgmUrl;
    if (d.readyState === 'loading') return null;
    var n = d.getElementById('bgm');
    var bin = atob(n.textContent), len = bin.length, u8 = new Uint8Array(len);
    for (var i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
    n.textContent = '';
    bgmUrl = URL.createObjectURL(new Blob([u8], { type: 'audio/mp4' }));
    return bgmUrl;
  }`,
  'MUSIC_SRC');

ui = rep(ui,
  `  function armMusic() {
    if (armed) return;
    armed = true;
    audio.src = MUSIC_SRC;
    audio.load();
  }`,
  `  function armMusic() {
    if (armed) return true;
    var src = loadBgm();
    if (!src) return false;
    armed = true;
    audio.src = src;
    audio.load();
    return true;
  }`,
  'armMusic');

ui = rep(ui,
  `    if (musicState === 1) {
      audio.pause();
      setMusic(0);
      return;
    }
    musicBusy = true;`,
  `    if (musicState === 1) {
      audio.pause();
      setMusic(0);
      return;
    }
    if (!armMusic()) { bgmPending = true; return; }
    musicBusy = true;`,
  'toggleMusic 守卫');

ui = rep(ui, `    armMusic();\n    var p;`, `    var p;`, 'toggleMusic 里的 armMusic 调用');

/* 站内版靠「先挂 src 让浏览器后台缓冲」，这里音乐本来就在本地，没必要预载 */
ui = rep(ui,
  `  /* 音乐不等 load：门是「点一下再开始」，先把 src 挂上让浏览器后台缓冲。
     300 毫秒内就点了「静音开始」的话，decided 已经置位，别再白下 3.3 MB。 */
  if (!STATIC) setTimeout(function () { if (!decided) armMusic(); }, 300);`,
  `  d.addEventListener('DOMContentLoaded', function () {
    if (!bgmPending) return;
    bgmPending = false;
    toggleMusic();
  });`,
  '音乐预载');

/* ---------- 页面：拆掉站内才有的东西，换成内联资源 ---------- */
let html = text('projects/christmas-tree.html');

html = cut(html, '<link rel="canonical"', '>', 'canonical');
html = cut(html, '<meta property="og:url"', '>', 'og:url');
html = cut(html, '<meta property="og:site_name"', '>', 'og:site_name');
html = cut(html, '<link rel="preload" as="font" type="font/woff2" href="../assets/fonts/noto-sans-sc-vf.woff2"', '>', 'NotoSC 预载');
html = cut(html, '<link rel="preload" as="font" type="font/woff2" href="../assets/fonts/cascadia-code.woff2"', '>', 'Cascadia 预载');
html = cut(html, '<link rel="preconnect" href="https://hm.baidu.com"', '</script>', '百度统计');
html = cut(html, '<script type="application/ld+json">', '</script>', '结构化数据');
html = cut(html, '<a class="back" href="../lab.html"', '</a>', '返回实验室链接');
html = cut(html, '<script src="../assets/js/noel/noel-scene.js', '></script>', 'scene 脚本标签');
html = cut(html, '<script src="../assets/js/noel/noel-ui.js', '></script>', 'ui 脚本标签');
html = cut(html, '<script src="../assets/js/analytics.js', '></script>', '统计脚本');
html = cut(html, '<script src="../assets/js/sw-register.js', '></script>', 'SW 注册脚本');

/* 站内图标是作品集的 L 标；这个文件是给人单看的，换成一颗星 */
const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E"
  + "%3Crect width='64' height='64' rx='14' fill='%2305070c'/%3E"
  + "%3Cpath d='M32 11.5 37.06 27.04 53.4 27.05 40.18 36.66 45.23 52.2 32 42.6 18.77 52.2 23.82 36.66 10.6 27.05 26.94 27.04z' fill='%23e9c98a'/%3E"
  + '%3C/svg%3E';
html = rep(html, '<link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">',
  `<link rel="icon" href="${FAVICON}">`, 'favicon');

html = rep(html, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
  `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">`, 'viewport');

html = swap(html, '<link rel="stylesheet" href="../assets/css/noel.css', '>',
  `<!-- 样式、脚本、字体、音乐全部内联在本文件里，断网也能打开。
     字体是站点自托管的子集：Noto Sans SC（© Adobe）与 Cascadia Code（© Microsoft），
     均为 SIL Open Font License 1.1，许可全文见 https://beiyiovo.github.io/assets/fonts/LICENSE.txt -->
<style>
${css}</style>`, '样式表');

/* ---------- 音频：整首 base64，挂在两个脚本之后 ---------- */
const audio = b64('assets/media/noel/last-christmas.m4a').replace(/(.{76})/g, '$1\n');
html = rep(html, '</body>',
  `<script>
${scene}</script>
<script>
${ui}</script>
<script type="application/octet-stream" id="bgm">
${audio}
</script>
</body>`, '脚本挂载点');

/* ---------- 自检：产物里不许有全角空格、不换行空格、零宽空格、BOM ---------- */
const bad = html.match(/[\u3000\u00a0\u200b\ufeff]/g);
if (bad) throw new Error(`产物里混进了 ${bad.length} 个禁用空白`);

writeFileSync(join(ROOT, 'noel.html'), html, 'utf8');
const kb = (n) => (n / 1024).toFixed(0) + ' KB';
console.log('已生成 noel.html', kb(Buffer.byteLength(html)));
console.log('  样式', kb(Buffer.byteLength(css)), '· 脚本', kb(Buffer.byteLength(scene) + Buffer.byteLength(ui)), '· 音乐', kb(Buffer.byteLength(audio)));
