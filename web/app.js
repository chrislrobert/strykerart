{
'use strict';
const D = window.DIB, PR = window.STRYKER, BMP = window.BMP;
const THUMBS = window.THUMBS || {}, FID = window.FIDELITY || {};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
const GROUPS = ['Carpets', 'Planets & spheres', 'Weaves & lenses', 'Perspectives', 'Fractals', '3-D'];

// ------------------------------------------------------------ worker pool --
const WSRC = $('core').textContent + '\n' + $('wbody').textContent;
const WURL = URL.createObjectURL(new Blob([WSRC], { type: 'text/javascript' }));
const NW = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
let jobSeq = 0;
class Pool {
  constructor() { this.workers = []; this.cur = null; }
  spawn(n) { while (this.workers.length < n) this.workers.push(new Worker(WURL)); }
  cancel() {
    if (this.cur) { for (const w of this.workers) w.terminate(); this.workers = []; this.cur.reject({ cancelled: true }); this.cur = null; }
  }
  /** Render; onBlock(msg) per block; resolves with a result object */
  run(prog, params, nwide, nhigh, sn, onBlock) {
    this.cancel();
    const L = D.layout(prog, { nwide, nhigh, sn });
    const bpp = prog.kind === 'rgb' ? 3 : 1;
    const res = { id: prog.id, kind: prog.kind, W: L.width, H: L.height, data: new Uint8Array(L.width * L.height * bpp), nwide, nhigh, sn, L, params };
    const job = ++jobSeq;
    const nw = prog.sequential ? 1 : NW;
    this.spawn(nw);
    const bs = Math.max(1, Math.ceil(16 / sn) * (prog.kind === 'rgb' ? 1 : 4));
    const blocks = [];
    for (let r = 0; r < L.height; r += bs) blocks.push([r, Math.min(L.height, r + bs)]);
    const per = Array.from({ length: nw }, () => []);
    blocks.forEach((b, i) => per[i % nw].push(b));
    let done = 0, rows = 0;
    return new Promise((resolve, reject) => {
      this.cur = { reject, job };
      for (let k = 0; k < nw; k++) {
        const w = this.workers[k];
        w.onmessage = (e) => {
          const m = e.data;
          if (m.job !== job) return;
          if (m.error) { this.cur = null; reject(new Error(m.error)); return; }
          if (m.done) { if (++done === nw) { this.cur = null; resolve(res); } return; }
          res.data.set(m.data, m.rowBase * res.W * bpp);
          rows += m.r1 - m.r0;
          if (onBlock) onBlock(m, rows / L.height, res);
        };
        w.postMessage({ job, id: prog.id, params, nwide, nhigh, sn, blocks: per[k] });
      }
    });
  }
  /** Anti-alias pass: re-sample listed pixels; resolves with {pixels, rgb} chunks */
  runAA(prog, params, nwide, nhigh, lut, pixels, base) {
    this.cancel();
    const job = ++jobSeq, nw = prog.sequential ? 1 : NW;
    this.spawn(nw);
    const per = Math.ceil(pixels.length / nw), parts = [];
    return new Promise((resolve, reject) => {
      this.cur = { reject, job };
      let done = 0;
      for (let k = 0; k < nw; k++) {
        const w = this.workers[k], a = k * per, b = Math.min(pixels.length, a + per);
        w.onmessage = (e) => {
          const m = e.data;
          if (m.job !== job) return;
          if (m.error) { this.cur = null; reject(new Error(m.error)); return; }
          if (m.aa) { parts.push(m); return; }
          if (m.done && ++done === nw) { this.cur = null; resolve(parts); }
        };
        w.postMessage({ job, aa: true, id: prog.id, params, nwide, nhigh, sn: 1, lut, pixels: pixels.slice(a, b), base: base.slice(a * 3, b * 3) });
      }
    });
  }
}
const pool = new Pool();
const PLAIN = { hue: 0, sat: 1, bright: 1 };
/** Smooth jagged edges: find pixels whose colour jumps against a neighbour and
 *  average 4 extra samples inside each. Returns an RGB result; for indexed
 *  pieces the palette (lut) is baked in. */
async function smoothRes(usePool, prog, params, res, lut) {
  const W = res.W, H = res.H, N = W * H, rgbk = res.kind === 'rgb';
  const col = new Uint8Array(N * 3);
  if (rgbk) col.set(res.data);
  else for (let p = 0; p < N; p++) { const k = res.data[p] * 3; col[p * 3] = lut[k]; col[p * 3 + 1] = lut[k + 1]; col[p * 3 + 2] = lut[k + 2]; }
  const diff = (a, b) => Math.abs(col[a] - col[b]) + Math.abs(col[a + 1] - col[b + 1]) + Math.abs(col[a + 2] - col[b + 2]);
  const mark = new Uint8Array(N), T = 48;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (x + 1 < W && diff(p * 3, p * 3 + 3) > T) { mark[p] = 1; mark[p + 1] = 1; }
    if (y + 1 < H && diff(p * 3, (p + W) * 3) > T) { mark[p] = 1; mark[p + W] = 1; }
  }
  let n = 0; for (let p = 0; p < N; p++) n += mark[p];
  const pix = new Int32Array(n), base = new Uint8Array(n * 3);
  for (let p = 0, i = 0; p < N; p++) if (mark[p]) { pix[i] = p; base[i * 3] = col[p * 3]; base[i * 3 + 1] = col[p * 3 + 1]; base[i * 3 + 2] = col[p * 3 + 2]; i++; }
  if (n) {
    const parts = await usePool.runAA(prog, params, res.nwide, res.nhigh, lut, pix, base);
    for (const m of parts) for (let i = 0; i < m.pixels.length; i++) { const q = m.pixels[i] * 3; col[q] = m.rgb[i * 3]; col[q + 1] = m.rgb[i * 3 + 1]; col[q + 2] = m.rgb[i * 3 + 2]; }
  }
  return { id: res.id, kind: 'rgb', baked: !rgbk, W, H, data: col, nwide: res.nwide, nhigh: res.nhigh, sn: 1, smooth: true };
}
const savePool = new Pool();

