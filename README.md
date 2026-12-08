<p align="center">
  <img src="src/renderer/assets/logo.svg" width="96" height="96" alt="LYNX lynx-head logo" />
</p>

<h1 align="center">LYNX</h1>
<p align="center"><strong>Performance, Refined.</strong></p>
<p align="center">
  A monochrome Roblox performance companion for Windows.<br />
  Built with Electron and vanilla ES modules. No bundler, no framework, no injected code.
</p>

---

## What LYNX is

LYNX is a desktop companion for people who tune their Roblox client and want to see what changed. It reads the Roblox installation on your machine, writes fast-flag configuration to `ClientAppSettings.json` with timestamped backups, previews monochrome shader studies in WebGL2, reads live GPU data, and manages declarative extensions with explicit permissions.

It is **not** a Roblox client, game engine, executor, asset dumper, chat system, or security bypass. It does not inject into Roblox, modify its rendering pipeline, or pretend an integration exists when it does not.

## Real functionality vs. boundaries

This table is the contract. Anything labelled prototype or preview does not touch Roblox or your GPU driver.

| Area | What actually works | Explicit boundary |
| --- | --- | --- |
| **FFlag Manager** | Reads and writes `ClientAppSettings.json` for the newest Roblox player install. Creates a timestamped backup before every write. Search, filter, import, export, restore. | Roblox does not document or support fast flags. LYNX verifies the file write, **not** that a flag changes the client. Status labels describe how well a key name is established. |
| **Presets** | Performance, Balanced, Visual Quality, Low Resource Usage write fixed flag sets. Custom becomes the active profile after any hand-edited write. | Presets are fixed values, not measured guarantees. Visual results vary by experience, GPU and client version. |
| **Shader System** | Four built-in packs and imported packs render in a real WebGL2 canvas. Parameters update live. Import/export as JSON. | Preview only. Roblox exposes no public shader pipeline, so LYNX never applies shaders to Roblox. |
| **NVIDIA Inspector** | Reads adapter, driver, VRAM, temperature and utilisation from `nvidia-smi` (or Windows WMI when `nvidia-smi` is absent). Profiles can be saved, compared, imported and exported locally. | Profile management is a **local document prototype**. There is no NVAPI integration and no driver write path (`driverWriteSupported: false`). Nothing is applied to the driver. |
| **Extensions** | Install declarative JSON manifests, grant or revoke declared permissions, enable/disable, verify SHA-256 integrity, run a fixed action vocabulary. | No marketplace backend, remote listings, publisher verification, remote ratings or update service. No arbitrary extension code is executed. |
| **Live Control Bar** | A second frameless, always-on-top window toggled by a real global `Ctrl + Alt + L` shortcut. Writes presets and individual frame/quality flags; toggles shader previews; runs permitted extension actions; adjusts its own glass opacity. | Shortcut registration depends on Windows and on no other app owning the chord. If registration fails, the UI says so. It never claims to control Roblox directly. |
| **Appearance** | Glass opacity, blur, corner radius, motion multiplier, grain, dashboard layout, panel visibility, live bar opacity and visible controls. Persisted to disk. | The palette is fixed to black, white and grey. There is no accent-colour option. |
| **Roblox client** | Detects player installs, the active config path, whether the client is running, and whether the config is readable. | LYNX cannot verify individual flag effects and does not attach to a running game. |

## Requirements

- **Windows 10/11** for Roblox detection, config writes and the global shortcut. The UI and local profile stores also run elsewhere, but Roblox writes are Windows-only by design.
- **Node.js 22.12 or newer** and npm, only when running from source. The portable release bundles its own runtime.
- Roblox Player installed under `%LOCALAPPDATA%\Roblox\Versions` for flag writes.
- Optional: an NVIDIA driver that provides `nvidia-smi` for live utilisation and temperature. Without it, LYNX falls back to read-only Windows WMI data.

## Download

