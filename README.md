# AQIL AI

Kandidat audit **0.1.2**. Lihat [laporan audit terbaru](docs/FINAL_AUDIT.md) untuk hasil tes, perbaikan, dan gerbang rilis yang masih terbuka. Nama data dan Credential Manager Mas AI lama dipertahankan.

# Mas AI

Ruang belajar pribadi untuk Windows 11 x64: notebook, materi lokal, flashcards, latihan soal, mind map, kalender belajar, dan tutor Google Gemini opsional. Bahasa antarmuka utama adalah Bahasa Indonesia. Tidak ada login aplikasi atau server yang perlu dipasang.

Baseline **0.1.0** merupakan implementasi awal untuk pengujian. Source dan workflow installer tersedia; keberhasilan build Windows serta pengujian penerimaan harus diperiksa pada run GitHub Actions dan laporan rilis. Jangan menganggap installer tersedia sebelum `.exe` benar-benar dihasilkan.

## Teknologi

Tauri 2 · Rust · React · TypeScript · Vite · Tailwind CSS · SQLite · Tiptap · React Flow.

Data desktop disimpan lokal pada direktori data pengguna. API key Gemini disimpan melalui Windows Credential Manager. Model dipilih dari API Google, tanpa perpindahan otomatis ke model lain. Ketersediaan model tidak menjamin Free Tier; pengguna perlu memverifikasi kelayakan akun/model sebelum mengaktifkan AI.

## Installer Windows

1. Buka repositori GitHub → **Actions** → **Windows installer** → **Run workflow**.
2. Tunggu semua pemeriksaan selesai dengan status berhasil.
3. Unduh artefak `Mas-AI-Windows-x64-<nomor run>` dan ekstrak ZIP.
4. Cocokkan SHA-256 installer dengan `SHA256SUMS.txt`, lalu jalankan `.exe`.

Installer memakai Windows WebView2, bukan browser yang dibundel. Windows 11 umumnya sudah memiliki WebView2; jika belum, bootstrapper membutuhkan internet. Installer awal belum ditandatangani, sehingga Windows mungkin menunjukkan peringatan reputasi. Jangan menonaktifkan proteksi Windows.

Petunjuk lengkap, prasyarat toolchain, dan checklist verifikasi tersedia pada [panduan build Windows](docs/WINDOWS_BUILD.md).

## Menjalankan source

Frontend membutuhkan Node.js 22 LTS atau versi kompatibel dan npm. Aplikasi desktop membutuhkan Rust stable dan dependensi platform Tauri. Untuk Windows, pasang Visual Studio Build Tools dengan **Desktop development with C++**, Windows SDK, serta WebView2.

```sh
npm ci
npm run tauri -- dev
```

Untuk pengembangan UI saja:

```sh
npm run dev
```

Mode browser memakai IndexedDB khusus pengembangan dan diberi label pada UI. Data browser tidak otomatis menjadi data SQLite desktop. Impor berkas native, backup, dan penyimpanan key memerlukan aplikasi desktop. Mode browser tidak dimaksudkan sebagai produk hosting.

## Pemeriksaan otomatis

```sh
npm run lint
npm run typecheck
npm test
npm run build
cargo test --locked --manifest-path crates/mas-core/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Tes browser tambahan:

```sh
npx playwright install chromium
npm run test:e2e
```

Pengujian rutin tidak memakai API berbayar. Respons Gemini diuji dengan data mock; tes live memerlukan key valid dan model yang masih memenuhi Free Tier. Lihat [status kebutuhan](docs/REQUIREMENTS_STATUS.md) dan [catatan rilis](RELEASE_NOTES.md) untuk membedakan tes yang sudah dijalankan dari tes yang baru disiapkan.

## Data, backup, dan privasi

Direktori data desktop Windows: `%APPDATA%\id.masai.desktop`, dengan database `mas-ai.sqlite` dan subfolder lampiran. Data tidak ditulis ke `Program Files`. Uninstall tidak dimaksudkan untuk menghapus notebook pengguna; verifikasi retensi data menjadi bagian checklist rilis.

Gunakan **Pengaturan → Buat backup** untuk membuat arsip versi aplikasi, lalu **Pulihkan backup** untuk memeriksa dan memulihkannya. Backup tidak dienkripsi dan tidak menyertakan API key. Simpan di lokasi pribadi. Pemulihan membuat salinan data sebelumnya terlebih dahulu.

Konten tetap lokal sampai Anda memilih sumber dan menyetujui operasi AI. Google kemudian memproses pertanyaan dan potongan sumber yang dipilih. Tidak ada unggahan otomatis database, audio, atau video.

## Batas awal yang perlu diketahui

- Verifikasi installer, UI WebView2, Credential Manager, codec media, serta upgrade/uninstall memerlukan Windows.
- OCR, transkripsi, dan analisis video lanjutan belum tersedia.
- PDF diekstrak sebagai teks dokumen; nomor halaman belum dipertahankan. DOCX tidak mempertahankan seluruh heading/tata letak; PPTX mempertahankan label slide.
- Dokumen dibatasi 25 MB, media 100 MB per berkas, teks hasil ekstraksi 800 KB, backup total 2 GB. Codec mengikuti sistem operasi.
- Konfirmasi Free Tier bukan pemeriksaan otomatis terhadap billing atau harga akun Google.
- Pengingat kalender terlihat dalam aplikasi; notifikasi OS saat aplikasi ditutup belum tersedia.
- Ukuran installer, memori total aplikasi Windows, dan waktu startup belum boleh disimpulkan dari ukuran source atau bundle frontend.

## Dokumentasi

- [Panduan pengguna](docs/USER_GUIDE.md)
- [Arsitektur dan batas keamanan](docs/ARCHITECTURE.md)
- [Build, instalasi, dan verifikasi Windows](docs/WINDOWS_BUILD.md)
- [Status kriteria penerimaan](docs/REQUIREMENTS_STATUS.md)
- [Catatan rilis](RELEASE_NOTES.md)
