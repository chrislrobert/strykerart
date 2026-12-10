#!/bin/bash
# Build adapted copies of every original DIB*.C for arm64 (64-bit double)
# and x86_64 under Rosetta (80-bit long double, like the original x87 build).
cd "$(dirname "$0")"
# Tim's sources: $STRYKER_ORIGINALS, else ../originals, else the folder beside this repo
SRC="${STRYKER_ORIGINALS:-../originals}"
[ -d "$SRC" ] || SRC="../../Original sources"
[ -d "$SRC" ] || { echo "Tim's original DIB*.C files not found; set STRYKER_ORIGINALS"; exit 1; }
mkdir -p build
for f in "$SRC"/DIB*.C; do
  b=$(basename "$f" .C)
  python3 prep_c.py "$f" build/$b.c || { echo "prep fail $b"; continue; }
  clang -O2 -w -funsigned-char -I. build/$b.c -o build/$b.arm -lm 2>build/$b.err || echo "arm compile fail $b"
  clang -arch x86_64 -O2 -w -funsigned-char -I. build/$b.c -o build/$b.x86 -lm 2>>build/$b.err || echo "x86 compile fail $b"
done
