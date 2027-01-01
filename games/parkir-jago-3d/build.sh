#!/bin/sh
# Menggabungkan src/*.js dan three.js (vendor/) menjadi satu berkas game.js biasa (bukan modul),
# supaya index.html juga bisa dibuka langsung dari disk (file://).
# Butuh esbuild: npx esbuild@0.25 ... (atau esbuild yang sudah terpasang).
cd "$(dirname "$0")"
${ESBUILD:-npx --yes esbuild@0.25.12} src/main.js --bundle --format=iife --target=es2019 --legal-comments=none --outfile=game.js
