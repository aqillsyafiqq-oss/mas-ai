# Panduan pengguna Mas AI

Mas AI menyimpan ruang belajar pada komputer Anda. Tidak ada login aplikasi. Internet hanya diperlukan untuk operasi Gemini dan pemasangan WebView2 jika runtime belum ada.

Versi awal masih perlu pengujian penerimaan Windows; lihat `RELEASE_NOTES.md` untuk batas yang telah diketahui. Jangan gunakan satu-satunya salinan materi penting untuk pengujian awal.

## Mulai belajar

Pada **Beranda**, statistik berasal dari aktivitas yang sudah tersimpan. Instalasi baru tidak menampilkan angka contoh. Navigasi di sebelah kiri membuka Notebook, AI Tutor, Ringkasan, Mind Map, Flashcards, Latihan Soal, Materi & Dokumen, Kalender Belajar, Statistik, dan Pengaturan.

## Notebook

1. Buka **Notebook** dan buat mata kuliah.
2. Buat notebook di dalam mata kuliah, lalu bagian dan halaman.
3. Isi judul dan teks. Gunakan toolbar untuk format yang tersedia seperti judul, daftar, tabel, kode, dan rumus.
4. Perhatikan status autosave. Status gagal menyimpan berarti perubahan belum aman di database; jangan menghapus draf pemulihan.
5. Gunakan pencarian judul, isi, atau tag untuk menemukan catatan.
6. Gunakan aksi organisasi untuk mengganti nama, menggandakan, memindahkan, mengarsipkan, atau memulihkan item yang dihapus.

Ekspor Markdown mempertahankan representasi teks dan struktur yang didukung. Untuk PDF gunakan alur cetak dan pilih **Microsoft Print to PDF** di Windows bila tersedia. Periksa rumus, tabel, gambar, dan pemisahan halaman hasil ekspor sebelum membagikannya.

## Materi dan dokumen

Buka **Materi & Dokumen**, pilih impor, lalu pilih berkas. Aplikasi menyalin berkas ke penyimpanan lokalnya. Memindahkan berkas asal setelah impor tidak seharusnya memutus materi yang telah disalin.

Teks PDF/DOCX/PPTX yang dapat diekstrak dipakai sebagai konteks AI ketika Anda memilihnya. PDF hasil pemindaian dapat memerlukan OCR yang belum tersedia; halaman kosong hasil ekstraksi bukan ringkasan dokumen. Pratinjau audio/video mengikuti codec yang tersedia pada Windows/WebView2. Transkripsi otomatis dan analisis video lanjutan belum tersedia.

Konten tidak otomatis dikirim ke Google saat diimpor. Pilih sumber secara eksplisit di fitur AI.

## Menambahkan API key Gemini

1. Buat API key Gemini melalui Google AI Studio dengan akun Anda. Periksa persyaratan wilayah, kuota, model, dan Free Tier yang berlaku. Mas AI tidak dapat menjamin bahwa sebuah akun atau model bebas biaya hanya dari namanya.
2. Buka **Pengaturan** → konfigurasi Gemini.
3. Masukkan API key, simpan, lalu muat/uji daftar model yang tersedia.
4. Pilih model yang didukung dan konfirmasikan bahwa model tersebut memenuhi Free Tier untuk akun Anda. Jangan mengaktifkan billing sebagai bagian dari pengujian biasa.
5. Sebelum mengirim permintaan, baca dan setujui bahwa teks pertanyaan dan sumber terpilih akan diproses Google.

Key disimpan melalui penyimpanan kredensial Windows. Key tidak dimasukkan ke backup. Setelah memulihkan data pada perangkat baru, masukkan key kembali. Jika key salah, kuota habis, atau internet terputus, perbaiki penyebab yang ditampilkan; aplikasi tidak beralih diam-diam ke model berbayar.

## Tutor dan ringkasan

**Tutor Interaktif** membantu memahami konsep bertahap; **Jawaban Langsung** memberikan jawaban lebih langsung. Pilih bahasa, sumber catatan atau dokumen, serta pertanyaan. Sumber yang dipilih menjadi konteks, sementara pengetahuan tambahan AI perlu dibedakan dari bukti sumber.

Pada **Ringkasan**, pilih sumber dan gaya ringkasan. Periksa dan edit hasil sebelum menyimpannya sebagai halaman baru. Materi asli tidak ditimpa. Ringkasan dan kartu hasil AI dapat mengandung kesalahan.

## Flashcards

Buat deck dan kartu dengan pertanyaan di depan serta jawaban di belakang. Buka tinjauan kartu jatuh tempo, coba jawab, tampilkan jawaban, lalu pilih **Lupa**, **Sulit**, **Cukup**, atau **Mudah**. Algoritme pengulangan berjarak mengatur tanggal tinjauan berikutnya dan menyimpan riwayat. Kartu hasil AI harus ditinjau dan dapat diedit sebelum dimasukkan ke deck.

## Latihan soal

Buat bank soal atau tinjau draf yang dihasilkan AI. Pertanyaan pilihan ganda harus memiliki opsi dan kunci yang benar. Pilih mode dengan atau tanpa batas waktu, kerjakan, lalu lihat skor dan pembahasan. Penilaian pilihan ganda dilakukan secara lokal berdasarkan kunci, tanpa biaya API.

Umpan balik esai dari AI bersifat formatif. Skor perkiraan AI bukan nilai akademik resmi. Periksa alasan, poin yang terlewat, dan contoh jawaban sebelum menggunakannya untuk belajar.

## Mind map dan kalender

Buat mind map, tambahkan cabang, ubah label/warna, seret node, dan gunakan zoom atau fit. Simpan sebelum menutup. Periksa hasil AI sebelum menyimpan graph. Ekspor SVG menghasilkan berkas yang dapat dibuka di browser atau aplikasi gambar vektor.

Pada **Kalender Belajar**, buat sesi belajar, ujian, tenggat, atau tinjauan. Waktu mengikuti zona waktu lokal komputer. Tandai kegiatan selesai agar statistik sesuai aktivitas nyata. Pengingat lokal dalam aplikasi bukan jaminan notifikasi Windows saat aplikasi ditutup.

## Backup dan pemulihan

1. Buka **Pengaturan** dan buat backup manual.
2. Pilih lokasi arsip di luar direktori aplikasi, idealnya juga salin ke media cadangan.
3. Pastikan proses selesai. Arsip memuat catatan, riwayat, lampiran, dan preferensi; API key tidak ikut.
4. Untuk memulihkan, pilih arsip yang sebelumnya dibuat Mas AI. Pemulihan memeriksa integritas dan membuat salinan pemulihan data lama sebelum penggantian.
5. Setelah selesai, buka beberapa catatan dan lampiran, serta periksa deck, kuis, dan mind map.

Lakukan backup sebelum upgrade. Menghapus aplikasi tidak dimaksudkan untuk menghapus notebook pengguna. Menghapus manual folder data aplikasi akan menghapus data lokal; simpan backup terlebih dahulu.
