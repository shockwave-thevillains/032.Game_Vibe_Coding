# 032 · Game Vibe Coding

Landing page untuk kumpulan game browser yang dibuat dengan vibe coding bersama AI. Arah desain: **cerah dan ramah** (instant play, tombol besar, ramah HP).

## Struktur

```
index.html            halaman utama
assets/css/style.css  gaya halaman
assets/js/games.js    daftar game dan kategori (edit di sini)
assets/js/main.js     render kartu, filter, tombol game acak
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

## Kerja bersama agen AI

Aturan untuk agen AI (Antigravity, Claude, dan lainnya) ada di [`AGENTS.md`](AGENTS.md): Antigravity bekerja di branch `antigravity` dan mengajukan PR ke `main`, yang ditinjau dan di-merge Claude.

## Menambah game

1. Buat folder `games/<slug>/` berisi `index.html` game tersebut (dan `thumb.png` rasio 4:3 bila ada).
2. Tambahkan satu entri di `window.GAMES` pada `assets/js/games.js`. Contoh format ada di komentar file itu.
3. Isi `prompt` dengan prompt awal game supaya tampil di bagian "Resep di balik tiap game".

Selama `GAMES` masih kosong, halaman menampilkan kartu "Segera hadir".

## Publikasi lewat GitHub Pages

Settings › Pages › Source: **Deploy from a branch**, pilih `main` dan folder `/ (root)`.
