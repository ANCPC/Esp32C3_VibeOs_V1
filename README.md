# Continuum V6 — A Vibe-Coded Headless OS for ESP32-C3

**Continuum V6** is a **vibe-coded** headless operating system for the **ESP32-C3** microcontroller that mimics a basic Linux GNOME environment, complete with a fully functional file system, persistent memory, and a web-based desktop — all fitting inside just **4 MB of storage**.

This project is explicitly **vibe-coded**: it was built iteratively, experimentally, and with a focus on getting things working rather than adhering to rigid engineering standards. That means the code is approachable, hackable, and **fully open for you to use as a base for your own projects** — whether you're building a tiny web desktop, a persistent file server, or an IoT interface on an ESP32.

> **Note:** The USB protocol, LED visuals, and status packets are identical to V5, so existing PC programs need no changes. V5-core edits are tagged `[V6]` in the `.ino` file.

---

## ✨ Features

- **Web-based Desktop** — Access a GNOME-like interface directly from your browser.
- **Fully Functional File System** — Store, manage, and serve files from the ESP32's flash memory.
- **Persistent Memory** — Settings and files survive reboots.
- **Tiny Footprint** — The entire OS, including the web desktop, fits in 4 MB of flash.
- **App System** — Install your own apps by dropping `.html`, folders, or `.zip` files into the App Manager.
- **Hotspot & Home Wi-Fi** — Use the ESP32 as a standalone hotspot or connect it to your local network.
- **Vibe-Coded** — Built for fun and experimentation, not corporate compliance.

---

## 💡 LED Features (Personal Project — Work in Progress)

The **LED system** is a **personal project** by the author. It is currently **under active development** and is **not part of the public feature set yet**.

- The LED visuals and status packets are **identical to V5**, so existing PC programs that talk to the LEDs will continue to work unchanged.
- **For now, the LED-related code can be ignored** if you are using this project as a base — it does not affect the core OS, web desktop, file system, or app system.
- The LED project will be **publicly shared once it is completed**. Until then, treat the LED functionality as experimental and subject to change.
- If you want to experiment with the LED code yourself, it is tagged `[V6]` where it differs from V5 in the `.ino` file. But you do not need it to use the rest of the project.

> **TL;DR:** LED stuff = personal WIP, safe to ignore for now, will be shared publicly when done.

---

## 📦 Requirements & Installation

### Required Hardware
- An **ESP32-C3** development board with at least **4 MB of flash**.

### Arduino IDE Setup
1.  Open the project in the Arduino IDE.
2.  Select the following board settings:
    - **Board:** `ESP32C3 Dev Module`
    - **USB CDC On Boot:** `Enabled`
    - **Flash Size:** `4MB`
    - **Partition Scheme:** `Huge APP (3MB No OTA/1MB SPIFFS)`  
      *(This only raises the IDE size check; the actual layout comes from `partitions.csv`.)*
3.  Ensure `partitions.csv` is present in the sketch folder. The IDE copies it automatically.
4.  *(Optional)* Run `bash tools/install_partitions.sh` to add a menu entry for the partition scheme.
5.  Quit the PC Continuum program (if running), **upload** the firmware, then start the program again.

> **Important:** The new V6 layout moves the storage area. Files from the old layout will be wiped once. Wi-Fi credentials and the desktop password are preserved.

---

## 🌐 Accessing the Desktop

You can reach the web desktop in two ways:

### Option 1: Hotspot Mode (Standalone)
- Join the Wi-Fi network **`Continuum-XXXX`** (password: `continuum`).
- Open **`http://192.168.4.1`** in your browser.

### Option 2: Home Wi-Fi (Networked)
- Connect the ESP32 to your home network via **Settings → Wi-Fi**.
- Open **`http://continuum.local`** from any device on the same network.
- *Tip:* Enable "Share internet through the hotspot" if you want the hotspot to have internet access while still being connected to your home Wi-Fi.

> **Default desktop password:** `continuum`  
> You can change this in **Settings → Security**.

---

## 📱 Installing Your Own Apps

The **App Manager** lets you install custom applications. You can:

- Drag and drop a `.html` file, a folder, or a `.zip` archive onto the App Manager window.
- Apps are installed into the **`/Apps/`** directory on the ESP32's file system.

Because the project is vibe-coded and intentionally simple, you can easily inspect how apps are served and build your own.

---

## 🗂️ Project Structure

Here's a quick overview of the key files in this repository:

| File | Purpose |
|------|---------|
| `continuum_v6_esp32.ino` | Main Arduino sketch — contains the core OS logic, web server, and V5 lighting core. |
| `os.h` | Header file with OS-level definitions, data structures, and helper functions. |
| `partitions.csv` | Custom partition table defining the flash layout (storage, app, etc.). |
| `make_webui.py` | Python script for generating or building the web UI assets. |
| `tools/install_partitions.sh` | Optional helper script to add the partition scheme to the Arduino IDE menu. |
| `LICENSE` | License file for the project. |

> **Note:** The repository may contain additional files not listed here. The structure is intentionally lightweight to make it easy to understand and modify.

---

## 🧩 Using This as a Base for Your Own Projects

**This project is explicitly vibe-coded and designed to be hacked, modified, and reused.**

- **No strict architecture:** The code is written for clarity and experimentation, not enterprise standards.
- **MIT-style freedom:** You are free to use this project as a starting point for your own ESP32-C3 web desktop, file server, or IoT interface.
- **Easy to extend:** The web UI is plain HTML/JS, the file system is simple, and the partition table is documented.
- **Learn by example:** See how a web server, file system, and persistent storage can be squeezed into 4 MB of flash.
- **LED code optional:** The personal LED project is not required to use the OS — ignore it for now, it will be shared publicly when complete.

If you build something cool on top of this, consider sharing it back — but there's no obligation. Vibe coding is about exploration.

---

## 📄 License

This project is licensed under the terms included in the `LICENSE` file in this repository.

---

## 🙏 Acknowledgements

- Built with the **Arduino ESP32 core**.
- Inspired by the idea of a tiny, browser-based desktop that runs on a microcontroller.
- **Vibe-coded** by [ANCPC](https://github.com/ANCPC) — because sometimes the best way to learn is to just start building.
