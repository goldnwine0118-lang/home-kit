# Learning a remote you have no climate platform for

1. Flash `firmware/esphome/ac-bridge.yaml` (receiver has `dump: all`) and open the log:
   `esphome logs firmware/esphome/ac-bridge.yaml`
2. Point the original remote at the receiver (GPIO14), ~5 cm away, and press ONE button.
3. Read the log. A known protocol prints e.g. `Received Daikin: ...`; use that `climate` platform instead.
   Unknown ones print `Received Raw: 3500, -1700, 450, ...` (+ = mark, - = space, microseconds).
4. AC remotes send the whole state on every press. Capture one code per combination you need
   (e.g. cool/24/auto, cool/25/auto, off). Repeat each press twice and compare: a different code means noise.
5. Frame cut in two? Raise `buffer_size`, use `dump: raw`, or capture again closer to the receiver.
6. Save the code (raw array, or Pronto via `dump: pronto`) in your own notes/yaml.
7. Replay it from a `button` in the same yaml (no C++):
   ```yaml
   button:
     - platform: template
       name: "AC cool 24"
       on_press:
         - remote_transmitter.transmit_raw:
             carrier_frequency: 38kHz
             code: [3500, -1700, 450, -400, 450, -1300]   # paste the full captured array
   ```
   Pronto instead: `remote_transmitter.transmit_pronto: { data: "0000 006D ..." }`.
8. Test by pointing the LED at the AC. If it ignores it: wrong carrier (try 36kHz/40kHz), weak LED
   (check the transistor and resistor), or you pasted a truncated capture.
9. A stored code is one fixed state, so every temperature needs its own: prefer a real `climate` platform.
