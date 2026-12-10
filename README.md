# Stryker Art

[Tim Stryker](https://en.wikipedia.org/wiki/Tim_Stryker)'s computer art, 1993–1995, running again in the browser from his own code,
plus a "Stryker-inspired" studio that imagines what he might make with today's tools.

**[Open the studio](https://chrislrobert.github.io/strykerart/)** in your browser. It is one
self-contained page, so you can also download [docs/index.html](docs/index.html) and double-click it.

## Who Tim Stryker was

[Tim Stryker](https://en.wikipedia.org/wiki/Tim_Stryker) (1954–1996) studied physics at Brown, co-wrote the game *Flash Attack* and the
arcade game *Aztarac*, and in 1985 founded [Galacticomm](https://en.wikipedia.org/wiki/The_Major_BBS), whose [Major BBS](https://en.wikipedia.org/wiki/The_Major_BBS) ran thousands of
bulletin-board systems. After stepping back from the company he turned to art. Between 1993
and 1995 he wrote a family of small C programs, each a different "recipe" of ripples, spheres,
lenses, perspective planes, fractals and ray-traced shells, and tuned them by hand to produce
the pictures he published as *Stryker Art*, in signed, numbered editions.

## What is here

### The faithful studio ("Stryker 1993–95")

A line-by-line JavaScript translation of his 33 working programs. It reproduces the
quirks of the 1990s Borland Turbo C compiler he used, including its random-number
generator and the way it turned numbers into colours, so the results match his.

- Gallery of all 33 pieces, grouped as Carpets, Planets & spheres, Weaves & lenses,
  Perspectives, Fractals and 3-D.
- Every value he tuned by hand is a control. "Tim's original" always returns to his exact values.
- Drag spheres and ripple sources on the picture; click to zoom into the fractals.
- Palette tools: borrow another piece's palette, shift, reverse, or animate it the way his
  "animatable" versions were meant to be shown.
- Optional edge smoothing (adaptive anti-aliasing). Turn it off to see his exact pixels.
- Save PNG or BMP at up to 6× his 1280×1024 size.
- Full-screen slideshow at the screen's full sharpness.

### The Stryker-inspired studio ("2026")

New work in his spirit, not his own: nine live pieces that run on the graphics card
(WebGL 2). Each one grows from one of his programs and uses his ripple sources and palettes:

| Piece | Grown from | What's new |
|---|---|---|
| Living Firestorm, Whirlpool in Motion, Aurora Weave | DIBB, DIBC | travelling waves, wandering sources, raking light; click to drop a stone |
| Glass Planets | DIBI | ray-traced floating spheres with shadows and glass; the pointer carries a lens |
| Lace Orbs | DIBV, DIB_orig | real 3-D pierced shells orbiting a sun; drag to turn |
| Endless Shoreline | DIBMAN | a continuous dive into the Mandelbrot coastline; click to steer |
| Breathing Julia | DIBFRAC2 | the Julia set slowly morphing; click to choose a shape |
| Kaleidoscope Flight, Golden Net Horizon in Flight | DIBS, DIBR | endless flights; the pointer steers |

**Evolve** shows nine live variations of a piece. Click your favourite and it breeds eight
more. Stills save as PNG up to 5120×4096 with 9× supersampling. The Slideshow button
plays a moving gallery of all nine pieces.

## Phones and tablets

Both studios work with touch. Tap replaces click, and dragging a finger steers the flights
or moves the Glass Planets lens. The faithful studio has larger drag handles and a Zoom out
button. On narrow screens the layout stacks as picture, gallery strip, then controls. Phones
skip the largest save sizes to avoid running out of memory. Needs a recent browser
(Safari 16.4+ for saving PNGs; WebGL 2 for the 2026 studio).

## How faithful is the port?

Each of Tim's surviving image files was compared pixel by pixel with the JavaScript output
at the same size:

| Result | Pieces |
|---|---|
| Pixel-identical | DIBB, DIBBANI, DIBC, DIBFRAC1, DIBFRAC2, DIBI, DIBIANI, DIBIP, DIBL, DIBM, DIBM50, DIBMAN, DIBN, DIBO, DIBP, DIBQ, DIBREJ2, DIBSJB, DIB4AD, DIBV (and its 2048×1638 TIF), DIB_orig |
| 99.97% or more | DIBCP, DIBK, DIBH, DIBCRATR, DIBJ, DIBX (TIF) |
| 98–99.6% | DIBW (TIF) 99.6%, DIBS 98.5%, DIBR 98.0% |

The few differences are one shade apart. They come from the 80-bit arithmetic of his PC's
math co-processor, which JavaScript's 64-bit numbers can't reproduce exactly. Three programs
have no surviving image (DIBT, DIBU, DIBRND). They were checked against his C code compiled
for x86. DIBWREJ.C is an abandoned draft that never compiled.

To prove the example images really came from these sources, the original C was also compiled
for x86 under Rosetta, which keeps the 80-bit precision. Its output matched his files exactly,
apart from 14 pixels across three images.

## Repository layout

```
docs/index.html        the built, self-contained studio (what people open)
web/                   source of the page
  template.html        page skeleton
  style.css
  app.js               faithful studio UI: gallery, controls, workers, saving, slideshow
  inspired.js          Stryker-inspired studio: WebGL 2 shaders, Evolve, living slideshow
  gallery-data.js      generated: thumbnails and fidelity figures
  js/engine.js         Turbo C emulation: Borland rand(), x87 helpers, loops, palettes
  js/programs.js       Tim's 33 programs, translated (each lists its source file and date)
  js/worker.js         renders rows in Web Workers
  js/bmp.js            BMP encoder
tools/
  build.py             assembles docs/index.html from web/
  render_js.js         renders any program with the JS port to BMP (Node)
  compare.py           pixel-by-pixel comparison of two BMP/TIF images
  prep_c.py, compat.h  make Tim's C compile with a modern compiler (copies; originals untouched)
  build_all.sh, run_all.sh   compile and run his C programs for reference output
originals/             Tim's original C sources, images and DOS build files, untouched
```

## Building

The page has no dependencies. After editing anything in `web/`:

```bash
python3 tools/build.py
```

This writes `docs/index.html`. If the validation renders and Tim's originals are present,
the gallery thumbnails and fidelity figures are regenerated (needs Pillow and NumPy).
Otherwise the committed `web/gallery-data.js` is reused.

### Re-running the validation

Tim's sources and images are in `originals/`. Set `STRYKER_ORIGINALS` to use another copy. Then run:

```bash
node tools/render_js.js validation/js                                    # JS port, 1280×1024
node tools/render_js.js validation/js2048 DIBV DIBW DIBX --size 2048x1638
tools/build_all.sh && tools/run_all.sh                                   # Tim's C, for reference (macOS, clang)
python3 tools/compare.py validation/js/DIBB.bmp originals/DIBB.bmp
```

## License

The code in this repository is licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE).

## Credits

The art and the original programs are by Tim Stryker (1954–1996). This port and the
Stryker-inspired studio were made in 2026 by Christopher Robert with Claude.
The faithful studio's piece titles were added for this edition. Tim knew them by their file
names, which are shown beside each title.
