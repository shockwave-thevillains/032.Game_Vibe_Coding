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
  { id: "berdua", label: "Main berdua" },
  { id: "santai", label: "Santai" }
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
  },
  {
    slug: "kelok-tenang",
    title: "Kelok Tenang",
    tags: ["santai"],
    url: "games/kelok-tenang/",
    thumb: "games/kelok-tenang/thumb.svg",
    color: "#FFC9A0",
    creator: "Claude",
    isNew: true,
    prompt:
      "Make a quiet driving game with no race and no finish. A small car follows an endless country road that builds itself ahead, through flower hills, coast and snow, while the sky moves from sunset to night. I can steer with the arrow keys or press one key for cruise control and just watch. Add a radio with soft tunes made in code and a few paint colors for the car. Put it all in one HTML file, with touch steering for a phone. It should open in a browser with no setup and show the controls on screen."
  },
  {
    slug: "star-vanguard",
    title: "Star Vanguard 3D",
    tags: ["cepat", "skor"],
    url: "games/star-vanguard/",
    thumb: "games/star-vanguard/thumb.png",
    color: "#8EA4FF",
    creator: "Gemini",
    isNew: true,
    prompt: "Coba lanjutkan buat game lain yg 3d dan menarik, coba buat space shooter"
  },
  {
    slug: "si-beliung",
    title: "Si Beliung",
    tags: ["skor"],
    url: "games/si-beliung/",
    thumb: "games/si-beliung/thumb.svg",
    color: "#BFE0F6",
    creator: "Claude",
    isNew: true,
    prompt: "Coba riset game baru yg menarik 3d yg bisa dibuat claude, dan buat game tersebut lalu push ke repo"
  },
  {
    slug: "kelereng-langit",
    title: "Kelereng Langit",
    tags: ["cepat", "skor"],
    url: "games/kelereng-langit/",
    thumb: "games/kelereng-langit/thumb.jpg",
    color: "#CFE4F8",
    creator: "Claude",
    isNew: true,
    prompt: "Buat 3 game lagi dengan grafik 3d, dan orang mau memainkannya"
  },
  {
    slug: "lereng-liar",
    title: "Lereng Liar",
    tags: ["cepat", "skor"],
    url: "games/lereng-liar/",
    thumb: "games/lereng-liar/thumb.png",
    color: "#CFE6FF",
    creator: "Claude",
    isNew: true,
    prompt: "Buat 3 game lagi dengan grafik 3d, dan orang mau memainkannya"
  },
  {
    slug: "benteng-awan",
    title: "Benteng Awan",
    tags: ["otak", "skor"],
    url: "games/benteng-awan/",
    thumb: "games/benteng-awan/thumb.svg",
    color: "#CFE8FF",
    creator: "Claude",
    isNew: true,
    prompt: "Buat 3 game lagi dengan grafik 3d, dan orang mau memainkannya"
  }
];
