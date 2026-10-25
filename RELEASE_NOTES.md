# AQIL AI 0.1.2 — kandidat audit

Perbaikan alur model/HTTP Gemini, provenance ringkasan, rename dokumen, perpindahan halaman ke kotak masuk, dan perlindungan restore lintas proses. Rincian serta bukti tes: [FINAL_AUDIT.md](docs/FINAL_AUDIT.md). Installer dan uji Windows hanya dinyatakan berhasil setelah workflow terkait lulus. Tidak ada perubahan identifier data atau key otomatis.

# Mas AI 0.1.0 — implementasi awal

Target utama: Windows 11 x64. Versi ini belum dinyatakan siap produksi. Status pengujian akhir dan daftar kriteria penerimaan ada pada `docs/REQUIREMENTS_STATUS.md`.

## Source yang tersedia

- Shell Tauri 2 dengan identitas Mas AI orisinal, sidebar berbahasa Indonesia, tema gelap/terang, dan fitur yang dimuat sesuai navigasi.
- Notebook berhierarki, halaman Tiptap, format teks/tabel/tugas/kode/rumus, tag, pencarian, autosave, revisi, serta draf pemulihan.
- Penyimpanan SQLite dengan migrasi, foreign key, transaksi, penghapusan lunak/pemulihan, serta indeks pencarian teks.
- Impor materi lokal dan ekstraksi teks PDF/DOCX/PPTX/TXT/Markdown; penyimpanan metadata, hash, serta berkas lampiran terpisah.
- Integrasi Gemini native, penyimpanan key Windows, penemuan model, persetujuan sumber, retrieval ringan, tutor, ringkasan, serta operasi generasi materi belajar.
- Flashcards manual/AI dengan jadwal SM-2 dan riwayat; bank soal, penilaian pilihan ganda lokal, latihan berbatas waktu, serta umpan balik esai opsional.
- Mind map yang dapat diedit dan diekspor, kalender belajar lokal, serta statistik berbasis data tersimpan.
- Backup versi aplikasi dengan manifest, hash, pemeriksaan arsip, staging, dan salinan pemulihan.
- Workflow GitHub Actions untuk build NSIS Windows x64, smoke test instalasi/proses/upgrade/uninstall, checksum, dan unggah artefak.

Daftar tersebut menyatakan implementasi source; perilaku desktop Windows dan layanan Gemini live tetap memerlukan verifikasi terpisah.

## Keterbatasan

- Belum ada bukti `.exe` yang dibangun dan diuji di Windows pada tahap penulisan laporan ini. Workflow harus dijalankan; artefak baru tersedia setelah run berhasil.
- API key tidak disediakan; integrasi live, kelayakan Free Tier, dan akses Credential Manager belum diuji dengan akun nyata. Tidak ada billing otomatis atau perpindahan model diam-diam.
- Free Tier didasarkan pada konfirmasi eksplisit pengguna setelah memeriksa kebijakan Google; aplikasi belum memverifikasi harga/billing akun secara otomatis.
- Tidak ada OCR, transkripsi otomatis, maupun analisis video lanjutan.
- Ekstraksi PDF belum menyimpan nomor halaman; DOCX belum mempertahankan heading dan tata letak lengkap. Tidak ada klaim OCR jika PDF tidak memiliki teks.
- Pratinjau/cetak PDF dan playback media bergantung pada kemampuan Windows/WebView2. Ekspor rumus, tabel, dan lampiran perlu pemeriksaan visual.
- Kalender tidak mengirim notifikasi OS ketika aplikasi ditutup.
- Beberapa pemilih organisasi menampilkan hingga 200 item; daftar catatan/kartu/soal memiliki paginasi. Pengujian skala koleksi besar masih diperlukan.
- Arsip backup belum dienkripsi. API key tidak ikut arsip.
- Installer belum ditandatangani sertifikat; peringatan SmartScreen mungkin muncul. Jangan menonaktifkan proteksi Windows.

## Ukuran dan kinerja

Ukuran installer, ukuran aplikasi terpasang, total memori termasuk WebView2, serta waktu startup Windows: **belum diukur**. Workflow akan menghasilkan manifest ukuran/checksum dan laporan smoke test. Target installer <100 MB belum diklaim tercapai.

## Langkah sebelum rilis umum

Jalankan workflow Windows, selesaikan checklist `docs/WINDOWS_BUILD.md`, uji backup/pemulihan dengan data nyata di instalasi bersih, verifikasi upgrade lintas versi, ukur kinerja pada laptop target, lalu perbarui laporan dengan commit dan nomor workflow yang benar.
