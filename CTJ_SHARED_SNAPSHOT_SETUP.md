# Snapshot Visit CTJ Bersama

Fitur highlight cluster tidak visit kemarin menggunakan snapshot terpusat pada backend Google Apps Script utama MoraRepublic. Semua browser membaca snapshot yang sama; snapshot tidak disimpan di localStorage perangkat.

## Alur

1. Setelah data CTJ terbaru berhasil dimuat dari Google Sheets, dashboard yang dibuka oleh Admin MoraRepublic mengirim CSV ke backend utama.
2. Backend menyimpan snapshot harian di Google Drive bersama, memakai lock agar dua pengguna tidak saling menimpa.
3. Jika snapshot pertama pada tanggal baru, data hari sebelumnya dipindahkan menjadi pembanding. Upload berikutnya pada tanggal yang sama memperbarui data hari ini tanpa mengganti pembanding kemarin.
4. Semua pengguna membaca pembanding yang sama melalui endpoint publik JSONP.
5. Perbandingan dilakukan berdasarkan Cluster ID. Cluster yang Visit MTD-nya tetap sama dan masih di bawah 20 akan ditampilkan dalam report WhatsApp, dikelompokkan berdasarkan ASM dengan nama AE.

## Aktivasi backend

1. Gabungkan Pull Request fitur CTJ ini ke branch `main`.
2. Buka project Apps Script backend utama yang dipakai Monitoring SA/SO/WO.
3. Ganti isi `Code.gs` dengan versi terbaru pada branch `main` repository ini.
4. Simpan, lalu pilih **Deploy → Manage deployments → Edit → New version → Deploy**. Pertahankan URL Web App `/exec` yang sama.
5. Tidak perlu membuat folder Drive secara manual; endpoint membuat folder snapshot saat sinkronisasi pertama.

## Aktivasi snapshot awal

- Setelah backend diperbarui, Admin MoraRepublic perlu membuka Dashboard CTJ setelah data CTJ hari itu selesai diperbarui.
- Sinkronisasi pertama hanya membangun baseline; daftar pembanding aktif setelah snapshot hari sebelumnya tersedia.
- Pengguna lain cukup membuka dashboard; mereka tidak perlu login Admin dan akan membaca snapshot bersama.
- Jika Admin belum membuka dashboard setelah data terbaru diunggah, snapshot hari itu belum tersinkron dan report akan menampilkan keterangan bahwa snapshot hari ini belum tersedia.

## Catatan

Snapshot disimpan pada satu file JSON di folder Google Drive khusus backend dan diperbarui secara terkunci. Data hanya menyimpan snapshot sebelumnya dan snapshot terbaru, bukan histori tak terbatas.