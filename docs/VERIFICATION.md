# Verifikasi checkpoint 25 Oktober 2026

## Audit perubahan AQIL AI 0.1.1 (belum lolos rilis)

- Penyebab masalah pada rilis 0.1.0: model terlihat pada API `models.list` tetapi generasi mengembalikan HTTP 404; daftar model bukan jaminan akses `generateContent` pada proyek tertentu. HTTP 404 bisa berasal dari pembatasan model/endpoint. Jangan menganggap ini selalu masalah format API key.
- Perbaikan: hilangkan `models.list` sebagai gerbang keberhasilan generasi; teruskan permintaan langsung ke model tersimpan dan laporkan HTTP status yang relevan, tanpa mengekspos API key atau materi mentah.
- Fitur baru: `ai_probe_model` secara eksplisit mengirim prompt pendek hanya saat dipilih pengguna untuk membuktikan kemampuan generasi; tombol uji terpisah dari pemuatan daftar model.
- UX: penjelasan tombol nonaktif, status pemilihan vs pengujian, pertahankan model tersimpan saat daftar belum dimuat.
- Branding: AQIL AI untuk nama, judul, logo SVG, dan ikon installer yang dihasilkan pada CI; tetap pakai identifier data/kredensial lama `id.masai.desktop` untuk kompatibilitas.
- Risiko tersisa: uji runtime dengan API key nyata harus dilakukan oleh pengguna pada perangkatnya, tanpa berbagi kunci. Uji upgrade **dari installer lama yang sudah terpasang** perlu diverifikasi khusus, karena pergantian nama produk dapat mengubah lokasi instalasi. Fitur OCR/transkripsi/mikrofon belum boleh diklaim selesai.
- Gate: npm lint, typecheck, frontend tests, Rust tests, build dan Windows installer smoke CI wajib lulus pada commit terbaru, lalu uji manual dengan data pengguna/backup dan generasi Gemini nyata; status belum selesai sampai semuanya terbukti.


Status: preview pengembangan; belum siap rilis produksi.

- TypeScript: lulus.
- ESLint: lulus.
- Vitest: 28 tes lulus (autosave, penyimpanan browser development, penjadwalan, penilaian, validasi graph).
- Rust core: 16 tes lulus, termasuk SQLite buka ulang, transaksi rollback, impor aman, backup/restore nyata, serta simulasi startup setelah penggantian database terhenti.
- Playwright: 4 tes alur browser lulus, termasuk persistensi notebook, flashcard, kuis, dan navigasi pada 1024×700.
- Build frontend produksi: lulus. Chunk editor notebook sekitar 937 kB belum terkompresi; perlu optimasi lebih lanjut.
- Audit npm terakhir: 0 kerentanan yang dilaporkan.
- Desktop Linux: cargo check terhenti pada dependensi sistem glib/GTK/WebKit yang tidak tersedia. Ini bukan bukti bahwa native Windows sudah berhasil dikompilasi.
- Windows: workflow `.github/workflows/windows.yml` disiapkan dengan build NSIS x64, pengujian inti dan smoke install/launch/upgrade/uninstall, checksum dan upload artifact. Workflow belum dijalankan dalam checkpoint ini. Installer .exe belum dihasilkan.
- Gemini: validasi dan respons tiruan diuji; API nyata dan Windows Credential Manager belum diuji. Free Tier memerlukan verifikasi eksplisit pengguna; API daftar model tidak memberikan bukti harga/billing.

## Batasan yang masih perlu ditangani

Perekaman mikrofon, OCR, transkripsi, pratinjau layout dokumen asli, nomor halaman PDF, ekspor gambar notebook yang portabel, serta pengukuran memori/startup/ukuran installer Windows belum selesai diverifikasi. Pustaka menyediakan impor, pratinjau teks/gambar dan playback media; playback/codec perlu diuji di WebView2 Windows. Backup tidak dienkripsi.

Jalankan workflow Windows dari panduan WINDOWS_BUILD.md, lalu uji penerimaan manual sebelum rilis. Hasil browser memakai IndexedDB development, bukan pengganti pengujian SQLite pada desktop.
