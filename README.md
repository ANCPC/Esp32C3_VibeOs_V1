# Continuum V6 — V5 lighting core + "Continuum OS" web desktop

USB protocol / LED visuals / status packets are identical to V5 (your PC program needs no change).
V5-core edits are tagged `[V6]` in the .ino.

## Install
1. `partitions.csv` is already in this folder (the IDE copies it automatically). Optional: `bash tools/install_partitions.sh` adds a menu entry.
2. Tools: Board ESP32C3 Dev Module · USB CDC On Boot Enabled · Flash Size 4MB ·
   **Partition Scheme: Huge APP (3MB No OTA/1MB SPIFFS)** (only raises the IDE size check; the real layout comes from partitions.csv)
3. Quit the PC Continuum program, Upload, start it again.
NOTE: the new layout moves the storage area, so files from the old layout are wiped once (Wi-Fi + password are kept).

## Open the desktop
* Join hotspot **Continuum-XXXX** (password `continuum`) -> http://192.168.4.1
* Or put the ESP32 on your home Wi-Fi (Settings -> Wi-Fi) and open **http://continuum.local** from your normal network
  — no need to leave your Wi-Fi. Turn on "Share internet through the hotspot" if you still want to use the hotspot with internet.
* Desktop password: `continuum` (change it in Settings -> Security).

## Your own apps
App Manager (or drag a `.html`, a folder, or a `.zip` onto its window) installs apps into /Apps/<name>/.
`<script src="/sdk.js">` gives you `OS.status() OS.led.set() OS.fs.* OS.gpio.* OS.term.run() …` (permissions declared in app.json
or `<meta name="os-perms" content="status,led,fs">`). Apps run in a sandbox. Full reference is inside App Manager.

## Terminal network tools
ping [-c N] HOST · traceroute HOST · nslookup HOST · ifconfig · nettest (checks Wi-Fi/router/internet/DNS/sharing) · ntp · curl [-I] URL · wget URL [file] · nat on|off|fix

## Recovery
printf '\xCC\xDD\x10\x01\x01\x10' > /dev/ttyACM0   # resets web settings (password, Wi-Fi, limits); files kept

## Rebuilding the web UI
Edit anything in `web/`, run `python3 make_webui.py`, upload again.
