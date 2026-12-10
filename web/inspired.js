{
'use strict';
/* Stryker-inspired, 2026: Tim's recipes re-imagined as live GPU pieces.
   Each piece is a GLSL fragment shader fed by a shared set of uniforms. The
   ripple sources, palettes and ideas come straight from his programs; what is
   new is motion, light, depth, touch, and evolution. */
const D = window.DIB, PR = window.STRYKER;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));

// ------------------------------------------------------------ palettes ----
const PALS = [];
const cosPal = (name, a, b, c, d) => PALS.push({ id: 'n-' + name.toLowerCase().replace(/\W+/g, '-'), name, group: '2026', gen: (t) => [0, 1, 2].map(k => 255 * Math.max(0, Math.min(1, a[k] + b[k] * Math.cos(2 * Math.PI * (c[k] * t + d[k]))))) });
cosPal('Aurora', [.5, .5, .5], [.5, .5, .5], [1, 1, 1], [0, .33, .67]);
cosPal('Molten gold', [.55, .38, .14], [.45, .36, .16], [1, 1, 1], [0, .08, .18]);
cosPal('Deep sea', [.18, .38, .52], [.22, .32, .38], [1, 1, 1], [.55, .62, .7]);
cosPal('Neon night', [.5, .5, .5], [.5, .5, .5], [2, 1, 0], [.5, .2, .25]);
cosPal('Pearl', [.78, .76, .74], [.22, .21, .24], [1, 1, 1], [0, .12, .25]);
cosPal('Sunset glass', [.6, .4, .45], [.4, .35, .35], [1, .8, .7], [0, .15, .3]);
for (const p of PR.programs) {
  if (p.kind === 'rgb') continue;
  PALS.push({ id: 't-' + p.id, name: p.title, group: "Tim's palettes", tim: p });
}
const palById = Object.fromEntries(PALS.map(p => [p.id, p]));
function palData(pal) {
  if (pal.tim) {
    const rows = D.palette(pal.tim, D.withDefaults(pal.tim, {})).slice(0, 216);
    const u = new Uint8Array(rows.length * 4);
    rows.forEach((c, i) => { u[i * 4] = c[0]; u[i * 4 + 1] = c[1]; u[i * 4 + 2] = c[2]; u[i * 4 + 3] = 255; });
    return { w: rows.length, u };
  }
  const u = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) { const c = pal.gen(i / 256); u[i * 4] = c[0]; u[i * 4 + 1] = c[1]; u[i * 4 + 2] = c[2]; u[i * 4 + 3] = 255; }
  return { w: 256, u };
}

