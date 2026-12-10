/* Render worker: runs one program's setup() and renders blocks of rows.
   Message in : {job, id, params, nwide, nhigh, sn, blocks:[[r0,r1],...]}
   Messages out: {job, r0, r1, rowBase, data} per block, then {job, done:true} */
(function () {
  'use strict';
  const D = self.DIB, PR = self.STRYKER;
  // Anti-aliasing: for each listed pixel (display index), take 4 extra samples on a
  // rotated grid inside the pixel and average them with the original colour.
  const SUB = [[-0.375, -0.125], [0.125, -0.375], [0.375, 0.125], [-0.125, 0.375]];
  function antialias(prog, S, L, m) {
    const W = L.width, H = L.height, pc = L.picsc, ox = prog.xoff || 0, oy = prog.yoff || 0;
    const lut = m.lut, rgbk = prog.kind === 'rgb', idx = m.pixels, base = m.base;
    const out = new Uint8Array(idx.length * 3);
    for (let n = 0; n < idx.length; n++) {
      const p = idx[n], c = p % W, drow = (p - c) / W;
      const x = L.cols[c] * pc + ox, y = L.rows[H - 1 - drow] * pc + oy;
      let r = base[n * 3], g = base[n * 3 + 1], b = base[n * 3 + 2];
      for (const [dx, dy] of SUB) {
        const t = prog.pixel(S, x + dx * pc, y + dy * pc);
        if (rgbk) { r += t[0] & 255; g += t[1] & 255; b += t[2] & 255; }
        else { const k = (t & 255) * 3; r += lut[k]; g += lut[k + 1]; b += lut[k + 2]; }
      }
      out[n * 3] = (r + 2) / 5; out[n * 3 + 1] = (g + 2) / 5; out[n * 3 + 2] = (b + 2) / 5;
    }
    self.postMessage({ job: m.job, aa: true, pixels: idx, rgb: out }, [out.buffer, idx.buffer]);
    self.postMessage({ job: m.job, done: true });
  }
  self.onmessage = function (e) {
    const m = e.data;
    try {
      const prog = PR.byId[m.id];
      const P = D.withDefaults(prog, m.params);
      const L = D.layout(prog, { nwide: m.nwide, nhigh: m.nhigh, sn: m.sn });
      const S = prog.setup(P, { nwide: m.nwide, nhigh: m.nhigh, sn: m.sn, picsc: L.picsc, rng: new D.TCRand(1), fine: !!(m.params && m.params._fine) });
      if (m.aa) { antialias(prog, S, L, m); return; }
      const bpp = prog.kind === 'rgb' ? 3 : 1;
      for (const [r0, r1] of m.blocks) {
        const rowBase = L.height - r1;
        const data = new Uint8Array((r1 - r0) * L.width * bpp);
        D.renderRows(prog, S, L, r0, r1, { data, rowBase });
        self.postMessage({ job: m.job, r0, r1, rowBase, data }, [data.buffer]);
      }
      self.postMessage({ job: m.job, done: true });
    } catch (err) {
      self.postMessage({ job: m.job, error: String(err && err.stack || err) });
    }
  };
})();
