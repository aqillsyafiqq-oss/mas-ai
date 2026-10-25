# Audit AQIL AI 0.1.2 — 25 Oktober 2026

Status: kandidat pengujian, bukan klaim selesai atau bebas bug. Audit berangkat dari PR #1 commit cdf4448, tanpa mengubah main.

## Temuan terbukti dan perbaikan

| Temuan | Perbaikan dan bukti |
|---|---|
| Daftar model dan keberhasilan generateContent adalah dua kemampuan berbeda. UI sebelumnya memberi kesan model yang dipilih/dicoba sudah dipakai Tutor walau belum disimpan. | Pisahkan status tersimpan dan draf, pertahankan model tersimpan bila daftar tidak memuatnya, reset konfirmasi Free Tier ketika mengganti model, tidak mengganti model otomatis. Tes React memeriksa urutan pilih–konfirmasi–uji–simpan. |
| Perintah native uji model tidak memeriksa konfirmasi Free Tier; hanya tombol React yang melakukannya. | Backend memeriksa izin sebelum jaringan. Tes regresi tanpa key nyata. |
| HTTP error sebelumnya terlalu umum; tidak ada tes transport nyata pada server mock. | Transport Gemini bersama digunakan native dan dites lewat HTTP loopback. URL generasi diuji tepat `/v1beta/models/<id>:generateContent`. Tes meliputi 400,403,404,429,500, model-list sukses lalu generate 404, pagination dan respons sukses. Tidak ada retry/fallback otomatis. Hanya reason terstruktur dalam allowlist boleh memperjelas pesan; body mentah, key, dan materi tidak diteruskan ke error/log. |
| Status uji berhasil bisa tetap tampak setelah uji berikutnya gagal atau key diubah. | Reset status sebelum probe dan saat masukan/model/key berubah. Tes React uji berhasil lalu gagal 404. |
| Respons parts berlabel thought dapat ikut ditampilkan sebagai jawaban. | Abaikan thought=true. Tes respons simulasi mencakup reasoning tersembunyi dan jawaban publik. |
| Simpan judul dokumen memanggil entity_put attachments, padahal command itu sudah diblokir audit sebelumnya. | Command attachment_rename menerima hanya id/judul/revisi; path, hash, MIME, dan ekstraksi tidak dapat ditimpa. Tes native konflik revisi/integritas dan React perintah yang tepat. Perubahan judul tidak memuat ulang media tiap ketikan. |
| Ringkasan yang dibuka ulang lalu disimpan memakai sumber/style dari state kosong/lama. | Pulihkan provenance dan baseline ketika membuka; konfirmasi sebelum membuang suntingan. Tes regresi simpan ulang sumber/style. |
| parentId:null dari UI diperlakukan Rust sebagai pertahankan induk. | Flag clearParent eksplisit dengan default false menjaga kompatibilitas command lama; tes pindah halaman ke kotak masuk dan buka ulang SQLite. Schema tidak diganti. |
| Dua proses baru dapat membuka SQLite ketika restore mengganti file database. | Kunci workspace.lock sepanjang umur aplikasi native. Tes proses/handle kedua ditolak dan kunci dilepas saat tutup. Binary Mas AI lama tidak memahami kunci baru; jangan jalankan binary lama bersamaan dengan restore. |
| Kalender dapat ditinggalkan dengan form belum tersimpan; mind map dapat ditinggalkan ketika operasi AI masih berjalan. | Guard navigasi untuk draf kalender dan operasi mind map; konfirmasi sebelum mengganti draf kalender. |
| Branding belum menyeluruh: judul HTML/loading dan pesan browser masih Mas AI; versi tersebar. | AQIL AI untuk teks produk; badge versi membaca package.json. Nomor kandidat 0.1.2 diselaraskan dengan Tauri/Cargo. |

## Penyebab 404: yang diketahui dan yang belum diketahui

- Kode memakai host Google tetap dan endpoint v1beta dengan ID model tervalidasi; tes membuktikan tidak ada `models/models/`, pemotongan ID atau perpindahan model otomatis pada jalur tersebut.
- Simulasi membuktikan models.list dapat sukses sementara generateContent model yang sama gagal 404. Penanganannya kini eksplisit dan tidak menghapus key.
- Penyebab respons 404 pada akun pengguna belum dapat dipastikan tanpa metadata provider dan pengujian akun nyata. Ketersediaan model pada proyek, versi/metode API, dan model yang sudah tidak tersedia adalah kemungkinan, bukan diagnosis akun yang terbukti.
- Pernyataan spesifik bahwa seluruh proyek baru tidak boleh memakai Gemini 2.5 tidak terbukti oleh audit ini dan telah dihapus dari UI.
- Google tidak memberikan bukti Free Tier/billing lewat daftar model. Konfirmasi pengguna tetap diperlukan; aplikasi tidak mengaktifkan billing atau berpindah ke model lain.

## Keamanan dan kompatibilitas

