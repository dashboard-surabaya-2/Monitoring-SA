# Integrasi CSV CTJ ke Google Sheets

Fitur ini hanya fasilitas tambahan pada halaman Monitoring CTJ. CSV yang dipilih hanya dikirim ke Google Sheets tujuan; CSV **bukan sumber data CTJ** dan tidak mengubah KPI, filter, peta, tabel, atau penyimpanan utama dashboard.

## Tujuan
- Spreadsheet: `1j6Qk9xxWeEBZeNWh_E665z-1JMCv8WB4PYVGEHE1Qj4`
- Tab tujuan yang sudah ada: `data copas`
- Setiap upload menggantikan isi kolom C:AK mulai sel C1.
- Kolom A:B, kolom di luar C:AK, dan tab lain tidak disentuh.

## Akses Admin bersama
- Tombol **Upload ke GSheet** hanya tampil saat sesi Admin MoraRepublic aktif.
- Login memakai Google Admin yang sudah ditetapkan: `bennyhad1205@gmail.com`.
- Sesi sama dengan Monitoring SA/SO/WO dan berakhir pukul 00.00 WIB.
- Backend CTJ memvalidasi token kembali ke backend utama. Kode akses terpisah tidak digunakan.

## Pemasangan / pembaruan

### 1. Perbarui backend utama MoraRepublic
1. Buka Apps Script backend utama yang digunakan Monitoring SA/SO/WO.
2. Perbarui file `Code.gs` dengan versi terbaru dari root repository ini.
3. Simpan, lalu pilih **Deploy > Manage deployments**.
4. Edit deployment Web App yang sedang digunakan, pilih **New version**, lalu deploy. Pertahankan URL `/exec` yang sama.
5. Pembaruan ini menambahkan endpoint validasi sesi Admin bersama.

### 2. Pasang Apps Script pada spreadsheet tujuan
1. Buka spreadsheet tujuan dan pastikan tab `data copas` sudah ada.
2. Pilih **Extensions > Apps Script**.
3. Ganti isi editor dengan file `integrasi-gsheet-ctj/Code.gs` dari repository ini, lalu simpan.
4. Pilih **Deploy > New deployment > Web app**.
5. Set **Execute as: Me** dan **Who has access: Anyone**.
6. Deploy dan salin URL Web App yang berakhiran `/exec`.

### 3. Gunakan dari Monitoring CTJ
1. Login Admin melalui tombol Google yang sudah tersedia di dashboard utama MoraRepublic.
2. Buka Monitoring CTJ. Tombol **Upload ke GSheet** hanya muncul selama sesi Admin aktif.
3. Tekan tombol, masukkan URL Web App CTJ satu kali, pilih CSV, lalu upload.
4. URL Web App disimpan di browser perangkat tersebut.

## Perilaku upload
- Data ditulis mulai C1 pada tab `data copas`.
- Isi kolom C:AK dibersihkan lalu diganti dengan data upload terbaru.
- Kolom A:B, kolom di luar C:AK, dan tab lain tetap aman.
- CSV maksimal 35 kolom, 50.000 baris, dan 500.000 sel.
- Baris lebih pendek dilengkapi sel kosong sampai 35 kolom.
- Nilai CSV ditulis sebagai teks untuk mencegah formula dari file CSV dieksekusi.
