#!/bin/bash
# Run every compiled original at the size of the surviving example BMPs.
cd "$(dirname "$0")"
OUT=../validation
run() { # name arch
  local b=$1 a=$2 d=$(mktemp -d)
  local args="1"; [ "$b" = DIBH ] && args="1 1280 1024"
  ( cd "$d" && /usr/bin/time -p "$OLDPWD/build/$b.$a" $args >/dev/null 2>"$d/time" )
  mkdir -p $OUT/c_$a
  mv "$d"/carpet*.bmp $OUT/c_$a/$b.bmp 2>/dev/null || echo "no output $b.$a"
  echo "$b.$a $(grep real $d/time)"
  rm -rf "$d"
}
export -f run; export OUT
ls build/*.arm | xargs -n1 basename | sed 's/\.arm$//' | grep -v DIBWREJ | \
  awk '{print $1" arm"; print $1" x86"}' | xargs -P 9 -n2 bash -c 'run "$0" "$1"'
