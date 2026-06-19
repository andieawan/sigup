# SiGup - Sistem Guru Pintar 🎓

Aplikasi manajemen absensi dan nilai sekolah modern khusus guru yang mengintegrasikan kecerdasan KKM Pintar, ekspor/impor data berkelanjutan, serta sinkronisasi dual-engine (SQLite lokal + Google Cloud Firestore) dengan pendekatan **Zero-Trust Security**.

---

## 📌 Deskripsi Proyek

**SiGup** dirancang untuk membantu para pendidik mengelola administrasi kelas secara cepat, andal, dan aman. Dengan antarmuka yang intuitif dan responsif, aplikasi ini mendukung pendaftaran absensi harian siswa, kalkulasi kelayakan nilai berdasarkan Kriteria Ketuntasan Minimal (KKM), serta visualisasi rekapitulasi data tingkat lanjut dalam format grafis dan statistik eksekutif.

---

## 🛠️ Fitur Utama

### 1. 📋 Manajemen Absensi (AbsensiView)
* Pencatatan kehadiran harian siswa secara real-time dengan status ringkas: **Hadir, Izin, Sakit,** dan **Alfa**.
* Statistik kehadiran otomatis per kelas guna memantau partisipasi siswa secara instan.

### 2. 📝 KKM Pintar & Manajemen Nilai (NilaiView)
* Pengaturan KKM dinamis per mata pelajaran untuk perbandingan ketuntasan nilai secara otomatis.
* Indikator warna visual (Hijau untuk Tuntas, Merah untuk Belum Tuntas) untuk mempermudah identifikasi kebutuhan remedial siswa.
* Dukungan impor dan manajemen data nilai berbasis tugas, kuis, dan ujian.

### 3. 📊 Dashboard Rekapitulasi Eksekutif (RekapView)
* Visualisasi grafik sebaran nilai dan tingkat tren kehadiran menggunakan pustaka visualisasi data tingkat tinggi.
* Ringkasan performa kelas komprehensif yang mempermudah guru dalam pelaporan statistik semester atau tahunan.

### 4. 🔒 Sinkronisasi Cloud Zero-Trust (Firebase Admin Sync)
* Mengintegrasikan sinkronisasi satu tombol dari database relasional lokal (SQLite) ke Google Cloud Firestore.
* Perlindungan menyeluruh menggunakan Firebase Security Rules yang ketat (Zero-Trust) untuk operasi penulisan client-side, sembari mempercayakan sinkronisasi latar belakang administratif kepada **Firebase Admin SDK** yang sepenuhnya aman di sisi server.

### 5. 👥 Panel Administratif & Manajemen Pengguna (AdminView)
* Kontrol akses berbasis peran (**Admin** dan **Guru**).
* Manajemen akun pengguna (membuat, menyunting, dan menghapus akun guru).
* Pemantauan ringkasan metrik sistem dan alat pemeliharaan database (Reset DB).

---

## 🧱 Arsitektur Sistem

Aplikasi ini menggunakan arsitektur **Full-Stack (Server + Client)** yang kokoh:

```
                  ┌────────────────────────────────────────┐
                  │          Vite + React Client           │
                  │  (Absensi, Nilai, Rekap, Profil, Admin)│
                  └───────────────────┬────────────────────┘
                                      │
                         Request API / Auth Headers
                                      ▼
                  ┌────────────────────────────────────────┐
                  │                 Server                 │
                  │   Express (Port 3000) / SQLite Engine  │
                  └───────────────────┬────────────────────┘
                                      │
                              Server-Side Sync
                                      ▼
                  ┌────────────────────────────────────────┐
                  │         Cloud Firestore Database       │
                  │   (Dilindungi Aturan Zero-Trust)        │
                  └────────────────────────────────────────┘
```

* **Frontend (Client):** React 18+, Vite, TypeScript, Tailwind CSS, Lucide Icons, dan Motion (untuk animasi transisi halaman).
* **Backend (Server):** Express.js, TypeScript Compiler (`tsx`/`esbuild`), database lokal SQLite3.
* **Cloud Storage & Database Sync:** Google Cloud Firestore via `firebase-admin` v12+.

