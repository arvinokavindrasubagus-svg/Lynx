<p align="center">
  <img src="src/renderer/assets/logo.svg" width="96" height="96" alt="LYNX lynx-head logo" />
</p>

<h1 align="center">LYNX</h1>
<p align="center"><strong>Performance, Refined.</strong></p>
<p align="center">
  A monochrome Roblox performance companion for Windows.<br />
  Built with Electron and vanilla ES modules, backed by a native C++ core that talks to NVAPI directly. No bundler, no framework, no injected code.
</p>

---

## What LYNX is

LYNX is a desktop companion for people who tune their Roblox client and want to see what changed. It reads the Roblox installation on your machine, writes fast-flag configuration to `ClientAppSettings.json` with timestamped backups, previews monochrome shader studies in WebGL2, reports live GPU telemetry over NVAPI, and can read and write NVIDIA driver base-profile settings with a backup and read-back verification before and after every change. Extensions are declarative and permission-gated.

It is **not** a Roblox client, game engine, executor, asset dumper, chat system, or security bypass. It does not inject into Roblox, modify its rendering pipeline, or pretend an integration exists when it does not.

## Real functionality vs. boundaries

This table is the contract. Anything labelled preview is preview-only and never touches Roblox.

| Area | What actually works | Explicit boundary |
| --- | --- | --- |
| **FFlag Manager** | Reads and writes `ClientAppSettings.json` for the newest Roblox player install. Creates a timestamped backup before every write. Search, filter, import, export, restore. | Roblox does not document or support fast flags. LYNX verifies the file write, **not** that a flag changes the client. Status labels describe how well a key name is established. |
| **Presets** | Five core profiles are shared with the dashboard and live bar. The FFlag tab adds 15 performance templates grouped by frame cap, low-resource use, backend, visual cost, hybrid and interface. Applying a template writes its fixed values, creates a backup and marks the active profile as Custom. | Presets and templates are fixed values, not measured guarantees. Roblox can ignore or remove any key; effects are not verified. Visual results vary by experience, GPU and client version. |
| **Shader System** | Four built-in packs and imported packs render in a real WebGL2 canvas. Parameters update live. Import/export as JSON. | Preview only. Roblox exposes no public shader pipeline, so LYNX never applies shaders to Roblox. |
| **NVIDIA Inspector** | Reads adapter, driver, VRAM, temperature and utilisation directly over NVAPI. Reads the driver **base profile**, changes five official settings through NVAPI, snapshots the current values to disk first, and reads every change back from the driver to verify it. Profile documents can be saved, compared, imported, exported, reset to defaults and applied to the driver. | Writes target the **base profile**, so they affect every application without its own NVIDIA profile, not only Roblox. Elevation may be required on some systems. LYNX manages five settings: Frame Rate Limiter, Power management mode, Vertical Sync, Texture filtering - Quality, and Antialiasing - Mode. |
| **Extensions** | Install declarative JSON manifests, grant or revoke declared permissions, enable/disable, verify SHA-256 integrity, run a fixed action vocabulary. | No marketplace backend, remote listings, publisher verification, remote ratings or update service. No arbitrary extension code is executed. |
| **Live Control Bar** | A second frameless, always-on-top window toggled by a real global `Ctrl + Alt + L` shortcut. Writes presets and individual frame/quality flags; toggles shader previews; runs permitted extension actions; adjusts its own glass opacity. | Shortcut registration depends on Windows and on no other app owning the chord. If registration fails, the UI says so. It never claims to control Roblox directly. |
| **Appearance** | Glass opacity, blur, corner radius, motion multiplier, grain, dashboard layout, panel visibility, live bar opacity and visible controls. Persisted to disk. | The palette is fixed to black, white and grey. There is no accent-colour option. |
| **Roblox client** | Detects player installs, the active config path, whether the client is running, and whether the config is readable. | LYNX cannot verify individual flag effects and does not attach to a running game. |

## Requirements

