/*
 * Daftar game yang tampil di landing page.
 *
 * Tambahkan satu objek per game. Contoh:
 *
 * {
 *   slug: "lompat-bintang",                  // nama folder di games/
 *   title: "Lompat Bintang",                 // judul di kartu
 *   tags: ["cepat", "skor"],                 // cocokkan dengan id di CATEGORIES
 *   url: "games/lompat-bintang/",            // halaman game
 *   thumb: "games/lompat-bintang/thumb.png", // opsional, rasio 4:3
 *   color: "#FFE59A",                        // warna latar kartu bila tanpa thumb
 *   isNew: true,                             // tampilkan badge BARU
 *   featured: true,                          // opsional, tampil besar di hero (default: game terakhir)
 *   needsKeyboard: true,                     // opsional, tampilkan keterangan "Butuh keyboard"
 *   prompt: "Buat game platformer satu tombol ..." // opsional, tampil di bagian Resep
 * }
 *
 * Selama daftar kosong, halaman menampilkan kartu "Segera hadir".
 */
window.CATEGORIES = [
  { id: "semua", label: "Semua" },
  { id: "cepat", label: "Cepat 1 menit" },
  { id: "otak", label: "Asah otak" },
  { id: "skor", label: "Adu skor" },
  { id: "berdua", label: "Main berdua" }
];

window.GAMES = [
  {
    slug: "toast-vs-egg",
    title: "Toast vs Egg",
    tags: ["cepat", "berdua"],
    url: "games/toast-vs-egg/",
    thumb: "games/toast-vs-egg/thumb.png",
    color: "#FFE59A",
    isNew: true,
    needsKeyboard: true,
    prompt:
      "Make a cartoon kart race for two people on one keyboard, with the screen split down the middle. Player one uses WASD and player two uses the arrow keys. Build one short, twisty track with a jump and a shortcut, item boxes with three funny items, and drifting that gives a boost. Three laps, a countdown at the start and a podium at the end. Put it all in one HTML file. It should open in a browser with no setup and show the controls on screen.\n" +
      "\n" +
      "Iterasi 2:\n" +
      "coba balapannya vs ai di satu map aja, dan lawannya misal ada 5 atau 6"
  }
];