// ------------------------------------------------------------ colour ------
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const f = (p, q, t) => { t = (t % 1 + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
}
const clamp8 = (v) => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
const isPlain = (c) => !c.hue && c.sat === 1 && c.bright === 1;
function adjust(rgb, c) {
  if (isPlain(c)) return rgb;
  let [h, s, l] = rgb2hsl(rgb[0], rgb[1], rgb[2]);
  h += c.hue / 360; s = Math.min(1, s * c.sat);
  const o = hsl2rgb(h, s, l);
  return [clamp8(o[0] * c.bright), clamp8(o[1] * c.bright), clamp8(o[2] * c.bright)];
}
/** final 256-entry LUT for an indexed program, with colour controls applied */
function buildLUT(prog, P, c) {
  const src = c.src && c.src !== prog.id ? PR.byId[c.src] : prog;
  const base = D.palette(src, D.withDefaults(src, src === prog ? P : {}));
  const own = prog.ncolors || 216;
  const ext = own > 216 ? D.palette(prog, P) : null;     // ANI system colours
  const n = 216, lut = new Uint8Array(256 * 3), sh = ((Math.round(c.shift) % n) + n) % n;
  for (let i = 0; i < 256; i++) {
    let col;
    if (i < n) { let k = (i + sh) % n; if (c.reverse) k = n - 1 - k; col = adjust(base[k] || [0, 0, 0], c); }
    else col = ext && i < own ? ext[i] : [0, 0, 0];
    lut[i * 3] = col[0]; lut[i * 3 + 1] = col[1]; lut[i * 3 + 2] = col[2];
  }
  return lut;
}
/** colourise rows [y0,y1) of a result into RGBA */
function colourise(res, lut, c, out, y0, y1) {
  if (res.baked) c = PLAIN;
  const W = res.W, d = res.data, plain = isPlain(c);
  if (res.kind !== 'rgb') {
    for (let p = y0 * W, q = 0, e = y1 * W; p < e; p++, q += 4) {
      const k = d[p] * 3; out[q] = lut[k]; out[q + 1] = lut[k + 1]; out[q + 2] = lut[k + 2]; out[q + 3] = 255;
    }
  } else {
    for (let p = y0 * W * 3, q = 0, e = y1 * W * 3; p < e; p += 3, q += 4) {
      if (plain) { out[q] = d[p]; out[q + 1] = d[p + 1]; out[q + 2] = d[p + 2]; }
      else { const o = adjust([d[p], d[p + 1], d[p + 2]], c); out[q] = o[0]; out[q + 1] = o[1]; out[q + 2] = o[2]; }
      out[q + 3] = 255;
    }
  }
}

// ------------------------------------------------------------ PNG --------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = ~0; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
async function deflate(u8) {
  const cs = new CompressionStream('deflate');
  const ab = await new Response(new Blob([u8]).stream().pipeThrough(cs)).arrayBuffer();
  return new Uint8Array(ab);
}
async function encodePNG(W, H, raw, bpp, pal) {
  const chunk = (type, data) => {
    const b = new Uint8Array(12 + data.length), dv = new DataView(b.buffer);
    dv.setUint32(0, data.length); for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
    b.set(data, 8); dv.setUint32(8 + data.length, crc32(b.subarray(4, 8 + data.length))); return b;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H); ihdr[8] = 8; ihdr[9] = pal ? 3 : 2;
  const stride = W * bpp, f = new Uint8Array((stride + 1) * H);
  for (let y = 0; y < H; y++) {
    const o = y * (stride + 1), s = y * stride;
    if (pal) { f[o] = 0; f.set(raw.subarray(s, s + stride), o + 1); }
    else { f[o] = 1; for (let i = 0; i < stride; i++) f[o + 1 + i] = (raw[s + i] - (i >= 3 ? raw[s + i - 3] : 0)) & 255; }   // Sub filter
  }
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr)];
  if (pal) parts.push(chunk('PLTE', pal));
  parts.push(chunk('IDAT', await deflate(f)), chunk('IEND', new Uint8Array(0)));
  return new Blob(parts, { type: 'image/png' });
}

// ------------------------------------------------------------ state -------
const S = {
  prog: null, P: null, col: null, shape: '1280x1024',
  res: null, sres: null, smooth: true, lut: null, anim: false, animT: 0, handles: false, history: [],
};
const defaultCol = () => ({ src: '', shift: 0, hue: 0, sat: 1, bright: 1, reverse: false, speed: 30 });
const cache = new Map();     // id -> result for Tim's default settings at 1280x1024
try { S.smooth = localStorage.getItem('stryker.smooth') !== 'off'; } catch (e) { /* default on */ }
const isDefault = () => JSON.stringify(S.P) === JSON.stringify(D.withDefaults(S.prog, {})) && S.shape === '1280x1024';
const dims = () => S.shape.split('x').map(Number);

/** parameters sent to the workers: the person's settings, plus the finer
 *  maths for pieces whose saw-toothed contours come from Tim's rounding */
const fineOn = (p) => S.smooth && !!p.fine;
function runParams(p, P) { const q = clone(P); if (fineOn(p)) q._fine = true; return q; }
function snapshot() { return { P: clone(S.P), col: clone(S.col), shape: S.shape }; }
function pushHistory() { S.history.push({ id: S.prog.id, ...snapshot() }); if (S.history.length > 60) S.history.shift(); $('btnUndo').disabled = false; }

