# Verifikasi Gemini yang aman — AQIL AI 0.1.2

**Belum dilakukan dengan API key nyata dalam audit Cloud ini.** Tes simulasi yang berhasil bukan bukti proyek Google Anda dapat mengakses model tertentu. Jangan kirim API key ke chat, GitHub issue, screenshot, log, atau laporan audit.

## Empat status berbeda

1. **Key tersimpan:** Credential Manager menyimpan key lokal. Ini belum membuktikan key diterima Google.
2. **Daftar model berhasil:** Google menerima panggilan models.list saat itu. Model dalam daftar belum tentu boleh dipakai oleh proyek pada generateContent.
3. **Uji model berhasil:** permintaan generateContent dengan model dan key tersebut menghasilkan jawaban pendek. Ini menggunakan kuota; verifikasi Free Tier sebelum memilih tombol uji. Keberhasilan bisa berubah karena kebijakan, kuota, atau akses proyek.
4. **AI Tutor berhasil setelah restart:** pengaturan tersimpan benar-benar dipakai untuk mengirim pertanyaan dan menerima jawaban. Inilah alur penerimaan yang wajib, bukan sekadar models.list.

## Langkah pada Windows pengguna

1. Cadangkan catatan terlebih dahulu. Pasang installer AQIL AI dari artifact build terbaru, lalu buka aplikasi. Jangan hapus folder data Mas AI.
2. Buka **Pengaturan → Google Gemini**. Jika key lama masih tersimpan, pertahankan key tersebut dan kosongkan kolom key. Jika belum dikonfigurasi, tempel key hanya di aplikasi lokal lalu **Simpan pengaturan**. Jangan membagikannya.
3. Klik **Muat daftar model**. Catat hanya status HTTP jika gagal, bukan body mentah atau header. Keberhasilan daftar belum berarti model dapat menjawab.
4. Pilih sendiri model dari daftar. Periksa harga, negara, kebijakan data, dan proyek Google untuk memastikan Free Tier. Jangan aktifkan billing jika ingin membatasi biaya nol. Aplikasi tidak memilih pengganti model.
5. Konfirmasikan Free Tier. **Simpan pengaturan**. Pastikan pesan menyatakan tidak ada pengaturan belum disimpan. Opsional: **Uji model terpilih** adalah generateContent pendek, bukan list; simpan kembali jika mengganti pilihan.
6. Tutup aplikasi secara normal sesudah semua penulisan selesai, lalu buka lagi dari shortcut AQIL AI. Pastikan key masih dinyatakan tersimpan dan model sama. Jangan membuka binary Mas AI lama bersamaan.
7. Buka **AI Tutor**. Periksa **Model tersimpan** yang ditampilkan, tulis pertanyaan singkat seperti “Jelaskan hukum kedua Newton dalam satu kalimat”, beri persetujuan pengiriman pertanyaan, lalu klik **Kirim ke Gemini**.
8. Pastikan ada jawaban baru, model yang ditampilkan di jawaban sama dengan yang dipilih, dan jawaban tetap ada setelah buka ulang percakapan. Keberhasilan tahap ini membuktikan generateContent saat pengujian tersebut; bukan jaminan akses selamanya atau ketepatan jawaban.
9. Ulangi dengan satu catatan uji yang tidak sensitif sebagai sumber. Pastikan hanya sumber terpilih diproses, hasil bisa dibuka ulang, dan tidak ada unggahan seluruh database.

## Jika gagal

- HTTP 400: format/input/kemampuan model atau key mungkin ditolak. Bila ada reason API_KEY_INVALID yang diizinkan, aplikasi menampilkannya secara aman. Jangan menganggap semua 400 adalah key salah.
- HTTP 403: periksa izin/restriksi key, aktivasi API, akses proyek dan negara. Jangan mengaktifkan billing secara otomatis untuk mencoba memperbaiki.
- HTTP 404: pastikan model yang tersimpan berformat `models/<id>` sesuai daftar dan tersedia untuk generateContent pada proyek/API tersebut. Muat daftar lagi, pilih sendiri model yang memenuhi Free Tier, simpan dan ulangi. Key tidak otomatis dihapus atau diganti.
- HTTP 429: kuota/rate limit. Tunggu sesuai kebijakan provider; tidak ada retry atau pergantian model otomatis.
- HTTP 500/5xx atau jaringan/timeout: periksa koneksi dan coba lagi nanti. Jangan mengganti key hanya karena gangguan layanan.

Laporan aman cukup memuat versi installer, commit/run, versi Windows, ID model (bukan key), tahap yang gagal, dan status HTTP. Tutupi materi pribadi dan seluruh field key pada screenshot. Detail akses proyek Google belum dapat dipastikan oleh tes Cloud tanpa akun/key nyata.

## Bukti otomatis dalam repository

- Playwright memakai bridge desktop tiruan: key dummy → daftar → pilih → simpan → tutup jendela → buka jendela baru → Tutor menerima jawaban simulasi generateContent; lalu 404 dan jaringan gagal tanpa fallback/perubahan key/model.
- Rust memakai SQLite nyata: simpan pilihan → tutup Store → buka Store → POST endpoint model tersimpan ke server HTTP loopback → ekstrak jawaban. Key dummy hanya ada di memori.
- HTTP loopback menguji 400/403/404/429/500, redaksi error, pagination, dan model terdaftar yang ditolak saat generasi.
- Windows CI menguji Credential Manager pada target dummy unik, bukan target key pengguna. Browser stub tidak menguji keamanan OS; tidak ada key nyata yang dipakai atau disimpan di localStorage produksi.
