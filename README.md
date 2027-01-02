# 032 · Game Vibe Coding

Landing page untuk kumpulan game browser yang dibuat dengan vibe coding bersama AI. Tata letak portal: sidebar kategori, top bar dengan pencarian dan tombol game acak, baris kartu yang bisa digeser, aksen biru neon.

## Struktur

```
index.html            halaman utama
assets/css/style.css  gaya halaman
assets/js/games.js    daftar game dan kategori (edit di sini)
assets/js/main.js     render kartu, filter, tombol game acak
play.html             halaman pemain: game dalam bingkai + tombol layar penuh
assets/js/play.js     logika halaman pemain (play.html?g=<slug>)
games/<slug>/         satu folder per game
```

Ada dua tema, terang dan gelap. Tombol di header menggantinya, pilihan disimpan di browser, dan kunjungan pertama mengikuti pengaturan tema perangkat.

Tanpa build step dan tanpa dependensi. Cukup buka `index.html`, atau jalankan server lokal:

```
python3 -m http.server 8000
```

lalu buka http://localhost:8000.

## Daftar game

| Game | Folder | Cara main |
|---|---|---|
| Toast vs Egg | `games/toast-vs-egg/` | Balap kart 3D, solo melawan 6 AI atau berdua di satu keyboard. Butuh keyboard, belum bisa di HP. |
| Parkir Jago 3D | `games/parkir-jago-3d/` | Simulator parkir 3D, 100 level, 10 mobil manual (kopling, rem, gas) dan 5 matic, kamera atas, belakang, dan kabin setir kanan. Butuh keyboard, belum bisa di HP. |
| Biliar Landak | `games/biliar-landak/` | Biliar 3D di meja lumut berbingkai batang kayu: landak meringkuk jadi bola putih, tarik ke belakang di mana saja lalu lepas. Liang emas bernilai ganda dipindah tikus tanah, tembak lagi sampai tiga kali, landak masuk liang −3. Berdua di satu layar atau lawan badger (Santai, Cerdik, Juara). Bisa di HP, ada tampilan 2D cadangan. |
| Dino Run | `games/dino-run/` | Lari dinosaurus low-poly dengan mode Tanpa Batas & Lintasan Hari Ini, 6 dinosaurus yang bisa dibuka, dan kontrol keyboard maupun layar sentuh HP. |
| Kelok Tenang | `games/kelok-tenang/` | Menyetir santai 3D tanpa garis akhir di jalan desa yang terus terbentuk: bukit bunga, pesisir, padang salju, langit sore sampai malam. Cruise untuk sekadar menonton, radio berlagu buatan kode, 7 warna cat. Bisa di HP. |
| Star Vanguard 3D | `games/star-vanguard/` | Penembak antariksa 3D WebGL: gelombang drone, asteroid, & Bos Dreadnought tiap 3 gelombang, 3 pesawat yang bisa dibuka, Barrel Roll, EMP Nova, serta kontrol keyboard/mouse dan layar sentuh HP. |
| Si Beliung | `games/si-beliung/` | Puting beliung 3D di desa pesisir: sedot benda yang lebih kecil, tumbuh dari seukuran ayam sampai bisa menelan pasar dan kapal feri, rebut posisi dengan 3 angin saingan dalam 2,5 menit. Geser di mana saja di HP, WASD atau panah di laptop. |
| Kelereng Langit | `games/kelereng-langit/` | Kelereng kaca 3D menggelinding di titian batu melayang di atas awan: 12 level dalam 3 dunia (pagi, senja, malam), celah, papan bergerak, palang putar, jamur pantul, papan pegas, es, ubin rapuh, pendorong. 3 bintang per level, bayangan rekor, 6 kulit kelereng. Geser di mana saja + tombol lompat di HP, WASD/panah + Spasi di laptop. |
| Lereng Liar | `games/lereng-liar/` | Snowboard 3D menuruni gunung yang terus terbentuk: belok di antara pinus dan batu, terbang dari landasan, putar 180 sampai 1440, salto, pegang papan, lalu mendarat lurus. Kejar Longsor tanpa batas atau Sprint 90 detik, kombo sampai x10, misi acak, jaket yang bisa dibuka. Bisa di HP. |
| Benteng Awan | `games/benteng-awan/` | Tower defense 3D di pulau melayang: bangun Panah, Meriam, Es, dan Petir di pijakan batu, masing-masing 3 level, tahan gelombang kumbang, kepik, gumpal yang membelah, burung badai yang terbang lurus ke inti, kura berzirah, dan Raksasa Lumut. 3 pulau (12, 15, 18 gelombang) dengan bintang, mode tanpa batas, kecepatan 3×. Ketuk dan cubit di HP. |

## Kerja bersama agen AI

Aturan untuk agen AI (Antigravity, Claude, dan lainnya) ada di [`AGENTS.md`](AGENTS.md): Antigravity bekerja di branch `antigravity` dan mengajukan PR ke `main`, yang ditinjau dan di-merge Claude.

## Menambah game

1. Buat folder `games/<slug>/` berisi `index.html` game tersebut (dan `thumb.png` rasio 4:3 bila ada).
2. Tambahkan satu entri di `window.GAMES` pada `assets/js/games.js`. Contoh format ada di komentar file itu.
3. Isi `prompt` dengan prompt awal game supaya tampil di bagian "Resep di balik tiap game".

Selama `GAMES` masih kosong, halaman menampilkan kartu "Segera hadir".

## Publikasi lewat GitHub Pages

Settings › Pages › Source: **Deploy from a branch**, pilih `main` dan folder `/ (root)`.

## Catatan merek

Parkir Jago 3D memakai nama model mobil asli. Nama dan merek tersebut milik pemiliknya masing-masing, dan game ini tidak berafiliasi dengan, atau didukung oleh, pabrikan mana pun. Model 3D mobil dibuat sendiri tanpa logo, dan angka spesifikasi adalah perkiraan.
