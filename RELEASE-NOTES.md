Skyc v1.9.2 tersedia untuk Windows dan Android.

- Logo platform diperbaiki: Twitch Clips, Dailymotion, SnackVideo, dan Threads kini memakai logo resmi yang akurat.

Windows 64-bit: unduh Skyc_1.9.2_x64-setup.exe. Windows 32-bit: unduh Skyc_1.9.2_x86-setup.exe.
Android: unduh Skyc-v1.9.2.apk.


---

Skyc v1.9.1 tersedia untuk Windows dan Android.

- Platform: TikTok, Instagram, YouTube, Twitter/X, Spotify, Apple Music, Pinterest, Facebook, Threads, Pixiv, Bilibili, Reddit, Twitch Clips, Dailymotion, SnackVideo, dan TeraBox.
- Menghapus Douyin, Bandcamp, RedNote, dan kartu Bluesky yang tidak punya extractor.
- Twitch Clips dan SnackVideo dapat diunduh sebagai MP4; Dailymotion menyediakan metadata dan pratinjau video.
- Perbaikan rilis: fallback APK debug dan publish-always saat signing secret belum tersedia.
- Tombol utama pembaruan selalu "Update Now", termasuk untuk commit repo.
- Notice izin fork versi owner dikembalikan.

Windows 64-bit: unduh Skyc_1.9.1_x64-setup.exe. Windows 32-bit: unduh Skyc_1.9.1_x86-setup.exe.
Android: unduh Skyc-v1.9.1.apk.


---

Skyc v1.8.97 tersedia untuk Windows dan Android.

- Notifikasi galat yang sama tidak lagi menumpuk belasan; pesan identik cukup memperbarui yang sudah tampil, maksimal tiga sekaligus.
- Pratinjau gambar Pixiv kembali tampil (server gambar Pixiv menolak referer asing, sekarang dimuat tanpa referer).
- Label format unduhan dibersihkan dari sisa `&nbsp;` yang bocor dan membuat kartu meluber.

Windows 64-bit: unduh Skyc_1.9.1_x64-setup.exe dan jalankan installer. Untuk Windows 32-bit, pilih Skyc_1.9.1_x86-setup.exe.
Android: unduh Skyc-v1.9.1.apk. Catatan: APK v1.9.1 ter-build sebagai debug APK karena secret keystore belum terpasang di CI — jika gagal memasang di atas versi sebelumnya, hapus versi lama dulu sampai rilis bertanda tangan tetap tersedia.

---

Skyc v1.8.96 tersedia untuk Windows dan Android.

- YouTube, Facebook, Threads, Reddit, Pixiv, Bilibili, Bandcamp, dan Douyin kembali bisa diunduh.
- Skyc memeriksa isi setiap berkas sebelum menyimpannya. Halaman login, pesan galat, dan unduhan yang terpotong tidak lagi tersimpan sebagai video atau lagu.
- Berkas dengan nama yang sama tidak lagi saling menimpa. Yang baru diberi nomor, misalnya "Judul (2).mp4".
- Di Android 10 ke bawah, Skyc sekarang meminta izin penyimpanan sebelum mengunduh.
- Pembuat PDF kini ikut di dalam aplikasi, tidak lagi diambil dari internet.
- Demi keamanan, Skyc tidak lagi mengunduh pembaruan scraper sendiri. Perbaikan scraper sekarang datang lewat versi aplikasi baru.
- Kalau koneksi terputus, unduhan dicoba sampai tiga kali. Tombol Retry failed di panel unduhan mengulang semua unduhan yang gagal.
- Spotify dan Apple Music sekarang memberi cuplikan resmi sekitar 30 detik, karena lagu penuhnya dilindungi DRM. Pilihan FLAC dan 320kbps yang tidak berfungsi sudah dihapus.
- RedNote menolak semua tautan publik yang diuji, jadi unduhannya belum tentu berhasil.

Windows 64-bit: unduh Skyc_1.8.96_x64-setup.exe dan jalankan installer. Untuk Windows 32-bit, pilih Skyc_1.8.96_x86-setup.exe.
Android: unduh Skyc-v1.8.96.apk. Hapus Skyc versi lama dulu, karena kunci tanda tangannya berganti. Berkas yang sudah diunduh tetap ada, tetapi riwayat di dalam aplikasi ikut terhapus. Ini cukup sekali. Pembaruan berikutnya langsung terpasang di atas versi ini.
