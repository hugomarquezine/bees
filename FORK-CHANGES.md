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
| `defaults/mods/vila/` (new) | Colmeia: live agents office. Each agent is Zumbi, the Bees mascot, at its own desk in a room per space, animated by status (typing, getting up to call you, walking with coffee, napping), with a scoreboard, a bubble with time and task, 4 scenes (Colmeia, Noite, Neon, Jardim) and a demo mode; click to focus. |
| `defaults/mods/workspace-chrome/hexagon.svg` (new) | Icon for the Colmeia button. |
| `defaults/mods/sheet-side/main.js`, `defaults/mods/new-menu/main.js`, `defaults/keys*.json` | Colmeia button in the agents header, + menu row, `Ctrl+Shift+H` / `Cmd+Shift+H`. |
| `src/mods.rs`, `src/main.rs` | Home is `~/.config/bees` (`BEES_HOME`, `HERDR_APP_HOME` still honored); first start copies `~/.config/herdr-app` there. |
| `src/*.rs` (setup, main, window, macos, control, mod_files, feedback, commands, keys, sound, settings), `src/SKILL.md`, `src/mods/render_tests.rs` | Bees in titles, menus, messages and docs; update hint points at the Bees releases page. |
| `defaults/**/*.js`, `defaults/AGENTS.md` | Bees in the app's screens, palette, settings, welcome, Bees 98; paths to `~/.config/bees`. |
| `assets/icons/*`, `defaults/frame/welcome/bees.png` (replaces `herdr.png`) | The Bees icon (its own design, not Herdr's logo). |
| `.github/workflows/bees-windows.yml` (new), `scripts/bees/` (new) | GitHub builds `bees.exe` and a zip with an installer script; tests run on Linux. |
| `.github/workflows/ci.yml`, `release.yml` | Upstream workflows run only by hand in the fork. |

Kept from Herdr on purpose: the cargo package and binary are still `herdr-app`
(the Windows zip renames it to `bees.exe`), the CLI messages say `herdr-app`, and
the layout document Bees keeps in herdr-core is still named `herdr-app`, so Bees
and Herdr show the same spaces. Updates and telemetry stay off (they need
`HERDR_APP_RELEASE`, which Bees builds don't set); feedback is not sent anywhere.