// ------------------------------------------------------------ gallery -----
function buildRail() {
  let h = '';
  for (const g of GROUPS) {
    const ps = PR.programs.filter(p => p.group === g);
    if (!ps.length) continue;
    h += `<h4>${esc(g)}</h4>`;
    for (const p of ps) h += `<button class="thumb" type="button" data-id="${esc(p.id)}" aria-current="false" title="${esc(p.title)} (${esc(p.id)}.C)"><img alt="" src="${THUMBS[p.id] || ''}"><span>${esc(p.title)}</span></button>`;
  }
  $('rail').innerHTML = h;
  $('rail').addEventListener('click', (e) => { const b = e.target.closest('.thumb'); if (b) select(b.dataset.id); });
}

function select(id, keep) {
  const prog = PR.byId[id]; if (!prog) return;
  if (S.prog && !keep) pushHistory();
  S.prog = prog;
  if (!keep) { S.P = D.withDefaults(prog, {}); S.col = defaultCol(); }
  stopAnim();
  for (const b of document.querySelectorAll('.thumb')) b.setAttribute('aria-current', b.dataset.id === id ? 'true' : 'false');
  const cur = document.querySelector('.thumb[aria-current=true]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('capTitle').textContent = prog.title;
  $('capMeta').textContent = `${prog.id}.C · ${prog.date}`;
  $('capBlurb').textContent = prog.blurb + (prog.note ? ' ' + prog.note : '');
  const f = FID[prog.id];
  $('capFid').innerHTML = f ? (f.match >= 1 ? `<b>Pixel-identical</b> to Tim's surviving file ${esc(f.file)} (checked pixel by pixel).`
    : `<b>${(f.match * 100).toFixed(f.match > .9999 ? 3 : 2)}% identical</b> to Tim's file ${esc(f.file)}; the rest differ by one shade, from his PC's 80-bit arithmetic.`)
    : 'No image file of this one survives; drawn straight from Tim\'s source code.';
  try { localStorage.setItem('stryker.last', id); } catch (e) { /* storage unavailable */ }
  buildControls();
  render();
}

// ------------------------------------------------------------ controls ----
const fmt = (v, st) => { const d = st >= 1 ? 0 : Math.min(4, Math.max(0, -Math.floor(Math.log10(st)))); return (+v).toFixed(d); };
function slider(id, label, v, min, max, step, log) {
  const tv = log ? Math.log(v) : v, tmin = log ? Math.log(min) : min, tmax = log ? Math.log(max) : max, tst = log ? (tmax - tmin) / 1000 : step;
  return `<label class="fld"><span>${esc(label)}<output id="o_${id}">${fmt(v, step)}</output></span>
    <input type="range" id="${id}" min="${tmin}" max="${tmax}" step="${tst}" value="${tv}" data-log="${log ? 1 : 0}" data-step="${step}"></label>`;
}
function buildColour() {
  const p = S.prog, c = S.col;
  let h = '';
  if (p.kind !== 'rgb') {
    h += `<label class="fld"><span>Palette</span><select id="c_src"><option value="">Tim's palette for this piece</option>` +
      PR.programs.filter(q => q.kind !== 'rgb' && q.id !== p.id).map(q => `<option value="${esc(q.id)}"${c.src === q.id ? ' selected' : ''}>Borrow: ${esc(q.title)}</option>`).join('') + `</select></label>`;
    h += `<div class="strip" id="strip"></div>`;
    h += slider('c_shift', 'Shift colours', c.shift, 0, 215, 1);
  }
  h += slider('c_hue', 'Hue turn (degrees)', c.hue, -180, 180, 1) + slider('c_sat', 'Saturation', c.sat, 0, 2, 0.01) + slider('c_bright', 'Brightness', c.bright, 0.3, 1.8, 0.01);
  if (p.kind !== 'rgb') {
    h += `<label class="chk"><input type="checkbox" id="c_rev"${c.reverse ? ' checked' : ''}> Reverse palette</label>`;
    h += `<div class="row wrap"><button class="btn${S.anim ? ' on' : ''}" type="button" id="btnAnim">${S.anim ? 'Stop animating' : 'Animate colours'}</button></div>`;
    h += slider('c_speed', 'Animation speed', c.speed, 2, 120, 1);
  }
  $('colourCtl').innerHTML = h;
  updateStrip();
}
function updateStrip() {
  const el = $('strip'); if (!el || !S.lut) return;
  const stops = []; for (let i = 0; i < 216; i += 3) stops.push(`rgb(${S.lut[i * 3]},${S.lut[i * 3 + 1]},${S.lut[i * 3 + 2]}) ${(i / 215 * 100).toFixed(1)}%`);
  el.style.background = `linear-gradient(90deg,${stops.join(',')})`;
}
function buildControls() {
  S.lut = S.prog.kind === 'rgb' ? null : buildLUT(S.prog, S.P, S.col);
  buildColour();
  const p = S.prog, groups = {};
  for (const q of p.params) (groups[q.group] = groups[q.group] || []).push(q);
  let h = '';
  for (const g of ['Shape', 'View', 'Colour', 'Points']) {
    if (!groups[g]) continue;
    h += `<section class="grp"><h3>${g === 'Shape' ? 'Composition' : g === 'Points' ? 'Sources & objects' : g === 'Colour' ? 'Light' : 'View'}</h3>`;
    if (g === 'Points' && p.params.some(q => q.drag)) h += `<label class="chk"><input type="checkbox" id="chkHandles"${S.handles ? ' checked' : ''}> Show draggable circles on the picture</label>`;
    if (p.zoomable) h += `<p class="hint">${TOUCH ? 'Tap' : 'Click'} the picture to zoom in there.</p><div class="row wrap"><button class="btn" type="button" id="btnZoomOut">Zoom out</button></div>`;
    for (const q of groups[g]) h += control(q);
    h += `</section>`;
  }
  $('paramCtl').innerHTML = h;
}
function control(q) {
  const v = S.P[q.key], id = 'p_' + q.key, help = q.help ? ` title="${esc(q.help)}"` : '';
  if (q.type === 'num' || q.type === 'int') {
    const log = q.min > 0 && q.max / q.min > 1000;
    return `<div${help}>${slider(id, q.label, v, q.min, q.max, q.step, log)}</div>`;
  }
  if (q.type === 'seed') {
    return `<div class="fld"${help}><span>${esc(q.label)}</span><div class="row"><input class="num" type="number" id="${id}" min="0" max="32767" step="1" value="${v}"><button class="btn" type="button" data-dice="${q.key}">New</button></div></div>`;
  }
  if (q.type === 'list') {
    return `<details class="pts"${help}><summary>${esc(q.label)} (${v.length})</summary><div class="ptab"><div class="prow" style="--n:${v.length}">` +
      `<em></em>${v.map((e, i) => `<input class="num" type="number" step="${q.step}" data-list="${q.key}" data-i="${i}" value="${e}" aria-label="${esc(q.label)} ${i + 1}">`).join('')}<em></em></div></div></details>`;
  }
  if (q.type === 'points') {
    const F = q.fields, n = F.length;
    let rows = `<div class="prow phead" style="--n:${n}"><em>#</em>${F.map(f => `<span>${{ x: 'x', y: 'y', z: 'z (depth)', d: 'size' }[f]}</span>`).join('')}<em></em></div>`;
    v.forEach((pt, i) => {
      rows += `<div class="prow" style="--n:${n}"><em>${i + 1}</em>` + F.map(f => `<input class="num" type="number" step="1" data-pt="${q.key}" data-i="${i}" data-f="${f}" value="${pt[f]}" aria-label="${f} of ${i + 1}">`).join('') +
        `<button class="btn del" type="button" data-del="${q.key}" data-i="${i}" title="Remove" aria-label="Remove ${i + 1}">×</button></div>`;
    });
    return `<details class="pts"${help}><summary>${esc(q.label)} (${v.length})</summary><div class="ptab">${rows}
      <div class="row wrap"><button class="btn" type="button" data-add="${q.key}">Add one</button><button class="btn" type="button" data-jit="${q.key}">Scatter a little</button></div></div></details>`;
  }
  return '';
}

let rT = 0;
function changed(full) { clearTimeout(rT); rT = setTimeout(() => render(), full ? 0 : 120); }
let gesture = false;
function beginGesture() { if (!gesture) { pushHistory(); gesture = true; } }
document.addEventListener('pointerup', () => { gesture = false; });
document.addEventListener('keyup', () => { gesture = false; });

function readSlider(el) { const v = +el.value; return el.dataset.log === '1' ? Math.exp(v) : v; }
$('panel').addEventListener('input', (e) => {
  const el = e.target, id = el.id;
  if (el.type === 'range') {
    beginGesture();
    let v = readSlider(el); const st = +el.dataset.step; if (st >= 1) v = Math.round(v);
    const o = $('o_' + id); if (o) o.textContent = fmt(v, st);
    if (id.startsWith('c_')) { S.col[id.slice(2)] = v; colourChanged(); return; }
    if (id.startsWith('p_')) { S.P[id.slice(2)] = v; changed(); }
    return;
  }
  if (el.dataset.pt) { beginGesture(); const v = +el.value; if (isFinite(v)) { S.P[el.dataset.pt][+el.dataset.i][el.dataset.f] = v; changed(); drawHandles(); } return; }
  if (el.dataset.list) { beginGesture(); const v = +el.value; if (isFinite(v) && v > 0) { S.P[el.dataset.list][+el.dataset.i] = v; changed(); } return; }
  if (el.id.startsWith('p_') && el.type === 'number') { beginGesture(); const v = Math.max(0, Math.min(32767, Math.round(+el.value || 0))); S.P[id.slice(2)] = v; changed(); }
});
$('panel').addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'c_src') { pushHistory(); S.col.src = el.value; colourChanged(); }
  else if (el.id === 'c_rev') { pushHistory(); S.col.reverse = el.checked; colourChanged(); }
  else if (el.id === 'chkHandles') { S.handles = el.checked; drawHandles(); }
  else if (el.id === 'selShape') {
    pushHistory(); S.shape = el.value;
    const r = $('selRes').value; if (r.startsWith('fx:') && r.split(':')[3] !== S.shape) $('selRes').value = '2';
    render(); resHint();
  }
  else if (el.id === 'selRes') {
    const v = el.value;
    if (v.startsWith('fx:') && v.split(':')[3] !== S.shape) { pushHistory(); S.shape = v.split(':')[3]; $('selShape').value = S.shape; render(); }
    resHint();
  }
  gesture = false;
});
$('panel').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const P = S.P;
  if (b.dataset.dice) { pushHistory(); P[b.dataset.dice] = Math.floor(Math.random() * 32768); buildControls(); render(); }
  else if (b.dataset.del) { pushHistory(); P[b.dataset.del].splice(+b.dataset.i, 1); reopen(b.dataset.del); }
  else if (b.dataset.add) {
    pushHistory(); const q = S.prog.params.find(x => x.key === b.dataset.add), arr = P[q.key];
    const last = arr[arr.length - 1] || { x: 0, y: 0, z: 400, d: 100 }, n = {};
    for (const f of q.fields) n[f] = Math.round(last[f] + (f === 'x' || f === 'y' ? 60 : 0));
    arr.push(n); reopen(q.key);
  } else if (b.dataset.jit) { pushHistory(); jitter(S.prog.params.find(x => x.key === b.dataset.jit)); reopen(b.dataset.jit); }
  else if (b.id === 'btnAnim') { S.anim ? stopAnim() : startAnim(); }
  else if (b.id === 'btnZoomOut') {
    pushHistory(); const P = S.prog && S.P, F = frameInfo(), [nw, nh] = dims(), mx = nw * F.picsc / 2, my = nh * F.picsc / 2;
    const cxp = (mx + P.offx) / P.zoom, cyp = (my + P.offy) / P.zoom;
    P.zoom /= 2; P.offx = cxp * P.zoom - mx; P.offy = cyp * P.zoom - my; buildControls(); render();
  }
});
function reopen(key) {
  buildControls(); render();
  const det = [...document.querySelectorAll('details.pts')].find(d => d.querySelector(`[data-pt="${key}"],[data-add="${key}"]`)); if (det) det.open = true;
}
function jitter(q) {
  const arr = S.P[q.key];
  for (const pt of arr) {
    const far = Math.abs(pt.x) > 3000 || Math.abs(pt.y) > 3000, a = far ? 0.08 * Math.max(Math.abs(pt.x), Math.abs(pt.y)) : 70;
    pt.x = Math.round(pt.x + (Math.random() * 2 - 1) * a); pt.y = Math.round(pt.y + (Math.random() * 2 - 1) * a);
  }
}
function colourChanged() {
  if (S.prog.kind !== 'rgb') { S.lut = buildLUT(S.prog, S.P, S.col); updateStrip(); }
  paintAll();
}

