# Arsitektur Mas AI

Mas AI adalah aplikasi desktop satu pengguna. Tidak ada server aplikasi, autentikasi aplikasi, telemetri otomatis, atau model bahasa besar yang dibundel. Fungsi lokal harus tetap tersedia ketika koneksi internet terputus.

## Komponen

```text
React + TypeScript + Tiptap / React Flow
                 │ API bertipe
                 ▼
          Tauri 2 commands (Rust)
             ├── mas-core → SQLite + migrasi
             ├── berkas lampiran lokal
             ├── arsip backup / pemulihan
             └── Gemini REST + Windows Credential Manager
```

- `src/features/`: modul fitur yang dimuat sesuai navigasi.
- `src/lib/types.ts`: kontrak data frontend.
- `src/lib/api.ts`: satu pintu komunikasi frontend–native. Mode browser untuk pengembangan diberi label terpisah dan tidak menjadi bukti persistensi SQLite desktop.
- `src-tauri/`: jendela desktop, izin/capabilities, konfigurasi installer, dan command native.
- `crates/mas-core/`: logika penyimpanan, validasi, impor, dan backup yang dapat diuji tanpa WebView.
- `.github/workflows/windows.yml`: pemeriksaan dan build installer Windows x64.

UI menggunakan Bahasa Indonesia, tema gelap utama, ikon konsisten, dan modul fitur yang dimuat secara malas. Tidak ada gambar referensi yang disertakan dalam input awal; desain mengikuti deskripsi navy, indigo, ungu, dan monogram orisinal.

## Penyimpanan

Data mutable ditempatkan pada direktori data pengguna yang dipilih Tauri untuk identifier `id.masai.desktop`, bukan `Program Files`. Pada Windows, akar data lazimnya `%APPDATA%\id.masai.desktop`. Nama berkas database dan subfolder mengikuti implementasi `Store`.

Tabel domain mencakup mata kuliah, notebook, bagian, halaman, tag, lampiran, percakapan, ringkasan, deck/kartu/review, kuis/soal/attempt, mind map, sesi belajar, dan pengaturan. Setiap entitas mempunyai ID, relasi induk, payload JSON versi aplikasi, waktu pembuatan/perubahan, revisi, dan tanda penghapusan lunak. Kolom relasional dan indeks mendukung pencarian dan pemeriksaan induk. Payload JSON membuat konten Tiptap dapat disimpan secara terstruktur.

Perubahan halaman memakai nomor revisi untuk mencegah penimpaan diam-diam. Editor menyimpan draf pemulihan sebelum autosave selesai. Kegagalan penulisan ditampilkan kepada pengguna, dan navigasi harus menunggu penyimpanan atau mempertahankan draf yang dapat dipulihkan.

Lampiran disimpan sebagai berkas terpisah; SQLite menyimpan metadata, hash, relasi, dan teks hasil ekstraksi. Berkas media tidak dimasukkan sebagai BLOB besar ke database. Impor perlu membatasi ukuran serta memvalidasi tipe dan jalur.

## AI dan batas kepercayaan

Frontend memilih sumber dan meminta persetujuan pengguna. Command Rust mengambil konten sumber lokal yang dipilih, membatasi panjang, memilih potongan relevan, dan menyusun permintaan ke endpoint resmi Gemini. Tidak ada pengunggahan seluruh database secara otomatis.

API key berada di Windows Credential Manager dan tidak masuk backup, database, log, atau bundle JavaScript. Key hanya melewati input pengguna menuju command native saat konfigurasi. Daftar model diperoleh dari API provider; daftar tersebut menunjukkan ketersediaan model, **bukan** jaminan harga atau kuota Free Tier. Aplikasi tidak mengaktifkan billing dan tidak mengganti model secara otomatis. Kelayakan Free Tier tetap perlu dikonfirmasi berdasarkan akun, wilayah, dan kebijakan Google saat digunakan.

Dokumen, keluaran AI, dan Markdown adalah input tidak tepercaya. Teks sumber tidak dapat memanggil command native atau memperluas izin berkas. Kutipan hanya merujuk potongan sumber yang benar-benar tersedia. Keluaran terstruktur untuk kartu, soal, dan graph diperiksa sebelum disimpan atau ditampilkan sebagai struktur aplikasi. Jawaban AI tetap perlu diperiksa pengguna.

## Backup

Arsip backup memuat manifest versi, database, lampiran, serta informasi integritas. Secret OS tidak disertakan. Pemulihan memeriksa ukuran, nama entri, hash, versi, dan integritas database di lokasi sementara sebelum mengganti data aktif. Salinan pemulihan data lama harus dibuat sebelum penggantian. Keberhasilan pembuatan ZIP saja tidak cukup; pengujian harus memulihkan data nyata ke penyimpanan baru.

## Pengujian dan batas klaim

Tes frontend memeriksa algoritme penjadwalan, penilaian kuis, validasi graph/AI, dan autosave. Tes Rust memeriksa database, relasi, impor, backup/pemulihan, dan batas berkas. Gemini menggunakan mock saat pengujian otomatis. Pengujian browser tidak membuktikan akses Credential Manager atau rendering WebView2; keduanya memerlukan Windows.

Status implementasi dan bukti verifikasi dicatat dalam `docs/REQUIREMENTS_STATUS.md`. Installer baru boleh disebut tersedia setelah build Windows menghasilkan `.exe`; aplikasi baru boleh disebut siap produksi setelah pengujian penerimaan Windows dan integrasi langsung yang relevan selesai.
