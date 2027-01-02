# Benteng Awan

Game tower defense 3D satu file HTML. Makhluk badai menyerbu pulau-pulau yang melayang di atas awan. Bangun menara di pijakan batu di tepi jalan, tingkatkan, dan jaga batu inti sampai gelombang terakhir.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa jaringan (three.js sudah disisipkan).
- **HP**: ketuk pijakan batu yang bercahaya, pilih menara, ketuk sekali lagi untuk memasang. Geser untuk memutar kamera, cubit untuk zoom, dua jari untuk menggeser.
- **Laptop**: klik pijakan, tarik untuk memutar, roda tetikus untuk zoom, klik kanan atau Shift+tarik untuk menggeser. `Spasi` gelombang, `1`-`4` menara, `U` tingkatkan, `X` jual (dua kali), `T` ganti sasaran, `F` kecepatan, `Q`/`E` putar, `WASD` geser, `R` kamera awal, `Esc` jeda, `M` suara, `G` kualitas grafis.
- `?embed=1` menyembunyikan tautan "Semua game" supaya pas di bingkai `play.html`.

## Isi

- **3 pulau**: Pulau Embun (12 gelombang, satu jalan berkelok), Pulau Angin (15 gelombang, jalan memutar ke tengah), Pulau Petir (18 gelombang, dua gerbang badai). Pulau berikutnya terbuka setelah pulau sebelumnya dimenangkan. Bintang 1 sampai 3 menurut sisa nyawa, disimpan di browser.
- **Mode tanpa batas** di setiap pulau yang sudah terbuka: gelombang terus datang, rekor gelombang disimpan.
- **4 menara, masing-masing 3 level** dengan model yang berubah: Panah (cepat, kena udara), Meriam (ledakan area, tidak kena udara), Es (memperlambat semua di sekitar), Petir (melompat ke beberapa musuh, tembus zirah). Sasaran bisa diganti: terdepan, terkuat, terdekat. Jual kembali 70%.
- **6 musuh**: Kumbang Batu, Kepik Lari (cepat), Gumpal Lendir (membelah jadi dua), Burung Badai (terbang lurus ke inti dari awan badai), Kura Besi (berzirah), dan Raksasa Lumut (bos, 5 nyawa).
- Gelombang berikut terlihat sebelum dipanggil. Memanggil lebih awal memberi koin tambahan. Kecepatan 1×, 2×, 3×.
- Di belakang menu, bot memainkan pulau yang dipilih sebagai demo.

## Grafis

Pulau dibangun dari kode: permukaan dengan tekstur yang dilukis saat dimuat (rumput, bunga, jalan batu berpola sel, kolam), bibir rumput, batu bagian bawah berlapis yang meruncing, akar menggantung, bongkahan batu melayang, air terjun ke awan. Langit, lautan awan, gumpalan awan, pusaran gerbang, dan cahaya inti memakai shader sendiri. Musuh digambar dengan InstancedMesh per bagian tubuh (kaki, sayap, lengan bergerak), dengan bilah darah, kilat saat terkena, dan warna biru saat diperlambat. Partikel ledakan, asap, percikan, kilat petir berbentuk pita, gelombang es, getaran kamera.

Kualitas: Hemat (tanpa bayangan, tanpa rumput hias), Sedang (bayangan 1024, 1.600 rumpun rumput), Tinggi (bayangan 2048, 3.800 rumpun), Otomatis (Sedang di HP, Tinggi di komputer, turun satu tingkat bila rata-rata 3 detik lebih lambat dari sekitar 26 fps). Bila ada shader yang gagal dikompilasi, game pindah ke mode aman.

## Struktur

```
src/page.html   HTML + CSS + tampilan
src/core.js     logika murni: pulau, jalur, pijakan, menara, musuh, gelombang, koin, bot
src/game.js     three.js: pulau, model, efek, kamera, masukan, suara, tampilan
build.mjs       menyusun index.html satu file (three.js r188 dari games/parkir-jago-3d/vendor)
index.html      hasil build, ini yang dimainkan
```

Ubah berkas di `src/`, lalu jalankan `node games/benteng-awan/build.mjs`.

## Uji (node, tanpa browser)

```
node games/benteng-awan/tests/core.test.js   # pulau, gelombang, koin, zirah, es, membelah, keseimbangan dengan bot
node games/benteng-awan/tests/smoke.test.js  # index.html dengan DOM, WebGL2, Web Audio tiruan: demo, ketuk pijakan, bangun, kamera, satu kampanye penuh, tanpa batas, mode aman
xvfb-run -a python3 games/benteng-awan/tests/shader-check/compile.py /tmp/benteng-shaders.json   # kompilasi semua shader dengan Mesa
```
