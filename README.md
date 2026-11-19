# AC Remote Webapp

## Stack (locked)
Vite + React18 + TS strict + Tailwind + Zustand + Vitest. NO new deps without asking.

## Aturan komunikasi (WAJIB)
- Balas maksimal 8 baris. Tanpa narasi, tanpa pujian, tanpa ringkasan panjang.
- Jangan jelaskan kode kecuali saya tulis "JELASKAN".
- Output: nama file + kode. Selesai.

## Aturan konteks (WAJIB)
- Baca HANYA file yang disebut di prompt. Jangan scan repo.
- DILARANG baca: node_modules, dist, *.lock, package-lock.json, firmware/build.
- Jangan refactor/rename di luar scope fase aktif.
- Boilerplate berulang > 3 file: tulis script generator di scripts/, bukan file satu-satu.

## Kontrak
src/core/types.ts adalah SUMBER KEBENARAN. Jangan ubah tanpa izin.
Semua driver implement AcDriver. IR = write-only, selalu kirim FULL state.

## Definisi selesai per fase
npx tsc --noEmit OK + npm test OK + tulis 3 baris ke docs/PROGRESS.md.

## Bahasa
Identifier & kode: English. Komentar: hanya untuk logika non-obvious, 1 baris.
