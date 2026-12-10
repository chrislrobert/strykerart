/*
 * Stryker DIB engine
 * ------------------
 * A faithful JavaScript re-implementation of the rendering framework Tim
 * Stryker wrote in 1993-95 (DIB.C and its many variants).  Every original
 * program had the same skeleton:
 *
 *     main()    parse "DIB scale [nwide nhigh]", picsc = 1280/nwide
 *     prepic()  one-time set-up (random balls, min/max scan of the field)
 *     pic(x,y)  colour of one pixel (a palette index, or an RGB triple)
 *     colmap(i) the 216-colour palette (indexed programs only)
 *
 * and wrote a bottom-up Windows DIB, evaluating pixels in file order.  This
 * module reproduces that skeleton exactly, including the order in which
 * pixels are evaluated (several programs call rand() inside pic()), the
 * Borland C library rand(), and C's truncating float->integer conversions.
 *
 * Works in browsers, Web Workers and Node (for the validation scripts).
 */
(function (root) {
  'use strict';

  // ---- Borland / Turbo C runtime emulation ---------------------------------

  /** Turbo C 3.0 rand(): 32-bit LCG, returns bits 16..30.  Default seed 1. */
  class TCRand {
    constructor(seed = 1) { this.s = seed >>> 0; }
    srand(seed) { this.s = seed >>> 0; }
    rand() {
      this.s = (Math.imul(this.s, 0x015A4E35) + 1) >>> 0;
      return (this.s >>> 16) & 0x7FFF;
    }
  }

  /** C (int) conversion of a double: truncate toward zero. */
  const trunc = Math.trunc;
  /** Store of a double into an (unsigned) char: FTOL truncation, low byte. */
  const byte = (v) => (Math.trunc(v) & 255);
  /** C integer division of two ints. */
  const idiv = (a, b) => Math.trunc(a / b);
  /** C abs()/fabsl() */
  const abs = Math.abs;
  const sqrt = Math.sqrt, sin = Math.sin, cos = Math.cos, atan2 = Math.atan2;
  const min = Math.min, max = Math.max;

  // ---- Pixel-order driver ---------------------------------------------------

  /**
   * Work out the list of (row) coordinates exactly as Stryker's main()/mkfile()
   * loops produced them.
   *   loop 'corner'  : i = 0..nwide-1,        j = nhigh-1 .. 0
   *   loop 'centered': i = -nwide/2..nwide/2-1, j = nhigh/2-1 .. -nhigh/2
   * Rows are listed in *file* order (bottom row of the picture first).
   */
  function layout(prog, opt) {
    const nwide = opt.nwide, nhigh = opt.nhigh, sn = opt.sn;
    const picsc = prog.rawCoords ? 1 : 1280.0 / nwide;
    let x0, y0;
    if (prog.loop === 'centered') { x0 = -idiv(nwide, 2); y0 = -idiv(nhigh, 2); }
    else { x0 = 0; y0 = 0; }
    const cols = [], rows = [];
    for (let i = x0; i < x0 + nwide; i += sn) cols.push(i);
    for (let j = y0 + nhigh - 1; j >= y0; j -= sn) rows.push(j);
    return { picsc, cols, rows, width: cols.length, height: rows.length };
  }

  /**
   * Render rows [r0, r1) (in file order) of a program.
   * Returns Uint8Array of palette indices (indexed) or RGB triples (rgb),
   * laid out top-down for display (row 0 = top of the picture).
   * `state` must come from prog.setup(); it carries the rand() state, so for
   * programs flagged `sequential` rows must be rendered in order, one worker.
   */
  function renderRows(prog, state, L, r0, r1, out, onRow) {
    const ox = prog.xoff || 0, oy = prog.yoff || 0;
    const W = L.width, H = L.height, picsc = L.picsc;
    const cols = L.cols, rgb = prog.kind === 'rgb';
    const px = new Float64Array(W);
    for (let c = 0; c < W; c++) px[c] = cols[c] * picsc + ox;
    for (let r = r0; r < r1; r++) {
      const y = L.rows[r] * picsc + oy;
      const drow = H - 1 - r;                 // display row (top-down)
      if (rgb) {
        let o = (drow - (out.rowBase || 0)) * W * 3;
        for (let c = 0; c < W; c++) {
          const t = prog.pixel(state, px[c], y);
          out.data[o++] = t[0]; out.data[o++] = t[1]; out.data[o++] = t[2];
        }
      } else {
        let o = (drow - (out.rowBase || 0)) * W;
        for (let c = 0; c < W; c++) out.data[o++] = prog.pixel(state, px[c], y) & 255;
      }
      if (onRow) onRow(r);
    }
  }

  /** The palette of an indexed program: array of [r,g,b] (length ncolors). */
  function palette(prog, P) {
    const n = prog.ncolors || 216, pal = [];
    const fn = prog.colmap;
    for (let i = 0; i < n; i++) {
      const c = fn(P, i);
      pal.push([c[0] & 255, c[1] & 255, c[2] & 255]);
    }
    return pal;
  }

  /** Merge user params over a program's defaults (deep-copying arrays). */
  function withDefaults(prog, user) {
    const P = {};
    for (const p of prog.params) {
      const v = (user && user[p.key] !== undefined) ? user[p.key] : p.def;
      P[p.key] = Array.isArray(v) ? v.map(e => (Array.isArray(e) ? e.slice() : (typeof e === 'object' ? Object.assign({}, e) : e))) : v;
    }
    return P;
  }

  /**
   * a/b - c evaluated as the x87 FPU did it (64-bit mantissa), for the one
   * place where that matters at a tie: integer/constant minus a constant.
   * Error-free: q + r/b is a/b to ~106 bits (Dekker), q-c is exact (Sterbenz).
   */
  function twoProdErr(a, b, p) {
    const SPL = 134217729; // 2^27+1
    let t = SPL * a; const ah = t - (t - a), al = a - ah;
    t = SPL * b; const bh = t - (t - b), bl = b - bh;
    return ((ah * bh - p) + ah * bl + al * bh) + al * bl;
  }
  function divSubX87(a, b, c) {
    const q = a / b, p = q * b;
    const r = (a - p) - twoProdErr(q, b, p);
    return (q - c) + r / b;
  }

  const API = { TCRand, divSubX87, trunc, byte, idiv, abs, sqrt, sin, cos, atan2, min, max,
                layout, renderRows, palette, withDefaults };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.DIB = API;
})(typeof self !== 'undefined' ? self : this);
