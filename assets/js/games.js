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

window.GAMES = [];
