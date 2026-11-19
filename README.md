# AC Remote — Webapp Remote AC Universal

PWA untuk mengontrol AC lama (infrared) maupun AC baru (WiFi/Bluetooth) dari satu antarmuka.
Browser tidak dapat memancarkan IR, sehingga perintah dieksekusi melalui bridge ESP32
atau Home Assistant.

## Fitur
- Kontrol power, suhu, mode, fan, swing per unit
- Multi-device & multi-room dengan shadow state (IR tidak memberi feedback)
- Adapter: Home Assistant (WiFi/cloud), ESP32 bridge (IR/BLE), Mock (dev tanpa hardware)
- Jadwal, scene multi-AC, PWA dengan offline shell

## Arsitektur
PWA (React) → antarmuka AcDriver → { ha | esp | mock } → unit AC
Kontrak tunggal: `src/core/types.ts`

## Prasyarat
- Node.js >= 20 dan npm
- Opsional: Home Assistant + long-lived access token
- Opsional: ESP32 + IR LED (GPIO4, via transistor) + receiver VS1838B (GPIO14)

## Menjalankan
    npm i
    npm run dev        # http://localhost:5173
    npm test
    npx tsc --noEmit
    npm run build

## Konfigurasi
Tidak memakai file .env. URL dan token Home Assistant disimpan di localStorage
melalui halaman Setup. Jangan pernah commit token.
Bridge hanya untuk jaringan LAN — jangan expose langsung ke internet.

## Struktur
    src/core      logika murni: state, registry, scheduler, presets
    src/drivers   adapter: ha, esp, mock
    src/ui        komponen antarmuka
    firmware/     konfigurasi ESPHome bridge
    docs/         PLAN.md (roadmap), PROGRESS.md (log fase), LEARN.md (capture IR)

## Status
Bertahap mengikuti docs/PLAN.md (F1–F9). MVP = F1–F5 (IR + Home Assistant).

## Batasan yang diketahui
- IR bersifat write-only dan stateful: tiap perintah mengirim seluruh state.
  UI menampilkan status "terkirim", bukan "terkonfirmasi".
- Web Bluetooth tidak didukung di iOS Safari, sehingga BLE harus lewat bridge.
- AC Bluetooth memakai protokol proprietary dan dijadwalkan paling akhir (v2).
  Hampir semua AC BLE tetap menerima perintah IR.

## Catatan pengembang
Instruksi untuk AI assistant berada di CLAUDE.md, bukan di file ini.
