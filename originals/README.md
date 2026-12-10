# Tim's originals

Tim Stryker's original files, exactly as they survive (dates preserved):

- `DIB*.C`: his 34 C sources (1993–1995). `DIBWREJ.C` is an abandoned draft that does not compile.
- `*.BMP`, `*.TIF`: his rendered images. `DIBWXMAS.TIF` is a Christmas variant of DIBW with no surviving source.
- `BCCDIB.BAT`: his build command (Borland Turbo C 3, `tcc -ml -f87 -K`).
- `DIB.EXE`, `DIB.OBJ`, `DIB.MAP`, `DIB.REJ`, `turboc.$ln`: compiler and linker leftovers from his DOS machine.

The files keep their DOS line endings and end-of-file markers. `tools/prep_c.py` makes
modern-compilable copies in `tools/build/`, and the files here are never modified.