$('btnReset').onclick = () => { pushHistory(); S.P = D.withDefaults(S.prog, {}); S.col = defaultCol(); S.shape = '1280x1024'; $('selShape').value = S.shape; stopAnim(); buildControls(); render(); };
$('btnSurprise').onclick = () => {
  pushHistory(); const p = S.prog;
  const sd = p.params.find(q => q.type === 'seed');
  if (sd && Math.random() < .75) S.P[sd.key] = Math.floor(Math.random() * 32768);
  else {
    const pts = p.params.filter(q => q.type === 'points');
    if (pts.length) pts.forEach(jitter);
    else for (const q of p.params) if (q.type === 'num' && q.group !== 'View') S.P[q.key] = Math.min(q.max, Math.max(q.min, q.def * (0.8 + Math.random() * .4)));
  }
  if (p.zoomable && p.params.some(q => q.key === 'jr')) { S.P.jr = +(S.P.jr + (Math.random() - .5) * .3).toFixed(4); S.P.ji = +(S.P.ji + (Math.random() - .5) * .3).toFixed(4); }
  buildControls(); render();
};
$('btnUndo').onclick = () => {
  const h = S.history.pop(); if (!h) return;
  $('btnUndo').disabled = !S.history.length;
  if (h.id !== S.prog.id) { S.P = h.P; S.col = h.col; S.shape = h.shape; select(h.id, true); }
  else { S.P = h.P; S.col = h.col; S.shape = h.shape; buildControls(); render(); }
  $('selShape').value = S.shape;
};

