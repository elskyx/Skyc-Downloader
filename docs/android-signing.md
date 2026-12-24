# Kunci penandatanganan APK

Android hanya mau memasang pembaruan kalau kuncinya sama dengan aplikasi yang sudah terpasang. Sampai v1.8.95, APK Skyc ditandatangani dengan kunci debug dari server build, yang berganti di setiap rilis, jadi pengguna harus menghapus aplikasi lama dulu. Dengan satu kunci tetap, pembaruan langsung terpasang di atas versi lama.

Langkah di bawah cukup dilakukan sekali.

## 1. Buat kunci

`keytool` ikut terpasang bersama Java. Perintah pertama mencarinya, perintah kedua menanyakan kata sandi baru lalu membuat kuncinya:

```powershell
$keytool = Get-ChildItem "C:\Program Files\Java", "C:\Program Files\Android" -Recurse -Filter keytool.exe -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
```

```powershell
& $keytool -genkeypair -keystore "$HOME\skyc-release.p12" -storetype PKCS12 -alias skyc -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Skyc"
```

Alias harus `skyc`, karena `android/app/build.gradle` memakai nama itu. Kalau setelah itu ditanya kata sandi untuk `<skyc>`, tekan Enter supaya sama dengan kata sandi pertama.

## 2. Simpan salinannya

Simpan `skyc-release.p12` dan kata sandinya di dua tempat aman, misalnya pengelola kata sandi dan drive terpisah. Jangan masukkan ke repositori. Kalau kunci ini hilang, semua pengguna harus menghapus lalu memasang ulang Skyc.

## 3. Isi secret GitHub

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\skyc-release.p12")) | gh secret set ANDROID_KEYSTORE_BASE64 --repo elskyx/Skyc-Downloader
```

```powershell
gh secret set ANDROID_KEYSTORE_PASSWORD --repo elskyx/Skyc-Downloader
```

Perintah kedua menanyakan kata sandi kunci. Tanpa kedua secret ini, pembuatan APK di `release.yml` berhenti dengan pesan yang jelas dan tidak ada rilis yang diterbitkan.

## Untuk pengguna lama

Kunci v1.8.95 dan sebelumnya tidak bisa dipakai lagi. Pada rilis pertama dengan kunci tetap, pengguna Android perlu menghapus Skyc sekali lalu memasang versi baru. Berkas yang sudah diunduh tetap ada, tetapi riwayat di dalam aplikasi ikut terhapus. Tulis ini di catatan rilisnya.

## Membuat APK rilis di komputer sendiri

Ini tidak wajib, karena GitHub Actions sudah membuat APK rilisnya. Kamu perlu JDK 17 (`JAVA_HOME`) dan Android SDK (`ANDROID_HOME`).

```powershell
$env:SKYC_KEYSTORE_FILE = "$HOME\skyc-release.p12"
$env:SKYC_KEYSTORE_PASSWORD = [Net.NetworkCredential]::new("", (Read-Host "Kata sandi kunci" -AsSecureString)).Password
npm run android:sync
cd android
.\gradlew.bat assembleRelease
```

Hasilnya ada di `android/app/build/outputs/apk/release/app-release.apk`. Tanpa kedua variabel `SKYC_`, hasilnya `app-release-unsigned.apk`, yang tidak bisa dipasang.
