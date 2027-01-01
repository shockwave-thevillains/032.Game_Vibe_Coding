# Biliar Landak

Biliar satu file HTML. Bola putihnya landak yang meringkuk, mejanya lapangan lumut berbingkai batang kayu, dan yang dijatuhkan ke liang adalah beri.

- Buka `index.html` langsung di browser. Tanpa setup, tanpa file lain, tanpa jaringan.
- Kontrol: tarik ke belakang di mana saja pada meja, lalu lepas. Kembalikan jari ke titik awal untuk batal. Cocok untuk jempol di HP, bisa juga pakai mouse.
- Rasberi 1 poin, bluberi 2, beri hitam 3. Liang emas membayar ×2 dan dipindah tikus tanah setiap selesai tembakan.
- Landak masuk liang: −3 poin (tidak di bawah 0) dan giliran pindah. Memasukkan beri = main lagi.
- Mode: berdua di satu layar, atau lawan Badger (Santai atau Cerdik). Badger menyimulasikan puluhan sampai ratusan tembakan dengan fisika yang sama sebelum memilih.

## Uji (node, tanpa browser)

```
node games/biliar-landak/tests/core.test.js     # fisika, skor, tikus tanah, AI
node games/biliar-landak/tests/ui-smoke.test.js # alur layar dengan DOM dan canvas tiruan
```

Semua gambar dibuat dengan kode di canvas. Tidak ada aset pihak ketiga.
