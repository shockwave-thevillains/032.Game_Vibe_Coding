# Si Beliung

Game 3D satu file HTML. Kamu puting beliung kecil di sebuah pulau desa pesisir. Sedot apa saja yang lebih kecil darimu, dari daun kering dan ayam sampai mobil, rumah, pasar, dan kapal feri. Makin banyak yang tersedot, makin besar anginmu. Tiga angin saingan ikut berebut. Satu putaran 2 menit 30 detik, dan langit bergerak dari siang ke sore.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa jaringan (three.js sudah disisipkan).
- HP: sentuh dan geser di mana saja, tuas muncul di bawah jari.
- Laptop: WASD atau panah, atau tarik dengan mouse. `Esc`/`P` jeda, `M` suara, `G` kualitas grafis.
- Aturan: benda bisa disedot bila ukurannya tidak lebih besar dari anginmu. Benda besar menghalangi jalan sampai kamu cukup besar. Angin yang 1,2 kali lebih besar darimu mencuri 30% ukuranmu (lalu kamu kebal sebentar). Bila kamu yang lebih besar, kamu menelan angin saingan, dan ia muncul lagi di tempat lain.
- Bintang di akhir: 4 m, 8 m, dan 13 m. Rekor disimpan di browser.
- 28 jenis benda: daun kering, ember, ayam, bebek, pot bunga, kursi plastik, orang-orangan sawah, kambing, sepeda, motor, gerobak bakso, sapi, pohon pisang, mobil, pohon kelapa, pondok bambu, angkot, warung, perahu nelayan, truk, lumbung padi, rumah, menara air, pohon beringin, rumah joglo, mercusuar, pasar, kapal feri.
- Pulau: pasar di tengah, jalan kampung dan jalan lingkar, sawah, kebun, pantai berpohon kelapa, dermaga, mercusuar. Pulau yang sama dipakai selama halaman terbuka, berganti setiap kali dimuat ulang.
- Suara dibuat kode (Web Audio): angin yang makin berat saat membesar, nada sedot yang naik saat beruntun, suara ayam, bebek, kambing, sapi, dan klakson.
- `?embed=1` menyembunyikan tautan "Semua game" supaya pas di bingkai `play.html`.

## Grafis

Model low-poly dibangun dari bentuk dasar lalu digabung, satu InstancedMesh per jenis benda (sekitar 4.000 benda, satu draw call per jenis). Tanah memakai tekstur yang dilukis kode saat halaman dimuat (rumput, sawah berpematang, jalan bergaris, plaza berubin, pekarangan, pantai) ditambah butiran noise di shader. Laut memakai shader sendiri dengan garis pantai yang sama dengan logika game, buih di bibir pantai, dan kilau matahari. Puting beliung terdiri dari dua corong bershader (garis angin berputar, tepi lebih pekat), cincin debu, dan partikel puing yang dihitung di GPU.

Kualitas: Hemat (tanpa bayangan, tekstur tanah 1024, tanpa rumput hias), Sedang (bayangan 1024, 2.600 rumpun rumput), Tinggi (bayangan 2048, tekstur 2048, 6.500 rumpun rumput), dan Otomatis (Sedang di HP, Tinggi di komputer, turun satu tingkat bila rata-rata 3 detik lebih lambat dari sekitar 26 fps). Bila ada shader yang gagal dikompilasi di perangkat tertentu, game pindah ke mode aman dengan material polos.

## Struktur

```
src/page.html   HTML + CSS + tampilan
src/core.js     logika murni: pulau, penempatan benda, gerak, sedotan, saingan AI, ronde
src/game.js     three.js: model, tanah, laut, langit, puting beliung, masukan, suara, tampilan
build.mjs       menyusun index.html satu file (three.js r188 dari games/parkir-jago-3d/vendor)
index.html      hasil build, ini yang dimainkan
```

Ubah berkas di `src/`, lalu jalankan `node games/si-beliung/build.mjs`.

## Uji (node, tanpa browser)

```
node games/si-beliung/tests/core.test.js   # pantai, penempatan, sedot/halang, curi ukuran, keseimbangan 3 ronde bot
node games/si-beliung/tests/smoke.test.js  # index.html dengan DOM, WebGL2, dan Web Audio tiruan: menu, satu ronde penuh, jeda, kualitas, mode aman
xvfb-run -a python3 games/si-beliung/tests/shader-check/compile.py /tmp/beliung-shaders.json   # kompilasi semua shader dengan Mesa
```

Uji ini memastikan logika, alur layar, dan shader jalan. Tampilan akhirnya tetap perlu dilihat di browser sungguhan.
