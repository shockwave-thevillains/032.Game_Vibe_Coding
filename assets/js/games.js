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
 *   creator: "Claude",                       // AI yang membuat game, tampil di bawah judul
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
    creator: "Claude",
    isNew: true,
    needsKeyboard: true,
    prompt:
      "Make a cartoon kart race for two people on one keyboard, with the screen split down the middle. Player one uses WASD and player two uses the arrow keys. Build one short, twisty track with a jump and a shortcut, item boxes with three funny items, and drifting that gives a boost. Three laps, a countdown at the start and a podium at the end. Put it all in one HTML file. It should open in a browser with no setup and show the controls on screen.\n" +
      "\n" +
      "Iterasi 2:\n" +
      "coba balapannya vs ai di satu map aja, dan lawannya misal ada 5 atau 6"
  },
  {
    slug: "parkir-jago-3d",
    title: "Parkir Jago 3D",
    tags: ["otak", "skor"],
    url: "games/parkir-jago-3d/",
    thumb: "games/parkir-jago-3d/thumb.svg",
    color: "#BDE3FF",
    creator: "Claude",
    isNew: true,
    needsKeyboard: true,
    prompt:
      "sekarang buat game kedua, car parking simulator yang terdiri dari 100 level, dan buat se 3d mugnkin dengan mobil adalah manual, jadi ada kopling, rem, dan gas. gas tetap adakah tapi biasanya mobil manual kan cuma lepas kopling setengah sampai penuh aja udah jalan kan, jadi buat se real mungkin, dan untuk arah kamera buat supaya ada 3, yaitu dari atas, belakang agak atas dikit, sama di ruang kemudi setir kanan, yang bisa digerakkan pake mouse untuk lihat posisi perseneling dll. buat se real mungkin dengan 10 pilihan mobil manual, termasuk hell cat\n" +
      "\n" +
      "oh iya tambahkan pula pilihan mobil matic dengan pendekatan matic juga se real mungkin\n" +
      "\n" +
      "Iterasi 2:\n" +
      "nama asli"
  },
  {
    slug: "biliar-landak",
    title: "Biliar Landak",
    tags: ["skor", "berdua", "otak"],
    url: "games/biliar-landak/",
    thumb: "games/biliar-landak/thumb.svg",
    color: "#CDEBB0",
    creator: "Claude",
    isNew: true,
    prompt:
      "sekarang game selanjutnya\n" +
      "Make a pool game where the cue ball is a curled-up hedgehog and the table is a mossy clearing with a log frame. I drag back anywhere to aim and let go to roll him into a pile of berries, knocking them down burrows for points. A mole keeps moving one golden burrow that pays double. Losing the hedgehog down a hole costs me. Play a friend on one screen or a clever badger. Put it all in one HTML file that suits a thumb. It should open in a browser with no setup and show the controls on screen.\n" +
      "\n" +
      "Iterasi 2:\n" +
      "Ya, naikkan versinya (tampilan 3D, tembak lagi sampai tiga kali, Badger tingkat ketiga)"
  },
  {
    slug: "dino-run",
    title: "Dino Run",
    tags: ["cepat", "skor"],
    url: "games/dino-run/",
    thumb: "games/dino-run/thumb.png",
    color: "#7CE0A8",
    creator: "Gemini",
    isNew: true,
    prompt:
      "https://claudecodegames.com/game/dinosaur-game/\n" +
      "buat game kaya gini dan nanti masukkan ke repo tersebut"
  }
];