// ------------------------------------------------------------ shaders -----
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uRes, uOrigin; uniform float uTime; uniform vec4 uMouse;
uniform vec4 uSrc[12]; uniform int uNSrc; uniform vec4 uStone[8]; uniform int uNStone;
uniform vec4 uBall[8]; uniform int uNBall;
uniform sampler2D uPal; uniform float uShift; uniform float uP[12]; uniform int uAA; uniform vec2 uView;
out vec4 fragColor;
#define PI 3.14159265359
vec3 pal(float t){ return texture(uPal, vec2(t + uShift, .5)).rgb; }
// Tim's carpet: sum of sin(r)/r from distant sources, plus "stones" dropped by the viewer
float ripples(vec2 p){
  float k = uP[0], s = 0.;
  for (int i = 0; i < 12; i++) { if (i >= uNSrc) break; vec4 q = uSrc[i];
    float r = length(p - q.xy) * k; s += (r < 1e-3 ? 1. : sin(r - uTime * uP[1] * q.z) / r) * q.w; }
  for (int i = 0; i < 8; i++) { if (i >= uNStone) break; vec4 q = uStone[i];
    float age = uTime - q.z; float d = length(p - q.xy) - age * .22;
    s += 2.2 * exp(-d * d * 260.) * sin(d * k * 1.4) * exp(-age * .3); }
  return s;
}
float field(vec2 p){
  return abs(ripples(p)) * uP[2] + length(p) * uP[3] + atan(p.y, p.x) / (2. * PI) * floor(uP[4] + .5) - uTime * uP[6];
}
vec3 silk(vec2 p){
  float t = field(p); vec3 c = pal(t);
  if (uP[5] > 0.) {
    float e = 1.2 / uRes.y, dx = field(p + vec2(e, 0)) - t, dy = field(p + vec2(0, e)) - t;
    dx -= floor(dx + .5) * step(.5, abs(dx)); dy -= floor(dy + .5) * step(.5, abs(dy));
    vec3 n = normalize(vec3(-dx, -dy, e * 6.)); vec3 L = normalize(vec3(-.45, .55, .7));
    float l = dot(n, L), sp = pow(max(dot(reflect(-L, n), vec3(0, 0, 1)), 0.), 28.);
    c = mix(c, c * (.5 + .65 * l) + sp * .45, uP[5]);
  }
  return c;
}
vec3 render(vec2 p);
void main(){
  vec3 c = vec3(0); int n = uAA;
  for (int i = 0; i < 4; i++) { if (i >= n) break;
    for (int j = 0; j < 4; j++) { if (j >= n) break;
      vec2 f = gl_FragCoord.xy + uOrigin + (vec2(i, j) + .5) / float(n) - .5;
      c += render((f - .5 * uRes) / uRes.y); } }
  c /= float(n * n);
  fragColor = vec4(pow(clamp(c, 0., 1.), vec3(1.)), 1);
}
`;

const SH = {};
SH.carpet = `vec3 render(vec2 p){ return silk(p); }`;

SH.planets = `
vec3 render(vec2 p){
  // which planet is in front here? (bigger = nearer)
  int hit = -1; float best = 0.; vec2 hd = vec2(0);
  for (int i = 0; i < 8; i++) { if (i >= uNBall) break; vec4 b = uBall[i]; vec2 d = p - b.xy;
    if (dot(d, d) < b.z * b.z && b.z > best) { best = b.z; hit = i; hd = d; } }
  // soft shadows of the planets on the carpet
  float sh = 1.;
  for (int i = 0; i < 8; i++) { if (i >= uNBall) break; vec4 b = uBall[i];
    float dd = length(p - b.xy - vec2(.35, -.45) * b.z * uP[9]);
    sh *= mix(.35, 1., smoothstep(b.z * .8, b.z * 1.35, dd)); }
  vec3 bg = silk(p) * sh;
  // the viewer's lens
  if (uMouse.z > 0.) { vec2 d = p - uMouse.xy; float r = uP[10];
    if (length(d) < r) { float z = sqrt(1. - dot(d, d) / (r * r));
      vec3 lc = silk(uMouse.xy + d * .45); bg = mix(lc, vec3(1), pow(1. - z, 4.) * .6);
      bg += pow(max(dot(normalize(vec3(d / r, z)), normalize(vec3(-.4, .5, .75))), 0.), 60.) * .8; } }
  if (hit < 0) return bg;
  vec4 b = uBall[0];
  for (int i = 0; i < 8; i++) if (i == hit) b = uBall[i];
  vec3 n = vec3(hd / b.z, 0); n.z = sqrt(max(0., 1. - dot(n.xy, n.xy)));
  vec3 L = normalize(vec3(-.45, .55, .7)), V = vec3(0, 0, 1);
  float fr = pow(1. - n.z, 3.);
  vec3 inside = silk(b.xy + hd * uP[7] - n.xy * .03 * b.w);               // glass: the carpet, magnified
  vec3 metal = pal(b.w * .37 + n.y * .12 + .5) * (.25 + .9 * max(dot(n, L), 0.)); // Tim's palette, lit
  vec3 c = mix(inside * (.75 + .3 * n.z), metal, uP[8]);
  c += pow(max(dot(reflect(-L, n), V), 0.), 50.) * .9 + fr * pal(n.y * .3 + .2) * .55;
  return c;
}`;

SH.lace = `
mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
vec3 orbC(int i){ float a = float(i) * 2.0944 + uTime * uP[4]; return vec3(cos(a) * .62, sin(float(i) * 1.7 + uTime * .4) * .16, sin(a) * .62); }
float lace(vec3 n, float k, float ph){
  return sin(k * n.x + ph) + sin(k * n.y * 1.21 - ph * .7) + sin(k * n.z * .87 + ph * .5) + sin(k * (n.x + n.y) * .71);
}
float orbW;
float orb(vec3 q, float R, float ph){
  float d = abs(length(q) - R) - uP[1] * .01;
  vec3 n = normalize(q); float w = lace(n, uP[0], ph + uTime * uP[5]);
  return max(d, (w - uP[2]) * R * .045);
}
float sunR(){ return .17 + .015 * sin(uTime * 1.3); }
float map(vec3 p, out int id){
  float d = length(p) - sunR(); id = 0;
  for (int i = 0; i < 3; i++) { float o = orb(p - orbC(i), .42 - float(i) * .05, float(i) * 1.3);
    if (o < d) { d = o; id = i + 1; } }
  return d;
}
vec3 render(vec2 p){
  mat3 R = rotY(uView.x + uTime * uP[3]) * rotX(uView.y);
  vec3 ro = R * vec3(0, 0, -2.6), rd = R * normalize(vec3(p, 1.45));
  float t = 0.; int id = -1; float glow = 0.;
  for (int s = 0; s < 110; s++) { vec3 q = ro + rd * t; int k; float d = map(q, k);
    glow += .0016 / (.004 + pow(max(length(q) - sunR(), 0.), 2.));
    if (d < .0008 * t) { id = k; break; } t += d * .8; if (t > 6.) break; }
  vec3 sun = pal(.08 + uP[6]);
  vec3 bg = mix(vec3(.01, .01, .02), pal(.62 + uP[6]) * .12, smoothstep(-.8, .9, p.y));
  vec3 c = bg;
  if (id == 0) c = sun * 1.6;
  else if (id > 0) {
    vec3 q = ro + rd * t; int kk; vec2 e = vec2(.0015, 0);
    vec3 n = normalize(vec3(map(q + e.xyy, kk) - map(q - e.xyy, kk), map(q + e.yxy, kk) - map(q - e.yxy, kk), map(q + e.yyx, kk) - map(q - e.yyx, kk)));
    vec3 Ld = normalize(-q); float dist = length(q);
    float face = dot(n, Ld); vec3 oc = orbC(id - 1); vec3 on = normalize(q - oc);
    vec3 base = pal(float(id) * .31 + lace(on, uP[0], 0.) * .05 + uP[6]);
    float lit = max(face, 0.) * 1.4 / (dist * dist) + max(-face, 0.) * .15;
    c = base * (.06 + lit) + pow(max(dot(reflect(rd, n), Ld), 0.), 30.) * sun * .7;
    c += base * pow(1. - abs(dot(n, -rd)), 3.) * .35;
    c = mix(c, bg, smoothstep(2.5, 5.5, t));
  }
  return c + sun * glow * uP[7];
}`;

SH.mandel = `
vec3 render(vec2 p){
  vec2 c = uSrc[0].xy + uSrc[0].zw + p * uSrc[1].x;
  vec2 z = vec2(0); float it = 0.; float N = uP[1];
  for (int i = 0; i < 2000; i++) { if (float(i) >= N) break;
    z = vec2(z.x * z.x - z.y * z.y, 2. * z.x * z.y) + c; if (dot(z, z) > 256.) break; it += 1.; }
  if (it >= N) return pal(uP[3]) * .08;
  float mu = it - log2(log2(dot(z, z))) + 4.;
  vec3 col = pal(mu * uP[2] * .01 - uTime * uP[4]);
  return col * uSrc[1].y;
}`;

SH.julia = `
vec3 render(vec2 p){
  vec2 z = p * uP[0]; vec2 c = uSrc[0].xy; float it = 0.; float N = uP[1];
  float trap = 1e9;
  for (int i = 0; i < 1000; i++) { if (float(i) >= N) break;
    z = vec2(z.x * z.x - z.y * z.y, 2. * z.x * z.y) + c; trap = min(trap, abs(z.x * z.y));
    if (dot(z, z) > 256.) break; it += 1.; }
  if (it >= N) return pal(.5 + sqrt(trap) * uP[3]) * .9;
  float mu = it - log2(log2(dot(z, z))) + 4.;
  return pal(mu * uP[2] * .01 - uTime * uP[4]);
}`;

SH.tunnel = `
vec3 render(vec2 p){
  p -= uMouse.xy * .35;
  float r = length(p), a = atan(p.y, p.x) / (2. * PI);
  float z = uP[0] / max(r, 1e-3) + uTime * uP[1];
  float u = a * floor(uP[2]) + z * uP[3] * .1 + uTime * uP[7];
  u = abs(fract(u) - .5) * 2.;
  float s = sin(u * PI * uP[4]) * cos(z * 2.) + .6 * sin((u + z) * 3.) + .5 * sin(length(vec2(u * 3., fract(z * .25) * 8.)) * 4.);
  float t = abs(s) * uP[5] + z * .04;
  vec3 c = pal(t);
  float lines = smoothstep(.06, 0., abs(fract(z) - .5) - .44) * .25;
  c += lines * pal(t + .5);
  c *= smoothstep(0., uP[6], r);
  c += pal(uTime * .03 + .3) * exp(-r * 9.) * .9;
  return c;
}`;

SH.horizon = `
vec3 sky(vec3 rd){
  float h = rd.y; vec3 s = mix(pal(.55 + uP[6]) * .55, pal(.2 + uP[6]) * .15, smoothstep(0., .7, h));
  float sd = max(dot(rd, normalize(vec3(uMouse.x * .5, .08, 1))), 0.);
  return s + pal(.06 + uP[6]) * (pow(sd, 400.) * 2.5 + pow(sd, 12.) * .35);
}
vec3 render(vec2 p){
  float bank = uMouse.x * .25;
  p = mat2(cos(bank), -sin(bank), sin(bank), cos(bank)) * p;
  vec3 ro = vec3(sin(uTime * .05) * 2., uP[0], uTime * uP[1]);
  vec3 rd = normalize(vec3(p.x, p.y - .12, 1.2));
  if (rd.y > -.002) return sky(rd);
  float d = -ro.y / rd.y; vec3 h = ro + rd * d; vec2 w = h.xz * uP[2];
  float s = 0.;
  for (int i = 0; i < 12; i++) { if (i >= uNSrc) break; vec2 q = uSrc[i].xy * 40.; float r = length(w - q); s += sin(r) / max(r, 1.) * uSrc[i].w * 4.; }
  float t = abs(s) * uP[3] + d * .01;
  vec3 c = pal(t);
  vec2 g = abs(fract(w * .25) - .5); vec2 fw = fwidth(w * .25) * 1.5;
  float net = max(smoothstep(fw.x + .02, .02, g.x), smoothstep(fw.y + .02, .02, g.y));
  vec3 gold = pal(.06 + uP[6]) * 1.3;
  vec3 refl = sky(reflect(rd, vec3(0, 1, 0)));
  c = mix(c, gold * (.6 + .5 * refl.r), net * uP[5]);
  c = mix(c, refl, .15);
  return mix(c, sky(rd), 1. - exp(-d * uP[4] * .01));
}`;

// ------------------------------------------------------------ pieces ------
// p: params. u = uniform slot (uP[u]); js = used by the page only
const num = (key, label, def, min, max, step, u, extra) => Object.assign({ key, label, def, min, max, step, u }, extra || {});
const CARPET = (o) => [
  num('k', 'Ripple frequency', o.k, 4, 160, .5, 0),
  num('flow', 'Wave travel', o.flow, 0, 4, .01, 1),
  num('contrast', 'Contrast', o.contrast, .05, 2, .01, 2),
  num('rings', 'Rings', o.rings, 0, 8, .01, 3),
  num('spiral', 'Spiral arms', o.spiral, 0, 8, 1, 4),
  num('relief', 'Relief lighting', o.relief, 0, 1, .01, 5),
  num('drift', 'Colour drift', o.cdrift, -1, 1, .01, 6),
  num('wander', 'Sources wander', o.wander, 0, 2, .01, null, { js: true }),
];
function timSources(id, sc) {
  const q = PR.byId[id].params.find(x => x.key === 'lines' || x.key === 'balls').def;
  return q.map(s => [(s.x * sc - 640) / 1024, (s.y * sc - 512) / 1024]);
}
const PIECES = [
  {
    id: 'living-firestorm', title: 'Living Firestorm', from: 'DIBB', shader: 'carpet', pal: 't-DIBB', touch: 'stone',
    blurb: "Tim's Firestorm Carpet set in motion. The ten distant sources now send real travelling waves, the sources wander, and light rakes across the colour bands as if they were embossed silk.",
    src: () => timSources('DIBB', 10),
    params: CARPET({ k: 16, flow: 1, contrast: .3, rings: 2.7, spiral: 0, relief: .55, cdrift: .04, wander: .4 }),
  },
  {
    id: 'whirlpool-motion', title: 'Whirlpool in Motion', from: 'DIBC', shader: 'carpet', pal: 't-DIBC', touch: 'stone',
    blurb: 'The Whirlpool given a twist: its rings become a turning two-armed spiral, and its fine ripples run like water.',
    src: () => timSources('DIBC', 10),
    params: CARPET({ k: 80, flow: 1.6, contrast: .14, rings: 5, spiral: 2, relief: .45, cdrift: .12, wander: .3 }),
  },
  {
    id: 'aurora-weave', title: 'Aurora Weave', from: 'DIBB', shader: 'carpet', pal: 'n-aurora', touch: 'stone',
    blurb: 'A new palette Tim never had: smooth, continuous colour, with no limit of 216 shades, flowing over a slow carpet.',
    src: () => timSources('DIBB', 6),
    params: CARPET({ k: 10, flow: .6, contrast: .18, rings: .9, spiral: 0, relief: .8, cdrift: .05, wander: .8 }),
  },
  {
    id: 'glass-planets', title: 'Glass Planets', from: 'DIBI', shader: 'planets', pal: 't-DIBI', touch: 'stone', balls: true, lens: true,
    blurb: 'Golden Planets, ray-traced: the spheres float and cast soft shadows, and become glass that magnifies the carpet. Your pointer carries a lens of its own.',
    src: () => timSources('DIBB', 10),
    params: CARPET({ k: 30, flow: .8, contrast: .3, rings: 2.2, spiral: 0, relief: .4, cdrift: .03, wander: .3 }).concat([
      num('mag', 'Glass magnification', .45, .1, 1.5, .01, 7),
      num('metal', 'Glass ↔ gold', .55, 0, 1, .01, 8),
      num('lift', 'Height (shadows)', .5, 0, 1.5, .01, 9),
      num('lensR', 'Your lens size', .14, .04, .4, .01, 10),
      num('bob', 'Float', .5, 0, 2, .01, null, { js: true }),
    ]),
  },
  {
    id: 'lace-orbs', title: 'Lace Orbs', from: 'DIBV', shader: 'lace', pal: 'n-molten-gold', touch: 'orbit', heavy: true,
    blurb: "Tim's Lace Spheres and Five Rings, finally in real 3-D: three pierced shells orbit a breathing sun. Drag to turn them in your hands.",
    params: [
      num('k', 'Lace detail', 14, 4, 40, .1, 0),
      num('thick', 'Shell thickness', 1.2, .3, 4, .01, 1),
      num('holes', 'Openness', .6, -1.5, 2.5, .01, 2),
      num('spin', 'Turn speed', .08, -.5, .5, .01, 3),
      num('orbit', 'Orbit speed', .1, -.5, .5, .01, 4),
      num('morph', 'Lace morph', .15, 0, 1, .01, 5),
      num('hue', 'Colour', 0, 0, 1, .01, 6),
      num('glow', 'Sun glow', .5, 0, 2, .01, 7),
    ],
  },
  {
    id: 'endless-shoreline', title: 'Endless Shoreline', from: 'DIBMAN', shader: 'mandel', pal: 't-DIBMAN', touch: 'dive',
    blurb: "Tim zoomed into the Mandelbrot coastline one still frame at a time. Here the camera never stops diving. Click anywhere to steer the dive there.",
    params: [
      num('speed', 'Dive speed', .18, 0, 1, .01, 0),
      num('iters', 'Detail', 400, 50, 1500, 10, 1),
      num('density', 'Colour density', 6, .5, 30, .1, 2),
      num('inside', 'Inside colour', .4, 0, 1, .01, 3),
      num('cdrift', 'Colour drift', .02, -.3, .3, .005, 4),
    ],
  },
  {
    id: 'breathing-julia', title: 'Breathing Julia', from: 'DIBFRAC2', shader: 'julia', pal: 't-DIBFRAC2', touch: 'julia',
    blurb: 'The Julia Hourglass, alive: its constant drifts on a slow circle, so the shape breathes and blooms. Click to choose a new shape.',
    params: [
      num('zoom', 'Size', 1.5, .3, 4, .01, 0),
      num('iters', 'Detail', 300, 30, 1000, 10, 1),
      num('density', 'Colour density', 5, .5, 30, .1, 2),
      num('trap', 'Inner glow', 1.2, 0, 4, .01, 3),
      num('cdrift', 'Colour drift', .03, -.3, .3, .005, 4),
      num('breath', 'Breathing', .06, 0, .3, .001, null, { js: true }),
      num('bspeed', 'Breath speed', .12, 0, 1, .01, null, { js: true }),
    ],
  },
  {
    id: 'kaleidoscope-flight', title: 'Kaleidoscope Flight', from: 'DIBS', shader: 'tunnel', pal: 't-DIBS', touch: 'steer',
    blurb: "Down Tim's Kaleidoscope Tunnel, forever. Move the pointer to steer.",
    params: [
      num('depth', 'Tunnel depth', .5, .1, 2, .01, 0),
      num('speed', 'Flight speed', .8, -3, 3, .01, 1),
      num('seg', 'Mirror segments', 8, 2, 24, 1, 2),
      num('twist', 'Twist', 1.5, -10, 10, .01, 3),
      num('pattern', 'Pattern', 3, .5, 12, .01, 4),
      num('contrast', 'Contrast', .35, .05, 2, .01, 5),
      num('dark', 'Dark centre', .15, 0, .8, .01, 6),
      num('turn', 'Roll', .02, -.3, .3, .001, 7),
    ],
  },
  {
    id: 'golden-horizon', title: 'Golden Net Horizon, in Flight', from: 'DIBR', shader: 'horizon', pal: 't-DIBR', touch: 'steer',
    blurb: "Gliding low over Tim's golden net toward a setting sun that the net reflects. Move the pointer to bank.",
    src: () => timSources('DIBB', 10),
    params: [
      num('height', 'Altitude', .6, .1, 3, .01, 0),
      num('speed', 'Speed', 1.2, 0, 6, .01, 1),
      num('scale', 'Pattern scale', 1.4, .2, 5, .01, 2),
      num('contrast', 'Contrast', .5, .05, 2, .01, 3),
      num('haze', 'Haze', 3, 0, 20, .01, 4),
      num('net', 'Golden net', .85, 0, 1, .01, 5),
      num('hue', 'Light colour', 0, 0, 1, .01, 6),
    ],
  },
];
const byId = Object.fromEntries(PIECES.map(p => [p.id, p]));
const DIVE_TARGETS = [[-0.743643887, 0.131825904], [-0.7453, 0.1127], [0.3245, 0.0436], [-1.25066, 0.02012], [-0.16070135, 1.0375665]];

// ------------------------------------------------------------ GL setup ----
const cv = $('gl');
const gl = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
const L = {
  piece: null, P: null, pal: null, shift: 0, time: 0, playing: true, speed: 1, quality: 1,
  stones: [], view: [0, -.25], mouse: [0, 0, 0], evolve: null, active: false, cinema: false,
  dive: { target: DIVE_TARGETS[0].slice(), from: [-0.5, 0], phase: 0, steer: null },
};
const progs = {}, pals = {};
function compile(name) {
  if (progs[name]) return progs[name];
  const mk = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0, 1); }'));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, HEAD + SH[name]));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (const n of ['uRes', 'uOrigin', 'uTime', 'uMouse', 'uSrc', 'uNSrc', 'uStone', 'uNStone', 'uBall', 'uNBall', 'uPal', 'uShift', 'uP', 'uAA', 'uView'])
    u[n] = gl.getUniformLocation(p, n);
  return (progs[name] = { p, u });
}
function palTex(id) {
  if (pals[id]) return pals[id];
  const d = palData(palById[id] || PALS[0]);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, d.w, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d.u);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return (pals[id] = t);
}
const defaults = (piece) => Object.fromEntries(piece.params.map(q => [q.key, q.def]));

/** everything a frame of `piece` needs at time t: sources, planets, camera… */
function sceneFor(piece, P, t, st) {
  const out = { src: new Float32Array(48), nsrc: 0, balls: new Float32Array(32), nball: 0 };
  if (piece.src) {
    const S = (st.srcCache = st.srcCache || piece.src());
    const w = P.wander || 0, k = P.k || 10;
    S.slice(0, 12).forEach(([x, y], i) => {
      const r = Math.hypot(x, y), amp = w * (.05 + .02 * r);
      const px = x + amp * Math.sin(t * (.11 + .023 * i) + i * 1.7), py = y + amp * Math.cos(t * (.09 + .019 * i) + i * 2.3);
      out.src.set([px, py, 1 + (i % 3) * .15, Math.max(1, k * Math.hypot(px, py))], i * 4);
    });
    out.nsrc = Math.min(12, S.length);
  }
  if (piece.balls) {
    const B = st.balls || (st.balls = [[-.42, .2, .19, .1], [.18, .28, .15, .5], [.42, -.18, .21, .8], [-.12, -.25, .12, .3], [.62, .34, .08, .65], [-.66, -.3, .1, .9], [-.05, .05, .07, .2]]);
    const bob = P.bob == null ? .5 : P.bob;
    B.forEach((b, i) => out.balls.set([b[0] + .02 * bob * Math.sin(t * .3 + i), b[1] + .03 * bob * Math.sin(t * .23 + i * 2.1), b[2] * (1 + .03 * bob * Math.sin(t * .4 + i * 1.3)), b[3]], i * 4));
    out.nball = B.length;
  }
  if (piece.shader === 'mandel') {
    const dv = st.dive;
    const zmax = Math.log(2.6 / 4e-5), ph = dv.phase % zmax, scale = 2.6 * Math.exp(-ph);
    const blend = Math.min(1, ph * 1.5);                   // ease from the whole set toward the target
    const cx = dv.target[0] * blend + dv.from[0] * (1 - blend), cy = dv.target[1] * blend + dv.from[1] * (1 - blend);
    const fade = Math.min(1, ph / .6, (zmax - ph) / .8);
    const hx = Math.fround(cx), hy = Math.fround(cy);
    out.src.set([hx, hy, cx - hx, cy - hy, scale, Math.max(0, fade), 0, 0], 0); out.nsrc = 2;
  }
  if (piece.shader === 'julia') {
    const base = st.jc || (st.jc = [-0.745, 0.113]), a = t * (P.bspeed || .1);
    out.src.set([base[0] + P.breath * Math.cos(a), base[1] + P.breath * Math.sin(a * 1.3), 0, 0], 0); out.nsrc = 1;
  }
  return out;
}
function draw(piece, P, palId, shift, t, st, W, H, ox, oy, aa) {
  const g = compile(piece.shader), u = g.u;
  gl.useProgram(g.p);
  const sc = sceneFor(piece, P, t, st);
  gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uOrigin, ox, oy);
  gl.uniform1f(u.uTime, t); gl.uniform4f(u.uMouse, st.mouse[0], st.mouse[1], st.mouse[2], 0);
  gl.uniform4fv(u.uSrc, sc.src); gl.uniform1i(u.uNSrc, sc.nsrc);
  const stn = new Float32Array(32); (st.stones || []).slice(-8).forEach((s, i) => stn.set([s[0], s[1], s[2], 1], i * 4));
  gl.uniform4fv(u.uStone, stn); gl.uniform1i(u.uNStone, Math.min(8, (st.stones || []).length));
  gl.uniform4fv(u.uBall, sc.balls); gl.uniform1i(u.uNBall, sc.nball);
  const pv = new Float32Array(12); for (const q of piece.params) if (q.u != null) pv[q.u] = P[q.key];
  gl.uniform1fv(u.uP, pv); gl.uniform1i(u.uAA, aa); gl.uniform2f(u.uView, st.view[0], st.view[1]);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, palTex(palId)); gl.uniform1i(u.uPal, 0); gl.uniform1f(u.uShift, shift);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ------------------------------------------------------------ main loop ---
let last = 0, raf = 0, fpsLow = 0;
function size() {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const k = dpr * L.quality * (L.piece && L.piece.heavy ? .75 : 1);
  const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
}
function frame(now) {
  raf = 0;
  if (!L.active) return;
  const dt = Math.min(.1, (now - (last || now)) / 1000); last = now;
  if (L.playing) {
    L.time += dt * L.speed;
    if (L.piece.shader === 'mandel') L.dive.phase += dt * L.speed * L.P.speed;
    if (L.evolve) for (const ch of L.evolve.kids) if (L.piece.shader === 'mandel') ch.st.dive.phase += dt * L.speed * ch.P.speed;
  }
  L.stones = L.stones.filter(s => L.time - s[2] < 14);
  size();
  try {
    if (L.evolve) {
      const n = 3, tw = Math.floor(cv.width / n), th = Math.floor(cv.height / n);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      L.evolve.kids.forEach((ch, i) => {
        const x = (i % n) * tw, y = (n - 1 - Math.floor(i / n)) * th;
        gl.viewport(x + 2, y + 2, tw - 4, th - 4); gl.scissor(x + 2, y + 2, tw - 4, th - 4);
        draw(L.piece, ch.P, ch.pal, ch.shift, L.time, ch.st, tw - 4, th - 4, -(x + 2), -(y + 2), 1);
      });
      gl.disable(gl.SCISSOR_TEST);
    } else {
      gl.viewport(0, 0, cv.width, cv.height);
      draw(L.piece, L.P, L.pal, L.shift, L.time, L, cv.width, cv.height, 0, 0, 1);
    }
  } catch (err) { console.error(err); $('labHint').textContent = 'Your browser could not draw this piece: ' + err.message; return; }
  if (dt > .07) { if (++fpsLow > 40 && L.quality > .5) { L.quality = Math.max(.5, L.quality - .25); fpsLow = 0; syncQuality(); } } else fpsLow = Math.max(0, fpsLow - 1);
  raf = requestAnimationFrame(frame);
}
function kick() { if (!raf && L.active) { last = 0; raf = requestAnimationFrame(frame); } }

// ------------------------------------------------------------ UI ----------
const GROUP_OF = (p) => ({ carpet: 'Living carpets', planets: 'Light & glass', lace: 'Light & glass', mandel: 'Endless fractals', julia: 'Endless fractals', tunnel: 'Flights', horizon: 'Flights' }[p.shader]);
function buildRail(thumbs) {
  let h = '', g0 = '';
  for (const p of PIECES) {
    const g = GROUP_OF(p); if (g !== g0) { h += `<h4>${esc(g)}</h4>`; g0 = g; }
    h += `<button class="thumb" type="button" data-id="${p.id}" aria-current="false"><img alt="" src="${thumbs[p.id] || ''}"><span>${esc(p.title)}</span></button>`;
  }
  $('labRail').innerHTML = h;
}
$('labRail').addEventListener('click', (e) => { const b = e.target.closest('.thumb'); if (b) choose(b.dataset.id); });

const fmt = (v, st) => { const d = st >= 1 ? 0 : Math.min(3, Math.max(0, -Math.floor(Math.log10(st)))); return (+v).toFixed(d); };
function slider(id, label, v, min, max, step) {
  return `<label class="fld"><span>${esc(label)}<output id="o_${id}">${fmt(v, step)}</output></span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
}
function buildPanel() {
  const p = L.piece;
  const opts = (grp) => PALS.filter(x => x.group === grp).map(x => `<option value="${x.id}"${x.id === L.pal ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  let h = `<div class="row wrap">
    <button class="btn" type="button" id="lReset">Start over</button>
    <button class="btn" type="button" id="lSurprise">Surprise me</button>
    <button class="btn${L.evolve ? ' on' : ''}" type="button" id="lEvolve">${L.evolve ? 'Stop evolving' : 'Evolve'}</button>
  </div>`;
  if (L.evolve) h += `<p class="hint evo">Nine variations of this piece are alive on the canvas. Pick the one you like best: it becomes the parent and breeds eight new children.</p>` +
    slider('lMut', 'How different the children are', L.evolve.strength, .05, 1, .01);
  h += `<section class="grp"><h3>Time</h3><div class="row wrap"><button class="btn" type="button" id="lPlay">${L.playing ? 'Pause' : 'Play'}</button><button class="btn" type="button" id="lSnap">Freeze a moment</button></div>` +
    slider('lSpeed', 'Speed', L.speed, 0, 3, .01) + `</section>`;
  h += `<section class="grp"><h3>Colour</h3><label class="fld"><span>Palette</span><select id="lPal"><optgroup label="New in 2026">${opts('2026')}</optgroup><optgroup label="Tim's palettes">${opts("Tim's palettes")}</optgroup></select></label>` +
    slider('lShift', 'Shift colours', L.shift, 0, 1, .001) + `</section>`;
  h += `<section class="grp"><h3>Shape &amp; motion</h3>` + p.params.map(q => slider('lp_' + q.key, q.label, L.P[q.key], q.min, q.max, q.step)).join('') + `</section>`;
  h += `<section class="grp"><h3>Quality</h3>` + slider('lQual', 'Screen resolution', L.quality, .4, 1, .05) +
    `<p class="hint">Lower it if the motion stutters. It lowers itself on slow computers.</p></section>`;
  h += `<section class="grp"><h3>Save a still</h3><label class="fld"><span>Size</span><select id="lSize">
      <option value="2560x2048">2560 × 2048 (Tim's shape, large)</option>
      ${window.STUDIO && window.STUDIO.TOUCH && Math.min(screen.width, screen.height) < 600 ? '' : '<option value="5120x4096">5120 × 4096 (print)</option>'}
      <option value="3840x2160" selected>3840 × 2160 (4K screen)</option>
      <option value="1290x2796">1290 × 2796 (phone wallpaper)</option>
      <option value="view">Same shape as the canvas, 2×</option>
      <optgroup label="Fracture prints, 300 dpi">
        <option value="4320x3240">Medium 14.4 × 10.8 in, landscape (4320 × 3240)</option>
        <option value="3240x4320">Medium 10.8 × 14.4 in, portrait (3240 × 4320)</option>
        <option value="3300x3300">Medium square 11 × 11 in (3300 × 3300)</option>
        ${window.STUDIO && window.STUDIO.TOUCH && Math.min(screen.width, screen.height) < 600 ? '' : `<option value="6240x4680">Large 20.8 × 15.6 in, landscape (6240 × 4680)</option>
        <option value="4680x6240">Large 15.6 × 20.8 in, portrait (4680 × 6240)</option>
        <option value="6900x6900">Large square 23 × 23 in (6900 × 6900)</option>
        <option value="8640x6480">Extra large 28.8 × 21.6 in, landscape (8640 × 6480)</option>
        <option value="6480x8640">Extra large 21.6 × 28.8 in, portrait (6480 × 8640)</option>`}
      </optgroup>
    </select></label>
    <div class="row wrap"><button class="btn primary" type="button" id="lSave">Save PNG</button></div>
    <p class="hint" id="lMsg" role="status">Saves this exact moment, with every pixel super-sampled 9 times.</p></section>`;
  $('labPanel').innerHTML = h;
}
function syncQuality() { const r = $('lQual'); if (r) { r.value = L.quality; $('o_lQual').textContent = fmt(L.quality, .05); } }
function caption() {
  const p = L.piece, src = PR.byId[p.from];
  $('labTitle').textContent = p.title;
  $('labMeta').textContent = `Stryker-inspired · 2026 · grown from ${src.title} (${src.id}.C, ${src.date})`;
  $('labBlurb').textContent = p.blurb;
  const T = window.STUDIO && window.STUDIO.TOUCH;
  $('labHint').textContent = L.evolve ? (T ? 'Tap' : 'Click') + ' a variation to breed from it.' :
    (p.lens ? (T ? 'Drag your finger to move the lens. Tap to drop a stone.' : 'Move the pointer to carry a lens. Click to drop a stone.') :
    (T ? { stone: 'Tap the picture to drop a stone into the ripples.', orbit: 'Drag to turn the orbs.', dive: 'Tap to steer the dive toward that spot.', julia: 'Tap to pick a new shape.', steer: 'Drag your finger to steer.' }
       : { stone: 'Click the picture to drop a stone into the ripples.', orbit: 'Drag to turn the orbs.', dive: 'Click to steer the dive toward that spot.', julia: 'Click to pick a new shape.', steer: 'Move the pointer to steer.' })[p.touch] || '');
}
function choose(id, keep) {
  const p = byId[id]; if (!p) return;
  L.piece = p;
  if (!keep) { L.P = defaults(p); L.pal = p.pal; L.shift = 0; L.stones = []; L.srcCache = null; L.balls = null; L.jc = null; L.view = [0, -.25]; L.dive.phase = 0; L.dive.target = DIVE_TARGETS[0].slice(); L.dive.from = [-.5, 0]; }
  L.evolve = null;
  for (const b of document.querySelectorAll('#labRail .thumb')) b.setAttribute('aria-current', b.dataset.id === id ? 'true' : 'false');
  try { localStorage.setItem('stryker.lab', id); } catch (e) { /* none */ }
  buildPanel(); caption(); kick();
}

$('labPanel').addEventListener('input', (e) => {
  const el = e.target, id = el.id;
  if (el.type !== 'range') return;
  const v = +el.value, o = $('o_' + id); if (o) o.textContent = fmt(v, +el.step);
  if (id.startsWith('lp_')) { L.P[id.slice(3)] = v; if (id === 'lp_k') L.srcCache = null; }
  else if (id === 'lSpeed') L.speed = v;
  else if (id === 'lShift') L.shift = v;
  else if (id === 'lQual') L.quality = v;
  else if (id === 'lMut' && L.evolve) L.evolve.strength = v;
  kick();
});
$('labPanel').addEventListener('change', (e) => { if (e.target.id === 'lPal') { L.pal = e.target.value; kick(); } });
$('labPanel').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'lReset') choose(L.piece.id);
  else if (b.id === 'lSurprise') { const m = mutate(L.P, L.pal, L.shift, .6); L.P = m.P; L.pal = m.pal; L.shift = m.shift; L.srcCache = null; buildPanel(); }
  else if (b.id === 'lEvolve') { if (L.evolve) { L.evolve = null; buildPanel(); caption(); } else startEvolve(); }
  else if (b.id === 'lPlay') { L.playing = !L.playing; b.textContent = L.playing ? 'Pause' : 'Play'; }
  else if (b.id === 'lSnap') { L.playing = false; buildPanel(); }
  else if (b.id === 'lSave') save();
  kick();
});

// ------------------------------------------------------------ evolution ---
function gauss() { return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); }
function mutate(P, pal, shift, s) {
  const Q = clone(P);
  for (const q of L.piece.params) {
    if (Math.random() > .85) continue;
    let v = Q[q.key] + gauss() * (q.max - q.min) * .25 * s;
    v = Math.min(q.max, Math.max(q.min, v));
    Q[q.key] = q.step >= 1 ? Math.round(v) : v;
  }
  let np = pal;
  if (Math.random() < .5 * s + .15) np = PALS[Math.floor(Math.random() * PALS.length)].id;
  return { P: Q, pal: np, shift: (shift + gauss() * .15 * s + 1) % 1 };
}
function kidState(P) { return { mouse: [0, 0, 0], view: L.view.slice(), stones: [], dive: { target: L.dive.target.slice(), from: L.dive.from.slice(), phase: L.dive.phase }, jc: L.jc && L.jc.slice() }; }
function breed(parent) {
  const kids = [];
  for (let i = 0; i < 9; i++) {
    if (i === 4) { kids.push({ P: clone(parent.P), pal: parent.pal, shift: parent.shift, st: kidState() }); continue; }
    const m = mutate(parent.P, parent.pal, parent.shift, L.evolve.strength);
    kids.push({ P: m.P, pal: m.pal, shift: m.shift, st: kidState() });
  }
  L.evolve.kids = kids;
}
function startEvolve() {
  L.evolve = { strength: .35, kids: [] };
  breed({ P: L.P, pal: L.pal, shift: L.shift });
  buildPanel(); caption();
}

// ------------------------------------------------------------ pointer -----
function toP(e) {
  const r = cv.getBoundingClientRect();
  let x = e.clientX - r.left, y = e.clientY - r.top, w = r.width, h = r.height;
  if (L.evolve) { const tw = w / 3, th = h / 3; x %= tw; y %= th; w = tw; h = th; }
  return [(x - w / 2) / h, (h / 2 - y) / h];
}
let drag = null;
cv.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, moved: false, v: L.view.slice() };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', (e) => {
  const p = toP(e);
  L.mouse = [p[0], p[1], L.piece && L.piece.lens ? 1 : 0];
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (L.piece.touch === 'orbit' && drag.moved) L.view = [drag.v[0] + dx * .01, Math.max(-1.3, Math.min(1.3, drag.v[1] + dy * .01))];
  }
  kick();
});
cv.addEventListener('pointerleave', () => { L.mouse[2] = 0; if (L.piece && L.piece.touch === 'steer') L.mouse = [0, 0, 0]; });
cv.addEventListener('pointerup', (e) => {
  const d = drag; drag = null;
  if (!d || d.moved) return;
  const p = toP(e);
  if (L.evolve) {
    const r = cv.getBoundingClientRect(), i = Math.floor((e.clientY - r.top) / (r.height / 3)) * 3 + Math.floor((e.clientX - r.left) / (r.width / 3));
    const k = L.evolve.kids[i]; if (!k) return;
    L.P = clone(k.P); L.pal = k.pal; L.shift = k.shift; L.srcCache = null;
    breed(k); buildPanel(); return;
  }
  const t = L.piece.touch;
  if (t === 'stone') { L.stones.push([p[0], p[1], L.time]); if (L.stones.length > 8) L.stones.shift(); }
  else if (t === 'dive') {
    const sc = sceneFor(L.piece, L.P, L.time, L);
    const cx = sc.src[0] + sc.src[2] + p[0] * sc.src[4], cy = sc.src[1] + sc.src[3] + p[1] * sc.src[4];
    const zmax = Math.log(2.6 / 4e-5), ph = L.dive.phase % zmax;
    L.dive.from = [cx, cy]; L.dive.target = [cx, cy]; L.dive.phase = Math.max(ph, .7);
  } else if (t === 'julia') { L.jc = [p[0] * L.P.zoom, p[1] * L.P.zoom]; }
  kick();
});

// ------------------------------------------------------------ saving ------
async function renderStill(piece, P, palId, shift, t, st, W, H, aa) {
  const T = 1024, fb = gl.createFramebuffer(), tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, T, T, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const out = new Uint8Array(W * H * 3), buf = new Uint8Array(T * T * 4);
  // pointer effects stay as they are on screen, except the lens and steering
  const sst = Object.assign({}, st, { mouse: piece.touch === 'steer' ? st.mouse : [0, 0, 0] });
  let n = 0; const tot = Math.ceil(W / T) * Math.ceil(H / T);
  try {
    for (let y0 = 0; y0 < H; y0 += T) for (let x0 = 0; x0 < W; x0 += T) {
      const w = Math.min(T, W - x0), h = Math.min(T, H - y0);
      gl.viewport(0, 0, w, h);
      draw(piece, P, palId, shift, t, sst, W, H, x0, y0, aa);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      for (let yy = 0; yy < h; yy++) {
        const row = H - 1 - (y0 + yy);               // GL rows go up; images go down
        for (let xx = 0; xx < w; xx++) { const s = (yy * w + xx) * 4, d = (row * W + x0 + xx) * 3; out[d] = buf[s]; out[d + 1] = buf[s + 1]; out[d + 2] = buf[s + 2]; }
      }
      if (++n % 2 === 0) { const m = $('lMsg'); if (m) m.textContent = `Rendering… ${Math.round(n / tot * 100)}%`; await new Promise(r => setTimeout(r, 0)); }
    }
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
  }
  return out;
}
async function save() {
  const msg = $('lMsg'), btn = $('lSave'), v = $('lSize').value;
  let W, H;
  if (v === 'view') { W = cv.clientWidth * 2; H = cv.clientHeight * 2; } else [W, H] = v.split('x').map(Number);
  btn.disabled = true; const was = L.playing; L.playing = false;
  try {
    msg.textContent = 'Rendering…';
    const aa = L.piece.heavy ? 2 : 3;
    const rgb = await renderStill(L.piece, L.P, L.pal, L.shift, L.time, L, W, H, aa);
    msg.textContent = 'Encoding…';
    const blob = await window.STUDIO.encodePNG(W, H, rgb, 3, null);
    const name = `Stryker-inspired-${L.piece.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/-$/, '')}-${W}x${H}.png`;
    msg.textContent = await window.STUDIO.saveBlob(blob, name);
  } catch (err) { msg.textContent = 'Could not save: ' + (err && err.message || err); }
  finally { btn.disabled = false; L.playing = was; kick(); }
}

// ------------------------------------------------------------ thumbnails --
async function makeThumbs() {
  const thumbs = {}, W = 256, H = 205, c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
  const x2 = c2.getContext('2d');
  for (const p of PIECES) {
    try {
      const st = { mouse: [0, 0, 0], view: [0.5, -.25], stones: [], dive: { target: DIVE_TARGETS[0].slice(), from: [-.5, 0], phase: 2.2 } };
      const rgb = await renderStill(p, defaults(p), p.pal, 0, 8, st, W, H, 1);
      const im = x2.createImageData(W, H);
      for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { im.data[j] = rgb[i]; im.data[j + 1] = rgb[i + 1]; im.data[j + 2] = rgb[i + 2]; im.data[j + 3] = 255; }
      x2.putImageData(im, 0, 0); thumbs[p.id] = c2.toDataURL('image/jpeg', .85);
    } catch (e) { console.error(e); }
  }
  return thumbs;
}

// ------------------------------------------------------------ cinema ------
const CIN = { i: 0, timer: 0, paused: false, wake: 0 };
function cineShow(i) {
  CIN.i = (i + PIECES.length) % PIECES.length;
  cv.classList.add('fade');
  setTimeout(() => {
    choose(PIECES[CIN.i].id); L.playing = true; L.time = 0;
    $('cineTitle').textContent = L.piece.title; $('cineMeta').textContent = $('labMeta').textContent;
    cv.classList.remove('fade');
    $('lab').classList.add('hinting'); clearTimeout(CIN.hint);
    CIN.hint = setTimeout(() => $('lab').classList.remove('hinting'), 9000);
  }, 700);
  clearTimeout(CIN.timer);
  if (!CIN.paused) CIN.timer = setTimeout(() => cineShow(CIN.i + 1), 45000);
}
function cineWake() {
  $('lab').classList.add('awake'); clearTimeout(CIN.wake);
  CIN.wake = setTimeout(function sl() { if (document.querySelector('#cineCtl:hover')) { CIN.wake = setTimeout(sl, 1000); return; } $('lab').classList.remove('awake'); }, 5000);
}
function cineStart() {
  L.cinema = true; CIN.paused = false; $('cinePause').textContent = 'Pause';
  $('lab').classList.add('cinema'); cineWake();
  const el = $('labFrame'); if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  cineShow(Math.max(0, PIECES.indexOf(L.piece)));
}
function cineStop() {
  if (!L.cinema) return;
  L.cinema = false; clearTimeout(CIN.timer); clearTimeout(CIN.hint); $('lab').classList.remove('cinema', 'awake', 'hinting');
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}
$('cinePrev').onclick = () => cineShow(CIN.i - 1);
$('cineNext').onclick = () => cineShow(CIN.i + 1);
$('cineExit').onclick = cineStop;
$('cinePause').onclick = () => { CIN.paused = !CIN.paused; $('cinePause').textContent = CIN.paused ? 'Play' : 'Pause'; if (CIN.paused) clearTimeout(CIN.timer); else CIN.timer = setTimeout(() => cineShow(CIN.i + 1), 45000); };
for (const ev of ['pointermove', 'pointerdown']) $('labFrame').addEventListener(ev, () => { if (L.cinema) cineWake(); }, { passive: true });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && L.cinema) cineStop(); });
document.addEventListener('keydown', (e) => {
  if (!L.cinema) return;
  if (e.key === 'Escape') cineStop(); else { cineWake(); if (e.key === 'ArrowRight') cineShow(CIN.i + 1); else if (e.key === 'ArrowLeft') cineShow(CIN.i - 1); }
});
// the header's Slideshow button plays the living gallery while this studio is showing
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('#btnSlides') && L.active) { e.stopPropagation(); e.preventDefault(); cineStart(); }
}, true);

// ------------------------------------------------------------ mode switch -
let ready = null;
async function boot() {
  if (!gl) { $('labHint').textContent = 'This part of the studio needs WebGL 2, which this browser does not offer.'; return; }
  let start = PIECES[0].id;
  try { const s = localStorage.getItem('stryker.lab'); if (s && byId[s]) start = s; } catch (e) { /* none */ }
  choose(start);
  buildRail({});
  for (const b of document.querySelectorAll('#labRail .thumb')) b.setAttribute('aria-current', b.dataset.id === start ? 'true' : 'false');
  setTimeout(async () => {
    const th = await makeThumbs(); buildRail(th);
    for (const b of document.querySelectorAll('#labRail .thumb')) b.setAttribute('aria-current', b.dataset.id === L.piece.id ? 'true' : 'false');
  }, 300);
}
function setMode(inspired) {
  $('studio').hidden = inspired; $('lab').hidden = !inspired;
  $('modeTim').setAttribute('aria-pressed', String(!inspired)); $('modeNew').setAttribute('aria-pressed', String(inspired));
  document.body.classList.toggle('m2026', inspired);
  $('tagline').textContent = inspired ? 'What Tim might make today: his recipes, alive, lit and moving' : "Tim Stryker's computer art, 1993–1995, running again from his own code";
  L.active = inspired;
  if (inspired) {
    if (!ready) ready = boot();
    kick();
    if (location.hash !== '#inspired') history.replaceState(null, '', '#inspired');
  } else {
    cineStop();
    if (location.hash === '#inspired') history.replaceState(null, '', location.pathname + location.search);
  }
  try { localStorage.setItem('stryker.mode', inspired ? '2026' : 'tim'); } catch (e) { /* none */ }
}
$('modeTim').onclick = () => setMode(false);
$('modeNew').onclick = () => setMode(true);
window.addEventListener('hashchange', () => setMode(location.hash === '#inspired'));
new ResizeObserver(() => kick()).observe($('labFrame'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
let startMode = location.hash === '#inspired';
try { if (!location.hash && localStorage.getItem('stryker.mode') === '2026') startMode = true; } catch (e) { /* none */ }
setMode(startMode);
}
