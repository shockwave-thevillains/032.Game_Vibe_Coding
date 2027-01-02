// Menyusun index.html satu file: src/page.html + src/core.js + three.js + src/game.js.
// Jalankan dari folder mana saja:  node games/kelereng-langit/build.mjs
// three.js r188 diambil dari salinan yang sudah ada di repo (games/parkir-jago-3d/vendor),
// atau dari THREE_PATH bila diisi. Pernyataan `export{...}` diubah jadi objek window.THREE.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const threePath = process.env.THREE_PATH || join(here, "..", "parkir-jago-3d", "vendor", "three.module.min.js");
let three = readFileSync(threePath, "utf8");

const m = three.match(/export\s*\{([^}]*)\};?\s*(\/\*[\s\S]*?\*\/\s*)?$/);
if (!m) throw new Error("export{...} tidak ditemukan di akhir three.module.min.js");
const pairs = m[1].split(",").map((p) => p.trim()).filter(Boolean).map((p) => {
  const mm = p.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
  if (!mm) throw new Error("bagian export tidak dikenal: " + p);
  return (mm[2] || mm[1]) + ":" + mm[1];
});
three = three.slice(0, m.index);
if (/\bimport\s*[{*("']|import\.meta/.test(three)) throw new Error("three.js masih punya import");
const threeScript = "/* three.js r188, MIT License, Copyright 2010-2026 three.js authors. Lihat LICENSES.txt */\n" +
  "window.THREE=(function(){\n" + three + "\nreturn{" + pairs.join(",") + "};})();";

const core = readFileSync(join(here, "src", "core.js"), "utf8");
const game = readFileSync(join(here, "src", "game.js"), "utf8");
for (const [name, txt] of [["three", threeScript], ["core", core], ["game", game]]) {
  if (/<\/script|<!--/i.test(txt)) throw new Error(name + " memuat </script atau <!--");
}
let html = readFileSync(join(here, "src", "page.html"), "utf8");
html = html.replace("/*CORE*/", () => core).replace("/*THREE*/", () => threeScript).replace("/*GAME*/", () => game);
writeFileSync(join(here, "index.html"), html);
console.log("index.html ditulis:", (html.length / 1024).toFixed(0), "KB,", pairs.length, "ekspor three.js");
