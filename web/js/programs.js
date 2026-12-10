/*
 * The programs.  Each entry is a line-by-line port of one of Tim Stryker's
 * DIB*.C files (1993-1995).  Constants he tuned by hand are exposed as
 * parameters whose defaults are exactly his values, so "Reset" always gives
 * back the original picture.
 *
 *   setup(P, ctx)   = prepic()   (ctx: nwide, nhigh, sn, picsc, rng)
 *   pixel(S, x, y)  = pic()
 *   colmap(P, i)    = colmap()   (indexed programs only)
 */
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.DIB;
  const { trunc, byte, idiv, abs, sqrt, sin, cos, atan2, min } = D;
  const PI = 3.141592654;          // Tim's value of pi, used throughout
  const PI2 = PI / 2;

  // ---------------------------------------------------------------- params --
  const num = (key, label, def, lo, hi, step, group, help) => ({ key, label, def, min: lo, max: hi, step: step || 0.01, type: 'num', group: group || 'Shape', help });
  const int = (key, label, def, lo, hi, group, help) => ({ key, label, def, min: lo, max: hi, step: 1, type: 'int', group: group || 'Shape', help });
  const seed = (key, label, def, help) => ({ key, label, def, min: 0, max: 32767, step: 1, type: 'seed', group: 'Shape', help: help || 'Seed for the Borland C random-number generator Tim used. Change it for a whole new arrangement.' });
  const pts = (key, label, def, fields, help) => ({ key, label, def, type: 'points', fields: fields || ['x', 'y'], group: 'Points', help });
  const P2 = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push({ x: a[i], y: a[i + 1] }); return o; };
  const P3 = (a, k) => { const o = []; for (let i = 0; i < a.length; i += 3) o.push({ x: a[i], y: a[i + 1], [k || 'd']: a[i + 2] }); return o; };

  // Shared C-isms ------------------------------------------------------------
  /** ((SREG-1-scalar%SREG)*255)/SREG  -- integer arithmetic */
  const ramp = (s, SREG) => idiv((SREG - 1 - s % SREG) * 255, SREG);
  /** int value=sin(v/255.0*pi/2)*255  (truncated) */
  const isinv = (v) => trunc(sin(v / 255.0 * PI / 2.0) * 255);

  /** min/max scan used by most prepic()s; `xs`,`ys` give the loop bounds. */
  function scan(f, x0, x1, y0, y1, step, picsc) {
    let maxval = -32000, minval = 32000;
    for (let x = x0; x < x1; x += step) {
      for (let y = y0; y < y1; y += step) {
        const val = f(x * picsc, y * picsc);
        if (val > maxval) maxval = val;
        else if (val < minval) minval = val;
      }
    }
    return { maxval, minval };
  }

  // Sum of sin(r)/r "ripples" from point sources (the classic carpet field)
  function sincField(lines, n, xo, yo, sc, dss) {
    return function (x, y) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const dx = x - (lines[i].x - xo) * sc, dy = y - (lines[i].y - yo) * sc;
        const ds = sqrt(dx * dx + dy * dy) / dss;
        sum = sum + (ds === 0 ? 1 : sin(ds) / ds);
      }
      return sum;
    };
  }
  // Sum of cos(r) ripples, the field used from DIBK onwards
  function cosField(lines, dss) {
    const n = lines.length;
    return function (x, y) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const dx = x - lines[i].x, dy = y - lines[i].y;
        sum += cos(sqrt(dx * dx + dy * dy) / dss);
      }
      return sum;
    };
  }

  // Shared colour maps ------------------------------------------------------
  /* DIBL / DIBM: six pure-hue regions */
  function colmapL(P, s) {
    const SREG = 36, region = idiv(s, SREG), ov = ramp(s, SREG), v = isinv(ov);
    switch (region) {
      case 0: return [0, 0, v]; case 1: return [0, v, v]; case 2: return [0, v, 0];
      case 3: return [v, v, 0]; case 4: return [v, 0, 0]; default: return [v, 0, v];
    }
  }
  /* DIBP / DIB4AD / DIBQ (region 0 differs in Q) */
  function colmapP(qRegion0) {
    return function (P, s) {
      const SREG = 36, region = idiv(s, SREG), ov = ramp(s, SREG);
      const q = (ov < 128 ? 0 : sin((ov - 128) / 128.0 * PI2) * 140.0);
      const v = sin(ov / 255.0 * PI / 2.0) * 255;
      switch (region) {
        case 0: return qRegion0 ? [byte(q), byte(q), byte(v)] : [0, 0, ov];
        case 1: return [byte(v), byte(v / 8), byte(v < 192 ? v : 256 + 128 - v)];
        case 2: return [byte(v), byte(v * 2.0 / 3.0), byte(q)];
        case 3: return [byte(v), byte(v), byte(q)];
        case 4: return [byte(q), byte(v), byte(v)];
        default: return [byte(q), byte(63 + ov * 192.0 / 255.0), byte(q)];
      }
    };
  }
  /* DIBM50 / DIBSJB: circular-profile ramps */
  function colmapM50(sjb) {
    return function (P, s) {
      const SREG = 36, region = idiv(s, SREG);
      let ov = 255 - ramp(s, SREG);
      const v = trunc(sqrt(255. * 255. - ov * ov));
      if (sjb) ov = 255 - ov;
      const a = idiv(v + 8, 16), b = idiv(v + 16, 32), c = idiv(v + 2, 4);
      switch (region) {
        case 0: return [v, a, a]; case 1: return [b, v, v]; case 2: return [a, v, a];
        case 3: return [v, v, b];
        case 4: {
          if (!sjb) return [c, c, v];
          const m = (255. - 48.) / (255. - 192.), bb = 48. - m * 192.;
          const rg = ov > 192 ? byte(m * ov + bb) : c;
          return [rg, rg, v];
        }
        default: return [v, a, v];
      }
    };
  }
  /* the 24 extra "system" colours appended by the ANI (palette-animation) builds */
  function aniExtra(s) {
    if (s < 216 + 8) return [s & 255, s & 255, s & 255];
    const t = [[0, 0, 0], [0, 0, 0x80], [0, 0x80, 0], [0, 0x80, 0x80], [0x80, 0, 0], [0x80, 0, 0x80], [0x80, 0x80, 0], [0x80, 0x80, 0x80],
      [0xC0, 0xC0, 0xC0], [0, 0, 0xFF], [0, 0xFF, 0], [0, 0xFF, 0xFF], [0xFF, 0, 0], [0xFF, 0, 0xFF], [0xFF, 0xFF, 0], [0xFF, 0xFF, 0xFF]];
    // table rows are r,g,b in the order the C switch lists them
    const e = t[s - 224];
    return [e[0], e[1], e[2]];
  }

  // Random balls as several prepic()s laid them out --------------------------
  function randBallsPerspective(rng, n, anum, mnum, ymax) {
    const balls = [];
    for (let i = 0; i < n; i++) {
      const x = rng.rand() % 1280, y = rng.rand() % 1024;
      const m = trunc((ymax - y + anum) * mnum / ymax);
      balls.push({ x, y, d: m > 0 ? rng.rand() % m : (rng.rand(), 0) });
    }
    return balls;
  }

  const programs = [];
  const add = (p) => { programs.push(p); return p; };

  // ======================================================================
  //  CARPETS: interference of sin(r)/r ripples, palette folded back on itself
  // ======================================================================

  /* ---------------------------------------------------------------- DIBH */
  add({
    id: 'DIBH', title: 'Ripples & Pools', date: 'Oct 1993', group: 'Carpets', example: 'DIBH.BMP',
    blurb: 'The earliest surviving piece: ten ripple sources, each hiding a glossy sphere at its centre.',
    note: 'The original used raw pixel coordinates; here they are scaled so other sizes show the same composition (identical at 1280x1024).',
    kind: 'indexed', loop: 'corner', fine: true,
    params: [
      pts('lines', 'Ripple sources', P2([184, 496, 254, 215, 1222, 767, 302, 800, 550, 112, 1380, 970, 1080, 900, 800, 500, 900, 1100, 950, 100])),
      { key: 'sqrti', label: 'Pool sizes', def: [1, 1.414, 1.7, 2, 2.25, 2.5, 1, 1.4, 2, 1.7], type: 'list', group: 'Points', min: 0.2, max: 4, step: 0.01, help: 'Radius of each pool (x100 pixels).' },
      num('dssDiv', 'Ripple frequency', 80, 10, 300, 1, 'Shape', 'Image width / ripple wavelength.'),
      num('mdistDiv', 'Swirl rings', 0.3, 0.05, 3, 0.01, 'Shape', 'How many colour rings radiate from the centre.'),
      num('range', 'Contrast', 430, 50, 1500, 1, 'Shape', 'How many palette steps the ripple heights span.'),
    ],
    setup(P, c) {
      const SREG = 72, NREG = 3, pc = c.picsc, L = P.lines, sq = P.sqrti, n = min(L.length, sq.length);
      const dss = c.nwide * pc / P.dssDiv, sc = 1;
      const psn = c.sn > 4 ? c.sn : 4;
      const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0;
      const mdist = sqrt(xoff * xoff + yoff * yoff) / 216 / P.mdistDiv;
      const funval = (x, y) => {
        let sum = 0;
        for (let i = 0; i < n; i++) {
          const dx = x - L[i].x * sc, dy = y - L[i].y * sc;
          let ds = sqrt(dx * dx + dy * dy);
          if (ds < sq[i] * 100) return 0;
          ds = ds / dss;
          sum = sum + (ds === 0 ? 1 : sin(ds) / ds);
        }
        return sum;
      };
      let maxval = -32000, minval = 32000;
      for (let x = 0; x < c.nwide; x += psn) for (let y = 0; y < c.nhigh; y += psn) {
        const val = funval(x * pc, y * pc);
        if (val > maxval) maxval = val; else if (val < minval) minval = val;
      }
      const scaler = P.range / (maxval - minval), R = trunc(P.range) + 1, half = trunc(P.range / 2), fine = !!c.fine;
      return { pixel(x, y) {
        const val = funval(x, y);
        if (val === 0) {
          for (let i = 0; i < n; i++) {
            let dx = x - L[i].x * sc, dy = y - L[i].y * sc;
            let ds = sqrt(dx * dx + dy * dy);
            if (ds < sq[i] * 100) {
              dx = x - (L[i].x - sq[i] * 33) * sc; dy = y - (L[i].y - sq[i] * 33) * sc;
              ds = sqrt(dx * dx + dy * dy) / (sq[i] * 150 * sc);
              return trunc(SREG * ((i + 1) % NREG + ds));
            }
          }
        }
        const dx = x - xoff, dy = y - yoff;
        const ds = sqrt(dx * dx + dy * dy) / mdist;
        // Tim truncated the ripple height to a whole number before adding the
        // smooth ring term; that makes saw-toothed contours. 'fine' keeps the fraction.
        let cidx = fine ? abs((val - minval) * scaler) % R : trunc(abs((val - minval) * scaler)) % R;
        cidx = trunc(abs(cidx - half) + ds) % 216;
        return cidx;
      } };
    },
    pixel(S, x, y) { return S.pixel(x, y); },
    colmap(P, s) {
      const SREG = 72, region = idiv(s, SREG), v = ramp(s, SREG) + 3;
      switch (region) {
        case 0: return [0, 0, v]; case 1: return [0, v, v];
        case 2: return [idiv(v, 2), v, 0]; default: return [255, idiv(v, 2), 127 + idiv(v, 2)];
      }
    },
  });

  /* ------------------------------------------------- DIBC / DIBCP (swirls) */
  function makeC(id, opts) {
    return add({
      id, title: opts.title, date: opts.date, group: 'Carpets', example: id + '.BMP', blurb: opts.blurb,
      kind: 'indexed', loop: 'corner', intCoords: !!opts.intCoords, fine: true,
      params: [
        pts('lines', 'Ripple sources', P2([192, 96, 96, 152, 888, 24, 304, 112, 72, 488, 280, 296, 480, 360, 584, 168, 24, 952, 720, 584])),
        num('sc', 'Source spread', 10, 0.5, 20, 0.1, 'Shape', 'Distance multiplier for the ripple sources (sc).'),
        num('dssDiv', 'Ripple frequency', 100, 10, 400, 1),
        num('mdistDiv', 'Swirl rings', 1.5, 0.1, 6, 0.01),
        num('range', 'Contrast', 430, 50, 1500, 1),
        num('xoffAdj', 'Centre nudge X', opts.xoffAdj || 0, -50, 50, 0.01, 'Shape', 'Tiny shift of the centre (Tim used +0.07 in DIBCP).'),
      ],
      setup(P, c) {
        const pc = c.picsc;
        const dss = c.nwide * pc / P.dssDiv, sc = P.sc;
        const xoff = c.nwide * pc / 2.0 + P.xoffAdj, yoff = c.nhigh * pc / 2.0;
        const mdist = sqrt(xoff * xoff + yoff * yoff) / 216 / P.mdistDiv;
        const f = sincField(P.lines, P.lines.length, xoff, yoff, sc, dss);
        // note: these two scan with step sn (not max(sn,4))
        const m = scan(f, 0, c.nwide, 0, c.nhigh, c.sn, pc);
        const scaler = P.range / (m.maxval - m.minval), R = trunc(P.range) + 1, half = trunc(P.range / 2);
        return { f, m, scaler, xoff, yoff, mdist, R, half, ic: !!opts.intCoords && !c.fine, fine: !!c.fine };
      },
      pixel(S, x, y) {
        if (S.ic) { x = trunc(x); y = trunc(y); }   // DIBCP's pic(int x,int y)
        const dx = x - S.xoff, dy = y - S.yoff;
        const ds = sqrt(dx * dx + dy * dy) / S.mdist;
        const h = abs((S.f(x, y) - S.m.minval) * S.scaler);
        let cidx = S.fine ? h % S.R : trunc(h) % S.R;      // see DIBH: 'fine' avoids saw-teeth
        cidx = trunc(abs(cidx - S.half) + ds) % 216;
        return cidx;
      },
      colmap: opts.colmap,
    });
  }
  makeC('DIBC', {
    title: 'Whirlpool', date: 'Nov 1993',
    blurb: 'Ripples from ten sources, wrapped in rings that spiral out from the centre.',
    colmap(P, s) {
      const SREG = 72, region = idiv(s, SREG);
      let v = ramp(s, SREG) + 3; v = isinv(v);
      return region === 0 ? [0, 0, v] : region === 1 ? [0, v, v] : region === 2 ? [0, v, 0] : [254, idiv(v, 2), 0];
    },
  });
  makeC('DIBCP', {
    title: 'Whirlpool (pastel)', date: 'Dec 1993', intCoords: true, xoffAdj: 0.07,
    blurb: 'The Whirlpool re-coloured with softer, lighter ramps.',
    colmap(P, s) {
      const SREG = 72, region = idiv(s, SREG), v = ramp(s, SREG) + 4;
      const sv = trunc(sin(v / 255.0 * PI / 2.0) * 255);
      const q = (v < 128 ? 0 : trunc(sin((v - 128) / 128.0 * PI / 2.0) * 150.0));
      switch (region) {
        case 0: return [idiv(sv, 2), idiv(sv, 2), 128 + idiv(sv, 2)];
        case 1: return [0, v, v];
        case 2: return [q, byte(63 + v * 192.0 / 255.0), q];
        default: return [254, idiv(v, 2), 0];
      }
    },
  });

  /* -------------------------------------------------- DIBB / DIBBANI */
  function makeB(id, opts) {
    return add({
      id, title: opts.title, date: opts.date, group: 'Carpets', example: opts.example, blurb: opts.blurb,
      kind: 'indexed', loop: 'corner', ncolors: opts.ncolors || 216, animate: !!opts.animate,
      params: [
        pts('lines', 'Ripple sources', P2([184, 704, 824, 888, 72, 488, 640, 64, 1008, 152, 1080, 808, 336, 968, 96, 152, 1104, 416, 304, 112])),
        num('sc', 'Source spread', 10, 0.5, 20, 0.1),
        num('dssDiv', 'Ripple frequency', 20, 2, 200, 0.5),
        num('mdistDiv', 'Swirl rings', 2, 0.1, 8, 0.01),
        num('range', 'Contrast', 430, 50, 1500, 1),
      ],
      setup(P, c) {
        const pc = c.picsc;
        const dss = c.nwide * pc / P.dssDiv, sc = P.sc;
        const psn = c.sn > 4 ? c.sn : 4;
        const xoff = c.nwide * pc / 2.0 - 1, yoff = c.nhigh * pc / 2.0 + 1.4;
        const mdist = sqrt(xoff * xoff + yoff * yoff) / 216 / P.mdistDiv;
        const f = sincField(P.lines, P.lines.length, xoff, yoff, sc, dss);
        const m = scan(f, 0, c.nwide, 0, c.nhigh, psn, pc);
        return { f, m, scaler: P.range / (m.maxval - m.minval), xoff, yoff, mdist, half: P.range / 2 };
      },
      pixel(S, x, y) {
        const dx = x - S.xoff, dy = y - S.yoff;
        const ds = sqrt(dx * dx + dy * dy) / S.mdist;
        const val = abs((S.f(x, y) - S.m.minval) * S.scaler);
        return trunc(abs(val - S.half + 0) + ds) % 216;
      },
      colmap: opts.colmap,
    });
  }
  makeB('DIBB', {
    title: 'Firestorm Carpet', date: 'Dec 1993', example: 'DIBB.bmp',
    blurb: 'Bold interference "carpet" in fire colours, from ten widely spread ripple sources.',
    colmap(P, s) {
      const SREG = 54, region = idiv(s, SREG), v = ramp(s, SREG) + 3;
      const sv = trunc(sin(v / 255.0 * PI / 2.0) * 255);
      const q = (v < 255 ? 0 : trunc(sin(v / 255.0 * PI / 2.0) * 127.0));
      switch (region) {
        case 0: return [q, q, 128 + idiv(sv, 2)];
        case 1: return [v, idiv(q, 3), v];
        case 2: return [sv, idiv(q, 4), idiv(q, 4)];
        default: return [255, byte(v * 2.0 / 3.0), 0];
      }
    },
  });
  makeB('DIBBANI', {
    title: 'Firestorm (animated palette)', date: 'Dec 1994', example: 'DIBBANI.bmp', ncolors: 240, animate: true,
    blurb: 'Tim\'s "animatable flavour" of the Firestorm Carpet: the palette was meant to be cycled on screen. Press Animate!',
    colmap(P, s) {
      if (s >= 216) return aniExtra(s);
      const SREG = 54, region = idiv(s, SREG), v = ramp(s, SREG) + 3;
      switch (region) {
        case 0: return [14, 14, v]; case 1: return [v, 14, v]; case 2: return [v, 14, 14];
        default: return [255, byte(v * 2.0 / 3.0), 14];
      }
    },
  });

  /* ------------------------------------------------ DIBN (beams / lattice) */
  add({
    id: 'DIBN', title: 'Lattice over Embers', date: 'Dec 1993', group: 'Carpets', example: 'DIBN.BMP',
    blurb: 'A diagonal steel lattice laid over glowing cosine ripples.',
    kind: 'indexed', loop: 'corner',
    params: [
      pts('lines', 'Ripple sources', P2([-184, 396, -254, -215, 240, -330, 302, 230, 165, 550, -270, -380, 240, -180, 340, 220, -180, 310, -190, -175])),
      pts('beams', 'Lattice origins', [{ x: 0, y: 0 }, { x: 1280, y: 0 }]),
      int('pitch', 'Lattice pitch', 100, 20, 400),
      num('bar', 'Bar thickness', 0.175, 0.0, 0.24, 0.005, 'Shape', 'Smaller = thicker bars.'),
      num('dssDiv', 'Ripple frequency', 100, 10, 400, 1),
    ],
    setup(P, c) {
      const pc = c.picsc, RSTART = 4, RANGE = 215 - RSTART;
      const dss = c.nwide * pc / P.dssDiv, psn = c.sn > 4 ? c.sn : 4;
      const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0, L = P.lines;
      const f = (x, y) => {
        let sum = 0;
        for (let i = 0; i < L.length; i++) {
          const dx = x - L[i].x - xoff, dy = y - L[i].y - yoff;
          const ds = sqrt(dx * dx + dy * dy) / dss / (i + 1);
          sum = sum + cos(ds) * (i + 1);
        }
        return sum;
      };
      const m = scan(f, 0, c.nwide, 0, c.nhigh, psn, pc);
      const cols = [[1, 0], [3, 2]];
      return { f, m, scaler: (RANGE * 2 - 1) / (m.maxval - m.minval), RSTART, RANGE, B: P.beams, cols, pitch: P.pitch, bar: P.bar };
    },
    pixel(S, x, y) {
      let val = S.f(x, y), maxads = -10000, maxds = 0, who = 0;
      const half = trunc(S.pitch / 2);
      for (let i = 0; i < S.B.length; i++) {
        const dx = abs(x - S.B[i].x), dy = abs(y - S.B[i].y);
        const ds = (trunc(dx + dy) % S.pitch) - half, ads = abs(ds);
        if (ads > maxads) { maxads = ads; maxds = ds; who = i; }
      }
      // (the x87 kept ads > 0 when maxads/200 == .175 exactly; doubles do not)
      const ads = D.divSubX87(maxads, S.pitch * 2, S.bar);
      const frac = (val - S.m.minval) / (S.m.maxval - S.m.minval);
      if (ads > 0 && (ads + .4 > frac || (ads < 1e-12 && ads + .4 >= frac))) {
        const cc = S.cols[who % 2];
        return maxds < 0 ? cc[0] : cc[1];
      }
      val = abs(val - S.m.minval) * S.scaler + .5;
      let cidx = trunc(abs(val - S.RANGE) + 0);
      if (cidx > S.RANGE) cidx = S.RANGE;
      return (cidx & 255) + S.RSTART;
    },
    colmap(P, s) {
      switch (s) {
        case 0: return [192, 192, 192]; case 1: return [155, 155, 155];
        case 2: return [175, 175, 175]; case 3: return [128, 128, 128];
        default: return [255, byte((s - 4) * 255.0 / 211), 64];
      }
    },
  });

  // ======================================================================
  //  PLANETS & SPHERES
  // ======================================================================

  /* ------------------------------------------- DIBI / DIBIP / DIBIANI */
  function makeI(id, o) {
    return add({
      id, title: o.title, date: o.date, group: 'Planets & spheres', example: o.example || id + '.BMP', blurb: o.blurb,
      kind: 'indexed', loop: 'corner', ncolors: o.ncolors || 216, animate: !!o.animate,
      params: [
        pts('balls', 'Spheres', P2([400, 400, 1080, 900, 800, 500, 900, 1100, 950, 100, -100, -150])),
        { key: 'sqrti', label: 'Sphere sizes', def: [2, 1.414, 1.7, 2, 2.25, 1], type: 'list', group: 'Points', min: 0.2, max: 4, step: 0.01, help: 'Radius of each sphere (x100 pixels).' },
        num('dssDiv', 'Ripple frequency', 100, 10, 400, 1),
        num('mdistDiv', 'Swirl rings', 1.5, 0.1, 6, 0.01),
        num('range', 'Contrast', 326, 50, 1200, 1),
      ],
      setup(P, c) {
        const pc = c.picsc, B = P.balls, sq = P.sqrti, n = min(B.length, sq.length);
        const dss = c.nwide * pc / P.dssDiv, psn = c.sn > 4 ? c.sn : 4;
        const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0;
        const mdist = sqrt(xoff * xoff + yoff * yoff) / 162 / P.mdistDiv;
        const f = (x, y) => {
          let sum = 0;
          for (let i = 0; i < n; i++) {
            const dx = x - B[i].x, dy = y - B[i].y;
            let ds = sqrt(dx * dx + dy * dy);
            if (ds < sq[i] * 100) return 0;
            ds = ds / dss;
            sum = sum + (ds === 0 ? 1 : sin(ds) / ds);
          }
          return sum;
        };
        const m = scan(f, 0, c.nwide, 0, c.nhigh, psn, pc);
        return { f, m, scaler: P.range / (m.maxval - m.minval), xoff, yoff, mdist, B, sq, n };
      },
      pixel(S, x, y) {
        let val = S.f(x, y);
        if (val === 0) {
          for (let i = 0; i < S.n; i++) {
            let dx = x - S.B[i].x, dy = y - S.B[i].y;
            let ds = sqrt(dx * dx + dy * dy);
            if (ds < S.sq[i] * 100) {
              dx = x - (S.B[i].x - S.sq[i] * 20); dy = y - (S.B[i].y - S.sq[i] * 20);
              ds = sqrt(dx * dx + dy * dy) / (S.sq[i] * 130);
              return trunc(54 * (3 + ds));
            }
          }
        }
        const dx = x - S.xoff, dy = y - S.yoff;
        const ds = sqrt(dx * dx + dy * dy) / S.mdist;
        val = abs((val - S.m.minval) * S.scaler);
        return trunc(abs(val - 161.0) + ds) % 162;
      },
      colmap: o.colmap,
    });
  }
  makeI('DIBI', {
    title: 'Golden Planets', date: 'Nov 1993',
    blurb: 'Glowing golden spheres resting on a woven field of blue, cyan and violet.',
    colmap(P, s) {
      const SREG = 54, region = idiv(s, SREG), ov = ramp(s, SREG), v = isinv(ov);
      switch (region) {
        case 0: return [0, 0, ov]; case 1: return [0, ov, ov]; case 2: return [ov, 0, ov];
        default: return [v, ov < 64 ? 0 : trunc(sin((ov - 64) / 192.0 * PI / 2.0) * 192), 0];
      }
    },
  });
  makeI('DIBIP', {
    title: 'Golden Planets (pastel)', date: 'Dec 1993',
    blurb: 'The Golden Planets with a softer, lavender-tinted palette.',
    colmap(P, s) {
      const SREG = 54, region = idiv(s, SREG), ov = ramp(s, SREG);
      const v = sin(ov / 255.0 * PI / 2.0) * 255;
      switch (region) {
        case 0: return [byte(v / 2), byte((v + 2) / 4), byte(128 + v / 2)];
        case 1: return [byte((ov + 2) / 4), ov, ov];
        case 2: return [ov, byte((ov + 2) / 4), ov];
        default: return [byte(128 + v / 2), ov < 64 ? 0 : byte(sin((ov - 64) / 192.0 * PI / 2.0) * 192), byte((v + 2) / 4)];
      }
    },
  });
  makeI('DIBIANI', {
    title: 'Golden Planets (animated palette)', date: 'Jan 1995', ncolors: 240, animate: true,
    blurb: 'The "animatable" version of Golden Planets, built for palette cycling. Press Animate!',
    colmap(P, s) {
      if (s >= 216) return aniExtra(s);
      const SREG = 54, region = idiv(s, SREG), ov = ramp(s, SREG), v = isinv(ov);
      switch (region) {
        case 0: return [5, 5, ov]; case 1: return [5, ov, ov]; case 2: return [ov, 5, ov];
        default: return [v, ov < 64 ? 0 : trunc(sin((ov - 64) / 192.0 * PI / 2.0) * 192), 5];
      }
    },
  });

  /* ---------------------------------------------------------------- DIBJ */
  add({
    id: 'DIBJ', title: 'Bubble Reef', date: 'Dec 1993', group: 'Planets & spheres', example: 'DIBJ.BMP',
    blurb: 'Three hundred random bubbles, crowded at the top and thinning out below, over a red-and-gold reef.',
    kind: 'indexed', loop: 'corner',
    params: [
      seed('seed', 'Random seed', 3),
      int('nballs', 'Number of bubbles', 300, 0, 1000),
      num('anum', 'Bubble size floor', 10, 0, 400, 1),
      num('mnum', 'Bubble size', 140, 5, 600, 1),
      pts('lines', 'Ripple sources', P2([4830, -2760, 11800, 5330, -9000, -11000, -4200, 8070, 500, -9110])),
      num('dssDiv', 'Ripple frequency', 150, 10, 600, 1),
    ],
    setup(P, c) {
      const pc = c.picsc, rng = c.rng; rng.srand(P.seed);
      const B = [];
      for (let i = 0; i < P.nballs; i++) {
        const x = rng.rand() % 1280, y = rng.rand() % 1024;
        const m = trunc((1280 - y + P.anum) * P.mnum / 1280);
        B.push({ x, y, d: m > 0 ? rng.rand() % m : (rng.rand(), 0) });
      }
      const dss = c.nwide * pc / P.dssDiv, psn = c.sn > 4 ? c.sn : 4, L = P.lines;
      const S = { B, balln: 0 };
      S.f = (x, y) => {
        for (let i = 0; i < B.length; i++) {
          const dx = x - B[i].x, dy = y - B[i].y;
          if (sqrt(dx * dx + dy * dy) < B[i].d) { S.balln = i; return 0; }
        }
        let sum = 0;
        for (let i = 0; i < L.length; i++) {
          const dx = x - L[i].x, dy = y - L[i].y;
          const ds = sqrt(dx * dx + dy * dy) / dss;
          sum += (ds === 0 ? 1 : sin(ds) / ds);
        }
        return sum < 0 ? -sqrt(-sum) : sqrt(sum);
      };
      S.m = scan(S.f, 0, c.nwide, 0, c.nhigh, psn, pc);
      S.scaler = 326 / (S.m.maxval - S.m.minval);
      return S;
    },
    pixel(S, x, y) {
      const val = S.f(x, y);
      if (val === 0) {
        const b = S.B[S.balln];
        const dx = x - (b.x - b.d * 0.2), dy = y - (b.y - b.d * 0.2);
        return trunc(54 * (3 + sqrt(dx * dx + dy * dy) / (b.d * 1.3)));
      }
      const ds = 300.0 * (1280.0 - y) / 1280.0;
      return trunc(abs((val - S.m.minval) * S.scaler * .2 - 161.0) + ds) % 162;
    },
    colmap(P, s) {
      const SREG = 54, region = idiv(s, SREG), v = ramp(s, SREG) + 1, nv = 255 - v;
      const sv = sin(v / 255.0 * PI / 2.0) * 255, snv = sin(nv / 255.0 * PI / 2.0) * 255;
      switch (region) {
        case 0: return [byte(snv), byte((snv + 8) / 16), byte((snv + 8) / 16)];
        case 1: return [nv, nv, 0]; case 2: return [nv, 0, nv];
        default: return [byte(sv / 4), byte(sv / 2), byte(128 + sv / 2)];
      }
    },
  });

  /* ---------------------------------------------------------------- DIBK */
  add({
    id: 'DIBK', title: 'Cocoons in the Net', date: 'Nov 1993', group: 'Planets & spheres', example: 'DIBK.BMP',
    blurb: 'Speckled cocoons caught in a red net, over a rotated golden weave.',
    kind: 'indexed', loop: 'corner', sequential: true,
    params: [
      seed('seed', 'Random seed', 3),
      int('nballs', 'Number of cocoons', 20, 0, 200),
      num('anum', 'Cocoon size floor', 50, 0, 600, 1),
      num('mnum', 'Cocoon size', 400, 10, 1200, 1),
      pts('lines', 'Ripple sources', P2([-483, 276, -900, 1100, -900, 1100, 120, -807, -500, 911, 220, -450, -50, 337, 758, -25])),
      num('dssDiv', 'Ripple frequency', 75, 10, 300, 1),
      num('threshDiv', 'Net thinness', 6, 1.5, 30, 0.1, 'Shape', 'Higher = thinner strands.'),
      num('rot', 'Weave stretch', 2.2, 0.2, 6, 0.01, 'Shape', 'Scale of the rotated background weave.'),
    ],
    setup(P, c) {
      const pc = c.picsc, rng = c.rng; rng.srand(P.seed);
      const B = randBallsPerspective(rng, P.nballs, P.anum, P.mnum, 1024);
      const dss = c.nwide * pc / P.dssDiv, psn = c.sn > 4 ? c.sn : 4;
      const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0;
      const f = cosField(P.lines, dss);
      const m = scan(f, 0, c.nwide, 0, c.nhigh, psn, pc);
      return { f, B, rng, thresh: m.maxval / P.threshDiv, mdist: sqrt(xoff * xoff + yoff * yoff), rot: P.rot };
    },
    pixel(S, x, y) {
      const SREG = 54; let val, cidx;
      if ((val = abs(S.f(x, y))) < S.thresh) return trunc(val / S.thresh * (SREG - 1));
      let i;
      for (i = 0; i < S.B.length; i++) {
        const b = S.B[i]; let dx = x - b.x, dy = y - b.y;
        if (sqrt(dx * dx + dy * dy) < b.d) {
          dx = x - (b.x - b.d * 0.2); dy = y - (b.y - b.d * 0.2);
          const ds = sqrt(dx * dx + dy * dy) / (b.d * 1.3);
          cidx = trunc(SREG * ((i % 3) + (S.rng.rand() & 1) + ds));
          break;
        }
      }
      if (i === S.B.length) {
        if ((val = abs(S.f(y * S.rot, -x * S.rot))) < S.thresh) cidx = trunc(val / S.thresh * (SREG - 1) + SREG);
        else {
          const dx = x - 640, dy = y - 512;
          cidx = trunc((2 + sqrt(dx * dx + dy * dy) / S.mdist) * (SREG - 1));
        }
      }
      return cidx;
    },
    colmap(P, s) {
      const SREG = 54, region = idiv(s, SREG), ov = ramp(s, SREG), v = isinv(ov);
      switch (region) {
        case 0: return [ov, 0, 0]; case 1: return [ov, ov, 0];
        case 2: return [0, 0, v]; default: return [v, 0, v];
      }
    },
  });

  /* ------------------------------------------- DIBO / DIBP / DIBQ / DIB4AD */
  function makeO(id, o) {
    return add({
      id, title: o.title, date: o.date, group: 'Planets & spheres', example: id + '.BMP', blurb: o.blurb,
      kind: 'indexed', loop: 'centered', sequential: true,
      params: [
        pts('balls', 'Spheres (x, y, radius)', P3(o.balls), ['x', 'y', 'd']),
        pts('lines', 'Ripple sources', P2(o.lines || [-4830, -2760, 9000, -11000, -7500, -6500, 1200, -8070, -5000, 9110, 2200, 4500, -500, 3370, 7580, 250])),
        num('dssDiv', 'Ripple frequency', 75, 10, 300, 1),
        num('threshDiv', 'Strand thinness', 6, 1.5, 30, 0.1),
        num('bulge', 'Lens strength', o.bulge, 1, 60, 0.5, 'Shape', 'How strongly each sphere magnifies the pattern.'),
        seed('seed', 'Speckle seed', 1, 'Seed for the random speckles on the solid spheres (the original never seeded rand(), so it is 1).'),
      ],
      setup(P, c) {
        const pc = c.picsc, rng = c.rng; rng.srand(P.seed);
        const dss = c.nwide * pc / P.dssDiv, psn = c.sn > 4 ? c.sn : 4;
        const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0;
        const f = cosField(P.lines, dss);
        const m = scan(f, -idiv(c.nwide, 2), idiv(c.nwide, 2), -idiv(c.nhigh, 2), idiv(c.nhigh, 2), psn, pc);
        return { f, rng, B: P.balls, thresh: m.maxval / P.threshDiv, mdist: sqrt(xoff * xoff + yoff * yoff), bulge: P.bulge };
      },
      pixel: o.pixel,
      colmap: o.colmap,
    });
  }
  const SR6 = 36, NREG6 = 6;
  makeO('DIBO', {
    title: 'Planet of Webs', date: 'Dec 1993', bulge: 20,
    blurb: 'A great planet wrapped in a magnified web, with smaller worlds floating in front.',
    balls: [0, 0, 630, -200, 200, 60, -50, 350, 200, 160, 160, 190, 370, 340, 110, 220, 420, 70, -390, 370, 100, -330, 200, 80, 100, -270, 60, -320, -400, 70, 30, -50, 90, 300, -75, 150, 250, -300, 130, -420, -250, 120, -120, -230, 180, 0, 0, 630],
    pixel(S, x, y) {
      const B = S.B, N = B.length; let i, cidx;
      for (i = 0; i < N; i++) {
        const b = B[i], dx = x - b.x, dy = y - b.y;
        let ds = sqrt(dx * dx + dy * dy);
        if (ds < b.d) {
          ds = ds / b.d;
          let mul = (ds === 0 ? 1 : (PI2 - atan2(sqrt(1.0 - ds * ds), ds)) / ds);
          mul *= S.bulge / sqrt(b.d);
          let dx2, dy2;
          if (i === N - 1) { mul *= 2; dx2 = x - (b.x + b.d * 0.2); dy2 = y - (b.y + b.d * 0.2); }
          else { dx2 = x - (b.x - b.d * 0.2); dy2 = y - (b.y - b.d * 0.2); }
          let ds2 = sqrt(dx2 * dx2 + dy2 * dy2) / (b.d * 1.3);
          ds2 = cos(ds2 * PI2);
          const val = abs(S.f(b.x + dx * mul, b.y + dy * mul));
          if (val < S.thresh) { cidx = trunc((val / S.thresh * ds2 + (1 - ds2)) * (SR6 - 1) + (i % (NREG6 - 1) + 1) * SR6); break; }
          if (i > 0 && i < N - 1) {
            if (i % (NREG6 - 1) + 1 === 5) i++;
            if (ds2 >= .9999) ds2 = .9999;
            cidx = trunc(SR6 * (((i + 2) % 5) + (S.rng.rand() & 1) + ds2));
            break;
          }
        }
      }
      if (i === N) cidx = trunc(sqrt(x * x + y * y) / S.mdist * (SR6 - 1));
      return cidx;
    },
    colmap(P, s) {
      const region = idiv(s, SR6), ov = ramp(s, SR6), v = isinv(ov);
      switch (region) {
        case 0: return [0, 0, ov]; case 1: return [ov, 0, ov < 192 ? ov : 256 + 128 - ov];
        case 2: return [v, byte(v * 2.0 / 3.0), 0]; case 3: return [v, v, 0];
        case 4: return [0, v, v]; default: return [0, v, 0];
      }
    },
  });
  function pixelP(start, rad, cmpGE, skipThresh, flip) {
    return function (S, x, y) {
      const B = S.B, N = B.length; let i, cidx;
      for (i = start; i < N; i++) {
        const b = B[i], dx = x - b.x, dy = y - b.y;
        let ds = sqrt(dx * dx + dy * dy);
        if (ds < b.d) {
          ds = ds / b.d;
          let mul = (ds === 0 ? 1 : (PI2 - atan2(sqrt(1.0 - ds * ds), ds)) / ds);
          mul *= S.bulge / sqrt(b.d);
          let dx2, dy2;
          if (i === N - 1) { mul *= 2; dx2 = x - (b.x + b.d * 0.2); dy2 = y - (b.y + b.d * 0.2); }
          else { dx2 = x - (b.x - b.d * 0.2); dy2 = y - (b.y - b.d * 0.2); }
          let ds2 = sqrt(dx2 * dx2 + dy2 * dy2) / (b.d * 1.3);
          ds2 = cos(ds2 * PI2);
          if (!skipThresh) {
            const val = abs(S.f(b.x + dx * mul, b.y + dy * mul));
            if (val < S.thresh) { cidx = trunc((val / S.thresh * ds2 + (1 - ds2)) * (SR6 - 1) + (i % (NREG6 - 1) + 1) * SR6); break; }
          }
          if (i > 0 && i < N - 1) {
            if (i % (NREG6 - 1) + 1 === 5) i++;
            if (flip) ds2 = 1 - ds2;
            if (ds2 > .9999) ds2 = .9999;
            cidx = trunc(SR6 * (((i + 2) % 5) + (S.rng.rand() & 1) + ds2));
            break;
          }
        }
      }
      if (i === N) cidx = trunc(sqrt(x * x + y * y) / S.mdist * (SR6 - 1));
      return cidx;
    };
  }
  makeO('DIBP', {
    title: 'Planet of Webs II', date: 'Dec 1993', bulge: 10,
    blurb: 'A second take on the web planet, with jewel-toned worlds in front.',
    balls: [0, 0, 650, -200, 200, 60, -50, 350, 200, 160, 160, 190, 370, 350, 110, 220, 420, 70, -400, 380, 100, -330, 200, 80, 100, -270, 60, -320, -400, 70, 30, -50, 90, 300, -75, 150, 250, -300, 130, -420, -250, 120, -120, -230, 180, 0, 0, 650],
    pixel: pixelP(1, 10, false, false, false),
    colmap: colmapP(false),
  });
  makeO('DIB4AD', {
    title: 'Four Moons', date: 'Jan 1994', bulge: 10,
    blurb: 'Four speckled moons in a deep blue night (made for an advertisement, it seems).',
    balls: [0, 0, 0, -200, 200, 0, 50, 350, 200, 260, 160, 190, 370, 350, 0, 220, 420, 0, -400, 380, 0, -330, 200, 0, 100, -270, 0, -320, -400, 0, 30, -50, 0, 400, -75, 150, 350, -300, 130, -420, -250, 0, -20, -230, 180, 0, 0, 0],
    pixel: pixelP(1, 10, false, true, true),
    colmap: colmapP(false),
  });
  makeO('DIBQ', {
    title: 'Planet of Webs III', date: 'Dec 1993', bulge: 23,
    blurb: 'The busiest web planet: nineteen worlds, a trail of moons drifting off to the right.',
    balls: [160, 160, 190, 370, 320, 110, 0, 0, 600, -200, 200, 60, -50, 350, 200, 30, -50, 90, -330, 200, 80, 100, -270, 60, -435, 380, 100, 250, -300, 130, -320, -400, 70, 300, -75, 150, -430, -280, 120, -120, -230, 180, 220, 420, 70, 400, 100, 65, 500, 50, 55, 535, 0, 50, 0, 0, 600],
    lines: [-3830, -1760, 8100, -10000, -7600, -7200, 2300, -7090, -5100, 9120, 3300, 4510, -500, 3360, 7580, 240],
    pixel(S, x, y) {
      const B = S.B, N = B.length; let i, cidx;
      for (i = 0; i < N; i++) {
        const b = B[i], dx = x - b.x, dy = y - b.y;
        let ds = sqrt(dx * dx + dy * dy);
        if (ds < b.d) {
          ds = ds / b.d;
          let mul = (ds === 0 ? 1 : (PI2 - atan2(sqrt(1.0 - ds * ds), ds)) / ds);
          mul *= S.bulge / sqrt(b.d);
          let dx2, dy2;
          if (i === N - 1) { mul *= 2; dx2 = x - (b.x + b.d * 0.2); dy2 = y - (b.y + b.d * 0.2); }
          else { dx2 = x - (b.x - b.d * 0.2); dy2 = y - (b.y - b.d * 0.2); }
          let ds2 = sqrt(dx2 * dx2 + dy2 * dy2) / (b.d * 1.3);
          ds2 = cos(ds2 * PI2);
          const val = abs(S.f(b.x + dx * mul, b.y + dy * mul));
          if (val < S.thresh) { cidx = trunc((val / S.thresh * ds2 + (1 - ds2)) * (SR6 - 1) + ((i + 3) % (NREG6 - 1) + 1) * SR6); break; }
          if (!(i === 2 || i === N - 1)) {
            if (1 - ds2 > .9999) ds2 = .0001;
            if (i < 9) cidx = trunc(SR6 * (((i + 5) % 5) + (S.rng.rand() & 1) + 1 - ds2));
            else cidx = trunc(SR6 * (((i + 5) % 5) + 1 - ds2));
            break;
          }
        }
      }
      if (i === N) cidx = trunc(sqrt(x * x + y * y) / S.mdist * (SR6 - 1));
      return cidx;
    },
    colmap: colmapP(true),
  });

  // ======================================================================
  //  WEAVES: cosine-ripple contour lines, magnified through lenses
  // ======================================================================

  /* ---------------------------------------------------------------- DIBL */
  const LINES_L = P2([-483, -276, 900, -1100, -750, -650, 120, -807, -500, 911, 220, 450, -50, 337, 758, 25]);
  add({
    id: 'DIBL', title: 'Rainbow Weave', date: 'Nov 1993', group: 'Weaves & lenses', example: 'DIBL.BMP',
    blurb: 'Six nested copies of one ripple pattern, each a little larger, each in its own hue.',
    kind: 'indexed', loop: 'centered',
    params: [
      pts('lines', 'Ripple sources', LINES_L),
      num('dssDiv', 'Ripple frequency', 75, 10, 300, 1),
      num('threshDiv', 'Strand thinness', 6, 1.5, 30, 0.1),
      num('mul', 'Layer zoom', 1.07, 0.8, 1.5, 0.001, 'Shape', 'Each colour layer is this much larger than the one before.'),
    ],
    setup(P, c) {
      const pc = c.picsc, dss = c.nwide * pc / P.dssDiv, psn = c.sn > 4 ? c.sn : 4;
      const f = cosField(P.lines, dss);
      const m = scan(f, -idiv(c.nwide, 2), idiv(c.nwide, 2), -idiv(c.nhigh, 2), idiv(c.nhigh, 2), psn, pc);
      return { f, thresh: m.maxval / P.threshDiv, mul: P.mul };
    },
    pixel(S, x, y) {
      const SREG = 36;
      for (let k = 0; k < 6; k++) {
        if (k > 0) { x = x * S.mul; y = y * S.mul; }
        const val = abs(S.f(x, y));
        if (val < S.thresh) return trunc(val / S.thresh * (SREG - 1) + SREG * k);
      }
      return SREG - 1;
    },
    colmap: colmapL,
  });

  /* --------------------------------------------- DIBM / DIBM50 / DIBSJB */
  function makeM(id, o) {
    return add({
      id, title: o.title, date: o.date, group: 'Weaves & lenses', example: id + '.BMP', blurb: o.blurb,
      kind: 'indexed', loop: 'centered',
      params: [
        seed('seed', 'Random seed', o.seed),
        int('nballs', 'Number of lenses', o.nballs, 1, 200),
        int('dmin', 'Smallest lens', o.dmin, 10, 1200),
        int('drange', 'Lens size range', o.drange, 1, 1500),
        pts('lines', 'Ripple sources', LINES_L),
        num('dssDiv', 'Ripple frequency', 75, 10, 300, 1),
        num('threshDiv', 'Strand thinness', 6, 1.5, 30, 0.1),
        int('shift', 'Pattern shift per lens', o.shift, 0, 1000, 'Shape', 'Offset of the pattern inside each successive lens.'),
      ],
      setup(P, c) {
        const pc = c.picsc, rng = c.rng; rng.srand(P.seed);
        const B = [];
        for (let i = 0; i < P.nballs; i++) {
          const x = rng.rand() % o.wx - idiv(o.wx, 2), y = rng.rand() % o.wy - idiv(o.wy, 2);
          B.push({ x, y, d: rng.rand() % P.drange + P.dmin });
        }
        if (o.tweak) o.tweak(B);
        const dss = c.nwide * pc / P.dssDiv, psn = c.sn > 4 ? c.sn : 4;
        const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0;
        const f = cosField(P.lines, dss);
        const m = scan(f, -idiv(c.nwide, 2), idiv(c.nwide, 2), -idiv(c.nhigh, 2), idiv(c.nhigh, 2), psn, pc);
        return { f, B, thresh: m.maxval / P.threshDiv, mdist: sqrt(xoff * xoff + yoff * yoff), shift: P.shift, perm: o.perm, plain: o.plain };
      },
      pixel(S, x, y) {
        const SREG = 36, B = S.B, N = B.length, half = idiv(N, 2);
        let j;
        for (j = 0; j < N; j++) {
          const i = S.perm && N === S.perm.length ? S.perm[j] : j;
          const b = B[i], dx = x - b.x, dy = y - b.y;
          let ds = sqrt(dx * dx + dy * dy);
          if (ds < b.d) {
            ds = cos(ds / b.d * PI / 2);
            const mul = (ds === 0 ? 100000000.0 : 1.0 / ds);
            const val = abs(S.f(x * mul + (i - half) * S.shift, y * mul));
            if (val < S.thresh) return trunc(val / S.thresh * (SREG - 1) + (i % 6) * SREG);
          }
        }
        if (S.plain) return SREG - 1;
        return trunc(sqrt(x * x + y * y) / S.mdist * (SREG - 1));
      },
      colmap: o.colmap,
    });
  }
  makeM('DIBM', {
    title: 'Lens Garden', date: 'Nov 1993', seed: 3, nballs: 10, dmin: 200, drange: 500, shift: 0, wx: 1280, wy: 1024,
    blurb: 'Ten invisible lenses magnify one ripple pattern into overlapping rainbow swirls.',
    colmap: colmapL,
  });
  makeM('DIBM50', {
    title: 'Fifty Lenses', date: 'Mar 1994', seed: 78, nballs: 50, dmin: 200, drange: 500, shift: 100, wx: 1280, wy: 1024, plain: true,
    tweak(B) { if (B.length > 4) { B[4].x -= 350; B[4].y -= 50; } },
    blurb: 'Fifty overlapping lenses, each sliding the pattern along a little: a dense, glowing tapestry.',
    colmap: colmapM50(false),
  });
  makeM('DIBSJB', {
    title: 'Eight Lenses (for SJB)', date: 'Mar 1994', seed: 83, nballs: 8, dmin: 300, drange: 600, shift: 100, wx: 1500, wy: 1200, plain: true,
    perm: [2, 3, 0, 1, 5, 6, 7, 4],
    blurb: 'Eight large lenses stacked in a chosen order, with bright yellow highlights.',
    colmap: colmapM50(true),
  });

  /* ------------------------------------------------------------- DIBREJ2 */
  add({
    id: 'DIBREJ2', title: 'Melted Pools', date: 'Apr 1994', group: 'Weaves & lenses', example: 'DIBREJ2.BMP',
    blurb: 'Twenty discs, their shapes warped and melted by the ripple field. (Tim labelled this one a reject!)',
    kind: 'indexed', loop: 'centered',
    params: [
      seed('seed', 'Random seed', 13),
      int('nballs', 'Number of pools', 20, 1, 200),
      pts('lines', 'Ripple sources', LINES_L),
      num('dssDiv', 'Ripple frequency', 50, 5, 300, 1),
      num('warp', 'Warp strength', 50, 0, 200, 1),
    ],
    setup(P, c) {
      const pc = c.picsc, rng = c.rng; rng.srand(P.seed);
      const B = [];
      for (let i = 0; i < P.nballs; i++) B.push({ x: rng.rand() % 2000 - 1000, y: rng.rand() % 2000 - 1000, d: rng.rand() % 300 + 50 });
      const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0;
      return { f: cosField(P.lines, c.nwide * pc / P.dssDiv), B, mdist: sqrt(xoff * xoff + yoff * yoff), warp: P.warp };
    },
    pixel(S, x, y) {
      const SREG = 36;
      x += S.warp * S.f(x, y);
      y += S.warp * S.f(x, y);
      for (let i = 0; i < S.B.length; i++) {
        const b = S.B[i], dx = x - b.x, dy = y - b.y, ds = sqrt(dx * dx + dy * dy);
        if (ds < b.d) return trunc(ds / b.d * (SREG - 1) + (i % 6) * SREG);
      }
      return trunc(sqrt(x * x + y * y) / S.mdist * (SREG - 1));
    },
    colmap(P, s) {
      const SREG = 36, region = idiv(s, SREG), v = isinv(ramp(s, SREG));
      const a = idiv(v + 8, 16), b = idiv(v + 16, 32);
      switch (region) {
        case 0: return [a, a, v]; case 1: return [b, v, v]; case 2: return [v, v, b];
        case 3: return [a, v, a]; case 4: return [v, a, a]; default: return [v, a, v];
      }
    },
  });

  // ======================================================================
  //  PERSPECTIVES: the ripple plane seen in perspective, shaded by slope
  // ======================================================================

  function deriv(f, x, y) {
    const v = f(x, y);
    return [v, (v - f(x - 0.00000001, y)) / 0.00000001, (v - f(x, y - 0.00000001)) / 0.00000001];
  }

  /* ---------------------------------------------------------------- DIBR */
  add({
    id: 'DIBR', title: 'Golden Net Horizon', date: 'Mar 1994', group: 'Perspectives', example: 'DIBR.BMP',
    blurb: 'A golden net stretched over a red-and-magenta plain, rushing toward a horizon on the right.',
    kind: 'indexed', loop: 'corner',
    params: [
      pts('lines', 'Ripple sources', P2([12483, 3276, 4900, -21100, -4900, 51100, -17120, -8807, 2500, -3911, -1220, 32450, -450, -6337, 3758, 25])),
      num('dssDiv', 'Ripple frequency', 75, 10, 300, 1),
      num('horizon', 'Horizon distance', 1300, 1285, 3000, 1, 'Shape', 'Where the plane vanishes (just past the right edge).'),
      num('depth', 'Perspective depth', 250, 20, 1000, 1),
      num('slope', 'Net sensitivity', 0.3, 0.05, 1.5, 0.01, 'Shape', 'Steeper ripples than this are drawn as net.'),
    ],
    setup(P, c) {
      const pc = c.picsc, rng = c.rng; rng.srand(4);
      randBallsPerspective(rng, 20, 100, 400, 1024);         // consumed rand(), unused
      const xoff = c.nwide * pc / 2.0, yoff = c.nhigh * pc / 2.0;
      return { f: cosField(P.lines, c.nwide * pc / P.dssDiv), mdist: sqrt(xoff * xoff + yoff * yoff), P };
    },
    pixel(S, x, y) {
      const SREG = 54, NREG = 4, P = S.P, sl = P.slope;
      const orgx = x, orgy = y;
      x += 1;
      const mul = (P.depth / (P.horizon / x - 1.)) / x;
      y = (y - 512) * mul; x = x * mul;
      const [, dvdx, dvdy] = deriv(S.f, x, y);
      const absdxdy = (dvdy === 0. ? 100000. : abs(dvdx / dvdy));
      const absdydx = (dvdx === 0. ? 100000. : abs(dvdy / dvdx));
      const qty = sqrt(dvdx * dvdx + dvdy * dvdy);
      let cidx;
      if (qty < 0.05) {
        if (absdxdy < sl && 0.03 - absdxdy / 10 > 0.05 - qty) cidx = trunc(absdxdy / sl * (SREG - 1) + SREG);
        else if (absdydx < sl && 0.03 - absdydx / 10 > 0.05 - qty) cidx = trunc(absdydx / sl * (SREG - 1) + SREG);
        else cidx = trunc(qty / 0.05 * (SREG - 1));
      } else if (absdxdy < sl) cidx = trunc(absdxdy / sl * (SREG - 1) + SREG);
      else if (absdydx < sl) cidx = trunc(absdydx / sl * (SREG - 1) + SREG);
      else {
        const dx = orgx * (orgx + 500.0) / 500.0 - 640, dy = orgy * (orgx + 500.0) / 500.0 - 512;
        cidx = (trunc(sqrt(dx * dx + dy * dy) / S.mdist * (SREG - 1) + 2 * SREG) % 108) + 108;
        if (cidx >= (NREG - 1) * SREG) cidx = SREG - 1;
      }
      return cidx;
    },
    colmap(P, s) {
      const SREG = 54, region = idiv(s, SREG), ov = 255 - ramp(s, SREG);
      const v = trunc(sqrt(255. * 255. - ov * ov));
      switch (region) {
        case 0: return [v, v, 0]; case 1: return [v, 0, v]; case 2: return [v, 0, 0]; default: return [0, 0, v];
      }
    },
  });

  /* ---------------------------------------------------------------- DIBS */
  add({
    id: 'DIBS', title: 'Kaleidoscope Tunnel', date: 'Mar 1994', group: 'Perspectives', example: 'DIBS.BMP',
    blurb: 'Four ripple-covered walls recede into a vanishing point; colour follows the slope of the ripples.',
    kind: 'indexed', loop: 'corner',
    params: [
      pts('lines', 'Ripple sources', P2([2483, 3276, 14900, -21100, -4900, 41100, -17120, -8807, 21500, -3911, -1220, 22450, -450, -6337, 6758, 125])),
      num('dssDiv', 'Ripple frequency', 75, 10, 300, 1),
      num('depth', 'Tunnel depth', 150, 20, 600, 1),
      num('vy', 'Floor/ceiling vanishing', 520, 513, 900, 1),
      num('vx', 'Wall vanishing', 650, 641, 1100, 1),
    ],
    setup(P, c) {
      const pc = c.picsc, rng = c.rng; rng.srand(4);
      randBallsPerspective(rng, 20, 100, 400, 1024);
      return { f: cosField(P.lines, c.nwide * pc / P.dssDiv), P };
    },
    pixel(S, x, y) {
      const P = S.P, A = P.depth, vy = P.vy, vx = P.vx;
      const compr = y * 1280. / 1024;
      x += 1; y += 1;
      let mul;
      if (x > compr) {
        if (1280 - x > compr) mul = (A / (vy / y - 1.)) / y;
        else mul = (A / (vx / (1282. - x) - 1.)) / (1282. - x);
      } else {
        if (1280 - x < compr) mul = (A / (vy / (1026. - y) - 1.)) / (1026. - y);
        else mul = (A / (vx / x - 1.)) / x;
      }
      y *= mul; x *= mul;
      const [, dvdx, dvdy] = deriv(S.f, x, y);
      const ang = atan2(dvdy, dvdx) + 3.141592654;
      return trunc(ang * 216. / 3.141592654 / 2.);
    },
    colmap(P, s) {
      const SREG = 36, region = idiv(s, SREG), v = byte((s % SREG) * 255. / SREG);
      switch (region) {
        case 0: return [v, 0, 0]; case 1: return [v, v, 0]; case 2: return [0, v, 0];
        case 3: return [0, v, v]; case 4: return [0, 0, v]; default: return [v, 0, v];
      }
    },
  });

  /* ------------------------------------------------------------ DIBCRATR */
  add({
    id: 'DIBCRATR', title: 'Crater Plain', date: 'Mar 1994', group: 'Perspectives', example: 'DIBCRATR.BMP',
    blurb: 'A lit, rippled red plain receding to a curved horizon under a black sky.',
    kind: 'indexed', loop: 'corner',
    params: [
      pts('lines', 'Ripple sources', P2([200, 500, -200, 1000, -300, 200, -400, 650, 100, 250, 1250, 1800, 600, 2000, -1800, 2500])),
      num('dssDiv', 'Ripple frequency', 75, 10, 300, 1),
      num('depth', 'Perspective depth', 150, 20, 600, 1),
      num('vy', 'Horizon height', 520, 300, 1000, 1),
      num('lx', 'Light from left', 0.5, -1, 1, 0.01, 'Colour'),
      num('ly', 'Light from top', 0.5, -1, 1, 0.01, 'Colour'),
    ],
    setup(P, c) {
      const pc = c.picsc, rng = c.rng; rng.srand(4);
      randBallsPerspective(rng, 20, 100, 400, 1024);
      const dss = c.nwide * pc / P.dssDiv, L = P.lines;
      const f = (x, y) => {
        let sum = 0;
        for (let i = 0; i < L.length; i++) {
          const dx = x - L[i].x, dy = y - L[i].y, ds = sqrt(dx * dx + dy * dy) / dss;
          sum += (ds === 0. ? 1 : sin(ds) / ds);
        }
        return sum * 100.;
      };
      return { f, P };
    },
    pixel(S, x, y) {
      const SREG = 36, P = S.P;
      if (sqrt((10000 - y) * (10000 - y) + (x - 1080) * (x - 1080)) < 10000 - 525) {
        const mul = (P.depth / (P.vy / (1024. - y) - 1.)) / (1024. - y);
        y *= mul; x = (x - 640) * mul;
        let [, dvdx, dvdy] = deriv(S.f, x, y);
        const sc = sqrt(dvdx * dvdx + dvdy * dvdy + 1.);
        dvdx /= sc; dvdy /= sc;
        const dot = dvdx * P.lx + dvdy * P.ly + (1. / sc) * .7071068;
        return dot < 0. ? 0 : trunc(dot * (SREG - 1));
      }
      return SREG;
    },
    colmap(P, s) {
      const SREG = 36, region = idiv(s, SREG), v = (s % SREG) * 255. / SREG;
      switch (region) {
        case 0: return [byte(v), 0, byte((255 - v) / 4)]; case 1: return [byte(v), byte(v), 0];
        case 2: return [0, byte(v), 0]; case 3: return [0, byte(v), byte(v)];
        case 4: return [0, 0, byte(v)]; default: return [byte(v), 0, byte(v)];
      }
    },
  });

  // ======================================================================
  //  FRACTALS
  // ======================================================================
  function fracColmap(byRegion, invert) {
    return function (P, s) {
      const SREG = 36;
      let v = ramp(s, SREG) + 3; v = isinv(v);
      const n = invert ? 255 - v : v;
      switch (byRegion ? idiv(s, SREG) : s % 6) {
        case 0: return [n, 0, 0]; case 1: return [n, n, 0]; case 2: return [0, n, 0];
        case 3: return [0, n, n]; case 4: return [0, 0, n]; default: return [n, 0, n];
      }
    };
  }
  function makeFrac(id, o) {
    return add({
      id, title: o.title, date: 'Jan 1994', group: 'Fractals', example: id + '.BMP', blurb: o.blurb,
      kind: 'indexed', loop: 'corner',
      params: [
        num('offx', 'Pan X', o.offx, -1e6, 1e6, 1, 'View', 'cx = (x + panX) / zoom'),
        num('offy', 'Pan Y', o.offy, -1e6, 1e6, 1, 'View', 'cy = (y + panY) / zoom'),
        num('zoom', 'Zoom', o.zoom, 10, 1e9, 1, 'View', 'Pixels per unit of the complex plane.'),
        int('iters', 'Max iterations', 500, 20, 5000, 'View'),
        ...(o.julia ? [num('jr', 'Julia c (real)', .995, -2, 2, 0.0001, 'Shape'), num('ji', 'Julia c (imag)', .015, -2, 2, 0.0001, 'Shape')] : []),
      ],
      zoomable: true,
      setup(P) { return { P }; },
      pixel(S, x, y) {
        const P = S.P;
        let cx = (x + P.offx) / P.zoom, cy = (y + P.offy) / P.zoom, count;
        const jr = P.jr, ji = P.ji, julia = !!o.julia;
        for (count = 1; count < P.iters; count++) {
          const sqx = cx * cx - cy * cy, sqy = 2 * cx * cy;
          if (julia) { cx = sqx + jr; cy = sqy + ji; } else { cx = sqx + cx; cy = sqy + cy; }
          if (cx * cx + cy * cy > 4) break;
        }
        return count % 216;
      },
      colmap: o.colmap,
    });
  }
  makeFrac('DIBFRAC1', { title: 'Fractal Shoreline', offx: 10000 - 64000, offy: 3560 - 51200, zoom: 50000,
    blurb: 'A deep zoom into the edge of the z -> z² + z set: bands of colour lapping a dark shore.', colmap: fracColmap(false, false) });
  makeFrac('DIBFRAC2', { title: 'Julia Hourglass', offx: -640, offy: -512, zoom: 200, julia: true,
    blurb: 'A Julia set (c = 0.995 + 0.015i) floating in a yellow sea.', colmap: fracColmap(false, false) });
  makeFrac('DIBMAN', { title: 'Fractal Coastline', offx: 0, offy: 0, zoom: 1000,
    blurb: 'One corner of the z -> z² + z set, its scalloped edge in gold.', colmap: fracColmap(true, true) });

  /* ---------------------------------------------------------------- DIBRND */
  add({
    id: 'DIBRND', title: 'Random Stripes', date: 'Feb 1994', group: 'Fractals', example: null,
    blurb: 'A quick experiment with Borland\'s random numbers: vertical stripes re-shuffled every other line.',
    kind: 'indexed', loop: 'corner', sequential: true, rawCoords: true,
    params: [seed('seed', 'Random seed', 49), int('nreg', 'Number of colours', 4, 2, 4)],
    setup(P, c) {
      c.rng.srand(P.seed);
      return { rng: c.rng, count: 0, rep: new Uint8Array(641), nreg: P.nreg };
    },
    pixel(S, x) {
      if (x === 0) {
        S.count = (S.count + 1) % 2;
        if (S.count === 1) for (let i = 0; i < 641; i++) S.rep[i] = S.rng.rand() % S.nreg;
      }
      return S.rep[idiv(x, 2) % 641];
    },
    colmap(P, s) {
      const v = s * 256.0 / 216.0;
      switch (s % 4) {
        case 0: return [byte(v), 255, 255]; case 1: return [0, byte(255 - v), byte(v)];
        case 2: return [0, byte(v), byte(255 - v)]; default: return [0, byte(v), byte(v)];
      }
    },
  });

  // ======================================================================
  //  3-D: rays marched through rings, spheres and glowing fields (24-bit)
  // ======================================================================
  const lin3 = (a) => { const o = []; for (let i = 0; i < a.length; i += 3) o.push({ x: a[i], y: a[i + 1], z: a[i + 2] }); return o; };
  function cosField3(L, dss, divIdx) {
    return function (x, y, z) {
      let sum = 0;
      for (let i = 0; i < L.length; i++) {
        const dx = x - L[i].x, dy = y - L[i].y, dz = z - L[i].z;
        let ds = sqrt(dx * dx + dy * dy + dz * dz) / dss;
        if (divIdx) ds = ds / (i + 1);
        sum += cos(ds);
      }
      return sum;
    };
  }
  const glow = (d, T) => (d < T ? 255 : trunc(255. * T / d));

  /* ---------------------------------------------------------------- DIBT */
  add({
    id: 'DIBT', title: 'Three Rings and a Sun', date: 'Apr 1994', group: '3-D', example: null,
    blurb: 'Tim\'s first ray-marcher: three lacy spherical shells and a glowing sun seen through a pierced wall.',
    kind: 'rgb', loop: 'centered', yoff: 40,
    params: [
      pts('lines', 'Ripple sources (3-D)', lin3([-250, 311, -411, -600, -330, 900, -150, -207, -250, 400, 125, 500]), ['x', 'y', 'z']),
      num('dssDiv', 'Ripple frequency', 70, 10, 300, 1),
      num('wall', 'Wall holes', 0.15, 0, 2, 0.01, 'Shape', 'Threshold of the pierced far wall.'),
    ],
    setup(P, c) {
      const balls = [
        { x: 150, y: 220, z: 200, thresh: .2, inradsq: 75. * 75., outradsq: 200. * 200., inrad: 75., outrad: 200. },
        { x: -100, y: -100, z: 400, thresh: .2, inradsq: 380. * 380., outradsq: 400. * 400., inrad: 380., outrad: 400. },
        { x: -200, y: 300, z: 350, thresh: .1, inradsq: 100. * 100., outradsq: 300. * 300., inrad: 100., outrad: 300. },
      ];
      const f3 = cosField3(P.lines, c.nwide * c.picsc / P.dssDiv);
      const f = (x, y, z) => abs(f3(x, y, z));
      return { f, balls, wall: P.wall, rv: [0, 0, 0] };
    },
    pixel(S, x, y) {
      const rv = S.rv; rv[0] = rv[1] = rv[2] = 0;      // [r,g,b]
      const T1 = 75., T2 = 150., T3 = 300.;
      const space = (x, y, z) => {
        if (z > 500.) {
          if (S.f(y, x, z) < S.wall || z > 998.) {
            const zsq = (z - 950) * (z - 950), cd = sqrt(x * x + y * y + zsq);
            rv[2] = glow(cd, 50.) & 255; rv[1] = glow(cd, 150.) & 255; rv[0] = glow(cd, 400.) & 255;
            return 1;
          }
        }
        for (let i = 0; i < S.balls.length; i++) {
          const b = S.balls[i];
          const x2 = x - b.x; if (abs(x2) > b.outrad) continue;
          const y2 = y - b.y; if (abs(y2) > b.outrad) continue;
          const z2 = z - b.z; if (abs(z2) > b.outrad) continue;
          const ss = x2 * x2 + y2 * y2 + z2 * z2;
          if (ss < b.outradsq && ss > b.inradsq) {
            if (S.f(x, y, z) < b.thresh) {
              const cd = (sqrt(ss) - b.inrad) / (b.outrad - b.inrad) * 500.;
              switch (i % 3) {
                case 0: rv[1] = glow(cd, T1) & 255; rv[0] = glow(cd, T2) & 255; rv[2] = rv[0]; break;
                case 1: rv[2] = glow(cd, T1) & 255; rv[1] = glow(cd, T3) & 255; rv[0] = rv[1]; break;
                default: rv[0] = glow(cd, T1) & 255; rv[1] = glow(cd, T2) & 255; rv[2] = glow(cd, 250) & 255; break;
              }
              return 1;
            }
          }
        }
        return 0;
      };
      let xinc = x / 640. / 3. * 10., yinc = y / 512. / 3. * 10., z;
      for (z = 0.; z < 1000.; x += xinc, y += yinc, z += 10.) if (space(x, y, z)) break;
      x -= xinc; y -= yinc; z -= 10.; xinc /= 10.; yinc /= 10.;
      for (; z < 1000; x += xinc, y += yinc, z++) if (space(x, y, z)) break;
      return rv;
    },
  });

  /* ---------------------------------------------------------------- DIBU */
  const fr = Math.fround;
  add({
    id: 'DIBU', title: 'Sixteen Shells', date: 'Apr 1994', group: '3-D', example: null,
    blurb: 'Sixteen random lacy shells floating in the dark, each patterned by the 3-D ripple field.',
    kind: 'rgb', loop: 'centered',
    params: [
      seed('seed', 'Random seed', 10, 'Tim noted "9 is kind of interesting".'),
      int('nballs', 'Number of shells', 16, 1, 60),
      pts('lines', 'Ripple sources (3-D)', lin3([-2500, 3110, -4110, -3000, -6300, 9000, -1500, -2070, -2500, 4000, 5250, 1000]), ['x', 'y', 'z']),
      num('dssDiv', 'Ripple frequency', 200, 20, 800, 1),
      num('band', 'Lace width', 0.4, 0.05, 2, 0.01),
    ],
    setup(P, c) {
      const rng = c.rng; rng.srand(P.seed);
      const balls = [];
      for (let i = 0; i < P.nballs; i++) {
        const b = {};
        b.x = fr(rng.rand() % 1280 - 640); b.y = fr(rng.rand() % 1024 - 512); b.z = fr(rng.rand() % 400 + 300);
        b.lowthr = fr((rng.rand() % 1000) / -1000.); b.hithr = fr(b.lowthr + P.band);
        const maxsiz2 = trunc((500 - abs(b.z - 500.)) / 2);
        b.outrad = fr((rng.rand() % maxsiz2) + maxsiz2); b.inrad = fr(b.outrad - 20);
        b.outradsq = fr(b.outrad * b.outrad); b.inradsq = fr(b.inrad * b.inrad);
        balls.push(b);
      }
      const dss = fr(c.nwide * fr(c.picsc) / P.dssDiv);
      const L = P.lines;
      const f = (x, y, z) => {
        let sum = 0;
        const nl = min(L.length, 12);
        for (let i = 0; i < nl; i++) {
          const dx = fr(x - L[i].x), dy = fr(y - L[i].y), dz = fr(z - L[i].z);
          let ds = fr(sqrt(dx * dx + dy * dy + dz * dz)); ds = fr(ds / dss / (i + 1));
          sum = fr(sum + cos(ds));
        }
        // NLINES was 12 but only 4 were initialised: the zero entries still count
        for (let i = nl; i < 12; i++) {
          let ds = fr(sqrt(x * x + y * y + z * z)); ds = fr(ds / dss / (i + 1));
          sum = fr(sum + cos(ds));
        }
        return sum;
      };
      return { f, balls, rv: [0, 0, 0], fine: 0 };
    },
    pixel(S, x, y) {
      x = fr(x); y = fr(y);
      const rv = S.rv; rv[0] = rv[1] = rv[2] = 0;
      const T1 = 20., T2 = 62., T3 = 150.;
      const q = (cd, T) => trunc((cd < T ? 255 : 255. * T / cd) / 2);
      const addcol = (cd, i) => {
        let a, b, c;
        switch (i) {
          case 0: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[2] = (rv[2] + a) & 255; rv[1] = (rv[1] + b) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 1: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[1] = (rv[1] + a) & 255; rv[2] = (rv[2] + b) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 2: a = q(cd, T1); c = q(cd, T3); rv[1] = (rv[1] + a) & 255; rv[2] = (rv[2] + a) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 3: b = q(cd, T2); c = q(cd, T3); rv[2] = (rv[2] + 128) & 255; rv[1] = (rv[1] + b) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 4: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[0] = (rv[0] + a) & 255; rv[1] = (rv[1] + b) & 255; rv[2] = (rv[2] + c) & 255; break;
          default: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[1] = (rv[1] + a) & 255; rv[0] = (rv[0] + b) & 255; rv[2] = (rv[2] + c) & 255; break;
        }
      };
      const space = (x, y, z) => {
        for (let i = 0; i < S.balls.length; i++) {
          const b = S.balls[i];
          const x2 = fr(x - b.x); if (abs(x2) > b.outrad) continue;
          const y2 = fr(y - b.y); if (abs(y2) > b.outrad) continue;
          const z2 = fr(z - b.z); if (abs(z2) > b.outrad) continue;
          if (!S.fine) return 1;
          const ss = fr(x2 * x2 + y2 * y2 + z2 * z2);
          if (ss < b.outradsq && ss > b.inradsq) {
            const adder = fr(i * 100.);
            const fv = S.f(fr(x + adder), fr(y + adder), z);
            if (fv < b.hithr && fv > b.lowthr) {
              const cd = fr((sqrt(ss) - b.inrad) / (b.outrad - b.inrad) * 500.);
              addcol(cd, i % 6); addcol(cd, i % 5);
              return 1;
            }
          }
        }
        return 0;
      };
      let xinc = fr(x / 640. / 6. * 10.), yinc = fr(y / 512. / 6. * 10.), z;
      S.fine = 0;
      for (z = 0; z < 1000.; x = fr(x + xinc), y = fr(y + yinc), z = fr(z + 10.)) if (space(x, y, z)) break;
      S.fine = 1;
      x = fr(x - xinc); y = fr(y - yinc); z = fr(z - 10.); xinc = fr(xinc / 10.); yinc = fr(yinc / 10.);
      for (; z < 1000.; x = fr(x + xinc), y = fr(y + yinc), z = fr(z + 1)) if (space(x, y, z)) break;
      return rv;
    },
  });

  /* ---------------------------------------------------------------- DIBV */
  add({
    id: 'DIBV', title: 'Lace Spheres', date: 'Apr 1994', group: '3-D', example: 'DIBV.BMP',
    blurb: 'Ten glowing lace shells, some with solid glassy cores, drifting in front of a crossed beam of light.',
    kind: 'rgb', loop: 'centered', xoff: -22,
    params: [
      seed('seed', 'Random seed', 15),
      int('nballs', 'Number of shells', 10, 1, 40),
      pts('lines', 'Ripple sources (3-D)', lin3([-2500, 3110, -4110, -3000, -6300, 9000, -1500, -2070, -2500, 4000, 5250, 1000]), ['x', 'y', 'z']),
      num('dssDiv', 'Ripple frequency', 50, 10, 300, 1),
      num('band', 'Lace width', 0.3, 0.05, 2, 0.01),
      num('beam', 'Light-beam spread', 0.05, 0.005, 0.5, 0.001, 'Colour'),
    ],
    setup(P, c) {
      const rng = c.rng; rng.srand(P.seed);
      const balls = [];
      for (let i = 0; i < P.nballs; i++) {
        const b = {};
        b.x = rng.rand() % 1280 - 640; b.y = rng.rand() % 1024 - 512; b.z = rng.rand() % 800 + 100;
        b.lowthr = (rng.rand() % 1000) / -1000.; b.hithr = b.lowthr + P.band;
        const maxsiz2 = trunc((500 - abs(b.z - 500.)) / 2);
        b.outrad = (rng.rand() % maxsiz2) + maxsiz2; b.inrad = b.outrad - 20;
        b.outradsq = b.outrad * b.outrad; b.inradsq = b.inrad * b.inrad;
        b.outradp10sq = (b.outrad + 10) * (b.outrad + 10); b.inradm10sq = (b.inrad - 10) * (b.inrad - 10);
        balls.push(b);
      }
      if (balls.length > 1) balls[1].y -= 45;
      if (balls.length > 5) balls[5].z -= 40;
      return { f: cosField3(P.lines, c.nwide * c.picsc / P.dssDiv), balls, beam: P.beam, rv: [0, 0, 0] };
    },
    pixel(S, x, y) {
      const rv = S.rv, NB = S.balls.length;
      const T1 = 20., T2 = 62., T3 = 150.;
      const q = (cd, T) => trunc((cd < T ? 255 : 255. * T / cd) / 2);
      const zer = () => { rv[0] = rv[1] = rv[2] = 0; };
      const addcol = (cd, i) => {
        let a, b, c;
        switch (i) {
          case 0: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[2] = (rv[2] + a) & 255; rv[1] = (rv[1] + b) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 1: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[1] = (rv[1] + a) & 255; rv[2] = (rv[2] + b) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 2: a = q(cd, T1); c = q(cd, T3); rv[1] = (rv[1] + a) & 255; rv[2] = (rv[2] + a) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 3: b = q(cd, T2); c = q(cd, T3); rv[2] = (rv[2] + 128) & 255; rv[1] = (rv[1] + b) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 4: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[0] = (rv[0] + a) & 255; rv[1] = (rv[1] + b) & 255; rv[2] = (rv[2] + c) & 255; break;
          default: a = q(cd, T1); c = q(cd, T3); rv[1] = (rv[1] + a) & 255; rv[0] = (rv[0] + 16) & 255; rv[2] = (rv[2] + c) & 255; break;
        }
      };
      let fineres = 0, stayfine = 0;
      const space = (x, y, z) => {
        stayfine = 0;
        for (let i = 0; i < NB; i++) {
          const b = S.balls[i];
          const x2 = x - b.x; if (abs(x2) > b.outrad) continue;
          const y2 = y - b.y; if (abs(y2) > b.outrad) continue;
          const z2 = z - b.z; if (abs(z2) > b.outrad) continue;
          const ss = x2 * x2 + y2 * y2 + z2 * z2;
          if (ss > b.outradp10sq || ss < b.inradm10sq) continue;
          if (!fineres) return 1;
          stayfine = 1; fineres = 1;
          if ((i & 1) && ss < b.inradsq) {
            let cd = (x2 + y2 + z2) / b.inrad;
            cd = 500. - abs(cd) * 200.;
            zer(); addcol(cd, (idiv(i, 2) + NB) % 6); addcol(cd, (idiv(i, 2) + NB) % 5);
            return 1;
          } else if (ss < b.outradsq && ss > b.inradsq) {
            const adder = i * 100.;
            const fv = S.f(x + adder, y + adder, z);
            let cd = (sqrt(ss) - b.inrad) / (b.outrad - b.inrad);
            if (fv < b.hithr && fv > b.lowthr) {
              cd *= 500.;
              let k = i;
              if (k === 7) k += NB + NB + 2; else if (k === 6) k += NB;
              zer(); addcol(cd, k % 6); addcol(cd, k % 5);
              return 1;
            }
          }
        }
        if (z > 998.) {
          let cd = (x - 300) * y * S.beam; cd = abs(cd);
          zer(); addcol(cd, 0); addcol(cd, 0);
          return 1;
        }
        if (!stayfine) { if (fineres !== 0) { --fineres; stayfine = 1; } }
        return 0;
      };
      const orgxinc = x / 640. / 6. * 10., orgyinc = y / 512. / 6. * 10.;
      let xinc = orgxinc, yinc = orgyinc, z = 0;
      for (;;) {
        fineres = 0;
        for (; z < 1000.; x += xinc, y += yinc, z += 10.) if (space(x, y, z)) break;
        fineres = 110; stayfine = 1;
        x -= xinc; y -= yinc; z -= 10.; xinc /= 100.; yinc /= 100.;
        for (; stayfine; x += xinc, y += yinc, z += .1) if (space(x, y, z)) return rv;
        xinc = orgxinc; yinc = orgyinc;
        x += xinc; y += yinc; z += 10.;
      }
    },
  });

  /* ------------------------------------------------- DIBW / DIB_orig (glow) */
  function addcolW(rv, Q, i, k, variant) {
    // retval.c += min(amount, 255-retval.c) on unsigned chars
    const ad = (c, amt) => { rv[c] = byte(rv[c] + min(amt, 255 - rv[c])); };
    const R = 0, G = 1, B = 2;
    switch (i) {
      case 0: ad(R, 24 * k); ad(G, Q[1] * k); ad(B, Q[2] * k); break;
      case 1: ad(G, 16 * k); ad(R, 16 * k); ad(B, Q[2] * k); break;
      case 2: if (variant === 'W') { ad(G, 16 * k); ad(B, 16 * k); ad(R, Q[2] * k); } else { ad(G, 16 * k); ad(B, Q[2] * k); ad(R, Q[2] * k); } break;
      case 3: if (variant === 'W') { ad(G, Q[2] * k); ad(B, Q[2] * k); } else { ad(G, Q[2] * k); ad(B, Q[1] * k); } break;
      case 4: ad(B, Q[0] * k); ad(G, Q[1] * k); ad(R, Q[2] * k); break;
      case 5: ad(R, Q[0] * k); ad(G, 16 * k); ad(B, Q[2] * k); break;
      case 6: ad(R, Q[1] * k); ad(G, Q[1] * k); ad(B, Q[1] * k); break;
      case 7: ad(B, Q[0] * k); ad(G, Q[1] * k); ad(R, Q[2] * k); break;
    }
  }
  const qset = (Q, cd, half) => {
    const T1 = 20., T2 = 62., T3 = 150.;
    Q[0] = trunc(glow0(cd, T1) / half); Q[1] = trunc(glow0(cd, T2) / half); Q[2] = trunc(glow0(cd, T3) / half);
  };
  const glow0 = (d, T) => (d < T ? 255 : 255. * T / d);
  // qty=(ctrdist < T ? 255 : 255.*T/ctrdist)/2  -> int ; without /2 -> int
  const qset2 = (Q, cd) => { Q[0] = trunc(glow0(cd, 20.) / 2); Q[1] = trunc(glow0(cd, 62.) / 2); Q[2] = trunc(glow0(cd, 150.) / 2); };
  const qset1 = (Q, cd) => { Q[0] = trunc(glow0(cd, 20.)); Q[1] = trunc(glow0(cd, 62.)); Q[2] = trunc(glow0(cd, 150.)); };

  add({
    id: 'DIBW', title: 'Black Pearls on Light', date: 'May 1994', group: '3-D', example: 'DIBW.TIF', exampleSize: [2048, 1638],
    blurb: 'Black pearls hovering over a warped field of glowing pools, criss-crossed by beams of light.',
    kind: 'rgb', loop: 'centered', xoff: -22,
    params: [
      pts('balls', 'Pearls', [{ x: 30, y: 75 }, { x: 200, y: 100 }, { x: -150, y: -200 }, { x: -250, y: 350 }, { x: -75, y: 75 }], ['x', 'y'], 'Pearl centres. Leave as-is for Tim\'s layout (sizes come from the random seed).'),
      seed('seed', 'Random seed', 15),
      pts('ctrs', 'Glow pools (x, y, size)', P3([300, 500, 250, -300, 300, 100, -700, -200, 350, 0, -750, 400, 600, -400, 300, 0, 0, 700]), ['x', 'y', 'd']),
      num('warp', 'Warp strength', 50, 0, 200, 1),
      num('dss2Div', 'Warp frequency', 50, 5, 300, 1),
      num('beam', 'Light-beam spread', 0.05, 0.005, 0.5, 0.001, 'Colour'),
    ],
    setup(P, c) {
      const rng = c.rng; rng.srand(P.seed);
      const NB = P.balls.length, balls = [];
      for (let i = 0; i < NB; i++) {
        const b = {};
        b.x = rng.rand() % 1280 - 640; b.y = rng.rand() % 1024 - 512; b.z = 90.;
        b.lowthr = (rng.rand() % 1000) / -1000.;
        const maxsiz2 = 50;
        b.outrad = (rng.rand() % maxsiz2) + maxsiz2; b.inrad = b.outrad - 20;
        b.outradsq = b.outrad * b.outrad;
        balls.push(b);
      }
      // Tim then placed the pearls by hand: balls[0] was nudged, the rest set
      for (let i = 0; i < NB; i++) {
        if (i === 0) { balls[0].x += P.balls[0].x; balls[0].y += P.balls[0].y; } else { balls[i].x = P.balls[i].x; balls[i].y = P.balls[i].y; }
      }
      const C = P.ctrs, dss2 = c.nwide * c.picsc / P.dss2Div;
      const f2 = (x, y) => {
        let sum = 0;
        for (let i = 0; i < 4 && i < C.length; i++) {      // NLINES(4) of the centres
          const dx = x - C[i].x, dy = y - C[i].y;
          sum += cos(sqrt(dx * dx + dy * dy) / dss2);
        }
        return sum;
      };
      return { balls, C, f2, warp: P.warp, beam: P.beam, rv: [0, 0, 0], Q: [0, 0, 0] };
    },
    pixel(S, x, y) {
      const rv = S.rv, Q = S.Q; rv[0] = rv[1] = rv[2] = 0;
      const outside = (b, x, y, z) => {
        if (z > 89.990 && z < 90.001) {
          let cd = (x - b.x) * (y - b.y) * S.beam / b.outrad * 100.; cd = abs(cd);
          qset1(Q, cd); addcolW(rv, Q, 7, .99, 'W');
        }
      };
      const space = (x, y, z) => {
        for (let i = 0; i < S.balls.length; i++) {
          const b = S.balls[i];
          const z2 = z - b.z; if (abs(z2) > b.outrad) continue;
          const x2 = x - b.x; if (abs(x2) > b.outrad) { outside(b, x, y, z); continue; }
          const y2 = y - b.y; if (abs(y2) > b.outrad) { outside(b, x, y, z); continue; }
          const ss = x2 * x2 + y2 * y2 + z2 * z2;
          if (ss > b.outradsq) { outside(b, x, y, z); continue; }
          let cd = (x2 + y2 + 2 * z2) / b.outrad;
          cd = 625. - abs(cd) * 200.;
          qset2(Q, cd); addcolW(rv, Q, 6, 2., 'W');
          return 1;
        }
        if (z > 98.) {
          x *= 1.05; y *= 1.05;
          x += S.warp * S.f2(x, y);
          y += S.warp * S.f2(x, y);
          for (let i = 0; i < S.C.length; i++) {
            const dx = x - S.C[i].x, dy = y - S.C[i].y, ds = sqrt(dx * dx + dy * dy);
            if (ds < S.C[i].d) { qset2(Q, (ds / S.C[i].d) * 500.); addcolW(rv, Q, i % 6, 2., 'W'); break; }
          }
          return 1;
        }
        return 0;
      };
      const xinc = x / 640. / 3.0 / 6., yinc = y / 512. / 3.0 / 6.;
      for (let z = 0; z < 100.; x += xinc, y += yinc, z += .5) if (space(x, y, z)) break;
      return rv;
    },
  });

  add({
    id: 'DIB_orig', title: 'Five Rings', date: 'Oct 1995', group: '3-D', example: 'dib_orig.BMP',
    blurb: 'The last piece: five glowing rings over a molten, swirling field of colour.',
    kind: 'rgb', loop: 'centered',
    params: [
      seed('seed', 'Random seed', 17, 'Tim also tried 16.'),
      int('nctrs', 'Number of pools', 30, 1, 200),
      int('n2use', 'Warp sources', 5, 1, 30),
      pts('circs', 'Rings', P2([-300, -150, 0, -150, 300, -150, -150, 150, 150, 150])),
      num('circrad', 'Ring radius', 200, 20, 600, 1),
      num('ringGlow', 'Ring glow', 1.5, 0, 4, 0.05, 'Colour'),
      num('warp', 'Warp strength', 50, 0, 200, 1),
      num('dss2Div', 'Warp frequency', 50, 5, 300, 1),
    ],
    setup(P, c) {
      const rng = c.rng; rng.srand(P.seed);
      const C = [];
      for (let i = 0; i < P.nctrs; i++) C.push({ x: rng.rand() % 1280 - 640, y: rng.rand() % 1024 - 512, d: rng.rand() % 200 + 50 });
      const dss2 = c.nwide * c.picsc / P.dss2Div, n2 = min(P.n2use, C.length);
      const f2 = (x, y) => {
        let sum = 0;
        for (let i = 0; i < n2; i++) {
          const dx = x - C[i].x, dy = y - C[i].y;
          sum += cos(sqrt(dx * dx + dy * dy) / dss2);
        }
        return sum;
      };
      return { C, f2, P, rv: [0, 0, 0], Q: [0, 0, 0] };
    },
    pixel(S, x, y) {
      const rv = S.rv, Q = S.Q, P = S.P; rv[0] = rv[1] = rv[2] = 0;
      // the ray march in the original always stops at its first step (space()
      // returns 1), so only z = 0 matters
      for (let i = 0; i < P.circs.length; i++) {
        const dx = x - P.circs[i].x, dy = y - P.circs[i].y, ds = sqrt(dx * dx + dy * dy);
        qset2(Q, abs(ds - P.circrad) * 15.); addcolW(rv, Q, 7, P.ringGlow, 'O');
      }
      x += P.warp * S.f2(x, y);
      y += P.warp * S.f2(x, y);
      for (let i = 0; i < S.C.length; i++) {
        const dx = x - S.C[i].x, dy = y - S.C[i].y, ds = sqrt(dx * dx + dy * dy);
        if (ds < S.C[i].d) { qset2(Q, (ds / S.C[i].d) * 500.); addcolW(rv, Q, i % 6, 2., 'O'); break; }
      }
      return rv;
    },
  });

  /* ---------------------------------------------------------------- DIBX */
  add({
    id: 'DIBX', title: 'Molten Starfield', date: 'May 1994', group: '3-D', example: 'DIBX.TIF', exampleSize: [2048, 1638],
    blurb: 'Four warped, molten-metal blobs and a ring of little green creatures, against twinkling stars.',
    kind: 'rgb', loop: 'centered', xoff: -22,
    params: [
      pts('balls', 'Big blobs (x, y, z, radius)', [{ x: -125, y: -155, z: 450, d: 145 }, { x: 250, y: -150, z: 200, d: 95 }, { x: 150, y: 150, z: 250, d: 125 }, { x: -225, y: 100, z: 600, d: 175 }], ['x', 'y', 'z', 'd']),
      int('nring', 'Small blobs in ring', 11, 0, 60),
      seed('seed', 'Star seed', 49),
      int('nstars', 'Number of stars', 200, 0, 2000),
      pts('lines', 'Ripple sources (3-D)', lin3([-2700, 3310, -4110, -2900, -6100, 8600, -1600, -2170, -2400, 3900, 5750, 900]), ['x', 'y', 'z']),
      num('dssDiv', 'Ripple frequency', 50, 10, 300, 1),
      num('wavy', 'Waviness', 55, 0, 150, 1),
    ],
    setup(P, c) {
      const rng = c.rng; rng.srand(P.seed);
      const balls = [];
      const NB = P.balls.length + P.nring;
      for (let i = 0; i < NB; i++) {
        const b = {};
        if (i < P.balls.length) { b.x = P.balls[i].x; b.y = P.balls[i].y; b.z = P.balls[i].z; b.outrad = P.balls[i].d; b.big = true; }
        else {
          const k = i - P.balls.length, n = P.nring;
          b.x = cos(k / n * 2 * 3.14159) * 500.; b.y = sin(k / n * 2 * 3.14159) * 400.;
          b.z = cos(k / n * 2 * 3.14159 + 3.14159 / 4) * 400. + 500.; b.outrad = 30;
        }
        b.inrad = b.outrad - 20; b.outradsq = b.outrad * b.outrad; b.outradp10sq = (b.outrad + 10) * (b.outrad + 10);
        balls.push(b);
      }
      const stars = [];
      for (let i = 0; i < P.nstars; i++) {
        const s = { x: rng.rand() % 1600 - 800, y: rng.rand() % 1300 - 650 };
        let cand; while ((cand = rng.rand() / 65536.) < .0003) { /* retry */ }
        s.outrad = 1. / sqrt(cand); s.inrad = s.outrad * .5; s.outradsq = s.outrad * s.outrad;
        stars.push(s);
      }
      return { f: cosField3(P.lines, c.nwide * c.picsc / P.dssDiv), balls, stars, W: P.wavy, rv: [0, 0, 0] };
    },
    pixel(S, x, y) {
      const rv = S.rv, f = S.f, W = S.W, DQ = 0.000001;
      const T1 = 15., T2 = 50., T3 = 150.;
      const q = (cd, T) => trunc((cd < T ? 255 : 255. * T / cd) / 2);
      const zer = () => { rv[0] = rv[1] = rv[2] = 0; };
      const addcol = (cd, i) => {
        let a, b, c;
        switch (i) {
          case 0: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[2] = (rv[2] + a) & 255; rv[1] = (rv[1] + b) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 1: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[2] = (rv[2] + a) & 255; rv[1] = (rv[1] + idiv(b, 2)) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 2: c = q(cd, T3); rv[1] = (rv[1] + c) & 255; rv[0] = (rv[0] + c) & 255; break;
          case 3: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3); rv[0] = (rv[0] + a) & 255; rv[2] = (rv[2] + b) & 255; rv[1] = (rv[1] + c) & 255; break;
          case 4: a = q(cd, T1); b = q(cd, T2); c = q(cd, T3);
            rv[0] = (rv[0] + min(a, 255 - rv[0])) & 255; rv[1] = (rv[1] + min(b, 255 - rv[1])) & 255; rv[2] = (rv[2] + min(c, 255 - rv[2])) & 255; break;
        }
      };
      let fineres = 0, stayfine = 0;
      const space = (x, y, z) => {
        stayfine = 0;
        let xv = x + W * f(x, y, z), yv = y + W * f(xv, y, z), zv = z + W * f(xv, yv, z);
        for (let i = 0; i < S.balls.length; i++) {
          const b = S.balls[i];
          let x2 = xv - b.x; if (abs(x2) > b.outrad + 10) continue;
          let y2 = yv - b.y; if (abs(y2) > b.outrad + 10) continue;
          let z2 = zv - b.z; if (abs(z2) > b.outrad + 10) continue;
          const ss = x2 * x2 + y2 * y2 + z2 * z2;
          if (ss > b.outradp10sq) continue;
          if (!fineres) return 1;
          stayfine = 1; fineres = 1;
          if (ss < b.outradsq) {
            xv = x + DQ + W * f(x + DQ, y, z); yv = y + W * f(xv, y, z); zv = z + W * f(xv, yv, z);
            x2 = xv - b.x; y2 = yv - b.y; z2 = zv - b.z;
            let c1 = ss - x2 * x2 - y2 * y2 - z2 * z2;
            xv = x + W * f(x, y + DQ, z); yv = y + DQ + W * f(xv, y + DQ, z); zv = z + W * f(xv, yv, z);
            x2 = xv - b.x; y2 = yv - b.y; z2 = zv - b.z;
            let c2 = ss - x2 * x2 - y2 * y2 - z2 * z2;
            xv = x + W * f(x, y, z + DQ); yv = y + W * f(xv, y, z + DQ); zv = z + DQ + W * f(xv, yv, z + DQ);
            x2 = xv - b.x; y2 = yv - b.y; z2 = zv - b.z;
            let c3 = ss - x2 * x2 - y2 * y2 - z2 * z2;
            if (b.big) {
              let cd = (c1 + c2 + c3) / DQ; cd = abs(cd) * .4;
              zer(); addcol(cd, i % 2); addcol(cd, i & 2);
              return 1;
            }
            const fv = sqrt(c1 * c1 + c2 * c2 + c3 * c3);
            if (fv > 0) { c1 /= fv; c2 /= fv; c3 /= fv; }
            let cd = c1 + c2 + c3; cd = 390. - abs(cd) * 200.;
            zer(); addcol(cd, 3); addcol(cd, 3);
            return 1;
          }
        }
        if (z > 998.) {
          zer();
          for (let i = 0; i < S.stars.length; i++) {
            const s = S.stars[i], x2 = x - s.x, y2 = y - s.y, ss = x2 * x2 + y2 * y2;
            if (ss < s.outradsq) {
              let cd = x2 * y2 * (sqrt(ss) - s.inrad) / s.inrad * 30.; cd = abs(cd);
              addcol(cd, 4); addcol(cd, 4);
            }
          }
          return 1;
        }
        if (!stayfine) { if (fineres !== 0) { --fineres; stayfine = 1; } }
        return 0;
      };
      y += 25;
      const orgxinc = x / 640. / 6. * 10., orgyinc = y / 512. / 6. * 10.;
      let xinc = orgxinc, yinc = orgyinc, z = 0;
      for (;;) {
        fineres = 0;
        for (; z < 1000.; x += xinc, y += yinc, z += 10.) if (space(x, y, z)) break;
        fineres = 110; stayfine = 1;
        x -= xinc; y -= yinc; z -= 10.; xinc /= 40.; yinc /= 40.;
        for (; stayfine; x += xinc, y += yinc, z += .25) if (space(x, y, z)) return rv;
        xinc = orgxinc; yinc = orgyinc;
        x += xinc; y += yinc; z += 10.;
      }
    },
  });

  // Which point lists can be dragged directly on the picture, and how their
  // coordinates relate to pic() space ('pic' = same; 'center' = + image centre)
  const drag = {
    DIBH: { lines: 'pic' }, DIBI: { balls: 'pic' }, DIBIP: { balls: 'pic' }, DIBIANI: { balls: 'pic' },
    DIBN: { lines: 'center', beams: 'pic' }, DIBO: { balls: 'pic' }, DIBP: { balls: 'pic' }, DIBQ: { balls: 'pic' },
    DIB4AD: { balls: 'pic' }, DIBL: { lines: 'pic' }, DIBK: { lines: 'pic' }, DIBREJ2: { lines: 'pic' },
    DIB_orig: { circs: 'pic' },
  };
  for (const p of programs) for (const q of p.params) if (drag[p.id] && drag[p.id][q.key]) q.drag = drag[p.id][q.key];

  const API = { programs, byId: Object.fromEntries(programs.map(p => [p.id, p])) };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.STRYKER = API;
})(typeof self !== 'undefined' ? self : this);
