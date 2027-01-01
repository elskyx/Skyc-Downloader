<p align="center">
  <img src="public/logo.svg" width="112" height="112" alt="Skyc Official Logo" />
</p>

<h1 align="center">Skyc Downloader</h1>

<p align="center">
  <strong>Save anything, From anywhere.</strong>
</p>

<p align="center">
  <em>Universal, Zero-Cloud, Client-Side Media Downloader for Android, Windows Desktop & CLI</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-v1.8.97-D97757?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/Platform-Android%20%7C%20Windows%20%7C%20CLI-191918?style=flat-square" alt="Platform">
  <img src="https://img.shields.io/badge/Theme-Claude%20Editorial-F4F3EE?style=flat-square&labelColor=191918&color=D97757" alt="Theme">
  <img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License">
</p>

Simpan dan unduh video tanpa tanda air (*no watermark*), foto resolusi tinggi, serta audio MP3 dari 16 platform langsung dari perangkat **Android**, **Windows Desktop**, maupun **Terminal CLI** Anda. Dirancang dengan antarmuka hangat bergaya **Claude**, tanpa akun, tanpa iklan, dan berjalan di sisi klien (*client-side*).

---

## 🚀 Cara Penggunaan

Menyimpan media dengan **Skyc** hanya membutuhkan tiga langkah sederhana:

1. **Salin Tautan (*Copy Link*)**: Salin tautan video, foto, atau musik dari aplikasi favorit Anda (TikTok, Instagram, YouTube, Spotify, X/Twitter, dll.).
2. **Buka Skyc**: Skyc secara otomatis mendeteksi tautan dari *clipboard* Anda dan langsung menganalisisnya. Pada perangkat Android, Anda juga cukup menekan tombol **Share (Bagikan)** di aplikasi mana pun lalu memilih **Skyc** untuk mengunduh lewat *overlay* cepat tanpa berpindah aplikasi.
3. **Unduh (*Download*)**: Pilih kualitas yang diinginkan (video HD tanpa *watermark*, audio MP3, galeri foto, atau gabungkan ke PDF) lalu ketuk **Download**. Media langsung tersimpan rapi di folder perangkat Anda:
   - **Windows**: `Videos\Skyc` (Video), `Music\Skyc` (Audio), `Pictures\Skyc` (Foto/PDF). Anda juga dapat membuka folder langsung dari menu Riwayat.
   - **Android**: `Internal Storage/Movies/Skyc`, `Music/Skyc`, atau `Pictures/Skyc` (langsung terindeks di Galeri / MediaStore).

---

## 📥 Paket Instalasi & Unduhan

Seluruh paket instalasi siap pakai tersedia di halaman **GitHub Releases** dan **npm**:

