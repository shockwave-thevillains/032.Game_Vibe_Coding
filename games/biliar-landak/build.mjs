// Membundel src/render3d.js + three.js (vendor/) dengan esbuild, lalu menyisipkan hasilnya
// ke <script id="render3d"> di index.html. Hasil akhirnya tetap satu file HTML mandiri.
//   node games/biliar-landak/build.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(mkdtempSync(join(tmpdir(), "biliar-")), "render3d.js");
const esbuild = process.env.ESBUILD ? process.env.ESBUILD.split(" ") : ["npx", "--yes", "esbuild@0.25.12"];
execFileSync(esbuild[0], [...esbuild.slice(1), join(here, "src/render3d.js"), "--bundle", "--minify", "--format=iife",
  "--global-name=BiliarRender3D", "--target=es2019", "--legal-comments=none", "--outfile=" + out], { stdio: "inherit" });
let js = readFileSync(out, "utf8").trim().replace(/<\/(script)/gi, "<\\/$1");
const banner = "/* three.js r188 (MIT, (c) 2010-2026 three.js authors) + tampilan 3D Biliar Landak. Dibuat oleh build.mjs dari src/render3d.js, jangan diedit langsung. */\n";
const file = join(here, "index.html");
const html = readFileSync(file, "utf8");
const re = /(<script id="render3d">)[\s\S]*?(<\/script>)/;
if (!re.test(html)) throw new Error('penanda <script id="render3d"> tidak ditemukan');
writeFileSync(file, html.replace(re, (m, a, b) => a + "\n" + banner + js + "\n" + b));
console.log("render3d disisipkan: " + Math.round(js.length / 1024) + " KB");
