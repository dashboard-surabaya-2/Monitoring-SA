# Integrasi CSV CTJ ke Google Sheets

Integrasi ini berdiri sendiri dari data Monitoring CTJ.

## Tujuan
- Spreadsheet: `1j6Qk9xxWeEBZeNWh_E665z-1JMCv8WB4PYVGEHE1Qj4`
- Tab khusus: `UPLOAD CTJ`
- Setiap upload menggantikan isi tab `UPLOAD CTJ` saja.
- Tab lain dalam spreadsheet tidak disentuh.
- CSV yang dipilih dikirim langsung; data CTJ, KPI, filter, dan penyimpanan dashboard tidak dibaca atau diubah.

## Pemasangan sekali saja
1. Buka spreadsheet tujuan.
2. Pilih **Extensions > Apps Script**.
3. Ganti isi editor dengan file `Code.gs` dari folder ini, lalu simpan.
4. Jalankan fungsi `setUploadKey` dari editor. Berikan izin Google, lalu masukkan kode rahasia minimal 20 karakter. Simpan kode tersebut.
5. Pilih **Deploy > New deployment > Web app**.
6. Set **Execute as: Me** dan **Who has access: Anyone**. Kode akses tetap wajib untuk menerima upload.
7. Deploy, salin URL Web App yang berakhiran `/exec`.
8. Buka dashboard CTJ, tekan **Upload ke GSheet**, masukkan URL Web App, kode akses, dan pilih CSV.

URL Web App disimpan di browser perangkat yang digunakan. Kode akses tidak disimpan oleh dashboard.

## Perilaku
- Tab `UPLOAD CTJ` dibuat otomatis jika belum ada.
- Isi tab `UPLOAD CTJ` diganti setiap upload baru agar tidak menumpuk duplikat.
- Tab lain tidak diubah.
- Baris pertama CSV dianggap sebagai header.
- Batas satu upload: 50.000 baris dan 500.000 sel.
- Nilai CSV ditulis sebagai teks untuk mencegah formula dari file CSV dieksekusi.