| Platform | Paket Tersedia | Metode Instalasi |
| :--- | :--- | :--- |
| **Android (Universal / x64)** | [**`Skyc-v1.8.97.apk`**](https://github.com/elskyx/Skyc-Downloader/releases/download/v1.8.97/Skyc-v1.8.97.apk) | [Unduh Langsung APK](https://github.com/elskyx/Skyc-Downloader/releases/download/v1.8.97/Skyc-v1.8.97.apk) *(Sideload)* |
| **Windows Desktop (64-bit x64)** | [**`Skyc_1.8.97_x64-setup.exe`**](https://github.com/elskyx/Skyc-Downloader/releases/download/v1.8.97/Skyc_1.8.97_x64-setup.exe) / [**`.msi`**](https://github.com/elskyx/Skyc-Downloader/releases/download/v1.8.97/Skyc_1.8.97_x64.msi) | [Unduh Installer .exe](https://github.com/elskyx/Skyc-Downloader/releases/download/v1.8.97/Skyc_1.8.97_x64-setup.exe) *(NSIS / WiX)* |
| **Windows Desktop (32-bit x86)** | [**`Skyc_1.8.97_x86-setup.exe`**](https://github.com/elskyx/Skyc-Downloader/releases/tag/v1.8.97) | Tersedia di [GitHub Releases](https://github.com/elskyx/Skyc-Downloader/releases/tag/v1.8.97) |
| **CLI (Terminal)** | [`npx @elskyx/skyc`](https://www.npmjs.com/package/@elskyx/skyc) | Jalankan via Node.js / npm (`skyc <URL>`) |

---

## 💻 Skyc CLI (Terminal)

Lebih suka menggunakan baris perintah di Command Prompt, PowerShell, atau Linux? **Skyc** tersedia sebagai paket terminal interaktif yang ditenagai oleh `@clack/prompts`:

```bash
# Jalankan interaktif tanpa instalasi global
npx @elskyx/skyc

# Unduh tautan secara langsung
npx @elskyx/skyc <URL>

# Unduh aliran audio saja (MP3)
npx @elskyx/skyc <URL> -a

# Gabungkan album foto langsung menjadi dokumen PDF
npx @elskyx/skyc <URL> -p
```

Atau instal secara global:

```bash
npm install -g @elskyx/skyc
skyc
```

---

## ✨ Fitur Utama

- **Dukungan 16 Platform**: Unduh media bebas tanda air dari TikTok, Instagram, YouTube, Twitter/X, Spotify, Apple Music, Pinterest, Facebook, Threads, Bandcamp, Pixiv, Bilibili, Douyin, RedNote (Xiaohongshu), Reddit, dan TeraBox. Lagu penuh di Spotify dan Apple Music dilindungi DRM, jadi dari keduanya Skyc hanya menyimpan cuplikan resmi sekitar 30 detik.
- **Desain Hangat Bergaya Claude**: Antarmuka bersih dan nyaman di mata dengan palet *Warm Parchment* (`#F4F3EE`), *Warm Obsidian* (`#191918`), dan aksen *Terracotta* (`#D97757`).
- **Tanpa Kode dari Internet**: *Scraper* ikut di dalam aplikasi; Skyc tidak pernah mengunduh kode lalu menjalankannya. Saat sebuah platform mengubah strukturnya, perbaikannya datang lewat versi aplikasi baru yang Anda pasang sendiri.
- **Unduhan Paralel Berkecepatan Tinggi**: Mengunduh *playlist* musik, album, dan galeri foto *carousel* secara bersamaan hingga 5 *worker thread* paralel.
- **Menu *Quick Save* Android**: Unduh video langsung dari menu *Share* Android melalui tampilan *overlay* ringan tanpa meninggalkan aplikasi yang sedang dibuka.
- **Konversi Foto ke PDF Instan**: Gabungkan postingan multi-foto menjadi satu dokumen PDF menggunakan `pdf-lib` untuk dibaca secara luring.
- **Arsitektur Klien Terdesentralisasi (Zero Skyc Backend)**: Skyc tidak memiliki server backend, database terpusat, pelacak analitik, maupun server proxy perantara milik Skyc. Sebagian besar platform dibaca langsung dari situs resminya. YouTube, TikTok, X, dan TeraBox memakai layanan pihak ketiga (Convert1s, TikWM, FxTwitter, dan Sechno), dan beberapa platform lain memakai layanan cadangan kalau halaman resminya tidak terbaca, jadi tautan yang Anda unduh terkirim ke layanan itu. Untuk YouTube, Anda dapat memakai instance Cobalt milik sendiri lewat menu **Settings**.
- **Berkas Diperiksa Sebelum Disimpan**: Skyc mengenali isi berkas dari byte pertamanya. Halaman login, pesan galat, atau unduhan yang terputus tidak pernah disimpan sebagai video.

---

## 🛠️ Tumpukan Teknologi & Kompilasi dari Sumber (*Build from Source*)

- **Frontend**: Vanilla JavaScript (ES6+), HTML5, CSS3 Modular (Tema Claude), `pdf-lib`
- **Android Runtime & Native HTTP**: CapacitorJS + Java + `OkHttp` (`DownloadForegroundService` & `ShareActivity`)
- **Windows Desktop Runtime & Native HTTP**: Tauri v2 (Rust) + `Reqwest`
- **Scraper Engine & Bundler**: `Axios`, `Cheerio`, & `esbuild`

### Langkah Kompilasi Lokal

1. Kloning repositori dan instal dependensi:
   ```bash
   git clone https://github.com/elskyx/Skyc-Downloader.git
   cd Skyc-Downloader
   npm install
   ```
2. Kompilasi bundel *scraper* beserta manifest SHA256:
   ```bash
   npm run build:scrapers
   ```
3. Jalankan atau bangun untuk platform target:
   - **Android (Android Studio / Gradle)**: `npm run android:dev` atau `npm run android:apk`
   - **Windows Desktop (Tauri v2)**: `npm run windows:dev` atau `npm run windows:build`
4. Uji perubahan Anda:
   - `npm test` menguji ke-16 platform dengan contoh jawaban tiruan, tanpa internet.
   - `npm run check:platforms` mengecek platform aslinya. Cukup sekali sehari.

Tanda tangan APK rilis dijelaskan di [`docs/android-signing.md`](docs/android-signing.md).

---

## 🎨 Sistem Desain & Arsitektur UI

Skyc Downloader mengadopsi sistem desain studio profesional yang terdokumentasi dalam [`design-system/skyc-downloader/MASTER.md`](design-system/skyc-downloader/MASTER.md):

- **Palet Warna Harmonis**: Permukaan *Warm Parchment* (`#FAF9F5` / `#F4F3EE`) untuk Mode Terang dan *Deep Claude Obsidian* (`#141413` / `#0C0C0B`) untuk Mode Gelap dengan aksen inti *Terracotta* (`#D97757`) dan *Gemini Cobalt* (`#2E5B88`).
- **Komponen Rekayasa Desain 21st.dev & Radix UI**: Dilengkapi pustaka komponen modern di direktori `components/ui` (`dialog`, `label`, `button`, `badge`, `dropdown-menu`, `popover`, `select`, `navigation-menu`, `scroll-area`, `tilted-grid-hero`, `halftone-wordmark-footer`).
- **Aksesibilitas Penuh (WCAG 2.4.7)**: Kontras tinggi, indikator *focus-visible* terstandarisasi untuk navigasi keyboard, target sentuh mobile minimal 44×44px, dan dukungan *reduced-motion*.

---

## 📄 Lisensi & Atribusi

Proyek `elskyx/Skyc-Downloader` merupakan perangkat lunak sumber terbuka berlisensi **GNU General Public License v3.0 (GPL-3.0)** (lihat [`LICENSE`](LICENSE)) yang mengadaptasi arsitektur dari [coflyn/Mori](https://github.com/coflyn/Mori).

## Branding & Official Releases

Kode sumber proyek ini dapat di-fork, disalin, dan didistribusikan ulang sesuai ketentuan GPL-3.0. Untuk penggunaan nama/merek resmi **Skyc / ELSKYX / Zennn Dev** atau distribusi sebagai rilis resmi, silakan hubungi Rizky Dwi Putra Piliang (Telegram `@elskyyyx` atau Instagram `@zennndev.id`).

