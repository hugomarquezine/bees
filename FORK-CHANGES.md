# Changes in the Bees fork

Bees starts from Herdr (herdrdev/herdr-app) at upstream commit a5b0c75 (v0.1.20).
Every file below was changed or added by the Bees fork (Apache-2.0, section 4b).

| File | Change |
| --- | --- |
| `defaults/mods/abrir-projeto/` (new) | The "Abrir projeto" dialog: folder picker, agent choice, recent projects. |
| `defaults/mods/sheet-side/main.js` | Folder button beside "New space" opens Abrir projeto. |
| `defaults/mods/new-menu/main.js` | "Abrir projeto…" row in the + menu. |
| `defaults/keys.json`, `defaults/keys.macos.json` | `Ctrl+Shift+A` / `Cmd+Shift+A` opens Abrir projeto. |
| `src/keys/shipped/v0.1.20-keys*.json` (new), `src/keys.rs` | The last upstream key files, so untouched installs receive the new key. |
| `README.md`, `NOTICE` (new), `FORK-CHANGES.md` (new) | Fork credit and change list. |

Still Herdr's name inside the app (window title, installer, `herdr-app` binary,
`~/.config/herdr-app`, icons). Rename these before publishing Bees builds.