---

## 🚀 Resolusi Tantangan Teknis Utama

Selama siklus pengembangan, sistem ini telah ditingkatkan melalui beberapa penyelesaian arsitektur yang penting:

### 1. Sinkronisasi Aman Sesuai Aturan Zero-Trust Firestore
* **Masalah:** Aturan Firestore (`firestore.rules`) mendefinisikan pencegahan keamanan yang ketat di mana penulisan data langsung dari Web Client dibatasi dengan aturan `isSignedIn()`. Penggunaan Web SDK standar di sisi backend untuk pemicu `/api/admin/sync` menyebabkan error `PERMISSION_DENIED`.
* **Solusi:** Migrasi logika sinkronisasi server-side di `server/firebase.ts` untuk menggunakan **Firebase Admin SDK** (`firebase-admin/app` & `firebase-admin/firestore`). Pendekatan ini melampaui aturan client Firestore secara aman lewat otentikasi administratif tanpa merusak aturan Zero-Trust yang berlaku untuk perangkat client publik.

### 2. Kompatibilitas Runtime `sqlite3` & GLIBC Container
* **Masalah:** Versi modul `sqlite3` biner bawaan mengalami kegagalan inisialisasi pada container produksi karena tidak menemukan pustaka sistem `GLIBC_2.38` di Linux host.
* **Solusi:** Peningkatan versi pustaka `sqlite3` ke `@5.1.7` di `package.json` untuk menjamin kompatibilitas penuh, pengenalan biner pre-built yang tangguh terhadap berbagai versi GLIBC, serta integrasi build yang stabil tanpa menghentikan ketersediaan server.

### 3. Penguatan Otorisasi Endpoint Berbasis Header (`X-User-Id` / `X-User-Role`)
* **Masalah:** Jalur administratif sensitif (`/api/admin/*`) memerlukan otentikasi peran yang ketat agar tidak dapat dieksploitasi dari luar.
* **Solusi:** Penerapan middleware Express kustom di `server/routes.ts` yang memverifikasi kecocokan identitas melalui header request (`X-User-Id` dan `X-User-Role`) langsung terhadap catatan tabel pengguna (`pengguna`) di SQLite lokal sebelum menyetujui akses ke fungsi administratif.

---

## ⚙️ Panduan Menjalankan Aplikasi

### 1. Syarat Sistem
* Node.js v18 atau v20+
* NPM v9+

### 2. Konfigurasi Variabel Lingkungan
Salin file `.env.example` ke `.env` untuk mendaftarkan variabel konfigurasi:

```bash
cp .env.example .env
```

Isi parameter lingkungan di dalam `.env`:
```env
# Kunci rahasia API Gemini AI (Otomatis disuntikkan secara aman jika menggunakan AI Studio)
GEMINI_API_KEY="AIzaSy..."

# URL Aplikasi utama saat ini
APP_URL="https://ais-dev-sz7lwvrnt4icahn6qlagjx-1023146688327.asia-southeast1.run.app"
```

### 3. Instalasi Dependensi
Jalankan perintah berikut untuk mengunduh seluruh pustaka yang diperlukan:
```bash
npm install
```

### 4. Menjalankan Server Pengembangan (Development Mode)
Jalankan dev server yang secara otomatis menyatukan build frontend Vite dengan backend Express:
```bash
npm run dev
```
Aplikasi dapat diakses di browser melalui link `http://localhost:3000`.

### 5. Membangun & Menjalankan Mode Produksi (Production Build)
Untuk mempersiapkan aset produksi yang optimal, jalankan:
```bash
npm run build
npm start
```

---

## 🔐 Ringkasan Aturan Keamanan Database
Rincian batasan ketat pencegahan serangan (*The Dirty Dozen Exploit Payloads*) didokumentasikan secara rinci di dalam file `security_spec.md` dan diuji secara berkala dengan aturan yang dideklarasikan pada file `firestore.rules`.
# sigup