- **Windows 10/11** for Roblox detection, config writes and the global shortcut. The UI and local profile stores also run elsewhere, but Roblox writes are Windows-only by design.
- **Node.js 22.12 or newer**, npm, **MSYS2 UCRT64** (`g++`, CMake, Ninja) only when building from source. The portable release bundles its own runtime and the compiled core.
- Roblox Player installed under `%LOCALAPPDATA%\Roblox\Versions` for flag writes.
- An NVIDIA GPU and driver for NVAPI telemetry and driver-profile control. Without `nvapi64.dll`, those surfaces report unavailability and the rest of LYNX still works.

## Download

Grab `LYNX-0.0.1-portable.exe` from [Releases](https://github.com/arvinokavindrasubagus-svg/Lynx/releases). It is a single portable executable: no installer and no Node.js installation required.

The build is **not code-signed**, so Windows SmartScreen may warn on first launch. Choose **More info → Run anyway** only if you trust the build; the SHA-256 checksum is published with the release.

## Run from source

```bash
git clone https://github.com/arvinokavindrasubagus-svg/Lynx.git
cd Lynx
npm install
npm run core
npm start
```

`npm run core` compiles `native/bin/lynx-core.exe` with CMake, Ninja and MSYS2 UCRT64 g++. If `g++` is not on `PATH`, the script looks in the usual MSYS2 locations. If the core is missing at launch, data surfaces report that it must be built instead of showing fabricated values. `npm run dev` is the same launch with a `--dev` argument reserved for development.

### Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + Alt + L` | Show or hide the global live control bar |
| `Ctrl + 1` … `Ctrl + 6` | Jump between Dashboard, FFlags, Shaders, NVIDIA, Extensions and Appearance |
| `Esc` | Hide the live control bar |

## The modules

### Dashboard

Client detection, active profile, GPU readout, on-disk graphics values, enabled extensions, recent activity and quick controls for frame cap, quality level and post-processing. Every quick control writes a single key and reports the backup it created. Write controls are disabled with an explanation when no Roblox installation is found.

### FFlag Manager

A catalog of ten keys, each labelled `documented` or `unverified`. There are no effect claims. Each entry shows its key name, category, description, conflicts and current on-disk value. Values are validated in the main process against the catalog before writing.

Alongside the five core profiles, the tab offers **15 performance templates** as filterable cards. They are fixed combinations of the same validated keys — for example 360/240/144/120/90/60/30 FPS targets, low-end and integrated-GPU setups, D3D11/Vulkan preferences, reduced visual cost and a quality-at-120 hybrid. Each card previews its values; applying one goes through the same confirmation, backup and verification path as a core preset. Because the active-profile selector only knows the five core profiles, a template marks the profile as Custom.

- **Backups** are full snapshots named `<timestamp>-<random>.json` in the LYNX data folder. Restoring a backup snapshots the current file first, so a restore is reversible.
- **Import/export** uses the versioned format `lynx.fflags/1`.
- **Custom flags** are accepted only with a valid key shape and a boolean, finite number or string value. They are always treated as unverified.
- **Custom profile** is selected automatically when a write does not come from a fixed preset.

### Shader System

Built-in studies: **Mono Grade**, **Film Grain**, **Scanline** and **Edge Sharpen**. Each compiles a real GLSL ES 3.00 fragment shader in a sandboxed canvas. Sliders change uniforms immediately. The pack switch controls whether the preview animates; it does not change Roblox.

Imported packs are limited in size and must contain a `void main` entry point. Invalid or unlinkable shaders show a fallback message instead of failing the view.

### NVIDIA Profile Inspector

Telemetry and driver access come from `nvapi64.dll` through the native core. LYNX resolves NVAPI at runtime; there is no static NVAPI import library and no separate NVIDIA tool.

- **Reads** the adapter name, driver version and branch, VRAM usage, temperature and utilisation.
- **Reads** the driver **base profile** and five settings: Frame Rate Limiter, Power management mode, Vertical Sync, Texture filtering - Quality, and Antialiasing - Mode.
- **Writes** selected values to the base profile through `NvAPI_DRS_SaveSettings`, after writing a timestamped backup under `%APPDATA%\LYNX\nvidia-backups\`. Every changed value is read back and compared before the operation reports success.
- **Restores** any backup, snapshotting the current state first so a restore is itself reversible.
- **Resets** the five managed settings to their driver defaults.
- **Local profiles** are documents in `%APPDATA%\LYNX\nvidia-profiles.json`. They can be compared, imported, exported, and applied to the driver through the same confirmation flow. Imports are validated against the live driver catalog.

Base-profile changes affect every application that does not have its own NVIDIA profile. The UI states this before confirmation, shows exactly which values will change, and requires an explicit confirmation. Some systems require running LYNX as administrator; an access-denied response is shown with that hint.

### Extension Ecosystem

Extensions are **declarative manifests**, not JavaScript bundles. A manifest is validated, hashed with SHA-256, and stored. Every run re-checks integrity, enabled state, declared permission, granted permission and the action handler.

Three samples ship disabled: **Clean HUD**, **Low Latency** and **Mono Studies**. Browsing, ratings and update timestamps are local-only; there is no registry to query.

Fixed action vocabulary:

| Action type | Required permission | Parameters |
| --- | --- | --- |
| `set-fflag` | `fflags:write` | `key`, `value` validated against the catalog |
| `set-setting` | `settings:write` | `path: "profile"`, a fixed performance profile |
| `toggle-shader` | `shaders:toggle` | shader `id`, `active` boolean |
| `open-external` | `shell:open` | HTTPS `url`, confirmed in the UI |

Manifest example:

```json
{
  "schema": 1,
  "id": "example.clear-grass",
  "name": "Clear Grass",
  "version": "1.0.0",
  "publisher": "Example",
  "description": "Pulls decorative grass draw distance to zero.",
  "category": "visuals",
  "permissions": ["fflags:write"],
  "actions": [
    {
      "id": "grass-off",
      "label": "Clear grass distance",
      "description": "Writes FIntFRMMaxGrassDistance = 0.",
      "type": "set-fflag",
      "params": { "key": "FIntFRMMaxGrassDistance", "value": 0 }
    }
  ]
}
```

Categories: `performance`, `interface`, `visuals`, `utility`. Versions must be semver. Manifests are capped at 64 KB.

### Live Control Bar

A separate transparent BrowserWindow, attached to the bottom centre of the primary display, excluded from the taskbar, and kept above other windows. It reads live state through a deliberately narrow preload surface: no file dialogs, no imports, no raw window controls.

Controls can be hidden individually in Appearance: profile selector, frame cap, quality, shader toggle, extension actions, glass opacity and client status.

### Appearance

All surface controls write real persisted settings. The palette swatches are informational: the nine fixed neutrals are the complete palette, and no accent colour is exposed anywhere.

## Architecture

```text
native/
  CMakeLists.txt            C++20 build for lynx-core.exe
  src/
    main.cpp                line-delimited JSON-RPC dispatch over stdio
    catalog.cpp             shared flag catalog loader and validator
    nvidia.cpp              NVAPI loading, telemetry, driver profile read/write/backup
    roblox.cpp              Roblox detection, validated config writes, backups
    util.cpp                file, UTF-8 and time helpers
  vendor/
    nvapi/                  official NVIDIA NVAPI headers (runtime-loaded DLL)
    nlohmann/               JSON library
  bin/                      compiled lynx-core.exe (gitignored)
src/
  main/
    main.js                 bootstrap, native core lifecycle, single-instance lock
    ipc.js                  validated IPC surface, dialogs, broadcasts
    core/
      client.js             long-running lynx-core.exe JSON-RPC client
    data/
      fflags.js             loads the shared flag catalog
      extensions.js         permission catalog, action vocabulary, samples
    lib/
      catalog.js            resolves and loads src/shared/fflags.json
      store.js              atomic JSON store
    modules/
      activity.js           rolling local activity log
      extensions.js         manifest validation, SHA-256 integrity, action gating
      nvidia.js             core-backed NVAPI wrapper and local profile documents
      roblox.js             core-backed detection, config writes and backups
      settings.js           sanitized persisted settings
      shaders.js            shader packs, parameters, import/export
      windows.js            main window, live bar, global shortcut
  preload/
    preload.js              full desktop bridge
    preload-livebar.js      narrow live bar bridge
  renderer/
    index.html              main shell
    livebar.html            overlay shell
    css/                    tokens, components, layout, live bar
    js/
      app.js                routing, appearance, event wiring
      livebar.js            overlay controls
      bridge.js             desktop bridge guard
      ui.js                 DOM helpers, dialogs, toasts
      icons.js              inline monochrome icon set
      views/                one module per section
  shared/
    fflags.json             single flag/preset catalog used by Electron and C++
scripts/
  build-core.js             CMake/Ninja build with MSYS2 auto-detection
  check.js                  syntax check for CommonJS and ES modules
  capture.js                dev-only screenshot walkthrough
  capture-run.js            isolated capture launcher
```

## Data locations

| Path | Contents |
| --- | --- |
| `%APPDATA%\LYNX\settings.json` | Appearance, profile, panel and live bar settings |
| `%APPDATA%\LYNX\activity.json` | Rolling activity history (max 120 events) |
| `%APPDATA%\LYNX\extensions.json` | Installed manifests, integrity hashes, permissions, ratings |
| `%APPDATA%\LYNX\shaders.json` | Custom packs, active flags, shader parameters |
| `%APPDATA%\LYNX\nvidia-profiles.json` | Local NVIDIA profile documents |
| `%APPDATA%\LYNX\nvidia-backups\` | Timestamped NVAPI base-profile snapshots |
| `%APPDATA%\LYNX\roblox-backups\` | Timestamped `ClientAppSettings.json` snapshots |
| `%LOCALAPPDATA%\Roblox\Versions\version-*\ClientSettings\ClientAppSettings.json` | The Roblox client config LYNX reads and writes |

There is no cloud sync and no telemetry.

## Security and compatibility

- Renderers run with `contextIsolation`, `sandbox`, no Node integration and a strict CSP (`connect-src 'none'`).
- All permission requests are denied; external links are HTTPS-only and confirmed where the extension system opens them.
- The native core communicates only over stdin/stdout JSON-RPC. It opens no network sockets and has no remote-control surface.
- NVAPI driver writes require an explicit confirmation flag, are backed up first, and are read back before reporting success. The UI names the five managed settings and states that the base profile affects all applications.
- Extension manifests are size-limited, schema-validated, and cannot execute code. An integrity failure blocks every action.
- Settings, imported flags, imported profiles and imported shader packs are sanitized/validated in the main process; imported NVIDIA profiles are additionally checked against the live driver catalog, and the native core repeats key validation because it owns the write.
- No Roblox asset extraction or dumping, no security bypass, no unauthorized chat system, no process injection.
- Fast flags are unofficial. They can be ignored, renamed or removed by Roblox at any time. Back up and test at your own risk.

## Development

```bash
npm run core       # compile the native C++ core into native/bin/lynx-core.exe
npm run check      # syntax check every CommonJS and ES module file
npm run capture    # boot the app, capture every view + live bar, exit
npm run brand      # regenerate icon.png and build/icon.ico from logo.svg
npm run dist       # build the core, brand assets and portable Windows exe
```

`npm run capture` writes to `artifacts/screenshots/` and uses an isolated data folder inside it, so your real LYNX settings, Roblox configuration and NVIDIA backups are untouched. Close a running LYNX instance first if you want the captured shortcut status to represent a clean registration.

`npm run dist` builds `lynx-core.exe` first, then packages the portable executable into `release/LYNX-0.0.1-portable.exe`. It uses the locally installed Electron runtime; the result is unsigned. The core ships as `resources/native/lynx-core.exe` and the shared catalog as `resources/fflags.json`.

There is no automated UI test suite yet. Manual verification covers launch, route rendering, a real config write with backup, backup restore, extension permission gating, shortcut registration, NVAPI telemetry, a real base-profile write with read-back verification, and a backup restore.

## License

MIT © 2026 arvinokavindrasubagus-svg. See [LICENSE](LICENSE).

LYNX is an independent project. Roblox is a trademark of Roblox Corporation; NVIDIA is a trademark of NVIDIA Corporation. LYNX is not affiliated with or endorsed by either company.
