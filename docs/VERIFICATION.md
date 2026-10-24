# Verifikasi checkpoint 25 Oktober 2026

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
