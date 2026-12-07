/* ============================================================
   planet.js — 原生 WebGL 蓝色恒星 + 星环（无依赖）
   球体：96x64 经纬网格，程序化等离子表面，Fresnel 边缘辉光
   星环：真实环形网格，深度测试，被球体正确遮挡
   交互：拖拽旋转（惯性）/ 自动自转 / 滚动曲速
   ============================================================ */
(function () {
  'use strict';

  var M = {
    perspective: function (out, fovy, aspect, near, far) {
      var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
      out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
      return out;
    },
    lookAt: function (out, eye, center, up) {
      var z0 = eye[0] - center[0], z1 = eye[1] - center[1], z2 = eye[2] - center[2];
      var len = Math.hypot(z0, z1, z2) || 1;
      z0 /= len; z1 /= len; z2 /= len;
      var x0 = up[1] * z2 - up[2] * z1, x1 = up[2] * z0 - up[0] * z2, x2 = up[0] * z1 - up[1] * z0;
      len = Math.hypot(x0, x1, x2) || 1;
      x0 /= len; x1 /= len; x2 /= len;
      var y0 = z1 * x2 - z2 * x1, y1 = z2 * x0 - z0 * x2, y2 = z0 * x1 - z1 * x0;
      out[0] = x0; out[1] = y0; out[2] = z0; out[3] = 0;
      out[4] = x1; out[5] = y1; out[6] = z1; out[7] = 0;
      out[8] = x2; out[9] = y2; out[10] = z2; out[11] = 0;
      out[12] = -(x0 * eye[0] + x1 * eye[1] + x2 * eye[2]);
      out[13] = -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]);
      out[14] = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]);
      out[15] = 1;
      return out;
    },
    mul: function (out, a, b) {
      for (var i = 0; i < 4; i++) {
        for (var j = 0; j < 4; j++) {
          out[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
        }
      }
      return out;
    },
    rotY: function (out, a) {
      var c = Math.cos(a), s = Math.sin(a);
      out[0] = c; out[1] = 0; out[2] = -s; out[3] = 0;
      out[4] = 0; out[5] = 1; out[6] = 0; out[7] = 0;
      out[8] = s; out[9] = 0; out[10] = c; out[11] = 0;
      out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
      return out;
    },
    rotX: function (out, a) {
      var c = Math.cos(a), s = Math.sin(a);
      out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = c; out[6] = s; out[7] = 0;
      out[8] = 0; out[9] = -s; out[10] = c; out[11] = 0;
      out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
      return out;
    },
    rotZ: function (out, a) {
      var c = Math.cos(a), s = Math.sin(a);
      out[0] = c; out[1] = s; out[2] = 0; out[3] = 0;
      out[4] = -s; out[5] = c; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = 1; out[11] = 0;
      out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
      return out;
    }
  };

  var VS = [
    'precision highp float;',
    'attribute vec3 aPos;',
    'attribute vec3 aNor;',
    'attribute vec2 aUv;',
    'uniform mat4 uProj;',
    'uniform mat4 uView;',
    'uniform mat4 uModel;',
    'varying vec3 vN;',
    'varying vec3 vP;',
    'varying vec2 vUv;',
    'void main(){',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vP = wp.xyz;',
    '  vN = mat3(uModel) * aNor;',
    '  vUv = aUv;',
    '  gl_Position = uProj * uView * wp;',
    '}'
  ].join('\n');

  var FS = [
    'precision highp float;',
    'varying vec3 vN;',
    'varying vec3 vP;',
    'varying vec2 vUv;',
    'uniform float uTime;',
    'uniform vec3 uCam;',
    'uniform float uZoom;',
    'uniform sampler2D uTex;',
    '',
    'float hash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float noise(vec3 x){',
    '  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i), b = hash(i + vec3(1,0,0)), c = hash(i + vec3(0,1,0)), d = hash(i + vec3(1,1,0));',
    '  float e = hash(i + vec3(0,0,1)), g = hash(i + vec3(1,0,1)), h = hash(i + vec3(0,1,1)), k = hash(i + vec3(1,1,1));',
    '  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z);',
    '}',
    'float fbm(vec3 p){',
    '  float v = 0.0, a = 0.55;',
    '  for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.07 + vec3(1.7, 9.2, 3.4); a *= 0.5; }',
    '  return v;',
    '}',
    'void main(){',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uCam - vP);',
    '  vec3 p = normalize(vP);',
    '  float t = uTime * 0.028;',
    '  vec3 tex = texture2D(uTex, vUv).rgb;',
    '  float L = dot(tex, vec3(0.299, 0.587, 0.114));',
    '  float cloud = fbm(p * 6.8 + vec3(t * 0.10, 0.0, -t * 0.06));',
    '  float blob = 1.0 - abs(fbm(p * 4.8 + vec3(t * 0.09, 0.0, -t * 0.07)) * 2.0 - 1.0);',
    '  blob = pow(clamp(blob, 0.0, 1.0), 1.9);',
    '  float fine = noise(p * 86.0 + vec3(t * 0.24, -t * 0.17, 0.0));',
    '  float web = pow(clamp(1.0 - abs(fine * 2.0 - 1.0), 0.0, 1.0), 1.9);',
    '  float flare = pow(smoothstep(0.70, 0.96, fbm(p * 5.0 + vec3(t * 0.05, 2.7, -t * 0.03))), 4.0);',
    '  vec3 gp = floor(p * 40.0);',
    '  float ghs = hash(gp);',
    '  float gcell = clamp(1.0 - length(fract(p * 40.0) - 0.5) * 2.4, 0.0, 1.0);',
    '  float sparkle = step(0.94, ghs) * pow(gcell, 1.6);',
    '  float twinkle = 0.55 + 0.45 * sin(uTime * 2.1 + ghs * 6.283);',

    '  float base_s = 0.46 + (L - 0.5) * 0.20 + (cloud - 0.5) * 0.30;',
    '  vec3 deep = vec3(0.012, 0.034, 0.170);',
    '  vec3 base = vec3(0.042, 0.132, 0.640);',
    '  vec3 col = mix(deep, base, smoothstep(0.34, 0.72, base_s));',
    '  col += vec3(0.15, 0.32, 0.72) * blob * 0.36;',
    '  col += vec3(0.20, 0.39, 0.92) * web * 0.24;',
    '  col += vec3(0.55, 0.80, 1.00) * flare * 1.05;',
    '  col += vec3(0.70, 0.88, 1.00) * sparkle * twinkle * 1.05;',
    '  float mu = max(dot(N, V), 0.0);',
    '  col *= 0.70 + 0.30 * pow(mu, 0.6);',
    '  float fres = pow(1.0 - mu, 2.2);',
    '  float rim = pow(1.0 - mu, 6.0);',
    '  col += vec3(0.28, 0.58, 1.00) * fres * 1.25;',
    '  col += vec3(0.46, 0.74, 1.00) * rim * 2.05;',
    '  vec3 arcDir = normalize(vec3(0.60, 0.70, 0.38));',
    '  float arcA = smoothstep(0.78, 0.99, dot(N, arcDir));',
    '  col += vec3(0.68, 0.88, 1.00) * arcA * (0.22 + rim * 2.0);',
    '  col += (hash(vec3(gl_FragCoord.xy, uTime * 0.7)) - 0.5) / 210.0;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  /* 地球版：白天贴图 + 昼夜明暗 + 海面高光 + 大气蓝边（?earth=1 时启用） */
  var EFS = [
    'precision highp float;',
    'varying vec3 vN;',
    'varying vec3 vP;',
    'varying vec2 vUv;',
    'uniform float uTime;',
    'uniform vec3 uCam;',
    'uniform float uZoom;',
    'uniform sampler2D uTex;',
    '',
    'float hash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'void main(){',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uCam - vP);',
    '  float mu = max(dot(N, V), 0.0);',
    '  vec3 lightDir = normalize(vec3(0.62, 0.72, 0.32));',
    '  float lit = max(dot(N, lightDir), 0.0);',
    '  vec3 base = texture2D(uTex, vUv).rgb;',
    '  float day = smoothstep(-0.02, 0.32, lit);',
    '  vec3 col = base * (0.09 + 1.04 * pow(lit, 1.05));',
    '  col += base * 0.05;',
    '  float ocean = clamp((base.b - base.r) * 2.6, 0.0, 1.0);',
    '  vec3 Hv = normalize(lightDir + V);',
    '  float spec = pow(max(dot(N, Hv), 0.0), 90.0);',
    '  col += vec3(0.86, 0.94, 1.00) * spec * ocean * 0.85 * day;',
    '  float fres = pow(1.0 - mu, 3.2);',
    '  float atmo = fres * (0.22 + 0.78 * smoothstep(0.0, 0.75, lit));',
    '  col += vec3(0.30, 0.62, 1.00) * atmo * 1.05;',
    '  col += vec3(0.20, 0.45, 1.00) * pow(1.0 - mu, 8.0) * 0.55;',
    '  col += (hash(vec3(gl_FragCoord.xy, uTime * 0.7)) - 0.5) / 240.0;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var RVS = [
    'precision highp float;',
    'attribute vec3 aPos;',
    'attribute vec2 aR;',
    'uniform mat4 uProj;',
    'uniform mat4 uView;',
    'uniform mat4 uModel;',
    'varying float vR;',
    'varying float vAng;',
    'void main(){',
    '  vR = aR.x; vAng = aR.y;',
    '  gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var RFS = [
    'precision highp float;',
    'varying float vR;',
    'varying float vAng;',
    'uniform float uTime;',
    'void main(){',
    '  float r = vR;',
    '  float inner = smoothstep(0.02, 0.07, r) * (1.0 - smoothstep(0.08, 0.18, r));',
    '  float outer = smoothstep(0.83, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));',
    '  float haze = smoothstep(0.04, 0.26, r) * (1.0 - smoothstep(0.72, 0.98, r)) * 0.020;',
    '  float a = inner * 0.72 + outer * 0.98 + haze;',
    '  a *= 0.90 + 0.10 * sin(vAng * 4.0 + uTime * 0.15);',
    '  float bias = 0.92 + 0.16 * smoothstep(-0.10, 0.85, -cos(vAng));',
    '  a *= bias;',
    '  vec3 col = mix(vec3(0.60, 0.77, 1.00), vec3(0.90, 0.95, 1.00), smoothstep(0.40, 0.95, r));',
    '  gl_FragColor = vec4(col * 1.05, a);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'shader');
    }
    return s;
  }

  function program(gl, vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link');
    return p;
  }

  function sphere(lat, lon) {
    var pos = [], nor = [], uv = [], idx = [];
    for (var y = 0; y <= lat; y++) {
      var th = y / lat * Math.PI;
      for (var x = 0; x <= lon; x++) {
        var ph = x / lon * Math.PI * 2;
        var px = Math.sin(th) * Math.cos(ph), py = Math.cos(th), pz = Math.sin(th) * Math.sin(ph);
        pos.push(px, py, pz); nor.push(px, py, pz); uv.push(x / lon, y / lat);
      }
    }
    for (var yy = 0; yy < lat; yy++) {
      for (var xx = 0; xx < lon; xx++) {
        var a = yy * (lon + 1) + xx, b = a + lon + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: new Uint16Array(idx), n: idx.length };
  }

  function ring(r0, r1, seg) {
    var pos = [], ar = [], idx = [];
    for (var i = 0; i <= seg; i++) {
      var a = i / seg * Math.PI * 2;
      var c = Math.cos(a), s = Math.sin(a);
      pos.push(r0 * c, 0, r0 * s, r1 * c, 0, r1 * s);
      ar.push(0, a, 1, a);
    }
    for (var j = 0; j < seg; j++) {
      var a0 = j * 2, b0 = j * 2 + 1, a1 = j * 2 + 2, b1 = j * 2 + 3;
      idx.push(a0, b0, a1, b0, b1, a1);
    }
    return { pos: new Float32Array(pos), ar: new Float32Array(ar), idx: new Uint16Array(idx), n: idx.length };
  }

  var CVS = [
    'precision highp float;',
    'attribute vec2 aP;',
    'varying vec2 vP;',
    'void main(){ vP = aP; gl_Position = vec4(aP, 0.0, 1.0); }'
  ].join('\n');

  var CFS = [
    'precision highp float;',
    'varying vec2 vP;',
    'uniform float uTime;',
    'uniform float uR;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float noise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i), b = hash(i + vec2(1.0, 0.0));',
    '  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'float fbm(vec2 p){',
    '  float v = 0.0, a = 0.55;',
    '  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.07 + vec2(1.7, 9.2); a *= 0.5; }',
    '  return v;',
    '}',
    'void main(){',
    '  float r = length(vP) / uR;',
    '  if (r < 1.002) discard;',
    '  float h = r - 1.0;',
    '  float ang = atan(vP.y, vP.x);',
    '  float t = uTime * 0.6;',
    '  float n1 = fbm(vec2(ang * 9.0 + t * 0.10, h * 6.0 - t * 0.55));',
    '  float n2 = fbm(vec2(ang * 21.0 - t * 0.16, h * 15.0 - t * 0.95));',
    '  float n3 = fbm(vec2(ang * 44.0 + t * 0.22, h * 30.0 - t * 1.40));',
    '  float ridge = 1.0 - abs(n1 * 2.0 - 1.0);',
    '  ridge = pow(clamp(ridge, 0.0, 1.0), 2.4);',
    '  float tongue = smoothstep(0.38, 0.74, ridge * 0.78 + n2 * 0.32);',
    '  float lick = smoothstep(0.58, 0.92, n3);',
    '  float fall = exp(-max(h, 0.0) * 1.7);',
    '  float side = 0.18 + 0.92 * smoothstep(0.0, 0.85, -cos(ang));',
    '  float blob = exp(-pow((ang + 3.14159) / 0.30, 2.0)) * exp(-max(h, 0.0) * 20.0);',
    '  float dust = pow(clamp(1.0 - abs(n3 * 2.0 - 1.0), 0.0, 1.0), 12.0) * exp(-max(h, 0.0) * 7.0);',
    '  float alpha = (tongue * 0.38 + lick * 0.04) * fall * side + blob * 0.10;',
    '  alpha = clamp(alpha, 0.0, 1.0);',
    '  vec3 cool = vec3(0.22, 0.48, 1.00);',
    '  vec3 ice  = vec3(0.62, 0.88, 1.00);',
    '  vec3 hot  = vec3(0.96, 0.99, 1.00);',
    '  vec3 col = mix(hot, ice, smoothstep(0.0, 0.12, h));',
    '  col = mix(col, cool, smoothstep(0.10, 0.38, h) * 0.85);',
    '  gl_FragColor = vec4(col * 1.45, alpha);',
    '}'
  ].join('\n');

  var JVS = [
    'precision highp float;',
    'attribute vec3 aPos;',
    'attribute vec2 aJ;',
    'uniform mat4 uProj;',
    'uniform mat4 uView;',
    'uniform mat4 uModel;',
    'varying vec2 vJ;',
    'void main(){',
    '  vJ = aJ;',
    '  gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var JFS = [
    'precision highp float;',
    'varying vec2 vJ;',
    'uniform float uTime;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float noise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i), b = hash(i + vec2(1.0, 0.0));',
    '  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'void main(){',
    '  float rad = vJ.x;',
    '  float t = vJ.y;',
    '  float edge = pow(smoothstep(1.0, 0.02, rad), 0.55);',
    '  float fade = pow(max(1.0 - t, 0.0), 1.45);',
    '  float flick = 0.72 + 0.28 * noise(vec2(t * 26.0 - uTime * 2.6, rad * 6.0));',
    '  float alpha = edge * fade * flick * 0.45;',
    '  vec3 core = vec3(1.00, 1.00, 1.00);',
    '  vec3 cool = vec3(0.62, 0.82, 1.00);',
    '  vec3 col = mix(core, cool, smoothstep(0.0, 0.90, t) * 0.85);',
    '  gl_FragColor = vec4(col * 1.25, alpha);',
    '}'
  ].join('\n');

  function beam(seg, rad, len, r0, r1) {
    var pos = [], jv = [], idx = [];
    for (var i = 0; i <= seg; i++) {
      var t = i / seg;
      var y = (t * 2 - 1) * len;
      var rr = r0 + (r1 - r0) * Math.abs(t * 2 - 1);
      for (var j = 0; j <= rad; j++) {
        var a = j / rad * Math.PI * 2;
        pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
        jv.push(j / rad, Math.abs(t * 2 - 1));
      }
    }
    for (var ii = 0; ii < seg; ii++) {
      for (var jj = 0; jj < rad; jj++) {
        var a0 = ii * (rad + 1) + jj, b0 = a0 + rad + 1;
        idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
    return { pos: new Float32Array(pos), jv: new Float32Array(jv), idx: new Uint16Array(idx), n: idx.length };
  }

  function create(canvas) {
    /* 地球模式：用离线渲染的静态球面图，不跑 WebGL（避免慢网/纹理上传问题），星环与星穹由 CSS/SVG 负责 */
    if (location.search.indexOf('earth=1') > -1) {
      var w = document.getElementById('coreWrap');
      if (w) {
        w.classList.add('earth-mode');
        w.classList.add('earth-loading');
        /* 轮询而不是 onload：headless/慢网下 onload 偶发丢失 */
        var hi = new Image();
        hi.src = 'assets/media/cosmos/earth-hero.webp';
        var htries = 0;
        var htm = setInterval(function () {
          htries++;
          if ((hi.complete && hi.naturalWidth > 0) || htries > 300) {
            clearInterval(htm);
            w.classList.remove('earth-loading');
          }
        }, 100);
      }
      return null;
    }
    var gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false, depth: true });
    if (!gl) return null;

    var EARTH = location.search.indexOf('earth=1') > -1;
    var progS, progE, progR, progC, progJ, sph, rng, beamGeo, bufs = {};
    try {
      progS = program(gl, VS, EARTH ? EFS : FS);
      progR = program(gl, RVS, RFS);
      progC = program(gl, CVS, CFS);
      progJ = program(gl, JVS, JFS);
    } catch (e) {
      return null;
    }

    sph = sphere(72, 144);
    rng = ring(1.02, 1.38, 256);

    function texSetup(t) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    function texPlaceholder() {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 60, 160, 255]));
      texSetup(t);
      return t;
    }
    var tex = texPlaceholder();
    var texE = (function () {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 0, 0, 255]));
      texSetup(t);
      return t;
    })();
    var img = new Image();
    img.onload = function () {
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        texSetup(tex);
      } catch (e) {}
      if (EARTH) earthHint(false);
    };
    img.src = EARTH ? 'assets/media/cosmos/earth_pot.jpg' : 'assets/media/cosmos/sun_pot.jpg';

    var earthReady = false, earthLoading = false, earthCbs = [];
    function flushEarth() {
      var q = earthCbs; earthCbs = [];
      for (var k = 0; k < q.length; k++) { try { q[k](); } catch (e) {} }
    }
    function uploadEarth(src) {
      function push(bmp) {
        var ok = false;
        try {
          /* 经 2D canvas 中转再上传：对 Image/ImageBitmap 都稳定，避免某些环境下直传得到黑纹理 */
          var cw = bmp.naturalWidth || bmp.width, ch = bmp.naturalHeight || bmp.height;
          var cv = document.createElement('canvas');
          cv.width = cw; cv.height = ch;
          cv.getContext('2d').drawImage(bmp, 0, 0);
          gl.bindTexture(gl.TEXTURE_2D, texE);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          texSetup(texE);
          ok = true;
          try { console.warn('EARTH_UPLOAD_OK ' + cw + 'x' + ch + ' glerr=' + gl.getError()); } catch (q) {}
        } catch (e) {
          ok = false;
          try { console.error('EARTH_UPLOAD_FAIL ' + (e && e.message)); } catch (q) {}
        }
        earthLoading = false;
        if (ok) { earthReady = true; flushEarth(); }
      }
      /* 用 decode() 确保完成解码后再上传 Image 元素（WebGL 对 Image 有专门优化路径） */
      if (src && typeof src.decode === 'function') {
        src.decode().then(function () { push(src); }).catch(function () { push(src); });
      } else {
        push(src);
      }
    }
    function loadEarth(cb) {
      if (cb) earthCbs.push(cb);
      if (earthReady) { flushEarth(); return; }
      if (earthLoading) return;
      earthLoading = true;
      var i = new Image();
      i.src = 'assets/media/cosmos/earth_pot.jpg';
      /* 用 complete 轮询而不是 onload：headless 下 onload 偶发丢失，complete 更稳 */
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        if (i.complete && i.naturalWidth > 0) {
          clearInterval(timer);
          uploadEarth(i);
        } else if (tries > 400) {
          clearInterval(timer);
          earthLoading = false;
        }
      }, 100);
    }

    bufs.pos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pos); gl.bufferData(gl.ARRAY_BUFFER, sph.pos, gl.STATIC_DRAW);
    bufs.nor = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.nor); gl.bufferData(gl.ARRAY_BUFFER, sph.nor, gl.STATIC_DRAW);
    bufs.uv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.uv); gl.bufferData(gl.ARRAY_BUFFER, sph.uv, gl.STATIC_DRAW);
    bufs.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sph.idx, gl.STATIC_DRAW);

    bufs.rpos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.rpos); gl.bufferData(gl.ARRAY_BUFFER, rng.pos, gl.STATIC_DRAW);
    bufs.rar = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.rar); gl.bufferData(gl.ARRAY_BUFFER, rng.ar, gl.STATIC_DRAW);
    bufs.ridx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.ridx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rng.idx, gl.STATIC_DRAW);

    var uS = {
      proj: gl.getUniformLocation(progS, 'uProj'), view: gl.getUniformLocation(progS, 'uView'),
      model: gl.getUniformLocation(progS, 'uModel'), time: gl.getUniformLocation(progS, 'uTime'),
      cam: gl.getUniformLocation(progS, 'uCam'), zoom: gl.getUniformLocation(progS, 'uZoom'), tex: gl.getUniformLocation(progS, 'uTex')
    };
    var uR = {
      proj: gl.getUniformLocation(progR, 'uProj'), view: gl.getUniformLocation(progR, 'uView'),
      model: gl.getUniformLocation(progR, 'uModel'), time: gl.getUniformLocation(progR, 'uTime')
    };

    beamGeo = beam(48, 32, 1.70, 0.090, 0.185);
    bufs.bpos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bpos); gl.bufferData(gl.ARRAY_BUFFER, beamGeo.pos, gl.STATIC_DRAW);
    bufs.bj = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bj); gl.bufferData(gl.ARRAY_BUFFER, beamGeo.jv, gl.STATIC_DRAW);
    bufs.bidx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.bidx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, beamGeo.idx, gl.STATIC_DRAW);
    var uJ = {
      proj: gl.getUniformLocation(progJ, 'uProj'), view: gl.getUniformLocation(progJ, 'uView'),
      model: gl.getUniformLocation(progJ, 'uModel'), time: gl.getUniformLocation(progJ, 'uTime')
    };

    bufs.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1.8, -1.8, 1.8, -1.8, -1.8, 1.8, 1.8, 1.8]), gl.STATIC_DRAW);
    var uC = {
      time: gl.getUniformLocation(progC, 'uTime'),
      r: gl.getUniformLocation(progC, 'uR')
    };

    var proj = new Float32Array(16), view = new Float32Array(16), model = new Float32Array(16), rm = new Float32Array(16), tmp = new Float32Array(16);
    var eye = [0, 2.0, 5.0];
    var camArr = new Float32Array(eye);

    var yaw = 0.6, pitch = -0.14, vy = 0, vp = 0;
    var showRing = false;
    var dragging = false, lastX = 0, lastY = 0, moved = false, startX = 0;
    var auto = 1, zoom = 1;

    /* 星球模式：blue（蓝超巨星，默认） / earth（地球，点击按钮懒加载后再切） */
    var mode = EARTH ? 'earth' : 'blue';
    function earthHint(on) {
      var w = document.getElementById('coreWrap');
      if (!w) return;
      if (on) w.classList.add('earth-loading'); else w.classList.remove('earth-loading');
    }
    function applyMode(m) {
      mode = m;
      var b = document.querySelector('.star-mode');
      if (b) {
        b.setAttribute('aria-pressed', m === 'earth' ? 'true' : 'false');
        b.removeAttribute('busy');
      }
    }
    function toggleMode() {
      if (EARTH) { window.location.href = window.location.pathname; return; }
      window.location.href = '?earth=1';
    }
    if (EARTH) {
      earthHint(true);
    }
    applyMode(mode);
    (function () {
      var b = document.querySelector('.star-mode');
      if (b) b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); toggleMode(); });
    })();
    window.__planetToggleMode = toggleMode;

    function resize() {
      var r = canvas.getBoundingClientRect();
      if (!r.width) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(progS);
      M.perspective(proj, 38 * Math.PI / 180, canvas.width / canvas.height, 0.1, 60);
      M.lookAt(view, eye, [0, 0, 0], [0, 1, 0]);
    }

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY; startX = e.clientX;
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

    function setZoom(z) { zoom = z; }
    function setAuto(on) { auto = on; }

    function draw(now) {
      var dt = 1 / 60;
      if (!dragging) {
        yaw += vy + 0.0022 * auto;
        pitch = Math.max(-1.1, Math.min(1.1, pitch + vp));
        vy *= 0.94; vp *= 0.94;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      M.rotY(model, yaw);
      M.rotX(tmp, pitch);
      M.mul(model, model, tmp);
      var s = zoom;
      model[0] *= s; model[1] *= s; model[2] *= s;
      model[4] *= s; model[5] *= s; model[6] *= s;
      model[8] *= s; model[9] *= s; model[10] *= s;

      /* 星环：开启混合，但保留深度测试，球体后方自然被遮挡 */
      if (showRing) {
      gl.useProgram(progR);
      M.rotZ(rm, -0.75);
      M.rotX(tmp, 0.72);
      M.mul(rm, rm, tmp);
      gl.uniformMatrix4fv(uR.proj, false, proj);
      gl.uniformMatrix4fv(uR.view, false, view);
      gl.uniformMatrix4fv(uR.model, false, rm);
      gl.uniform1f(uR.time, now / 1000);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.rpos);
      var rPos = gl.getAttribLocation(progR, 'aPos');
      gl.enableVertexAttribArray(rPos); gl.vertexAttribPointer(rPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.rar);
      var rAr = gl.getAttribLocation(progR, 'aR');
      gl.enableVertexAttribArray(rAr); gl.vertexAttribPointer(rAr, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.ridx);
      gl.drawElements(gl.TRIANGLES, rng.n, gl.UNSIGNED_SHORT, 0);
      }
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      var P = progS;
      var U = uS;
      var T = tex;
      gl.useProgram(P);
      gl.uniformMatrix4fv(U.proj, false, proj);
      gl.uniformMatrix4fv(U.view, false, view);
      gl.uniformMatrix4fv(U.model, false, model);
      gl.uniform1f(U.time, now / 1000);
      gl.uniform3fv(U.cam, camArr);
      gl.uniform1f(U.zoom, zoom);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, T);
      gl.uniform1i(U.tex, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pos);
      var aPos = gl.getAttribLocation(P, 'aPos');
      gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.nor);
      var aNor = gl.getAttribLocation(P, 'aNor');
      gl.enableVertexAttribArray(aNor); gl.vertexAttribPointer(aNor, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.uv);
      var aUv = gl.getAttribLocation(P, 'aUv');
      gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.idx);
      gl.drawElements(gl.TRIANGLES, sph.n, gl.UNSIGNED_SHORT, 0);

      /* 两极光束：45° 斜角的中子星喷流 */
      gl.useProgram(progJ);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      M.rotZ(rm, 0.78);
      M.rotX(tmp, -0.18);
      M.mul(rm, rm, tmp);
      gl.uniformMatrix4fv(uJ.proj, false, proj);
      gl.uniformMatrix4fv(uJ.view, false, view);
      gl.uniformMatrix4fv(uJ.model, false, rm);
      gl.uniform1f(uJ.time, now / 1000);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bpos);
      var aJP = gl.getAttribLocation(progJ, 'aPos');
      gl.enableVertexAttribArray(aJP); gl.vertexAttribPointer(aJP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.bj);
      var aJJ = gl.getAttribLocation(progJ, 'aJ');
      gl.enableVertexAttribArray(aJJ); gl.vertexAttribPointer(aJJ, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.bidx);
      gl.drawElements(gl.TRIANGLES, beamGeo.n, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);

      /* 日珥 / 耀斑：屏幕空间加色火焰，只在轮廓外绘制 */
      gl.useProgram(progC);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform1f(uC.time, now / 1000);
      gl.uniform1f(uC.r, 0.545);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.quad);
      var aCP = gl.getAttribLocation(progC, 'aP');
      gl.enableVertexAttribArray(aCP);
      gl.vertexAttribPointer(aCP, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);

      gl.depthMask(true);
    }

    resize();

    return {
      draw: draw,
      resize: resize,
      setZoom: setZoom,
      setAuto: setAuto,
      isDragging: function () { return dragging; }
    };
  }

  /* 地球模式：16 帧烘焙序列逐帧切换，做出自转效果（不依赖 WebGL 纹理） */
  (function () {
    if (location.search.indexOf('earth=1') < 0) return;
    var frame = document.querySelector('.earth-frame');
    if (!frame) return;
    var FR = 16, imgs = [], started = false;
    function src(i) { return 'assets/media/cosmos/earth-spin-' + (i < 10 ? '0' : '') + i + '.webp'; }
    for (var i = 0; i < FR; i++) {
      var im = new Image();
      im.src = src(i);
      imgs.push(im);
    }
    function tryStart() {
      if (started) return;
      for (var k = 0; k < imgs.length; k++) {
        if (!(imgs[k].complete && imgs[k].naturalWidth > 0)) return;
      }
      started = true;
      var f = 0;
      frame.style.backgroundImage = 'url("' + src(0) + '")';
      setInterval(function () {
        f = (f + 1) % FR;
        frame.style.backgroundImage = 'url("' + src(f) + '")';
      }, 1100);
    }
    setInterval(tryStart, 400);
  })();

  /* 星球模式按钮：独立绑定，不依赖 WebGL 是否创建（地球模式不跑 WebGL 时按钮也要能切回） */
  (function () {
    var btn = document.querySelector('.star-mode');
    if (!btn) return;
    var isEarth = location.search.indexOf('earth=1') > -1;
    if (isEarth) btn.setAttribute('aria-pressed', 'true');
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (isEarth) window.location.href = window.location.pathname;
      else window.location.href = '?earth=1';
    });
  })();

  window.Planet3D = { create: create };
})();
