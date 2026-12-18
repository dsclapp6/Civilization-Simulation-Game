#!/bin/sh
# Downsample only the CC0 game texture inputs, preserving the high tier originals.
set -eu
cd "$(dirname "$0")/../public/textures/surface"
for size in 256 512; do
  mkdir -p "$size"
  for source in *.jpg; do
    convert "$source" -filter Lanczos -resize "${size}x${size}!" -strip -sampling-factor 4:4:4 -quality 86 "$size/$source"
  done
done
