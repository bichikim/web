#!/usr/bin/env bash
set -euo pipefail

castline=apps/castline
output="$PWD/.vercel/output"
function_dir="$output/functions/api/castline-room.func"
mkdir -p "$function_dir"

pnpm --filter castline exec vite build preview --config preview/vite.config.mjs --emptyOutDir --outDir "$output/static"
pnpm --filter castline exec vite build preview \
  --config deploy/vercel/vite.config.mjs --ssr network/vercel.ts --emptyOutDir --outDir "$function_dir"
mv "$function_dir/vercel.js" "$function_dir/vercel.mjs"
printf '%s\n' '{"type":"module"}' > "$function_dir/package.json"
mkdir -p "$function_dir/node_modules/@typescript"
typescript_manifest="$(node -p "require('node:module').createRequire(process.cwd() + '/$castline/package.json').resolve('@typescript/typescript6/package.json')")"
upstream_manifest="$(node -p "require('node:module').createRequire(process.argv[1]).resolve('@typescript/old/package.json')" "$typescript_manifest")"
cp -R "$(dirname "$typescript_manifest")" "$function_dir/node_modules/@typescript/typescript6"
cp -R "$(dirname "$upstream_manifest")" "$function_dir/node_modules/@typescript/old"
cp "$castline/deploy/vercel/config.json" "$output/config.json"
cp "$castline/deploy/vercel/function.json" "$function_dir/.vc-config.json"
test -s "$output/static/index.html"
test -s "$output/static/effects.html"
test -s "$function_dir/vercel.mjs"
