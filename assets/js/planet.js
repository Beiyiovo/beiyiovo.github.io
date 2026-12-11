/* ============================================================
   planet.js — 首屏星球渲染器（three.js r170 + UnrealBloom，自托管零 CDN）
   蓝超巨星：程序化米粒组织 + 域扭曲等离子丝 + 活跃区亮核 + 日冕 + HDR bloom
   地球：Aceternity 3D Globe 的资产与大气方案（NASA Blue Marble / Black Marble
         白天·夜面·地形凹凸·水面遮罩·云层），移植为原生 three.js
   星环：自研 3D 环带，真实深度测试（远侧在球后、近侧在球前），带行星投影
   交互：拖拽旋转（惯性）/ 时间驱动自转 / 蓝星 <-> 地球原地双向切换
   ============================================================ */
(function () {
  'use strict';

  var SELF = (document.currentScript && document.currentScript.src) || location.href;
  function url(p) { return new URL(p, SELF).href; }

  var mods = null, readyP = null;
  /* 惰性：只有真的要建 3D 星球时才去 import。
     减少动效或 ?static=1 下根本不会建，这时候 three.js 加后处理插件约 700 KB 是白下的；
     而且没人接这个 Promise，import 失败会变成一条 unhandled rejection。 */
  function ready() {
    if (!readyP) {
      readyP = Promise.all([
        import('three'),
        import(url('../vendor/three/addons/postprocessing/EffectComposer.js')),
        import(url('../vendor/three/addons/postprocessing/RenderPass.js')),
        import(url('../vendor/three/addons/postprocessing/UnrealBloomPass.js')),
        import(url('../vendor/three/addons/postprocessing/OutputPass.js'))
      ]).then(function (r) {
        mods = {
          THREE: r[0],
          EffectComposer: r[1].EffectComposer,
          RenderPass: r[2].RenderPass,
          UnrealBloomPass: r[3].UnrealBloomPass,
          OutputPass: r[4].OutputPass
        };
        return mods;
      });
    }
    return readyP;
  }

  /* ---------- 共享 GLSL 噪声库 ---------- */
  var NOISE = [
    'float hash31(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'vec3 hash33(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453123); }',
    'float vnoise(vec3 x){',
    '  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash31(i), b = hash31(i + vec3(1,0,0)), c = hash31(i + vec3(0,1,0)), d = hash31(i + vec3(1,1,0));',
    '  float e = hash31(i + vec3(0,0,1)), g = hash31(i + vec3(1,0,1)), h = hash31(i + vec3(0,1,1)), k = hash31(i + vec3(1,1,1));',
    '  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z);',
    '}',
    'float fbm3(vec3 p){',
    '  float v = 0.0, a = 0.5;',
    '  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.4); a *= 0.5; }',
    '  return v;',
    '}',
    'float fbm5(vec3 p){',
    '  float v = 0.0, a = 0.5;',
    '  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.4); a *= 0.5; }',
    '  return v;',
    '}',
    'float ridge(vec3 p, float pw){ return pow(clamp(1.0 - abs(fbm5(p) * 2.0 - 1.0), 0.0, 1.0), pw); }',
    '/* Worley F1：米粒组织的细胞边界 */',
    'float worley(vec3 p){',
    '  vec3 i = floor(p), f = fract(p);',
    '  float d = 1.0;',
    '  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {',
    '    vec3 g = vec3(float(x), float(y), float(z));',
    '    vec3 o = hash33(i + g);',
    '    d = min(d, length(g + o - f));',
    '  }',
    '  return d;',
    '}'
  ].join('\n');

  /* ---------- 球体顶点着色器（恒星与地球共用） ---------- */
  var SPHERE_VS = [
    'varying vec3 vObj;',
    'varying vec3 vWorldN;',
    'varying vec3 vWorldP;',
    'varying vec3 vWorldT;',
    'varying vec3 vWorldB;',
    'varying vec2 vUv;',
    'void main(){',
    '  vObj = normalize(position);',
    '  vUv = uv;',
    '  /* 切线框架（东 / 北），供地球地形凹凸在切线空间做解析差分。',
    '     不能用 dFdx/dFdy：GPU 的屏幕空间导数按 2x2 像素块取值，',
    '     会让法线和明暗整片呈现方块状。 */',
    '  vec3 oN = normalize(position);',
    '  vec3 oT = cross(vec3(0.0, 1.0, 0.0), oN);',
    '  float tl = length(oT);',
    '  oT = tl > 1e-4 ? oT / tl : vec3(1.0, 0.0, 0.0);',
    '  vec3 oB = cross(oN, oT);',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vWorldP = wp.xyz;',
    '  mat3 m3 = mat3(modelMatrix);',
    '  vWorldN = normalize(m3 * normal);',
    '  vWorldT = normalize(m3 * oT);',
    '  vWorldB = normalize(m3 * oB);',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  /* ---------- 蓝超巨星 + 地球 混合片元着色器 ---------- */
  var SPHERE_FS = [
    'precision highp float;',
    'varying vec3 vObj;',
    'varying vec3 vWorldN;',
    'varying vec3 vWorldP;',
    'varying vec3 vWorldT;',
    'varying vec3 vWorldB;',
    'varying vec2 vUv;',
    'uniform float uTime;',
    'uniform float uMix;',
    'uniform vec3 uLight;',
    'uniform float uCloudRot;',
    'uniform sampler2D uDay;',
    'uniform sampler2D uNight;',
    'uniform sampler2D uBump;',
    'uniform sampler2D uWater;',
    'uniform sampler2D uClouds;',
    'uniform float uEarthReady;',
    '/* 分批到位：x=夜面灯光 y=地形凹凸 z=水面遮罩 w=云层。缺哪张就用中性值顶上，',
    '   所以白天贴图一到就能出地球，其余细节随后补齐，不必等五张全下完。 */',
    'uniform vec4 uReady;',
    NOISE,
    '',
    '/* 蓝超巨星：温度场 -> 色带（整体压暗提饱和，亮核才允许发白） */',
    'vec3 starRamp(float t){',
    '  vec3 c0 = vec3(0.002, 0.008, 0.058);',
    '  vec3 c1 = vec3(0.006, 0.034, 0.290);',
    '  vec3 c2 = vec3(0.018, 0.105, 0.680);',
    '  vec3 c3 = vec3(0.100, 0.380, 1.000);',
    '  vec3 c4 = vec3(0.720, 0.920, 1.000);',
    '  vec3 c = mix(c0, c1, smoothstep(0.00, 0.26, t));',
    '  c = mix(c, c2, smoothstep(0.20, 0.52, t));',
    '  c = mix(c, c3, smoothstep(0.50, 0.90, t));',
    '  c = mix(c, c4, smoothstep(0.92, 1.45, t));',
    '  return c;',
    '}',
    '',
    'vec3 starColor(vec3 p, vec3 N, vec3 V, float mu, out float heat){',
    '  float T = uTime;',
    '  /* 域扭曲：让等离子体随时间翻涌 */',
    '  vec3 w = vec3(fbm3(p * 2.1 + vec3(0.0, T * 0.045, 0.0)),',
    '                fbm3(p * 2.1 + vec3(5.2, T * 0.045, 1.3)),',
    '                fbm3(p * 2.1 + vec3(1.7, T * 0.045, 9.2))) - 0.5;',
    '  vec3 q = p + w * 0.46;',
    '',
    '  float big   = fbm5(q * 1.6 + vec3(0.0, T * 0.02, 0.0));',
    '  /* 米粒组织：细胞中心热、边界暗（光球层的真实结构），频率提高避免读成云团 */',
    '  float gran  = worley(q * 26.0 + vec3(0.0, T * 0.10, 0.0));',
    '  float gran2 = worley(q * 52.0 - vec3(T * 0.16, 0.0, 0.0));',
    '  /* 等离子丝：脊线噪声，幂次调高让丝更细更锐利，只加亮不压暗 */',
    '  float vein  = ridge(q * 5.2 + vec3(T * 0.05, 0.0, 0.0), 5.0);',
    '  float vein2 = ridge(q * 9.0 + vec3(0.0, T * 0.07, 0.0), 6.0);',
    '  float vein3 = ridge(q * 13.0 + vec3(0.0, T * 0.09, 0.0), 7.0);',
    '  /* 活跃区：大块亮斑 */',
    '  float spot  = smoothstep(0.56, 0.84, fbm5(q * 2.6 + vec3(0.0, 0.0, T * 0.04)));',
    '  /* 白热亮核：稀疏、极亮，是 bloom 唯一该吃到的部分。',
    '     fbm3 的实际值域约 0.15~0.82，阈值必须落在这个区间内才有效。 */',
    '  float knot  = pow(smoothstep(0.58, 0.80, fbm3(q * 6.4 + vec3(T * 0.22, 1.1, 0.0))), 2.0);',
    '',
    '  /* 温度场中位数压在 0.41 左右：球体主体是深钴蓝，只有丝与亮核才提亮 */',
    '  float temp = 0.02',
    '              + 0.14 * big',
    '              + 0.09 * (1.0 - smoothstep(0.0, 0.55, gran))',
    '              + 0.05 * (1.0 - smoothstep(0.0, 0.50, gran2))',
    '              + 0.42 * vein + 0.22 * vein2 + 0.16 * vein3',
    '              + 0.36 * spot',
    '              + 1.50 * knot;',
    '  heat = temp;',
    '  vec3 col = starRamp(temp);',
    '',
    '  /* 恒星自发光：无漫反射，但做明显的方向性偏置（右上受光） */',
    '  float key = smoothstep(-0.55, 1.0, dot(N, normalize(uLight)));',
    '  col *= 0.52 + 0.62 * key;',
    '  /* 临边昏暗（真实恒星）给球体体积感 */',
    '  col *= mix(0.42, 1.0, pow(mu, 0.55));',
    '  /* 色球亮边：带 fbm 起伏的燃烧边缘 */',
    '  float fres = pow(1.0 - mu, 3.6);',
    '  float flame = 0.42 + 1.05 * fbm3(p * 9.0 + vec3(0.0, T * 0.35, 0.0));',
    '  col += vec3(0.16, 0.40, 0.92) * fres * 0.66 * flame;',
    '  col += vec3(0.46, 0.74, 1.00) * pow(1.0 - mu, 8.0) * 1.05 * flame;',
    '  return col;',
    '}',
    '',
    'vec3 earthColor(vec3 N, vec3 V, float mu){',
    '  vec3 L = normalize(uLight);',
    '  vec3 day = texture2D(uDay, vUv).rgb;',
    '  vec3 night = texture2D(uNight, vUv).rgb * uReady.x;',
    '  float bump = mix(0.5, texture2D(uBump, vUv).r, uReady.y);',
    '  float water = texture2D(uWater, vUv).r * uReady.z;',
    '  vec2 cuv = vec2(vUv.x + uCloudRot, vUv.y);',
    '  float clouds = texture2D(uClouds, cuv).r * uReady.w;',
    '  float cloudsSh = texture2D(uClouds, cuv + vec2(0.0035, 0.0020)).r * uReady.w;',
    '',
    '  /* 地形凹凸：切线空间解析差分（逐像素平滑，无 2x2 块伪影） */',
    '  float e = 1.0 / 2048.0;',
    '  float hC = bump;',
    '  float hU = texture2D(uBump, vUv + vec2(e, 0.0)).r;',
    '  float hV = texture2D(uBump, vUv + vec2(0.0, e)).r;',
    '  vec3 Nb = normalize(N - 4.0 * ((hU - hC) * normalize(vWorldT) + (hV - hC) * normalize(vWorldB)));',
    '',
    '  float ndl = dot(Nb, L);',
    '  float dayF = smoothstep(-0.14, 0.26, ndl);',
    '  float shade = 0.06 + 1.20 * pow(clamp(ndl, 0.0, 1.0), 0.92);',
    '',
    '  /* 陆地与海面：海面压暗并加蓝，陆地保留贴图色彩 */',
    '  vec3 surf = mix(day, day * vec3(0.62, 0.80, 1.05), water * 0.55);',
    '  surf *= 1.0 - 0.30 * cloudsSh * (1.0 - water * 0.4);',
    '  vec3 col = surf * shade;',
    '',
    '  /* 云层：受光侧更亮，背光侧保留微弱散射 */',
    '  float cl = smoothstep(0.08, 0.92, clouds);',
    '  vec3 cloudCol = vec3(1.0, 1.0, 1.0) * (0.10 + 1.08 * pow(clamp(ndl + 0.12, 0.0, 1.0), 0.85));',
    '  col = mix(col, cloudCol, cl * 0.92);',
    '',
    '  /* 海面高光：极淡的宽泛光泽，避免在球面上糊出一块灰斑 */',
    '  vec3 H = normalize(L + V);',
    '  float spec = pow(max(dot(Nb, H), 0.0), 90.0) * water * (1.0 - cl) * dayF;',
    '  col += vec3(1.00, 0.96, 0.88) * spec * 0.12;',
    '',
    '  /* 夜面：城市灯光 + 极弱环境光。先用 smoothstep 切掉 JPEG 噪底，避免放大成色块 */',
    '  float nightF = 1.0 - smoothstep(-0.20, 0.10, ndl);',
    '  vec3 lights = smoothstep(0.05, 0.62, night) * vec3(1.00, 0.80, 0.50);',
    '  col += lights * nightF * (1.0 - cl * 0.75) * 0.85;',
    '  col += vec3(0.012, 0.028, 0.062) * nightF;',
    '',
    '  /* 晨昏线：大气散射带来的暖色过渡带 */',
    '  float term = smoothstep(-0.16, 0.02, ndl) * (1.0 - smoothstep(0.02, 0.30, ndl));',
    '  col += vec3(0.34, 0.20, 0.12) * term * 0.30;',
    '',
    '  /* 大气：表面边缘的瑞利散射蓝边 */',
    '  float fres = pow(1.0 - mu, 2.6);',
    '  float atmo = fres * (0.22 + 0.78 * smoothstep(-0.30, 0.70, ndl));',
    '  col += vec3(0.24, 0.56, 1.00) * atmo * 1.05;',
    '  col += vec3(0.42, 0.72, 1.00) * pow(1.0 - mu, 8.0) * 0.55 * (0.35 + 0.65 * dayF);',
    '  return col;',
    '}',
    '',
    'void main(){',
    '  vec3 N = normalize(vWorldN);',
    '  vec3 V = normalize(cameraPosition - vWorldP);',
    '  float mu = clamp(dot(N, V), 0.0, 1.0);',
    '  vec3 col = vec3(0.0);',
    '  if (uMix < 0.999) {',
    '    float heat;',
    '    vec3 s = starColor(normalize(vObj), N, V, mu, heat);',
    '    col = s * 0.90;',
    '  }',
    '  if (uMix > 0.001 && uEarthReady > 0.5) {',
    '    vec3 e = earthColor(N, V, mu);',
    '    if (uMix < 0.999) col = mix(col, e, uMix);',
    '    else col = e;',
    '  }',
    '  /* 切换时的白热闪一下，避免生硬切变 */',
    '  float flash = sin(uMix * 3.14159265) * 0.55;',
    '  col += vec3(0.55, 0.78, 1.00) * flash;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  /* ---------- 日冕（面向相机的加色面片，仅在轮廓外绘制） ---------- */
  var CORONA_VS = [
    'varying vec2 vP;',
    'void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');

  var CORONA_FS = [
    'precision highp float;',
    'varying vec2 vP;',
    'uniform float uTime;',
    'uniform float uR;',
    'uniform float uGain;',
    'uniform vec3 uLight;',
    NOISE,
    'void main(){',
    '  float r = length(vP) / uR;',
    '  if (r < 0.992) discard;',
    '  float h = r - 1.0;',
    '  /* 用圆周坐标采样 3D 噪声，避免 atan 接缝 */',
    '  vec2 dir = normalize(vP);',
    '  vec3 cyl = vec3(dir.x, dir.y, 0.0);',
    '  float t = uTime;',
    '  float n1 = fbm5(vec3(cyl.xy * 3.2, h * 4.0 - t * 0.30));',
    '  float n2 = fbm5(vec3(cyl.xy * 7.5 + 4.0, h * 9.0 - t * 0.55));',
    '  float n3 = fbm3(vec3(cyl.xy * 16.0 + 9.0, h * 18.0 - t * 0.90));',
    '  float stream = pow(clamp(n1 * 0.62 + n2 * 0.42 + n3 * 0.16, 0.0, 1.0), 1.55);',
    '  float tongue = smoothstep(0.42, 0.80, pow(clamp(1.0 - abs(n2 * 2.0 - 1.0), 0.0, 1.0), 2.2) * 0.80 + n3 * 0.30);',
    '  float tight = exp(-h * 30.0) * 0.95;',
    '  float mid = exp(-h * 10.0) * 0.34;',
    '  float wide = exp(-h * 4.2) * 0.10;',
    '  float a = tight + (mid + wide) * (0.35 + 0.95 * stream) + tongue * mid * 0.45;',
    '  /* 受光侧（右上）更亮 */',
    '  float side = 0.52 + 0.62 * smoothstep(-0.6, 0.9, dot(dir, normalize(uLight.xy)));',
    '  a *= side;',
    '  /* 远端淡出，保证画布边缘不可见 */',
    '  a *= 1.0 - smoothstep(0.26, 0.62, h);',
    '  vec3 hot = vec3(0.92, 0.97, 1.00);',
    '  vec3 cool = vec3(0.20, 0.52, 1.00);',
    '  vec3 col = mix(hot, cool, smoothstep(0.0, 0.34, h));',
    '  gl_FragColor = vec4(col * a * uGain, 0.0);',
    '}'
  ].join('\n');

  /* ---------- 星环（自研 3D 环带 + 行星投影） ---------- */
  var RING_VS = [
    'varying vec3 vLocal;',
    'varying vec3 vWorldP;',
    'void main(){',
    '  vLocal = position;',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vWorldP = wp.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var RING_FS = [
    'precision highp float;',
    'varying vec3 vLocal;',
    'varying vec3 vWorldP;',
    'uniform float uInner;',
    'uniform float uOuter;',
    'uniform vec3 uLight;',
    'uniform float uTime;',
    'uniform float uGain;',
    'uniform float uTint;',
    'float h11(float x){ return fract(sin(x * 127.1) * 43758.5453); }',
    'float n11(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }',
    'void main(){',
    '  float rad = length(vLocal.xy);',
    '  float t = clamp((rad - uInner) / (uOuter - uInner), 0.0, 1.0);',
    '  /* 土星式环带剖面：C 环（暗）/ B 环（最亮）/ 卡西尼缝 / A 环 / 外缘细环 */',
    '  float band = 0.0;',
    '  band += smoothstep(0.00, 0.05, t) * (1.0 - smoothstep(0.10, 0.17, t)) * 0.42;',
    '  band += smoothstep(0.20, 0.26, t) * (1.0 - smoothstep(0.50, 0.56, t)) * 1.00;',
    '  band += smoothstep(0.63, 0.67, t) * (1.0 - smoothstep(0.84, 0.90, t)) * 0.74;',
    '  band += smoothstep(0.93, 0.95, t) * (1.0 - smoothstep(0.975, 1.00, t)) * 0.36;',
    '  /* 细环纹：沿半径的高频一维噪声 */',
    '  float ringlet = 0.70 + 0.30 * n11(t * 150.0) + 0.18 * (n11(t * 520.0) - 0.5);',
    '  /* 冰尘漂移：沿方位角的极淡起伏。频率必须低、幅度必须小，',
    '     否则会被读成「一串虚线 / 珠串」（用户三次抱怨的点）。 */',
    '  float ang = atan(vLocal.y, vLocal.x);',
    '  float dust = 0.965 + 0.035 * sin(ang * 26.0 + t * 0.35);',
    '  float a = band * ringlet * dust;',
    '',
    '  /* 行星投影：沿光线方向做球面求交 */',
    '  vec3 L = normalize(uLight);',
    '  float b = dot(vWorldP, L);',
    '  float disc = b * b - (dot(vWorldP, vWorldP) - 1.0);',
    '  float shadow = 1.0;',
    '  if (b < 0.0) shadow = 1.0 - smoothstep(0.0, 0.10, disc);',
    '  /* 相位：朝光一侧更亮 */',
    '  float phase = 0.62 + 0.38 * smoothstep(-1.0, 1.0, dot(normalize(vWorldP), L));',
    '  float lit = mix(0.10, 1.0, shadow) * phase;',
    '',
    '  vec3 inner = vec3(0.62, 0.80, 1.00);',
    '  vec3 outer = vec3(0.92, 0.97, 1.00);',
    '  vec3 col = mix(inner, outer, smoothstep(0.10, 0.85, t));',
    '  col = mix(col, vec3(0.70, 0.90, 1.00), uTint * 0.25);',
    '  a = clamp(a * 0.78, 0.0, 1.0);',
    '  gl_FragColor = vec4(col * lit * uGain * a, a);',
    '}'
  ].join('\n');

  /* ---------- 地球大气辉光（Aceternity 3D Globe 方案：背面球 + 菲涅尔） ---------- */
  var ATMO_VS = [
    'varying vec3 vWorldN;',
    'varying vec3 vWorldP;',
    'void main(){',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vWorldP = wp.xyz;',
    '  vWorldN = normalize(mat3(modelMatrix) * normal);',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var ATMO_FS = [
    'precision highp float;',
    'varying vec3 vWorldN;',
    'varying vec3 vWorldP;',
    'uniform vec3 uLight;',
    'uniform float uGain;',
    'uniform float uLimb;',
    'void main(){',
    '  vec3 N = normalize(vWorldN);',
    '  vec3 V = normalize(cameraPosition - vWorldP);',
    '  float mu = dot(N, V);',
    '  /* 背面壳层：mu=0 是壳层外缘，mu=-uLimb 是行星轮廓。',
    '     亮度从轮廓向外缘衰减到 0 —— 得到贴合球缘的柔光，而不是硬边圆盘。 */',
    '  float rim = pow(clamp(-mu / uLimb, 0.0, 1.0), 2.4);',
    '  float day = 0.20 + 0.80 * smoothstep(-0.40, 0.60, dot(normalize(vWorldP), normalize(uLight)));',
    '  vec3 col = vec3(0.30, 0.62, 1.00) * rim * day;',
    '  gl_FragColor = vec4(col * uGain, 0.0);',
    '}'
  ].join('\n');

  function build(canvas, M) {
    var THREE = M.THREE;
    var EARTH = location.search.indexOf('earth=1') > -1;

    var renderer = new THREE.WebGLRenderer({
      canvas: canvas, alpha: true, antialias: false,
      premultipliedAlpha: true, powerPreference: 'high-performance'
    });
    if (!renderer.capabilities.isWebGL2) { renderer.dispose(); return null; }
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NoToneMapping;

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);

    /* 相机距离：让单位球在画布中的视半径占半高的 SPHERE_FRAC */
    var SPHERE_FRAC = 0.4875;
    var half = 19 * Math.PI / 180;
    var camDist = 1 / Math.sin(Math.atan(Math.tan(half) * SPHERE_FRAC));
    camera.position.set(0, 0, camDist);
    camera.lookAt(0, 0, 0);

    var LIGHT = new THREE.Vector3(0.58, 0.66, 0.48).normalize();

    /* ---- 贴图 ---- */
    var loader = new THREE.TextureLoader();
    function tex(path, srgb) {
      var t = loader.load(path);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    var blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    blank.needsUpdate = true;

    var uSphere = {
      uTime: { value: 0 }, uMix: { value: 0 }, uLight: { value: LIGHT },
      uCloudRot: { value: 0 }, uEarthReady: { value: 0 },
      uReady: { value: new THREE.Vector4(0, 0, 0, 0) },
      uDay: { value: blank }, uNight: { value: blank }, uBump: { value: blank },
      uWater: { value: blank }, uClouds: { value: blank }
    };

    var sphereMat = new THREE.ShaderMaterial({
      uniforms: uSphere, vertexShader: SPHERE_VS, fragmentShader: SPHERE_FS
    });
    var sphereGeo = new THREE.SphereGeometry(1, 128, 96);
    var sphere = new THREE.Mesh(sphereGeo, sphereMat);

    var tilt = new THREE.Group();
    tilt.rotation.z = -12 * Math.PI / 180;
    var spin = new THREE.Group();
    spin.add(sphere);
    tilt.add(spin);
    scene.add(tilt);

    /* ---- 日冕 ---- */
    var uCorona = { uTime: { value: 0 }, uR: { value: 1 }, uGain: { value: 0.8 }, uLight: { value: LIGHT } };
    var coronaMat = new THREE.ShaderMaterial({
      uniforms: uCorona, vertexShader: CORONA_VS, fragmentShader: CORONA_FS,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
    });
    var corona = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), coronaMat);
    corona.renderOrder = 5;
    scene.add(corona);

    /* ---- 星环 ---- */
    var RING_IN = 1.22, RING_OUT = 1.52;
    var uRing = {
      uInner: { value: RING_IN }, uOuter: { value: RING_OUT }, uLight: { value: LIGHT },
      uTime: { value: 0 }, uGain: { value: 1.0 }, uTint: { value: 0 }
    };
    var ringMat = new THREE.ShaderMaterial({
      uniforms: uRing, vertexShader: RING_VS, fragmentShader: RING_FS,
      transparent: true, premultipliedAlpha: true, side: THREE.DoubleSide,
      depthTest: true, depthWrite: false
    });
    var ring = new THREE.Mesh(new THREE.RingGeometry(RING_IN, RING_OUT, 256, 4), ringMat);
    ring.rotation.x = -64.8 * Math.PI / 180;
    var ringHolder = new THREE.Group();
    ringHolder.rotation.z = -12 * Math.PI / 180;
    ringHolder.add(ring);
    ring.renderOrder = 2;
    scene.add(ringHolder);

    /* ---- 地球大气 ---- */
    var ATMO_R = 1.12;
    var uAtmo = {
      uLight: { value: LIGHT }, uGain: { value: 0 },
      uLimb: { value: Math.sqrt(1 - 1 / (ATMO_R * ATMO_R)) }
    };
    var atmoMat = new THREE.ShaderMaterial({
      uniforms: uAtmo, vertexShader: ATMO_VS, fragmentShader: ATMO_FS,
      transparent: true, side: THREE.BackSide, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
    });
    var atmo = new THREE.Mesh(new THREE.SphereGeometry(ATMO_R, 96, 64), atmoMat);
    atmo.renderOrder = 4;
    atmo.visible = false;
    scene.add(atmo);

    /* ---- 后处理：HDR + UnrealBloom + ACES ---- */
    var rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    var composer = new M.EffectComposer(renderer, rt);
    composer.addPass(new M.RenderPass(scene, camera));
    var bloom = new M.UnrealBloomPass(new THREE.Vector2(4, 4), 0.52, 0.46, 0.90);
    /* three 的 bloom 模糊通道固定输出 alpha=1，叠加后会让整块画布变不透明、
       盖住页面星云。改成只加颜色、不动 alpha，保持画布透明。 */
    bloom.blendMaterial.blending = THREE.CustomBlending;
    bloom.blendMaterial.blendEquation = THREE.AddEquation;
    bloom.blendMaterial.blendSrc = THREE.OneFactor;
    bloom.blendMaterial.blendDst = THREE.OneFactor;
    bloom.blendMaterial.blendSrcAlpha = THREE.ZeroFactor;
    bloom.blendMaterial.blendDstAlpha = THREE.OneFactor;
    composer.addPass(bloom);
    composer.addPass(new M.OutputPass());
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    /* ---- 状态 ---- */
    var yaw = EARTH ? 1.9 : 0.6, pitch = -0.10, vy = 0, vp = 0;
    var dragging = false, lastX = 0, lastY = 0, moved = false, startX = 0;
    var auto = 1, zoom = 1;
    var dprCap = 1.6;
    var mode = EARTH ? 'earth' : 'blue';
    /* 地球贴图就绪前 mix 保持 0（继续显示蓝星），避免 uMix=1 且贴图未到时着色器输出纯黑球 */
    var mix = 0, mixTarget = 0;
    var earthLoading = false, earthReady = false, earthTimer = 0;
    var lastNow = 0;

    function coreWrap() { return document.getElementById('coreWrap'); }
    function hint(on) {
      var w = coreWrap();
      if (w) w.classList.toggle('earth-loading', !!on);
    }
    function setBtn() {
      var b = document.querySelector('.star-mode');
      if (!b) return;
      var s = b.querySelector('span');
      /* 五张贴图都试过了却一张都没成：按钮如实说明，而不是让人点了看它空转 */
      if (earthDone >= EARTH_TEX.length && !earthReady) {
        b.setAttribute('aria-disabled', 'true');
        b.disabled = true;
        b.removeAttribute('busy');
        if (s) {
          s.setAttribute('data-en', 'EARTH TEXTURES UNAVAILABLE');
          s.setAttribute('data-zh', '地球贴图加载失败');
          s.textContent = document.documentElement.dataset.lang === 'en' ? 'EARTH TEXTURES UNAVAILABLE' : '地球贴图加载失败';
        }
        return;
      }
      b.setAttribute('aria-pressed', mode === 'earth' ? 'true' : 'false');
      if (!earthLoading) b.removeAttribute('busy');
      if (s) {
        var en = mode === 'earth' ? 'STAR MODE' : 'EARTH MODE';
        var zh = mode === 'earth' ? '恒星模式' : '地球模式';
        /* data-zh 也要跟着改：app.js 初始化时把 data-zh 快照成了「地球模式」，
           不更新的话切回中文会显示一个和实际相反的标签 */
        s.setAttribute('data-en', en);
        s.setAttribute('data-zh', zh);
        s.textContent = document.documentElement.dataset.lang === 'en' ? en : zh;
      }
    }
    function applyMode(m) {
      /* 地球贴图还没到位时点了不算数：只把加载叫起来，mode 和标签都不动。
         原来的写法会把 mode 直接改成 'earth'、标签翻成「恒星模式」，星球却永远不变。 */
      if (m === 'earth' && !earthReady) {
        wantEarth = true;
        if (!earthLoading) loadEarth();
        return;
      }
      wantEarth = false;
      mode = m;
      mixTarget = m === 'earth' ? 1 : 0;
      var w = coreWrap();
      if (w) w.classList.toggle('earth-mode', m === 'earth');
      setBtn();
    }

    /* 地球贴图分批到位：白天图一到就能切，其余四张随后补齐。
       五张合计约 467 KB（已压过），国内 28 KB/s 下全下完约 17 秒，
       但用户只需等白天图（约 6 秒），其余细节在后台补上。 */
    var EARTH_TEX = [
      { key: 'uDay', name: 'earth_day', srgb: true, slot: -1 },
      { key: 'uNight', name: 'earth_night', srgb: true, slot: 0 },
      { key: 'uBump', name: 'earth_bump', srgb: false, slot: 1 },
      { key: 'uWater', name: 'earth_water', srgb: false, slot: 2 },
      { key: 'uClouds', name: 'earth_clouds', srgb: false, slot: 3 }
    ];
    var earthDone = 0;
    var wantEarth = false;
    var earthGaveUp = false;

    function setHint(text) {
      var el = document.querySelector('.earth-hint');
      if (el) el.textContent = text;
    }

    function loadEarth(silent) {
      if (earthLoading || earthGaveUp || earthDone >= EARTH_TEX.length) return;
      earthLoading = true;
      /* 静默预加载（后台）时不显示加载提示，按钮也不进 busy 态 */
      if (!silent) {
        hint(true);
        var btn = document.querySelector('.star-mode');
        if (btn) btn.setAttribute('busy', '1');
      }
      var base = 'assets/media/cosmos/';
      /* TextureLoader 没有超时：贴图卡在连接中时既不 onLoad 也不 onError，
         按钮会一直顶着 busy 转圈。给它一个上限，到点按「加载失败」处理。 */
      clearTimeout(earthTimer);
      earthTimer = setTimeout(function () {
        if (earthReady) return;
        earthGaveUp = true;
        earthLoading = false;
        wantEarth = false;
        hint(false);
        setBtn();
      }, 20000);

      EARTH_TEX.forEach(function (spec) {
        /* 注意：three.js 的 TextureLoader.load() 只调用第二个参数回调，
           给 texture 对象挂 .onload 属性永远不会被触发（已实测验证）。 */
        var t = loader.load(base + spec.name + '.jpg', function () {
          uSphere[spec.key].value = t;
          earthDone++;
          if (spec.slot >= 0) {
            var v = uSphere.uReady.value;
            v.setComponent(spec.slot, 1);
          } else {
            /* 白天贴图到位 = 可以切到地球了 */
            earthReady = true;
            clearTimeout(earthTimer);
            uSphere.uEarthReady.value = 1;
            earthLoading = false;
            hint(false);
            if (wantEarth) applyMode('earth'); else setBtn();
          }
          if (earthDone < EARTH_TEX.length) {
            setHint('LOADING EARTH ' + earthDone + '/' + EARTH_TEX.length);
          }
          if (earthDone >= EARTH_TEX.length) setBtn();
        }, undefined, function () {
          earthDone++;
          if (earthDone >= EARTH_TEX.length) {
            earthLoading = false;
            wantEarth = false;
            hint(false);
            setBtn();
          }
        });
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        if (spec.srgb) t.colorSpace = THREE.SRGBColorSpace;
      });
    }

    function resize() {
      var r = canvas.getBoundingClientRect();
      if (!r.width) return;
      var dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      var w = Math.max(2, Math.round(r.width * dpr));
      var h = Math.max(2, Math.round(r.height * dpr));
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      bloom.resolution.set(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    /* 自适应画质：cosmic.js 实测帧率过低时逐级降档。
       只降渲染分辨率和 bloom（bloom 是首屏最贵的一步），色调映射链路保持不变。 */
    var DPR_CAPS = [1.6, 1.25, 1.0, 0.75];
    function setQuality(q) {
      q = Math.max(0, Math.min(DPR_CAPS.length - 1, q | 0));
      dprCap = DPR_CAPS[q];
      bloom.enabled = q < DPR_CAPS.length - 1;
      resize();
    }

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; moved = false;
      lastX = e.clientX; lastY = e.clientY; startX = e.clientX;
      vy = 0; vp = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (Math.abs(e.clientX - startX) > 4) moved = true;
      yaw += dx * 0.008;
      pitch = Math.max(-1.1, Math.min(1.1, pitch + dy * 0.006));
      vy = dx * 0.008; vp = dy * 0.006;
    });
    function endDrag() { dragging = false; }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('click', function (e) {
      if (moved) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    function draw(now) {
      var dt = lastNow ? Math.min((now - lastNow) / 1000, 0.08) : 0.016;
      lastNow = now;
      if (!dragging) {
        yaw += vy + (mode === 'earth' ? 0.30 : 0.16) * auto * dt;
        pitch = Math.max(-1.1, Math.min(1.1, pitch + vp * (dt * 60)));
        vy *= Math.pow(0.06, dt); vp *= Math.pow(0.06, dt);
      }
      /* 模式切换：约 0.9 秒完成 */
      var step = dt / 0.9;
      if (mix < mixTarget) mix = Math.min(mixTarget, mix + step);
      else if (mix > mixTarget) mix = Math.max(mixTarget, mix - step);
      var k = mix * mix * (3 - 2 * mix);

      spin.rotation.y = yaw;
      tilt.rotation.x = pitch;
      var s = zoom;
      tilt.scale.set(s, s, s);

      var t = now / 1000;
      uSphere.uTime.value = t;
      uSphere.uMix.value = k;
      uSphere.uCloudRot.value = (t * 0.0045) % 1;
      uCorona.uTime.value = t;
      uCorona.uGain.value = (1 - k) * 0.8;
      corona.visible = k < 0.999;
      uRing.uTime.value = t;
      /* 地球模式下把星环压暗，让地球成为清晰主体 */
      uRing.uGain.value = 0.88 - 0.50 * k;
      uRing.uTint.value = k;
      uAtmo.uGain.value = k * 0.9;
      atmo.visible = k > 0.001;

      /* bloom 随模式微调：恒星更热、地球更克制 */
      bloom.strength = 0.52 - 0.26 * k;
      bloom.radius = 0.46 - 0.10 * k;
      bloom.threshold = 0.90 - 0.06 * k;

      composer.render(dt);
    }

    function setZoom(z) { zoom = z; }
    function setAuto(on) { auto = on; }

    applyMode(mode);
    resize();

    /* 后台预加载地球贴图：首屏就绪、用户空闲 2.5 秒后静默开始，
       这样点「地球模式」时通常已经下完，切换是即时的，不会在按钮上干等。
       预加载不阻塞任何首屏资源，也不显示加载提示。 */
    if (!EARTH) {
      setTimeout(function () { loadEarth(true); }, 2500);
    }

    return {
      draw: draw, resize: resize, setZoom: setZoom, setAuto: setAuto,
      setQuality: setQuality,
      isDragging: function () { return dragging; },
      setMode: applyMode,
      getMode: function () { return mode; },
      syncBtn: setBtn
    };
  }

  /* ---------- 对外接口 ---------- */
  window.Planet3D = {
    create: function (canvas) {
      return ready().then(function (M) {
        var p = build(canvas, M);
        if (!p) throw new Error('webgl2 unavailable');
        return p;
      });
    },
    whenReady: function () { return ready(); }
  };

  /* 模式按钮：独立绑定，不依赖渲染器是否创建 */
  (function () {
    var btn = document.querySelector('.star-mode');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var p = window.__planet;
      if (!p) return;
      p.setMode(p.getMode() === 'earth' ? 'blue' : 'earth');
    });
    /* 切语言时把按钮文案重刷一遍。链式保留前一个钩子 —— app.js 只认一个 __onLangChange，
       新脚本直接赋值会把前面注册的悄悄吞掉。 */
    var prev = window.__onLangChange;
    window.__onLangChange = function (l) {
      if (prev) { try { prev(l); } catch (e) {} }
      var p = window.__planet;
      if (p && p.syncBtn) p.syncBtn();
    };
  })();

  window.__planetToggleMode = function () {
    var p = window.__planet;
    if (p) p.setMode(p.getMode() === 'earth' ? 'blue' : 'earth');
  };
})();
