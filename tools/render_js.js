#!/usr/bin/env node
/* Render programs with the JavaScript port (same code the web page uses)
   and write BMPs for comparison.
   usage: node render_js.js OUTDIR [ID ...] [--size WxH] [--sn N]        */
const fs = require('fs');
const path = require('path');
const D = require('../web/js/engine.js');
const { programs, byId } = require('../web/js/programs.js');
const BMP = require('../web/js/bmp.js');

const args = process.argv.slice(2);
const out = args.shift();
let size = null, sn = 1;
const ids = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--size') size = args[++i].split('x').map(Number);
  else if (args[i] === '--sn') sn = +args[++i];
  else ids.push(args[i]);
}
fs.mkdirSync(out, { recursive: true });
for (const prog of (ids.length ? ids.map(i => byId[i]) : programs)) {
  const [nwide, nhigh] = size || [1280, 1024];
  const t0 = Date.now();
  const P = D.withDefaults(prog, {});
  const L = D.layout(prog, { nwide, nhigh, sn });
  const rng = new D.TCRand(1);
  const S = prog.setup(P, { nwide, nhigh, sn, picsc: L.picsc, rng });
  const rgb = prog.kind === 'rgb';
  const data = new Uint8Array(L.width * L.height * (rgb ? 3 : 1));
  D.renderRows(prog, S, L, 0, L.height, { data });
  const pal = rgb ? null : D.palette(prog, P);
  fs.writeFileSync(path.join(out, prog.id + '.bmp'), BMP.encode(L.width, L.height, data, pal));
  console.log(`${prog.id} ${L.width}x${L.height} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
