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
| `defaults/mods/escritorio/` (new) | Escritório: the agents' live 3D office in an app window (Edge/Chrome `--app`). The mod starts `ponte.mjs` (Node, 127.0.0.1 only, random code per start), which reads and answers agents through `hc` and serves `index.html`: a "?" over agents that need you, a side list of their questions, option buttons (Claude Code's AskUserQuestion is read from the transcript, since the core reports it as done, with each option's description and a free answer through "Type something"; unnumbered menus such as Claude Code's and agy's folder-trust prompts are answered with arrow keys), header buttons for the Recepção (opens its chat, or calls it with `mod.open`), the Plantão routines (read-only, from `plantao.json`, its state and `plantao-regras.js`) and Máquinas (this PC's CPU, memory, disks and `agy usage`), a chat with each Claude Code agent (read from its transcript under `~/.claude`, refreshed every few seconds; messages go through `hc send`) and "Mostrar no app". The window carries the Bees icon (`icone.png`, web manifest); a bridge from an older Bees is replaced on update; "Mostrar no app" uses the app that started it. Replaces the Colmeia (`defaults/mods/vila/`, removed). |
| `defaults/mods/sheet-side/sessoes.js` (new), `defaults/mods/sheet-side/main.js` | Conversations survive a restart: the sidebar notes which Claude Code conversation runs in each kept terminal (`~/.claude/sessions/<pid>.json`, id and folder only, in `sessoes.json`) and, when the core reopens that terminal as a new shell, runs `claude --resume <id>` there, with the model and role again for an agent made in Novo agente. Leaving Claude on purpose forgets it. |
| `src/mods/render_tests.rs` | The render test opens the Escritório in check mode, so it doesn't start the bridge. |
| `defaults/mods/recepcao/` (new) | Recepção: one agent you talk to; its brief (`RECEPCAO.md`) routes each request to the agent that owns the project, waits while that agent works, or opens a new one. + menu row; shows as a reception desk in the Escritório. |
| `defaults/mods/ilha/` (new), `defaults/mods/sheet-side/ilha.js` (new) | Ilha (Windows): a small always-on-top window at the top of the screen with one state at a time (idle, working, question, failed), and a panel to answer right there. One black shape moves between three sizes (pill, notice, panel) on a spring, with the agent's character in it; a notice grows by itself when an agent asks, fails or finishes. `ilha.ps1` is a WPF window run by the system's PowerShell; it reads and answers agents through the Escritório's bridge, takes the keyboard only when you click to write, hides over full-screen apps and closes with Bees. + menu row and settings screen. |
| `defaults/mods/novo-agente/` (new), `defaults/mods/new-menu/main.js`, `defaults/mods/sheet-tabs/main.js`, `defaults/mods/tabs/main.js` | Novo agente: a screen to make an agent (character, name, role, Claude Code or agy, model, folder, first task). Saves a card in `agentes.json` and its role in `agentes/<id>.md`, and opens it in a tab with its name. `caras/` holds the characters' layers, made by `prototipos/bichinhos/camadas.py`. + menu row (the + popup is a little taller). The Escritório and the Ilha show each agent's character and role. |
| `defaults/mods/maquinas/` (new) | Máquinas panel: CPU, memory and disk of this computer and added machines, plus agy usage. + menu row. |
| `defaults/mods/plantao/` (new), `defaults/mods/sheet-side/plantao*.js` (new) | Plantão: routines in `plantao.json` that open an agy agent at a set time (never twice while one runs, one catch-up after the PC was off), a screen to manage them, and a nightly read-only Supabase security check shipped switched off. v2: routines are described in plain words and built by a Claude Code agent from `MONTAR.md` as proposals the person approves; flexible schedules (every N hours, weekdays, several days or times, day of month); each run gets the previous report and writes a `STATUS: ok | atencao` report; ok runs close quietly, attention runs notify, runs past `maxMinutos` are stopped. `scripts/bees/plantao-teste.mjs` tests the schedule. |
| `defaults/frame/welcome/main.js` | Welcome in Portuguese or English (PT / EN switch, kept in shared `frame.lang`) and a page on what Bees adds. |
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