Identifier `id.masai.desktop`, nama database `mas-ai.sqlite`, format backup `mas-ai-backup` v1, target Credential Manager `id.masai.desktop`/`gemini-api-key`, serta key pemulihan draf tetap dipertahankan. Tidak ada migrasi destruktif, penggantian key otomatis, atau penghapusan data pengguna dalam perubahan ini.

Backup nyata dipulihkan ke folder baru dengan lampiran, CRC/hash/manifest diperiksa, arsip traversal ditolak, recovery copy dibuat sebelum penggantian dan startup setelah restore terhenti diuji. Backup tetap tidak dienkripsi. Kunci OS tidak masuk backup. Tes Credential Manager di Windows menggunakan target CI unik dan dummy; tidak membaca/mengubah target key pengguna.

## Pemeriksaan fitur

| Fitur | Bukti audit / batas |
|---|---|
| Notebook | E2E tulis–navigasi–reload–cari–hapus–pulihkan; unit autosave kegagalan dan konflik; native SQLite restart/CRUD/parent. Ekspor PDF/gambar portable perlu pemeriksaan Windows manual. |
| AI Tutor | React dan HTTP tiruan untuk model/consent/error; integrasi key nyata belum dijalankan. |
| Ringkasan | Regresi reopen/edit/save provenance; hasil generasi asli belum diuji dengan akun Google. |
| Flashcards | E2E manual create/review/persist dan unit SM-2; generator AI divalidasi struktur secara offline. |
| Latihan Soal | E2E MCQ score/persist, unit validator/scoring; kualitas feedback esai Google perlu uji nyata. |
| Mind Map | E2E buat/edit/navigasi/reopen, unit graph/cycle/export; hasil AI asli belum diuji. |
| Materi & Dokumen | Native import/read/hash/type/path tests, React rename. Layout asli PDF/Office, OCR/transkripsi, perekaman mikrofon belum lengkap. Playback/codec perlu uji WebView2 manual. |
| Kalender | E2E simpan/selesai; tanggal lokal dan grid kalender unit-tested. Notifikasi OS saat ditutup belum ada. |
| Statistik | E2E sesi selesai dihitung; berasal dari data lokal. Statistik bukan bukti penguasaan akademik. |
| Pengaturan | Regresi Gemini dan tema/reload; penyimpanan key nyata memerlukan Windows. |

## Hasil lokal yang benar-benar dijalankan

- ESLint dan TypeScript typecheck: lulus.
- Vitest: 33 tes lulus.
- Rust mas-core: 29 tes lulus termasuk HTTP loopback (dummy key, tidak menghubungi Google).
- Playwright Chromium: 7 tes lulus pada penyimpanan IndexedDB development; bukan pengganti WebView2/SQLite native.
- Build frontend produksi: lulus. Chunk editor sekitar 937 kB belum terkompresi masih perlu optimasi.
- npm audit: 0 kerentanan yang dilaporkan pada saat pemeriksaan, bukan jaminan bebas kerentanan.

## Gerbang Windows dan rilis

Workflow pada commit audit akan menjalankan ulang lint/types/tests/build, E2E browser, Rust core/native, dummy Credential Manager, pembuatan ikon AQIL AI, baseline installer Mas AI 0.1.0 dan installer AQIL AI 0.1.2. Smoke memasang baseline ke direktori eksplisit, menanam catatan/lampiran melalui kode lama, memasang versi baru, menguji startup, reinstall, uninstall, dan memeriksa isi data lama memakai kode baru. Hasil akhir harus dilihat pada run GitHub Actions dan `windows-smoke.json`; dokumen ini tidak mendahului hasil workflow.

Nomor build, checksum, ukuran installer dan artefak berasal dari workflow, bukan ukuran source. Installer unsigned dapat memicu SmartScreen; jangan menonaktifkan keamanan Windows. Default folder/shortcut/Apps & Features saat rebranding perlu verifikasi manual. Pengukuran RAM seluruh WebView2, cold startup, aksesibilitas penuh, codec/media dan seluruh tombol di Windows nyata belum selesai diverifikasi. Jangan menganggap lolos compile berarti siap produksi.

## Gerbang alur Gemini setelah restart

Tambahan tes lengkap: key dummy tersimpan → models.list → pilih model → simpan pengaturan → tutup jendela → buka jendela baru → AI Tutor → jawaban simulasi generateContent, diikuti kegagalan 404 dan jaringan tanpa fallback. Rust juga menguji pilihan model di SQLite yang ditutup/dibuka ulang lalu menghasilkan jawaban dari server HTTP lokal. Lihat [GEMINI_VERIFY.md](GEMINI_VERIFY.md) untuk perbedaan key tersimpan, model terdaftar, akses generasi, dan jawaban Tutor setelah restart. **Keberhasilan generateContent dengan akun Google pengguna masih wajib diverifikasi secara manual; simulasi tidak menutup gerbang tersebut.**
