# Parkir Jago 3D

Simulator parkir 3D di browser. 100 level, 10 mobil manual (kopling, rem, gas, gigi) dan 5 mobil matic (AT dan CVT dengan torque converter), serta tiga kamera: atas, belakang agak tinggi, dan kabin setir kanan yang bisa menoleh dengan mouse.

## Struktur

```
index.html      halaman game (menu, HUD, layar)
style.css       gaya halaman
game.js         hasil gabungan src/ + three.js, dimuat sebagai skrip biasa (jalan juga dari file://)
src/cars.js     data mobil (perkiraan spesifikasi, rasio gigi pendekatan)
src/physics.js  mesin, kopling gesek, girboks, torque converter, rem, gerak kinematik
src/levels.js   pembuat 100 level, tabrakan, cek parkir
src/model.js    model mobil low-poly buatan sendiri, termasuk kabin, pedal, tuas, setir
src/world.js    adegan 3D dari data level
src/audio.js    suara mesin sintetis dan sensor parkir
src/main.js     loop game, kamera, input, HUD, menu, simpan progres (localStorage)
vendor/         three.js r188 (MIT), dipakai saat membangun game.js
tests/          uji node: fisika dan kelayakan level
```

## Mengubah kode

Edit berkas di `src/`, lalu bangun ulang `game.js`:

```
./build.sh
```

Skrip ini memakai esbuild lewat `npx`. Uji tanpa browser:

```
node tests/fisika.test.js
node tests/level-bisa-diselesaikan.test.js brio-rs-mt 1-100
```

Uji kedua menjalankan perencana jalur kinematik (hybrid A*) untuk membuktikan tiap level bisa diselesaikan dengan ukuran dan radius putar mobil tersebut. Perencana ini mengabaikan dinamika mesin, jadi lolos uji berarti secara geometri bisa, bukan berarti mudah.

## Catatan merek

Nama model dan merek mobil milik pemiliknya masing-masing. Game ini tidak berafiliasi dengan, atau didukung oleh, pabrikan mana pun. Model 3D dibuat sendiri tanpa logo atau emblem, dan angka spesifikasi adalah perkiraan.
