# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Skema data Dinsos P3A

Skema PostgreSQL untuk Supabase tersedia di [`supabase/schema.sql`](./supabase/schema.sql). Jalankan sekali melalui SQL Editor Supabase.

- Satu tabel `lokasi_kegiatan` menampung enam bidang: Dayasos, Rehsos, UPTD PPA, KHP2HA, P3A, dan PSKB. Tabel mewajibkan koordinat, nama lokasi/bidang, detail JSONB, dan tahun kegiatan.
- Peta selalu mengambil seluruh baris `lokasi_kegiatan` secara langsung dari Supabase saat halaman dimuat, termasuk untuk pengunjung anonim, lalu mencocokkan `nama_bidang` ke kontrol Manajemen Layer. Perubahan tabel juga diterima melalui Supabase Realtime.
- Skema memberi akses `SELECT` kepada peran `anon` dan `authenticated`, serta akses `INSERT`/`DELETE` kepada pengguna terautentikasi untuk impor penggantian kategori. Batasi akun yang dapat masuk ke admin; kebijakan tulis ini berlaku untuk semua pengguna Supabase terautentikasi. Tinjau data sebelum mengaktifkan akses baca publik: Data UPTD PPA dapat sangat sensitif; jangan menyimpan identitas korban atau informasi pribadi yang tidak diperlukan di `detail_informasi`.

## Konfigurasi Supabase

Salin `.env.example` menjadi `.env.local`, lalu isi URL proyek dan anon/publishable key dari pengaturan Supabase. Vite membaca variabel dengan awalan `VITE_` dan menyertakannya di bundle browser, jadi anon key bukan rahasia; jangan pernah menaruh `service_role` key di aplikasi frontend. Batasi akses dengan kebijakan RLS yang sesuai.

Client tersedia dari `src/supabaseClient.js`:

```js
import { supabase } from './supabaseClient'
```

### Impor CSV oleh admin

Halaman Dashboard Admin menerima file CSV, XLSX, dan XLS. Fungsi `importCsvToSupabase` di `src/importCsvToSupabase.js` menyimpan unggahan langsung ke `lokasi_kegiatan`. Kolom lokasi memerlukan `latitude` (atau `lat`/`lintang`), `longitude` (atau `lon`/`bujur`), dan `nama_lokasi` (atau `lokasi`); tahun kosong menggunakan 2026. Kolom `jenis_kategori` (atau `kategori`) disimpan bersama kolom lain di `detail_informasi`. Impor mengganti data lama hanya untuk bidang dan kategori yang tercakup; jika tidak ada kategori, seluruh data bidang yang dipilih diganti, kecuali untuk PSKB yang mensyaratkan kategori pada setiap baris agar kategori lain tidak terhapus.

Terapkan grant dan kebijakan `INSERT`/`DELETE` di `supabase/schema.sql` pada proyek Supabase sebelum memakai unggah; kebijakan yang diberikan mengizinkan semua pengguna terautentikasi sehingga akses akun admin harus dibatasi.

```js
import { importCsvToSupabase } from './importCsvToSupabase.js'

const result = await importCsvToSupabase(file, 'Dayasos', 'Lembaga (LKS)')
console.log(`${result.jumlahDataDiimpor} baris berhasil diimpor`)
```
