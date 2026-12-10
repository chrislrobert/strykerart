#!/usr/bin/env python3
"""Compare two BMP/TIF images pixel by pixel.

usage: compare.py A B [diffpng]
Reports: palette-index agreement (if both 8-bit), exact RGB agreement,
mean absolute RGB difference, and optionally writes a diff visualisation."""
import sys
import numpy as np
from PIL import Image


def load(p):
    im = Image.open(p)
    idx = np.array(im) if im.mode == 'P' else None
    return im, idx, np.array(im.convert('RGB')).astype(int)


def compare(a, b, diffpng=None):
    ia, xa, ra = load(a)
    ib, xb, rb = load(b)
    if ra.shape != rb.shape:
        return dict(error=f'size {ra.shape} vs {rb.shape}')
    out = {}
    n = ra.shape[0] * ra.shape[1]
    if xa is not None and xb is not None:
        out['index_match'] = float((xa == xb).sum()) / n
        pa = np.array(ia.getpalette()[:768]).reshape(-1, 3)
        pb = np.array(ib.getpalette()[:768]).reshape(-1, 3)
        k = min(len(pa), len(pb))
        out['palette_match'] = bool((pa[:k] == pb[:k]).all())
    same = (ra == rb).all(axis=2)
    out['rgb_match'] = float(same.sum()) / n
    out['mean_abs'] = float(np.abs(ra - rb).mean())
    out['pixels_diff'] = int(n - same.sum())
    if diffpng:
        d = np.abs(ra - rb).sum(axis=2)
        vis = np.zeros(ra.shape, np.uint8)
        vis[..., 0] = np.where(d > 0, 255, 0)
        vis[..., 1] = (ra.mean(axis=2) * 0.3).astype(np.uint8)
        vis[..., 2] = (ra.mean(axis=2) * 0.3).astype(np.uint8)
        Image.fromarray(vis).save(diffpng)
    return out


if __name__ == '__main__':
    r = compare(*sys.argv[1:4])
    print(' '.join(f'{k}={v:.6f}' if isinstance(v, float) else f'{k}={v}' for k, v in r.items()))