// ------------------------------------------------------------ rendering ---
const cv = $('view'), ctx = cv.getContext('2d');
let img = null;
function setBar(f) { $('bar').classList.toggle('on', f < 1); $('barFill').style.width = (f * 100).toFixed(1) + '%'; }
function show(res, y0, y1) {
  if (!img || img.width !== res.W || img.height !== res.H) img = ctx.createImageData(res.W, res.H);
  const sub = img.data.subarray(y0 * res.W * 4, y1 * res.W * 4);
  colourise(res, S.lut, S.col, sub, y0, y1);
  ctx.putImageData(img, 0, 0, 0, y0, res.W, y1 - y0);
}
function paintAll() {
  if (S.sres && !S.sres.baked && !S.anim) { show(S.sres, 0, S.sres.H); return; }
  if (S.res && S.res.sn === 1) { show(S.res, 0, S.res.H); if (S.sres && S.sres.baked) { S.sres = null; resmooth(); } }
  else if (S.res) drawPreview(S.res);
}
let smT = 0, smoothId = 0;
/** smooth the current full render (debounced); the rough one stays on screen meanwhile */
function resmooth(delay) {
  clearTimeout(smT);
  if (!S.smooth || S.anim || !S.res || S.res.sn !== 1) return;
  if (pool.cur) return;          // a render is running; it smooths when it finishes
  smT = setTimeout(async () => {
    const my = ++smoothId, rid = renderId, res = S.res;
    try {
      if (pool.cur) return;
      const sr = await smoothRes(pool, S.prog, runParams(S.prog, S.P), res, S.lut);
      if (my !== smoothId || rid !== renderId || S.res !== res || S.anim || !S.smooth) return;
      S.sres = sr; show(sr, 0, sr.H);
    } catch (err) { if (!err || !err.cancelled) console.error(err); }
  }, delay == null ? 350 : delay);
}
function drawPreview(res) {
  const t = document.createElement('canvas'); t.width = res.W; t.height = res.H;
  const tc = t.getContext('2d'), im = tc.createImageData(res.W, res.H);
  colourise(res, S.lut, S.col, im.data, 0, res.H); tc.putImageData(im, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(t, 0, 0, cv.width, cv.height);
  img = null;
}
let renderId = 0;
async function render() {
  const prog = S.prog, my = ++renderId;
  S.sres = null; clearTimeout(smT); smoothId++;
  const [nw, nh] = dims();
  if (S.prog.kind !== 'rgb') { S.lut = buildLUT(prog, S.P, S.col); updateStrip(); }
  if (cv.width !== nw || cv.height !== nh) { cv.width = nw; cv.height = nh; img = null; }
  layoutHandles();
  const key = prog.id + (fineOn(prog) ? '+fine' : ''), def = isDefault();
  if (def && cache.has(key)) { S.res = cache.get(key); show(S.res, 0, S.res.H); setBar(1); drawHandles(); resmooth(0); return; }
  const params = runParams(prog, S.P);
  try {
    setBar(0.02);
    const slow = prog.kind === 'rgb';
    const pre = await pool.run(prog, params, nw, nh, slow ? 8 : 4, null);
    if (my !== renderId) return;
    S.res = pre; drawPreview(pre); drawHandles();
    const full = await pool.run(prog, params, nw, nh, 1, (m, f, res) => {
      if (my !== renderId) return;
      S.res = res; show(res, m.rowBase, m.rowBase + (m.r1 - m.r0)); setBar(f);
    });
    if (my !== renderId) return;
    S.res = full; setBar(1);
    if (def) cache.set(key, full);
    resmooth(0);
  } catch (err) {
    if (!err || !err.cancelled) { console.error(err); setBar(1); }
  }
}

// ------------------------------------------------------------ animation ---
let raf = 0, lastT = 0;
function startAnim() {
  if (S.prog.kind === 'rgb') return;
  S.anim = true; lastT = performance.now();
  const b = $('btnAnim'); if (b) { b.textContent = 'Stop animating'; b.classList.add('on'); }
  const tick = (t) => {
    if (!S.anim) return;
    S.col.shift = (S.col.shift + (t - lastT) / 1000 * S.col.speed) % 216; lastT = t;
    if (S.res && S.res.sn === 1) { S.sres = null; S.lut = buildLUT(S.prog, S.P, S.col); show(S.res, 0, S.res.H); }
    const o = $('o_c_shift'), r = $('c_shift'); if (o) { o.textContent = Math.floor(S.col.shift); r.value = S.col.shift; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
function stopAnim() {
  S.anim = false; cancelAnimationFrame(raf);
  const b = $('btnAnim'); if (b) { b.textContent = 'Animate colours'; b.classList.remove('on'); }
  if (S.lut) updateStrip();
  if (S.prog && S.res) { S.sres = null; resmooth(0); }
}

// ------------------------------------------------------------ handles -----
const svg = $('handles');
function layoutHandles() {
  const r = cv.getBoundingClientRect(), fr = $('frame').getBoundingClientRect();
  svg.style.left = (r.left - fr.left) + 'px'; svg.style.top = (r.top - fr.top) + 'px';
  svg.setAttribute('width', r.width); svg.setAttribute('height', r.height);
  svg.style.width = r.width + 'px'; svg.style.height = r.height + 'px';
}
function frameInfo() {
  const prog = S.prog, [nwide, nhigh] = dims();
  const L = D.layout(prog, { nwide, nhigh, sn: 1 });
  const x0 = prog.loop === 'centered' ? -Math.trunc(nwide / 2) : 0, y0 = prog.loop === 'centered' ? -Math.trunc(nhigh / 2) : 0;
  const k = cv.getBoundingClientRect().width / nwide;
  return { picsc: L.picsc, x0, y0, ox: prog.xoff || 0, oy: prog.yoff || 0, k, nwide, nhigh };
}
const toScreen = (F, x, y) => [((x - F.ox) / F.picsc - F.x0) * F.k, ((y - F.oy) / F.picsc - F.y0) * F.k];
const toPic = (F, sx, sy) => [(sx / F.k + F.x0) * F.picsc + F.ox, (sy / F.k + F.y0) * F.picsc + F.oy];
function drawHandles() {
  layoutHandles();
  const qs = S.prog.params.filter(q => q.drag);
  if (!S.handles || !qs.length) { svg.innerHTML = ''; return; }
  const F = frameInfo(); let h = '';
  const [nw, nh] = dims();
  const cx = nw * F.picsc / 2, cy = nh * F.picsc / 2;
  for (const q of qs) S.P[q.key].forEach((pt, i) => {
    const px = q.drag === 'center' ? pt.x + cx : pt.x, py = q.drag === 'center' ? pt.y + cy : pt.y;
    const [sx, sy] = toScreen(F, px, py);
    if (sx < -10 || sy < -10 || sx > F.nwide * F.k + 10 || sy > F.nhigh * F.k + 10) return;
    h += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${TOUCH ? 16 : 9}" data-k="${q.key}" data-i="${i}"><title>${esc(q.label)} ${i + 1}</title></circle><text x="${(sx + (TOUCH ? 19 : 12)).toFixed(1)}" y="${(sy + 4).toFixed(1)}">${i + 1}</text>`;
  });
  svg.innerHTML = h;
}
let drag = null;
svg.addEventListener('pointerdown', (e) => {
  const c = e.target.closest('circle'); if (!c) return;
  e.preventDefault(); pushHistory();
  drag = { key: c.dataset.k, i: +c.dataset.i, q: S.prog.params.find(q => q.key === c.dataset.k) };
  c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing';
});
svg.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const r = svg.getBoundingClientRect(), F = frameInfo();
  let [x, y] = toPic(F, e.clientX - r.left, e.clientY - r.top);
  if (drag.q.drag === 'center') { const [nw, nh] = dims(); x -= nw * F.picsc / 2; y -= nh * F.picsc / 2; }
  const pt = S.P[drag.key][drag.i]; pt.x = Math.round(x); pt.y = Math.round(y);
  drawHandles(); changed();
});
svg.addEventListener('pointerup', () => { if (drag) { drag = null; buildControls(); } });
cv.addEventListener('click', (e) => {
  if (!S.prog.zoomable) return;
  pushHistory();
  const r = cv.getBoundingClientRect(), F = frameInfo();
  const [x, y] = toPic(F, e.clientX - r.left, e.clientY - r.top);
  const P = S.P, f = e.shiftKey ? 0.5 : 2;
  const [nw, nh] = dims(), mx = nw * F.picsc / 2, my = nh * F.picsc / 2;
  const cxp = (x + P.offx) / P.zoom, cyp = (y + P.offy) / P.zoom;
  P.zoom *= f; P.offx = cxp * P.zoom - mx; P.offy = cyp * P.zoom - my;
  buildControls(); render();
});
new ResizeObserver(() => drawHandles()).observe($('frame'));

// ------------------------------------------------------------ saving ------
let downloads = null;
if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { downloads = d; resHint(); }).catch(() => {});
const inArtifact = () => !!(window.claude && window.claude.use);
/** output size of a save: k× the shape, or a Fracture print's exact pixels */
function saveSize() {
  const v = $('selRes').value, [nw, nh] = dims();
  if (v.startsWith('fx:')) { const [, w, h] = v.split(':'); return { W: +w, H: +h, k: +w / nw }; }
  return { W: nw * +v, H: nh * +v, k: +v };
}
function resHint() {
  const z = saveSize();
  const slow = S.prog && S.prog.kind === 'rgb' ? ' The 3-D pieces take a while at large sizes (several minutes for the biggest prints).' : '';
  $('resHint').textContent = `${z.W} × ${z.H} pixels.${slow}`;
  $('btnBmp').hidden = inArtifact();
}
async function saveBlob(blob, name) {
  if (downloads) { try { await downloads.save({ filename: name, data: blob }); return 'Saved ' + name; } catch (e) { return e && e.code === 'declined' ? 'Save cancelled.' : 'Saving is not available here.'; } }
  if (inArtifact()) return 'Saving is not available in this view.';
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return 'Saved ' + name;
}
async function doSave(kind) {
  const z = saveSize(), k = z.k, prog = S.prog, msg = $('saveMsg');
  const b1 = $('btnPng'), b2 = $('btnBmp'); b1.disabled = b2.disabled = true;
  try {
    let res;
    if (k === 1 && S.res && S.res.sn === 1 && !pool.cur) res = S.res;
    else {
      msg.textContent = 'Painting at full size… 0%';
      res = await savePool.run(prog, runParams(prog, S.P), z.W, z.H, 1, (m, f) => { msg.textContent = `Painting at full size… ${Math.floor(f * 100)}%`; });
    }
    let lut = prog.kind === 'rgb' ? null : buildLUT(prog, S.P, S.col);
    if (S.smooth) {
      msg.textContent = 'Smoothing edges…';
      res = (k === 1 && S.sres && S.sres.smooth && res === S.res && S.sres.baked) ? S.sres : await smoothRes(savePool, prog, runParams(prog, S.P), res, lut);
      if (res.baked) lut = null;
    }
    msg.textContent = 'Encoding…';
    let raw = res.data, bpp = res.kind === 'rgb' ? 3 : 1;
    if (bpp === 3 && !res.baked && !isPlain(S.col)) { raw = new Uint8Array(res.data.length); for (let i = 0; i < raw.length; i += 3) { const o = adjust([res.data[i], res.data[i + 1], res.data[i + 2]], S.col); raw[i] = o[0]; raw[i + 1] = o[1]; raw[i + 2] = o[2]; } }
    const base = `Stryker-${prog.id}-${prog.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/-$/, '')}-${res.W}x${res.H}`;
    let blob;
    if (kind === 'png') blob = await encodePNG(res.W, res.H, raw, bpp, lut ? lut : null);
    else {
      const pal = lut ? Array.from({ length: prog.ncolors || 216 }, (_, i) => [lut[i * 3], lut[i * 3 + 1], lut[i * 3 + 2]]) : null;
      blob = new Blob([BMP.encode(res.W, res.H, raw, pal)], { type: 'image/bmp' });
    }
    msg.textContent = await saveBlob(blob, base + (kind === 'png' ? '.png' : '.bmp'));
  } catch (err) {
    msg.textContent = err && err.cancelled ? 'Cancelled.' : 'Could not save: ' + (err && err.message || err);
  } finally { b1.disabled = b2.disabled = false; }
}
function smoothUI() {
  $('chkSmooth').checked = S.smooth;
  $('showSmooth').textContent = S.smooth ? 'Smooth edges: on' : 'Smooth edges: off';
  $('showSmooth').classList.toggle('on', S.smooth);
}
function setSmooth(v) {
  S.smooth = v; smoothUI();
  try { localStorage.setItem('stryker.smooth', v ? 'on' : 'off'); } catch (e) { /* none */ }
}
$('chkSmooth').onchange = () => {
  setSmooth($('chkSmooth').checked);
  if (S.prog.fine) render();
  else if (S.smooth) resmooth(0); else { S.sres = null; smoothId++; paintAll(); }
};
smoothUI();
window.STUDIO = { encodePNG, saveBlob };
// phones run out of memory on poster-size saves
if (TOUCH && Math.min(screen.width, screen.height) < 600) for (const o of document.querySelectorAll('#selRes .big')) o.remove();
window.STUDIO.TOUCH = TOUCH;
$('btnPng').onclick = () => doSave('png');
$('btnBmp').onclick = () => doSave('bmp');

// ------------------------------------------------------------ about -------
$('btnAbout').onclick = () => { $('about').hidden = false; $('about').querySelector('[data-close]').focus(); };
$('about').addEventListener('click', (e) => { if (e.target === $('about') || e.target.dataset.close !== undefined) $('about').hidden = true; });

// ------------------------------------------------------------ slideshow ---
const SH = { on: false, i: 0, timer: 0, paused: false, order: [], sharp: true, get smooth() { return S.smooth; } };
try { SH.sharp = localStorage.getItem('stryker.showRes') !== 'orig'; } catch (e) { /* default sharp */ }
const sharpCache = new Map();   // "id@WxH" -> result; only a few kept (they are large)
const scv = $('showCv'), sctx = scv.getContext('2d');
/** slideshow size: Tim's 1280x1024, or enough pixels to fill this screen sharply (5:4 kept) */
function showDims() {
  if (!SH.sharp) return [1280, 1024];
  const dpr = window.devicePixelRatio || 1;
  const s = Math.min(screen.width * dpr / 1280, screen.height * dpr / 1024);
  const m = Math.max(8, Math.min(32, Math.ceil(s * 8)));     // 160-pixel steps, up to 5120x4096
  return [160 * m, 128 * m];
}
async function getSlide(id) {
  const [w, h] = showDims();
  if (w === 1280 && !SH.smooth) return getDefault(id);
  const key = id + '@' + w + 'x' + h + (SH.smooth ? 's' : '');
  if (sharpCache.has(key)) return sharpCache.get(key);
  if (pending.has(key)) return pending.get(key);
  const p = PR.byId[id];
  const P = runParams(p, D.withDefaults(p, {}));
  const pr = (w === 1280 && !P._fine ? getDefault(id) : savePool.run(p, P, w, h, 1, null))
    .then(res => SH.smooth ? smoothRes(savePool, p, P, res, p.kind === 'rgb' ? null : buildLUT(p, P, defaultCol())) : res).then(res => {
    sharpCache.set(key, res);
    while (sharpCache.size > 3) sharpCache.delete(sharpCache.keys().next().value);
    return res;
  }).finally(() => pending.delete(key));
  pending.set(key, pr);
  return pr;
}
const pending = new Map();
const hasSlide = (id) => { const [w, h] = showDims(); return w === 1280 && !SH.smooth ? cache.has(id) : sharpCache.has(id + '@' + w + 'x' + h + (SH.smooth ? 's' : '')); };
function getDefault(id) {
  if (cache.has(id)) return cache.get(id);
  const key = id + '@1280x1024';
  if (pending.has(key)) return pending.get(key);
  const p = PR.byId[id];
  const pr = savePool.run(p, D.withDefaults(p, {}), 1280, 1024, 1, null).then(res => { cache.set(id, res); return res; }).finally(() => pending.delete(key));
  pending.set(key, pr);
  return pr;
}
let ahead = null;
async function showSlide(i) {
  SH.i = (i + SH.order.length) % SH.order.length;
  const id = SH.order[SH.i], p = PR.byId[id], my = SH.i;
  clearTimeout(SH.timer);
  $('showWait').hidden = hasSlide(id);
  if (ahead && ahead !== id) savePool.cancel();       // free the workers for the slide we need now
  ahead = null;
  let res;
  try { res = await getSlide(id); } catch (e) { return; }
  if (!SH.on || my !== SH.i) return;
  $('showWait').hidden = true;
  scv.classList.add('fade'); $('showCap').style.opacity = 0;
  await new Promise(r => setTimeout(r, 600));
  if (!SH.on || my !== SH.i) return;
  const lut = p.kind === 'rgb' ? null : buildLUT(p, D.withDefaults(p, {}), defaultCol());
  scv.width = res.W; scv.height = res.H;
  const im = sctx.createImageData(res.W, res.H); colourise(res, lut, defaultCol(), im.data, 0, res.H); sctx.putImageData(im, 0, 0);
  $('showTitle').textContent = p.title; $('showMeta').textContent = `Tim Stryker · ${p.date} · ${p.id}.C`;
  scv.classList.remove('fade'); $('showCap').style.opacity = 1;
  const next = SH.order[(SH.i + 1) % SH.order.length];
  if (!hasSlide(next)) { ahead = next; getSlide(next).then(() => { if (ahead === next) ahead = null; }, () => {}); }
  if (!SH.paused) SH.timer = setTimeout(() => showSlide(SH.i + 1), 14000);
}
function resLabel() { $('showRes').textContent = SH.sharp ? 'Screen sharpness' : "Tim's 1280 × 1024"; $('showRes').classList.toggle('on', SH.sharp); }
$('showSmooth').onclick = () => { setSmooth(!S.smooth); savePool.cancel(); ahead = null; showSlide(SH.i); };
$('showRes').onclick = () => {
  SH.sharp = !SH.sharp; resLabel();
  try { localStorage.setItem('stryker.showRes', SH.sharp ? 'sharp' : 'orig'); } catch (e) { /* none */ }
  savePool.cancel(); ahead = null; showSlide(SH.i);
};
resLabel();
$('btnSlides').onclick = () => {
  pool.cancel(); stopAnim();
  SH.order = PR.programs.filter(p => FID[p.id]).map(p => p.id);
  wakeShow();
  SH.on = true; SH.paused = false; $('showPause').textContent = 'Pause'; $('show').hidden = false;
  const el = $('show'); if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  showSlide(Math.max(0, SH.order.indexOf(S.prog.id)));
};
function exitShow() {
  SH.on = false; clearTimeout(SH.timer); savePool.cancel(); ahead = null; sharpCache.clear(); $('show').hidden = true;
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  render();
}
$('showExit').onclick = exitShow;
// controls appear on mouse movement and fade 5 s later, unless the pointer is on them
let wakeT = 0;
function wakeShow() {
  $('show').classList.add('awake'); clearTimeout(wakeT);
  wakeT = setTimeout(function sleep() {
    if (document.querySelector('.showctl:hover')) { wakeT = setTimeout(sleep, 1000); return; }
    $('show').classList.remove('awake');
  }, 5000);
}
for (const ev of ['pointermove', 'pointerdown', 'touchstart']) $('show').addEventListener(ev, wakeShow, { passive: true });
$('showNext').onclick = () => showSlide(SH.i + 1);
$('showPrev').onclick = () => showSlide(SH.i - 1);
$('showPause').onclick = () => { SH.paused = !SH.paused; $('showPause').textContent = SH.paused ? 'Play' : 'Pause'; if (!SH.paused) showSlide(SH.i + 1); else clearTimeout(SH.timer); };
document.addEventListener('keydown', (e) => {
  if (SH.on) {
    if (e.key !== "Escape") wakeShow();
    if (e.key === 'Escape') exitShow(); else if (e.key === 'ArrowRight') showSlide(SH.i + 1); else if (e.key === 'ArrowLeft') showSlide(SH.i - 1);
    return;
  }
  if (e.key === 'Escape' && !$('about').hidden) $('about').hidden = true;
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && SH.on) exitShow(); });

// ------------------------------------------------------------ boot --------
buildRail();
$('btnUndo').disabled = true;
let start = (document.querySelector('#rail .thumb') || {}).dataset?.id || 'DIBH';   // first piece in the gallery
try { const l = localStorage.getItem('stryker.last'); if (l && PR.byId[l]) start = l; } catch (e) { /* none */ }
select(start, false);
S.history = []; $('btnUndo').disabled = true;
resHint();
}
