#!/usr/bin/env python3
"""Assemble docs/index.html: one self-contained page (works on double-click,
from GitHub Pages, or as a Claude artifact).

Inlines style.css, engine.js + programs.js + bmp.js (core), worker.js, app.js and
inspired.js, plus web/gallery-data.js (gallery thumbnails and fidelity figures).

gallery-data.js is regenerated when the validation renders (validation/js,
validation/js2048) and Tim's original image files are available; otherwise the
committed copy is used as is."""
import base64, io, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WEB = os.path.join(ROOT, 'web')
ORIG = os.environ.get('STRYKER_ORIGINALS') or next(
    (p for p in (os.path.join(ROOT, 'originals'), os.path.join(os.path.dirname(ROOT), 'Original sources')) if os.path.isdir(p)), None)
DATA = os.path.join(WEB, 'gallery-data.js')
OUT = os.path.join(ROOT, 'docs', 'index.html')


def read(p):
    with open(os.path.join(WEB, p), encoding='utf-8') as f:
        return f.read()


def programs():
    js = ("const P=require(process.argv[1]);console.log(JSON.stringify(P.programs.map(p=>"
          "({id:p.id,example:p.example,size:p.exampleSize||null}))))")
    out = subprocess.check_output(['node', '-e', js, os.path.join(WEB, 'js', 'programs.js')])
    return json.loads(out)


def find_orig(name):
    if not ORIG:
        return None
    for f in os.listdir(ORIG):
        if f.lower() == name.lower():
            return os.path.join(ORIG, f)
    return None


def rgb(p):
    import numpy as np
    from PIL import Image
    return np.array(Image.open(p).convert('RGB'))


def gallery_data():
    progs = programs()
    if not os.path.isdir(os.path.join(ROOT, 'validation', 'js')) or not ORIG:
        if os.path.exists(DATA):
            print('validation renders or originals missing: using the committed', os.path.relpath(DATA, ROOT))
            return read('gallery-data.js')
        sys.exit('no validation renders and no gallery-data.js; run tools/render_js.js first (see README)')
    from PIL import Image
    thumbs, fid = {}, {}
    for p in progs:
        src = os.path.join(ROOT, 'validation', 'js', p['id'] + '.bmp')
        im = Image.open(src).convert('RGB')
        im.thumbnail((256, 256), Image.LANCZOS)
        b = io.BytesIO()
        im.save(b, 'JPEG', quality=80, optimize=True)
        thumbs[p['id']] = 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
        if p['example']:
            o = find_orig(p['example'])
            mine = os.path.join(ROOT, 'validation', 'js2048' if p['size'] else 'js', p['id'] + '.bmp')
            if o and os.path.exists(mine):
                a, b2 = rgb(mine), rgb(o)
                if a.shape == b2.shape:
                    m = float((a == b2).all(axis=2).mean())
                    fid[p['id']] = {'file': os.path.basename(o), 'match': round(m, 6)}
                    print(f"{p['id']:9s} {m:.6f}  vs {os.path.basename(o)}")
    data = 'window.THUMBS=' + json.dumps(thumbs) + ';\nwindow.FIDELITY=' + json.dumps(fid) + ';\n'
    with open(DATA, 'w', encoding='utf-8') as f:
        f.write(data)
    return data


def main():
    data = gallery_data()
    core = read('js/engine.js') + '\n' + read('js/programs.js') + '\n' + read('js/bmp.js')
    html = read('template.html')
    for k, v in [('/*__CSS__*/', read('style.css')), ('/*__CORE__*/', core),
                 ('/*__WORKER__*/', read('js/worker.js')), ('/*__DATA__*/', data),
                 ('/*__APP__*/', read('app.js')), ('/*__LAB__*/', read('inspired.js'))]:
        assert html.count(k) == 1, k
        html = html.replace(k, v.replace('</script', '<\\/script'))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(html)
    print('wrote', os.path.relpath(OUT, ROOT), len(html) // 1024, 'KB')


if __name__ == '__main__':
    sys.exit(main())
