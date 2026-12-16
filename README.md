# Kitabisa – Transparansi Dana (Versi Web)

Prototype web Fitur Transparansi Dana (Kelompok 3). Tiga peran — **Pengguna**, **Penggalang Dana**, **Tim Verifikasi** — memakai data yang sama di server, jadi bisa didemokan dari beberapa perangkat sekaligus. Foto struk dibaca otomatis (foto → teks) oleh **Gemini API**, lalu nominal, tanggal, toko, kategori, dan rincian barang langsung tercatat dan masuk ke dashboard aliran dana setelah diverifikasi.

## Yang dibutuhkan
- **Node.js 18 atau lebih baru** (unduh versi LTS di https://nodejs.org)
- **API key Gemini** (gratis): https://aistudio.google.com/apikey

## Cara menjalankan
1. Ekstrak folder ini, buka terminal / Command Prompt **di dalam folder** `kitabisa-web`.
2. Pasang dependensi (sekali saja):
   ```
   npm install
   ```
3. Salin `.env.example` menjadi `.env`, lalu isi:
   ```
   GEMINI_API_KEY=isi_api_key_kamu
   ```
   (Windows: `copy .env.example .env` lalu buka `.env` dengan Notepad.)
4. Jalankan:
   ```
   npm start
   ```
5. Buka **http://localhost:3000** di browser.
   Terminal juga menampilkan alamat seperti `http://192.168.x.x:3000` — buka alamat itu dari HP yang terhubung ke **WiFi yang sama** untuk demo di HP.

Tanpa API key aplikasi tetap jalan dalam **mode simulasi** (hasil baca struk berupa contoh).

## Skenario demo (3 perangkat)
1. **Laptop A – Penggalang Dana**: Masuk → Lapor → *Pilih foto* struk asli → struk dibaca otomatis → periksa → centang privasi → Kirim.
2. **Laptop B / HP – Tim Verifikasi**: laporan baru muncul di Antrean (otomatis, ±4 detik) → lihat *Pengecekan Otomatis* (nominal struk vs input, keyakinan AI) dan *Rincian dari Struk* → centang 3 poin → Verifikasi.
3. **HP – Pengguna**: menu **Transparansi** → pilih kampanye (yang didukung atau kampanye lain) → Dashboard naik, muncul notifikasi pop-up, Detail Bukti menampilkan foto + rincian barang dari struk.
4. Unggah struk yang **sama** dua kali → Tim Verifikasi melihat peringatan *Kemungkinan bukti ganda*.

Kembalikan data ke awal: menu **Akun → Reset data demo** (menghapus juga foto yang diunggah).

## Pembaruan Iterasi Sprint 2 (hasil feedback)
- **PB-11 Ringkasan sebelum kirim & tarik laporan:** tombol *Kirim Laporan* membuka ringkasan (Periksa Lagi / Kirim). Laporan berstatus *Menunggu verifikasi* bisa ditarik lewat *Tarik & Ubah Laporan*, lalu kembali ke form untuk diubah.
- **PB-12 Draf otomatis:** kalau penggalang pindah menu saat form sudah terisi, muncul konfirmasi; isian tersimpan sebagai draf (di browser) dan muncul kartu *Draf Laporan* di Beranda.
- **PB-13 Batalkan keputusan:** setelah Tim Verifikasi menekan Verifikasi / Kirim Revisi, ada tombol *Batalkan* selama 5 detik; keputusan baru dikirim ke server setelah itu.

## Struktur
```
server.js          server Express + API + pemanggilan Gemini
public/index.html  aplikasi (tampilan semua peran)
data/db.json       data laporan (dibuat otomatis)
data/uploads/      foto bukti yang diunggah
.env               API key (JANGAN dibagikan / di-upload)
```

## Catatan
- API key hanya disimpan di server (`.env`), **tidak** dikirim ke browser.
- Jika model di `GEMINI_MODEL` tidak tersedia atau kuota habis, server otomatis mencoba model Gemini lain.
- Paket gratis Gemini API dapat memakai data yang dikirim untuk peningkatan produk Google — **gunakan struk contoh/dummy**, bukan struk berisi data pribadi.
- Setelah demo selesai, hapus atau nonaktifkan API key di https://aistudio.google.com/apikey.

## Online-kan dengan Vercel (gratis)
Repo ini sudah berisi `vercel.json` dan `api/index.js`, jadi bisa langsung di-deploy ke Vercel.
1. Vercel → **Add New → Project** → import repo ini → **Deploy** (Framework: *Other*, tanpa build command).
2. **Settings → Environment Variables** → tambahkan `GEMINI_API_KEY` (dan opsional `GEMINI_MODEL`).
3. **Storage → Create Database → Upstash for Redis** (paket Free) → **Connect** ke project ini.
   Ini menyimpan laporan & foto secara online sehingga semua perangkat melihat data yang sama.
4. **Deployments → Redeploy** (atau push commit baru) agar variabel baru terbaca.

Tanpa langkah 3 aplikasi tetap jalan, tetapi data hanya sementara dan bisa berbeda antar perangkat.

