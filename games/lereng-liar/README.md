# Lereng Liar

Game 3D satu file HTML. Meluncur snowboard menuruni gunung bersalju yang terus terbentuk: meliuk di antara pinus dan batu, terbang dari landasan, putar dan salto di udara, lalu mendarat lurus. Skor naik dengan pengali kombo.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa jaringan (three.js sudah disisipkan).
- **Kejar Longsor**: tanpa batas. Longsor turun di belakangmu dan makin cepat. Jatuh atau terlalu banyak belok membuatmu lambat, dan longsor mendekat.
- **Sprint 90 Detik**: tanpa longsor, kumpulkan skor setinggi mungkin.
- Laptop: A/D atau ←/→ belok, Spasi lompat, S/↓/Shift merunduk. Di udara: A/D putar, W/S salto, tahan Spasi pegang papan. `Esc`/`P` jeda, `M` suara, `G` kualitas grafis.
- HP: geser jempol kiri untuk belok (di udara: putar dan salto, geser ke bawah untuk merunduk), tombol kanan Lompat (tahan = pegang), tombol Rendah.
- Mendarat: putaran harus mendekati kelipatan 180 derajat dan salto kelipatan 360. Miring sedikit = pendaratan goyang (poin separuh), miring jauh = jatuh.
- Skor: jarak, trik (putar 180 sampai 1440, salto depan/belakang, pegang papan, waktu melayang), gerbang bendera, kristal es, dan nyaris menabrak. Semua dikali pengali kombo (sampai x10) yang hilang bila jatuh atau terlalu lama tanpa aksi.
- Tiga misi acak tiap putaran (+500). Total poin membuka warna jaket baru. Rekor disimpan di browser.
- Langit berganti dari pagi, siang, sore, senja, malam berbintang, lalu fajar seiring jarak.
- Suara dan musik dibuat kode (Web Audio): angin, gesekan papan, dentum longsor, nada trik yang naik dengan kombo.
- `?embed=1` menyembunyikan tautan "Semua game" supaya pas di bingkai `play.html`.

## Grafis

Medan dibangun per potongan 64 m dari fungsi tinggi yang sama dengan logika game (lintasan berkelok, gundukan, zona mogul, dinding lembah). Salju memakai shader sendiri: pola garukan di lintasan, bercak kebiruan di luar lintasan, dan kilau butiran salju yang berubah dengan sudut pandang. Pinus dan batu low-poly bertopi salju digambar dengan InstancedMesh. Pemain tersusun dari kapsul yang dipose tiap bingkai (merunduk, condong saat belok, tangan memegang papan). Ada bayangan matahari, jejak papan di salju, semprotan salju dari tepi papan, awan longsor, salju turun, dan gunung di kejauhan.

Kualitas: Hemat (tanpa bayangan, medan lebih jarang), Sedang (bayangan 1024), Tinggi (bayangan 2048, medan paling rapat), dan Otomatis (Sedang di HP, Tinggi di komputer, turun satu tingkat bila rata-rata 3 detik lebih lambat dari sekitar 26 fps). Bila ada shader yang gagal dikompilasi, game pindah ke mode aman dengan bahan polos.

## Struktur

```
src/page.html   HTML + CSS + tampilan
src/core.js     logika murni: lintasan, benda, fisika papan, trik, skor, longsor, misi, pilot otomatis
src/game.js     three.js: medan, model, pemain, partikel, kamera, masukan, suara, tampilan
build.mjs       menyusun index.html satu file (three.js r188 dari games/parkir-jago-3d/vendor)
index.html      hasil build, ini yang dimainkan
```

Ubah berkas di `src/`, lalu jalankan `node games/lereng-liar/build.mjs`.

## Uji (node, tanpa browser)

```
node games/lereng-liar/tests/core.test.js    # medan, potongan lintasan, ollie, 360 mulus, 270 jatuh, longsor, sprint 90 dtk
node games/lereng-liar/tests/smoke.test.js   # index.html dengan DOM, WebGL2, Web Audio tiruan: menu, kontrol, trik, jeda, kualitas, dua mode penuh, mode aman
xvfb-run -a python3 games/lereng-liar/tests/shader-check/compile.py /tmp/lereng-shaders.json   # kompilasi semua shader dengan Mesa
node games/lereng-liar/tests/preview.js 8 /tmp/lereng.png endless   # gambar kasar adegan (rasterisasi CPU), untuk cek bentuk dan kamera
```

Uji ini memastikan logika, alur layar, dan shader jalan. Tampilan akhirnya tetap perlu dilihat di browser sungguhan.
