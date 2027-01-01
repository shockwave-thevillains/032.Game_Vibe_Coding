# Kelok Tenang

Game menyetir santai satu file HTML. Tanpa balapan dan tanpa garis akhir: mobil kecil menyusuri jalan desa yang terus terbentuk di depan, melewati bukit bunga, pesisir, dan padang salju, sementara langit bergerak dari sore ke senja, malam, lalu fajar.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa jaringan (three.js sudah disisipkan).
- Keyboard: `←` `→` setir, `↑` gas, `↓` rem, `Spasi` cruise (mobil menjaga lajur dan kecepatan sendiri, `↑` `↓` mengatur kecepatannya), `R` radio, `P` cat, `V` kamera, `M` suara, `H` sembunyikan tampilan, `Esc` jeda.
- HP: tombol ◀ ▶ untuk menyetir, ▲ ▼ untuk gas dan rem, tombol Cruise. Di HP cruise sudah menyala saat mulai.
- Radio tiga stasiun, semua dimainkan oleh kode (Web Audio): Teh Sore FM (lo-fi), Kotak Musik Nenek, Ombak Malam (ambient).
- Tujuh warna cat, tiga kamera (belakang, dekat, sinematik). Lalu lintas lajur kiri seperti di Indonesia.

## Struktur

```
src/page.html   HTML + CSS + elemen tampilan
src/core.js     logika murni: jalan, bioma, medan, palet langit, fisika mobil
src/game.js     dunia three.js, mobil, kamera, radio, masukan
build.mjs       menyusun index.html satu file (three.js r188 dari games/parkir-jago-3d/vendor)
index.html      hasil build, ini yang dimainkan
```

Ubah berkas di `src/`, lalu jalankan `node games/kelok-tenang/build.mjs`.

## Uji (node, tanpa browser)

```
node games/kelok-tenang/tests/core.test.js   # jalan, medan tidak menutupi aspal, cruise 20 km, langit
node games/kelok-tenang/tests/smoke.test.js  # index.html dengan DOM, WebGL, dan Web Audio tiruan, 12 menit menyetir
```