Grab `LYNX-0.0.1-portable.exe` from [Releases](https://github.com/arvinokavindrasubagus-svg/Lynx/releases). It is a single portable executable: no installer and no Node.js installation required.

The build is **not code-signed**, so Windows SmartScreen may warn on first launch. Choose **More info → Run anyway** only if you trust the build; the SHA-256 checksum is published with the release.

## Run from source

```bash
git clone https://github.com/arvinokavindrasubagus-svg/Lynx.git
cd Lynx
npm install
npm start
```

`npm run dev` is the same launch with a `--dev` argument reserved for development. Electron 45 downloads its runtime binary on first use if the npm postinstall was skipped.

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

- **Backups** are full snapshots named `<timestamp>-<random>.json` in the LYNX data folder. Restoring a backup snapshots the current file first, so a restore is reversible.
- **Import/export** uses the versioned format `lynx.fflags/1`.
- **Custom flags** are accepted only with a valid key shape and a boolean, finite number or string value. They are always treated as unverified.
- **Custom profile** is selected automatically when a write does not come from a fixed preset.

### Shader System

Built-in studies: **Mono Grade**, **Film Grain**, **Scanline** and **Edge Sharpen**. Each compiles a real GLSL ES 3.00 fragment shader in a sandboxed canvas. Sliders change uniforms immediately. The pack switch controls whether the preview animates; it does not change Roblox.

Imported packs are limited in size and must contain a `void main` entry point. Invalid or unlinkable shaders show a fallback message instead of failing the view.

### NVIDIA Profile Inspector

Live data comes from:

1. `nvidia-smi --query-gpu=...` when available (usage, temperature, VRAM).
2. `Get-CimInstance Win32_VideoController` via PowerShell otherwise (name, driver, reported VRAM).

The profile editor stores a fixed set of NVIDIA-style settings as local JSON. Profiles can be compared side by side and exported as `lynx.nvidia-profiles/1`. The UI states on every relevant surface that no driver profile is read from or written to the driver.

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
src/
  main/
    main.js                 bootstrap, single-instance lock, activity wrapper
    ipc.js                  validated IPC surface, dialogs, broadcasts
    data/
      fflags.js             flag catalog and preset definitions
      extensions.js         permission catalog, action vocabulary, samples
    lib/
      store.js              atomic JSON store
    modules/
      activity.js           rolling local activity log
      extensions.js         manifest validation, SHA-256 integrity, action gating
      nvidia.js             GPU queries and local profile documents
      roblox.js             install detection, config read/write, backups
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
scripts/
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
| `%APPDATA%\LYNX\nvidia-profiles.json` | Local NVIDIA-style profile documents |
| `%APPDATA%\LYNX\roblox-backups\` | Timestamped `ClientAppSettings.json` snapshots |
| `%LOCALAPPDATA%\Roblox\Versions\version-*\ClientSettings\ClientAppSettings.json` | The Roblox client config LYNX reads and writes |

There is no cloud sync and no telemetry.

## Security and compatibility

- Renderers run with `contextIsolation`, `sandbox`, no Node integration and a strict CSP (`connect-src 'none'`).
- All permission requests are denied; external links are HTTPS-only and confirmed where the extension system opens them.
- Extension manifests are size-limited, schema-validated, and cannot execute code. An integrity failure blocks every action.
- Settings, imported flags, imported profiles and imported shader packs are sanitized/validated in the main process.
- No Roblox asset extraction or dumping, no security bypass, no unauthorized chat system, no process injection.
- Fast flags are unofficial. They can be ignored, renamed or removed by Roblox at any time. Back up and test at your own risk.

## Development

```bash
npm run check      # syntax check every CommonJS and ES module file
npm run capture    # boot the app, capture every view + live bar, exit
npm run brand      # regenerate icon.png and build/icon.ico from logo.svg
npm run dist       # build the portable Windows exe into release/
```

`npm run capture` writes to `artifacts/screenshots/` and uses an isolated data folder inside it, so your real LYNX settings and Roblox configuration are untouched. Close a running LYNX instance first if you want the captured shortcut status to represent a clean registration.

`npm run dist` uses the locally installed Electron runtime and produces `release/LYNX-0.0.1-portable.exe`. The executable is unsigned.

There is no automated UI test suite yet. Manual verification covers launch, route rendering, a real config write with backup, backup restore, extension permission gating, and shortcut registration.

## License

MIT © 2026 arvinokavindrasubagus-svg. See [LICENSE](LICENSE).

LYNX is an independent project. Roblox is a trademark of Roblox Corporation; NVIDIA is a trademark of NVIDIA Corporation. LYNX is not affiliated with or endorsed by either company.
