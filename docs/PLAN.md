# PLAN — AC Remote Webapp

## File yang sudah disiapkan manual dari chat
- [x] src/core/types.ts
- [x] src/core/state.ts
- [x] src/core/presets.ts
- [x] src/drivers/ha.ts
  - Catatan: terapkan koreksi haSubscribe + import normalizeState.
  - JANGAN generate ulang ha.ts.

---

## F1 — Core logic
Tujuan: fondasi state, registry driver, mock adapter, dan unit test.

Checklist:
- [x] src/core/types.ts
- [x] src/core/state.ts
- [ ] src/core/registry.ts
- [ ] src/drivers/mock.ts
- [ ] tests/state.test.ts

Detail:
- registry.ts: register/get driver by id.
- mock.ts: implement AcDriver, in-memory, latency 150ms, feedback:true.
- tests: clamp suhu, mode invalid, step 0.5, power off tetap simpan setpoint,
  patch kosong, eco/sleep unsupported.

Selesai bila:
- npx tsc --noEmit pass
- npm test pass

---

## F2 — UI remote
Tujuan: remote AC mobile-first yang bisa dipakai dengan mock driver.

Checklist:
- [ ] src/store.ts
- [ ] src/ui/Remote.tsx
- [ ] wiring di App.tsx / main.tsx

Detail:
- store.ts: Zustand, devices, activeId, send(patch), optimistic update,
  rollback saat error, debounce 400ms.
- Remote.tsx: power, suhu ±, mode, fan, swing, eco/sleep jika caps mendukung.
- Tampilkan badge "IR: no feedback" bila caps.feedback=false.
- Tap target minimal 48px, dark mode, tanpa UI library berat.

Selesai bila:
- npm run dev jalan
- remote mock bisa mengubah state
- tsc pass

---

## F3 — Device manager
Tujuan: tambah/edit/hapus device, pilih merek, simpan permanen.

Checklist:
- [x] src/core/presets.ts
- [ ] src/ui/DeviceList.tsx
- [ ] src/ui/Setup.tsx
- [ ] persist localStorage key "ac-remote:v1"

Detail:
- DeviceList: daftar AC per ruangan, pilih device aktif.
- Setup: CRUD device, pilih transport, driverId, address/entity_id.
- Gunakan presets.ts dan makeDevice(), jangan tulis ulang data merek.
- Persist state + config, migrasi versi sederhana.

Selesai bila:
- device bisa ditambah/edit/hapus
- reload browser tidak menghilangkan device
- tsc pass

---

## F4 — Home Assistant adapter
Tujuan: kontrol AC nyata lewat Home Assistant climate entity.

Checklist:
- [x] src/drivers/ha.ts
- [ ] terapkan koreksi haSubscribe
- [ ] import normalizeState dari core/state
- [ ] register haDriver di main.tsx
- [ ] simpan config HA via localStorage / Setup UI

Detail:
- WebSocket native, tanpa dependency baru.
- Auth long-lived token.
- get_states + subscribe_events state_changed.
- Mapping climate.* ke AcState/AcCaps.
- write: turn_off, set_temperature, set_hvac_mode, set_fan_mode,
  set_swing_mode, set_preset_mode.
- Sequential call + jeda 120ms untuk entity IR.

Selesai bila:
- haListEntities() mengembalikan climate entity
- probe/read/write berhasil ke entity HA
- tsc pass

Catatan:
- JANGAN jalankan /f 4 untuk generate ulang ha.ts.
- Fase ini cukup wiring + test manual.

---

## F5 — Firmware ESPHome + learning IR
Tujuan: bridge ESP32 untuk AC infrared dan capture remote asli.

Checklist:
- [ ] firmware/esphome/ac-bridge.yaml
- [ ] firmware/esphome/secrets.example.yaml
- [ ] docs/LEARN.md

Detail:
- ESP32 + IR LED GPIO4 via transistor.
- Receiver VS1838B GPIO14.
- remote_transmitter carrier_duty_percent 50%.
- remote_receiver dump:all untuk learning.
- Contoh climate platform: daikin/gree/lg/mitsubishi/coolix.
- LEARN.md: cara capture kode remote asli, simpan raw/pronto, replay.

Selesai bila:
- YAML masuk akal dan siap flash ESPHome
- dokumen learning singkat, maksimal 25 baris
- tidak menulis C++ di fase ini

---

## F6 — Bridge mandiri ESP32 IRac
Tujuan: alternatif tanpa Home Assistant, pakai ESP32 REST bridge sendiri.

Status: OPSIONAL. Lewati jika sudah puas dengan Home Assistant.

Checklist:
- [ ] firmware/esp32/main.cpp
- [ ] src/drivers/esp.ts
- [ ] register espDriver

Detail:
- main.cpp pakai IRremoteESP8266 kelas IRac.
- Endpoint:
  - POST /ac {protocol, power, mode, temp, fan, swing}
  - GET /status
- mDNS nama ac-bridge.
- WiFi fallback AP bila perlu.
- esp.ts implement AcDriver.
- IR feedback:false, read mengembalikan shadow state.
- Selalu kirim FULL state, bukan tombol incremental.

Selesai bila:
- bridge bisa menerima POST /ac
- driver esp bisa write state
- tsc pass

---

## F7 — Scheduler & scene
Tujuan: jadwal otomatis dan scene multi-AC.

Checklist:
- [ ] src/core/scheduler.ts
- [ ] src/ui/Schedule.tsx
- [ ] tests/scheduler.test.ts

Detail:
- Rule: id, deviceId, days[], time "HH:mm", patch.
- Tick 30 detik.
- Idempotent: jangan kirim ulang state yang sama.
- Catch-up maksimal 5 menit setelah tab aktif.
- Scene: array patch multi-device.
- Eksekusi serial dengan jeda 300ms untuk IR half-duplex.

Selesai bila:
- jadwal bisa dibuat/edit/hapus
- scheduler tidak spam perintah
- test scheduler pass
- tsc pass

---

## F8 — PWA offline
Tujuan: aplikasi bisa di-install dan tetap membuka shell saat offline.

Checklist:
- [ ] public/manifest.webmanifest
- [ ] public/sw.js
- [ ] ikon SVG placeholder
- [ ] install prompt
- [ ] offline banner

Detail:
- Cache hanya app shell.
- JANGAN cache API/WebSocket HA.
- Offline: tampilkan shadow state + banner
  "Offline, perintah ditunda".
- Install prompt sederhana, tidak memaksa.

Selesai bila:
- app bisa di-install sebagai PWA
- offline masih membuka UI
- tidak ada cache respons API sensitif
- build pass

---

## F9 — Hardening, build, deploy
Tujuan: aplikasi stabil, aman, dan siap dipakai harian.

Checklist:
- [ ] retry write 2x
- [ ] toast error
- [ ] rollback optimistic update
- [ ] guard suhu ekstrem
- [ ] konfirmasi sebelum "all off"
- [ ] npm run build
- [ ] docs/DEPLOY.md

Detail:
- Error handling untuk HA disconnect, entity unavailable, token invalid.
- Jangan expose token di log.
- Bridge hanya LAN, jangan expose langsung ke internet.
- Deploy bisa static hosting / local server / HTTPS LAN.
- Laporkan ukuran bundle 1 baris.

Selesai bila:
- npm run build pass
- tidak ada error TypeScript
- alur utama mock + HA + IR bridge terdokumentasi
