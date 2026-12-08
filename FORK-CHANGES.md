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
| `defaults/mods/escritorio/` (new) | Escritório: the agents' live 3D office in an app window (Edge/Chrome `--app`). The mod starts `ponte.mjs` (Node, 127.0.0.1 only, random code per start), which reads and answers agents through `hc` and serves `index.html`: a "?" over agents that need you, a side list of their questions, option buttons, a chat with each Claude Code agent (read from its transcript under `~/.claude`, refreshed every few seconds; messages go through `hc send`) and "Mostrar no app". The window carries the Bees icon (`icone.png`, web manifest); a bridge from an older Bees is replaced on update; "Mostrar no app" uses the app that started it. Replaces the Colmeia (`defaults/mods/vila/`, removed). |
| `defaults/mods/sheet-side/sessoes.js` (new), `defaults/mods/sheet-side/main.js` | Conversations survive a restart: the sidebar notes which Claude Code conversation runs in each kept terminal (`~/.claude/sessions/<pid>.json`, id and folder only, in `sessoes.json`) and, when the core reopens that terminal as a new shell, runs `claude --resume <id>` there. Leaving Claude on purpose forgets it. |
| `src/mods/render_tests.rs` | The render test opens the Escritório in check mode, so it doesn't start the bridge. |
| `defaults/mods/workspace-chrome/hexagon.svg` (new) | Icon for the Escritório button. |
| `defaults/mods/sheet-side/main.js`, `defaults/mods/new-menu/main.js`, `defaults/keys*.json` | Escritório button in the agents header, + menu row, `Ctrl+Shift+H` / `Cmd+Shift+H`. |
| `src/keys/shipped/bees-v0.1.0-keys*.json` (new), `src/keys.rs` | Bees v0.1.0 key files, so untouched installs move `Ctrl+Shift+H` from the Colmeia to the Escritório. |
| `escritorio-local/`, `prototipos/` (new) | Source of the Escritório page (`montar.py` builds it from the approved prototype) and a launcher to try it on a stock Herdr. |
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
