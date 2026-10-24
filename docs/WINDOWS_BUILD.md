# Membuat installer Mas AI untuk Windows 11 x64

Mas AI ditujukan untuk Windows 11 64-bit. Lingkungan pengembangan awal adalah Linux; keberhasilan build frontend atau pengujian SQLite di Linux **bukan** bukti bahwa installer Windows telah berhasil dibuat. Status hasil yang benar dicatat dalam `RELEASE_NOTES.md` dan `docs/REQUIREMENTS_STATUS.md`.

## Cara termudah: GitHub Actions

1. Masukkan seluruh source proyek ke repositori GitHub, termasuk `.github/workflows/windows.yml`, `package-lock.json`, dan kedua `Cargo.lock`.
2. Buka tab **Actions**, pilih **Windows installer**, lalu **Run workflow**. Workflow juga berjalan pada pull request, push ke `main`/`master`, dan tag berawalan `v`.
3. Tunggu seluruh langkah berwarna hijau. Jika merah, buka langkah yang gagal; jangan gunakan berkas yang belum lolos pemeriksaan.
4. Buka bagian **Artifacts** di halaman run. Unduh `Mas-AI-Windows-x64-<nomor run>` dan ekstrak ZIP.
5. Paket artefak berisi installer `.exe`, `SHA256SUMS.txt`, `build-manifest.json`, dan `windows-smoke.json`. Artefak disimpan 30 hari. Menjalankan workflow tidak otomatis menerbitkan GitHub Release.

Tidak dibutuhkan API key Gemini untuk build atau pengujian otomatis. Jangan memasukkan API key ke source, GitHub Variables, atau installer. Pengguna memasukkannya setelah aplikasi terpasang.

Workflow menjalankan lint, pemeriksaan TypeScript, tes frontend, tes native, build Tauri/NSIS x64, lalu smoke test instalasi, peluncuran proses, instalasi ulang versi yang sama, dan uninstall. Smoke test memeriksa bahwa sentinel pada direktori data pengguna tetap tersimpan. Ini belum membuktikan seluruh interaksi UI, migrasi lintas versi, maupun retensi notebook nyata; langkah manual di bawah tetap wajib sebelum rilis umum.

## Build langsung di Windows

Persyaratan:

- Windows 11 x64.
- Node.js 22 LTS dan npm.
- Rust stable dengan target `x86_64-pc-windows-msvc`.
- Visual Studio 2022 Build Tools dengan workload **Desktop development with C++**, MSVC, dan Windows SDK.
- Microsoft Edge WebView2 Runtime. Windows 11 umumnya menyertakannya. Installer menggunakan mekanisme bootstrapper WebView2 jika runtime belum ada; tahap itu membutuhkan internet dan bukan bagian dari ukuran biner aplikasi.

Dari PowerShell pada folder proyek:

```powershell
npm ci
npm run lint
npm run typecheck
npm test
cargo test --locked --manifest-path crates/mas-core/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --target x86_64-pc-windows-msvc --bundles nsis
```

Hasil yang diharapkan berada di:

```text
src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/
```

Nama persis `.exe` mengikuti nama produk, versi, arsitektur, dan bahasa installer. Folder kosong atau workflow gagal berarti installer belum tersedia.

## Memasang dan memeriksa installer

1. Cocokkan checksum sebelum memasang:

   ```powershell
   Get-FileHash '.\nama-installer.exe' -Algorithm SHA256
   ```

2. Jalankan `.exe` dari sumber yang Anda percaya. Installer memakai pemasangan untuk pengguna saat ini; data notebook disimpan terpisah dari folder program.
3. Installer awal belum ditandatangani sertifikat code-signing. Windows SmartScreen dapat menampilkan peringatan reputasi. Jangan menonaktifkan proteksi Windows; periksa asal dan checksum, atau tunggu rilis bertanda tangan sesuai kebijakan perangkat Anda.
4. Buka **Mas AI** dari Start Menu. Aplikasi tidak memerlukan akun aplikasi atau login.
5. Pastikan internet dimatikan sementara untuk menguji fungsi lokal: tulis catatan, tutup aplikasi, buka lagi, cari catatan, dan tinjau flashcard.

## Pemeriksaan wajib pada Windows sebelum rilis

Gunakan komputer atau VM Windows yang dapat dipulihkan dan buat backup data sebelum menguji upgrade.

- Instalasi bersih: jalankan aplikasi dari Start Menu; cek ikon, judul, resize, minimize, maximize, serta batas ukuran jendela.
- Persistensi: buat mata kuliah → notebook → bagian → halaman, tulis tabel/rumus/kode, tunggu status tersimpan, tutup, buka kembali.
- Autosave: berpindah halaman segera setelah mengetik; lakukan restart aplikasi dan periksa teks terakhir. Uji kesalahan penyimpanan tanpa mengorbankan data utama.
- Materi: impor PDF berteks, PDF pindai, DOCX, PPTX, TXT, gambar, audio, video; bandingkan sumber dan hasil ekstraksi. PDF pindai harus menyatakan OCR belum tersedia.
- AI: masukkan key uji yang valid dan model yang dikonfirmasi masih mendapat Free Tier, lalu uji tutor, ringkasan, serta kesalahan key/kuota. Jangan mengaktifkan billing untuk pengujian rutin.
- Alat belajar: buat dan tinjau kartu, nilai kuis pilihan ganda, edit mind map lalu buka ulang, dan cek statistik sesuai aktivitas.
- Backup: buat backup lengkap dengan lampiran, pulihkan pada instalasi bersih, dan bandingkan isi serta riwayat.
- Upgrade: backup, pasang versi baru, pastikan seluruh notebook/lampiran tetap ada. Menginstal versi yang sama hanya smoke test; migrasi lintas versi harus diuji lagi setiap perubahan skema.
- Uninstall: hapus aplikasi melalui Windows Settings, pastikan data pengguna tetap ada, instal ulang, dan periksa notebook.
- Aksesibilitas: navigasi dengan Tab/Shift+Tab, fokus terlihat, judul dan label dapat dibaca, kontras terang/gelap, reduced motion, serta skala layar 100% dan 150%.

## Ukuran dan kinerja

Target installer <100 MB perlu diukur dari `.exe` nyata. Jangan menggunakan ukuran source ZIP sebagai ukuran aplikasi.

`build-manifest.json` mencatat ukuran installer dalam byte. `windows-smoke.json` mencatat ukuran berkas terpasang dan working set proses host setelah delapan detik. Nilai itu **tidak** menghitung seluruh proses WebView2 dan **bukan** waktu sampai UI siap.

Untuk pengukuran rilis: gunakan Task Manager untuk seluruh pohon proses Mas AI/WebView2, ukur cold start sampai UI interaktif, ulangi minimal lima kali, dan catat spesifikasi mesin. Pengaturan aplikasi melaporkan penggunaan database dan lampiran. Catat apakah WebView2 sudah terpasang; ukuran runtime itu merupakan prasyarat terpisah.
