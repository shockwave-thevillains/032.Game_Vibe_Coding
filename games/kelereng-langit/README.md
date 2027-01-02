# Kelereng Langit

Game 3D satu file HTML. Gelindingkan kelereng kaca di titian batu yang melayang di atas lautan awan. Kumpulkan permata, lompati celah, naiki papan yang bergerak, hindari palang putar dan pendorong, lalu masuk ke gerbang cahaya secepat mungkin.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa jaringan (three.js sudah disisipkan).
- HP: geser di mana saja untuk menggelinding (tuas muncul di bawah jari), tombol bulat kanan bawah untuk lompat.
- Laptop: WASD atau panah untuk menggelinding, `Spasi` lompat, `R` ulang level, `Esc`/`P` jeda, `M` suara, `G` kualitas grafis. Menarik dengan mouse juga bisa.
- 12 level dalam 3 dunia: Taman Pagi, Kebun Senja, Lentera Malam. Level berikut terbuka setelah level sebelumnya selesai.
- Tiap level punya 3 bintang: selesai, semua permata, dan di bawah target waktu. Waktu baru berjalan saat kelereng mulai bergerak.
- Bayangan rekor: kelereng tembus pandang mengulang lintasan terbaikmu (bisa dimatikan di menu).
- 6 kulit kelereng (Embun, Pelangi, Bara, Giok, Galaksi, Emas) terbuka dari jumlah bintang.
- Rintangan: celah, tanjakan, lintasan sempit, papan bolak-balik, lift, jembatan geser, palang putar (lompati), jamur pantul, papan pegas, papan dorong, lantai es, ubin rapuh, dan pendorong dari samping. Jatuh berarti kembali ke titik simpan terakhir.
- Kemajuan, rekor, dan bayangan rekor disimpan di browser (localStorage).
- `?embed=1` menyembunyikan tautan "Semua game" supaya pas di bingkai `play.html`.

## Grafis

Lintasan dibangun dari lempeng batu bersudut tumpul (tekstur batu lempeng buatan kode dengan normal map), pagar berpilar, dan batu gantung di bawahnya. Pulau terbang berpohon, lautan awan bershader, awan papan-iklan, langit bergradasi dengan matahari atau bintang. Kelereng memakai material clearcoat dengan pantulan langit.

Kualitas: Hemat (tanpa bayangan dan tanpa bloom), Sedang (bayangan 1024, bloom), Tinggi (bayangan 2048, bloom, tekstur 512), dan Otomatis (Sedang di HP, Tinggi di komputer, turun satu tingkat bila rata-rata 3 detik lebih lambat dari sekitar 30 fps). Bila ada shader yang gagal di perangkat tertentu, game pindah ke mode aman.

## Struktur

```
src/page.html   HTML + CSS + tampilan
src/core.js     logika murni: fisika kelereng, pembangun lintasan, 12 level, bot
src/game.js     three.js: tampilan level, kelereng, kamera, masukan, suara, menu
build.mjs       menyusun index.html satu file (three.js r188 dari games/parkir-jago-3d/vendor)
index.html      hasil build, ini yang dimainkan
thumb.jpg       gambar kartu, diambil dari render game
```

Ubah berkas di `src/`, lalu jalankan `node games/kelereng-langit/build.mjs`.

## Uji (node, tanpa browser)

```
node games/kelereng-langit/tests/core.test.js    # fisika dasar, lalu bot menyelesaikan 12 level tanpa jatuh dan di bawah target waktu
node games/kelereng-langit/tests/smoke.test.js   # index.html dengan DOM, WebGL2, dan Web Audio tiruan: menu, kontrol, level 1 sampai selesai, semua level, kualitas, mode aman
xvfb-run -a python3 games/kelereng-langit/tests/shader-check/compile.py /tmp/kelereng-shaders.json   # kompilasi semua shader dengan Mesa
```

Uji ini memastikan logika, alur layar, dan shader jalan. Tampilan akhirnya tetap perlu dilihat di browser sungguhan.
