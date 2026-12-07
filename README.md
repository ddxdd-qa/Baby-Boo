# Ruang Bayi

Website catatan satu keluarga untuk menyusui, ganti popok, dan kondisi bayi. Jam ditampilkan sesuai zona waktu perangkat. Catatan disimpan di Neon Postgres dan bisa dibuka dari perangkat lain dengan kunci akses yang sama.

## Pasang di Vercel

1. Buat database di [Neon](https://console.neon.tech/). Jalankan `schema.sql` sekali melalui SQL Editor pada database yang akan dipakai.
2. Impor repositori yang berisi folder proyek ini ke Vercel. Pilih **Other** sebagai Framework Preset jika diminta. Jika proyek berada di subfolder, pilih subfolder tersebut sebagai Root Directory. Alternatifnya, jalankan `npx vercel` dari folder proyek.
3. Di **Settings → Environment Variables**, tambahkan:
   - `DATABASE_URL` dengan connection string dari Neon **Connect**. Gunakan koneksi dengan SSL.
   - `BABYBOO_KEY` dengan kunci acak khusus keluarga. Buat dengan `openssl rand -hex 32` dan simpan di pengelola kata sandi. Bagikan hanya kepada pengasuh yang boleh melihat serta menambah catatan.
4. Deploy ulang setelah mengisi variabel. Untuk deploy production lewat CLI, jalankan `npx vercel --prod`.
5. Buka URL HTTPS, masuk dengan kunci keluarga, lalu cek bahwa satu catatan percobaan muncul di riwayat.

Untuk pengembangan lokal, gunakan Node.js 22, `npm ci`, kemudian `npx vercel dev` dengan variabel yang sama dan database pengembangan tersendiri. Peramban modern mengizinkan cookie Secure pada localhost. Gunakan database terpisah untuk preview jika preview diaktifkan.

Mengganti `BABYBOO_KEY` dan menerbitkan ulang aplikasi akan membatalkan sesi sebelumnya.

## Masuk dengan satu akun Google

Buat OAuth client jenis **Web application** di Google Cloud. Tambahkan
`https://baby-boo-one.vercel.app/api/records?action=google-callback` sebagai
Authorized redirect URI. Tambahkan kedua variabel `GOOGLE_CLIENT_ID` dan
`GOOGLE_CLIENT_SECRET` di Vercel Production, lalu deploy ulang. Jika aplikasi
OAuth Google masih berstatus Testing, masukkan `dedy.blinda94@gmail.com`
sebagai test user. Baby-Boo menerima hanya alamat Gmail tersebut setelah Google
memverifikasi alamatnya. Saat Google aktif, sesi lama berakhir dan akses
dengan kunci keluarga dinonaktifkan.
