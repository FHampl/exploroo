#!/bin/sh
# Load time from disk instead of memory: copies the pack past the file cache, then opens the copy once.
cd "$(dirname "$0")/.." || exit 1
for id in "$@"; do
  mkdir -p models/cold && python3 -I - "models/$id" models/cold <<'P'
import fcntl, os, sys
src, dst = sys.argv[1:]
for f in os.listdir(src):
    a, b = os.open(f"{src}/{f}", os.O_RDONLY), os.open(f"{dst}/{f}", os.O_WRONLY | os.O_CREAT | os.O_TRUNC)
    fcntl.fcntl(b, 48, 1)  # F_NOCACHE
    while chunk := os.read(a, 1 << 22): os.write(b, chunk)
    os.fsync(b); os.close(a); os.close(b)
P
  for n in cold again; do node --input-type=module -e "import{open}from'./lib/engines.mjs';const t=performance.now();open('$id','models/cold');console.log('$id $n',Math.round(performance.now()-t)+' ms')"; done
  rm -rf models/cold
done
