# Biliar Landak

Biliar 3D dalam satu file HTML. Bola putihnya landak yang meringkuk, mejanya lapangan lumut berbingkai batang kayu, dan yang dijatuhkan ke liang adalah beri.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa file lain, tanpa jaringan.
- Kontrol: tarik ke belakang di mana saja pada meja, lalu lepas. Kembalikan jari ke titik awal untuk batal. Cocok untuk jempol di HP, bisa juga pakai mouse.
- Rasberi 1 poin, bluberi 2, beri hitam 3. Liang emas membayar ×2 dan dipindah tikus tanah setiap selesai tembakan.
- Memasukkan beri = tembak lagi, paling banyak tiga kali berturut-turut; setelah itu giliran pindah walau beri masuk.
- Landak masuk liang: −3 poin (tidak di bawah 0) dan giliran pindah.
- Mode: berdua di satu layar, atau lawan Badger: Santai, Cerdik, atau Juara. Badger menyimulasikan puluhan sampai ratusan tembakan dengan fisika yang sama sebelum memilih; Juara juga menguji ulang bidikan terbaiknya terhadap meleset kecil dan melihat satu tembakan ke depan.
- Tampilan 3D memakai three.js yang sudah tertanam di file. Bila WebGL tidak ada, atau lewat tombol Tampilan di menu, game memakai tampilan 2D.

## Struktur

- `index.html`: game lengkap. Bagian `<script id="core">` berisi fisika, aturan, dan AI; bagian `<script id="render3d">` adalah hasil bundel, jangan diedit langsung.
- `src/render3d.js`: sumber tampilan 3D. Setelah mengubahnya, jalankan `node games/biliar-landak/build.mjs` (butuh esbuild lewat npx) untuk menyisipkan ulang ke `index.html`.
- `vendor/three.module.min.js`: three.js r188 (MIT), lihat `LICENSES.txt`.

## Uji (node, tanpa browser)

```
node games/biliar-landak/tests/core.test.js      # fisika, skor, tembak lagi, tikus tanah, AI
node games/biliar-landak/tests/render3d.test.mjs # scene 3D, kamera, arah tarikan (tanpa GPU)
node games/biliar-landak/tests/ui-smoke.test.js  # alur layar 3D dan 2D dengan DOM tiruan
```

Semua gambar, model 3D, dan suara dibuat dengan kode. Satu-satunya komponen pihak ketiga adalah three.js.
