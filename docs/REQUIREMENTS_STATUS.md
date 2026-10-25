# Status kebutuhan dan bukti verifikasi

Dokumen ini memisahkan kode yang tersedia dari perilaku yang telah diuji. Tidak ada klaim siap produksi sebelum verifikasi Windows, kredensial Gemini yang sah, dan seluruh pengujian penerimaan selesai.

## Lingkungan awal

- Target: Windows 11 x64; Windows 10 kompatibilitas perlu diuji terpisah.
- Lingkungan eksekusi awal: Linux Cloud, Node.js 24; workflow Windows memakai Node.js 22.
- Repositori awal hanya berisi README.
- Gambar referensi tidak tersedia; identitas visual mengikuti deskripsi tertulis.
- Tidak ada API key Gemini yang disediakan untuk pengujian langsung.
- Installer Windows belum dinyatakan tersedia hanya berdasarkan konfigurasi workflow.

## Gerbang rilis yang belum boleh diasumsikan lulus

1. Build dan pemasangan `.exe` di Windows nyata.
2. Uji startup, UI WebView2, aksesibilitas, audio/video dan codec, mikrofon, serta Credential Manager.
3. Uji Gemini langsung memakai model yang saat itu memenuhi Free Tier untuk akun pengguna.
4. Pemulihan backup dengan lampiran di instalasi Windows bersih.
5. Upgrade lintas versi dengan data nyata dan uninstall tanpa kehilangan data.
6. Pengukuran installer, aplikasi terpasang, memori seluruh pohon proses, dan cold startup pada laptop representatif.

## Catatan pengukuran

Ukuran source ZIP, frontend `dist`, dan database uji tidak boleh dilaporkan sebagai ukuran installer atau memori aplikasi Windows. Workflow menghasilkan ukuran installer dan ukuran folder program setelah smoke install. Working set host dalam smoke test belum mencakup seluruh WebView2.

## Rencana kelanjutan penerimaan

Setelah pemeriksaan otomatis source lulus, jalankan workflow **Windows installer**. Jika berhasil, unduh artefak dan lakukan checklist pada `WINDOWS_BUILD.md`. Setiap temuan kritis harus diperbaiki dan seluruh tes yang terpengaruh diulang sebelum menerima tahap berikutnya. Catat nomor run, commit, versi Windows, checksum installer, dan hasil manual pada laporan rilis.
