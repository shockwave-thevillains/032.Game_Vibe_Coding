# Kelok Tenang

Game menyetir santai satu file HTML. Tanpa balapan dan tanpa garis akhir: mobil kecil menyusuri jalan desa yang terus terbentuk di depan, melewati bukit bunga, pesisir, dan padang salju, sementara langit bergerak dari sore ke senja, malam, lalu fajar.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa jaringan (three.js sudah disisipkan).
- Keyboard: `←` `→` setir, `↑` gas, `↓` rem, `Spasi` cruise (mobil menjaga lajur dan kecepatan sendiri, `↑` `↓` mengatur kecepatannya), `R` radio, `P` cat, `V` kamera, `M` suara, `H` sembunyikan tampilan, `G` kualitas grafis, `Esc` jeda.
- HP: tombol ◀ ▶ untuk menyetir, ▲ ▼ untuk gas dan rem, tombol Cruise. Di HP cruise sudah menyala saat mulai.
- Radio tiga stasiun, semua dimainkan oleh kode (Web Audio): Teh Sore FM (lo-fi), Kotak Musik Nenek, Ombak Malam (ambient).
- Tujuh warna cat, tiga kamera (belakang, dekat, sinematik). Lalu lintas lajur kiri seperti di Indonesia.

## Grafis (tahap 1)

- Mobil dibentuk dari permukaan superelips: badan membulat, kaca kabin, pilar, bumper dan lis krom, velg berjari, pelat "KT 27", interior, lampu yang menyala di malam hari. Catnya memakai clearcoat dan memantulkan langit.
- Rumput dan bunga rapat di kiri-kanan jalan, bergoyang tertiup angin. Pagar kayu, tiang listrik berkabel, rumah, lumbung, bal jerami, pohon besar, balon udara.
- Tiga lapis pegunungan jauh berkabut (bersalju di wilayah salju, turun ke laut di pesisir).
- Pasca-proses: bloom, tone mapping netral, sedikit hangat saat sore, vinyet. Medan dua tingkat detail (4 m dekat, 8 m jauh).
- Kamera belakang lebih rendah dan dekat.

Kualitas ada tiga tingkat, Hemat, Sedang, dan Tinggi, plus Otomatis. Otomatis mulai dari Sedang di HP dan Tinggi di komputer, lalu turun satu tingkat bila rata-rata 3 detik di bawah sekitar 26 fps. Pilihan disimpan di browser. Bila ada shader yang gagal dikompilasi di perangkat tertentu, game beralih sendiri ke mode aman (material polos, tanpa pasca-proses). Dunia dibangun sedikit demi sedikit tiap bingkai supaya tidak tersendat.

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
node games/kelok-tenang/tests/smoke.test.js  # index.html dengan DOM, WebGL, dan Web Audio tiruan, 12 menit menyetir, ganti kualitas, mode aman
```

Cek shader (butuh `xvfb-run` dan OpenGL Mesa, tanpa paket tambahan):

```
node games/kelok-tenang/tests/shader-check/capture.js
xvfb-run -a python3 games/kelok-tenang/tests/shader-check/compile.py /tmp/kelok-shaders.json
```

Ini hanya memastikan semua shader bisa dikompilasi dan ditautkan. Tampilan akhirnya tetap perlu dilihat di browser sungguhan.
