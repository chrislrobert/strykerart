/* Windows DIB (.BMP) writer, producing files laid out like Tim's originals:
   8-bit with a palette of `pal.length` colours, or 24-bit.  Rows are padded
   to 4 bytes (Tim's 1280-wide images never needed padding). */
(function (root) {
  'use strict';
  function encode(width, height, data, pal) {
    const indexed = !!pal;
    const ncol = indexed ? pal.length : 0;
    const bpp = indexed ? 1 : 3;
    const stride = (width * bpp + 3) & ~3;
    const off = 54 + ncol * 4;
    const size = off + stride * height;
    const buf = new Uint8Array(size);
    const dv = new DataView(buf.buffer);
    buf[0] = 0x42; buf[1] = 0x4D;
    dv.setUint32(2, size, true); dv.setUint32(10, off, true);
    dv.setUint32(14, 40, true); dv.setInt32(18, width, true); dv.setInt32(22, height, true);
    dv.setUint16(26, 1, true); dv.setUint16(28, indexed ? 8 : 24, true);
    dv.setUint32(46, ncol, true);
    for (let i = 0; i < ncol; i++) {
      buf[54 + i * 4] = pal[i][2]; buf[55 + i * 4] = pal[i][1]; buf[56 + i * 4] = pal[i][0];
    }
    // data is top-down (display order); BMP stores bottom-up
    for (let r = 0; r < height; r++) {
      const src = (height - 1 - r) * width * bpp, dst = off + r * stride;
      if (indexed) buf.set(data.subarray(src, src + width), dst);
      else for (let c = 0; c < width; c++) {
        buf[dst + c * 3] = data[src + c * 3 + 2];
        buf[dst + c * 3 + 1] = data[src + c * 3 + 1];
        buf[dst + c * 3 + 2] = data[src + c * 3];
      }
    }
    return buf;
  }
  const API = { encode };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.BMP = API;
})(typeof self !== 'undefined' ? self : this);
