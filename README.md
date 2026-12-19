# Bees

**Bees is an open-source fork of [Herdr](https://github.com/herdrdev/herdr-app)**, the desktop app for terminals and coding agents made by Can Celik ([@ogulcancelik](https://github.com/ogulcancelik)) and the Herdr contributors. All the hard work (the app, [herdr-core](https://github.com/herdrdev/herdr-core), the mod system) is theirs. If you just want a great app for running agents, use [Herdr](https://herdr.dev).

Bees is not affiliated with or endorsed by Herdr. It is distributed under the same [Apache License 2.0](LICENSE); see [NOTICE](NOTICE) and [FORK-CHANGES.md](FORK-CHANGES.md) for what changed.

> **PT-BR:** Bees é um fork open source do [Herdr](https://github.com/herdrdev/herdr-app). O crédito do app é do Herdr; aqui ficam as mudanças do Bees, listadas em [FORK-CHANGES.md](FORK-CHANGES.md).

## What Bees adds

- **Bees name and icon:** the app, its window, menus and screens say Bees, with its own bee icon. Its home is `~/.config/bees` (`BEES_HOME` picks another). On the first start Bees copies an existing Herdr home (`~/.config/herdr-app`) there, so your settings, keys, layouts and mods come along; Herdr's own folder is left as it was.
- **Escritório (agents office):** your agents live in a 3D office, one room per space, in its own app window. One that needs you gets a "?" over its head and shows up in the "Precisam de você" list, where you pick an answer or send a message without leaving the office; "Mostrar no app" jumps to its terminal. Open it from the hexagon button in the sidebar's agents header, the + menu, the command palette ("Escritório") or `Ctrl+Shift+H` (`Cmd+Shift+H` on macOS). Needs Node.js; the page is served only to this computer (127.0.0.1) behind a code made at each start.
- **Novo agente (new agent):** make an agent of your own: a felt character (nine shapes, twelve colors, four kinds of eyes), a name, a role and how it works, Claude Code or agy, the model, the folder and a first task. Start from one of seven ready roles or from scratch; agents you made are kept and open again with one click. The character shows up in the Escritório and the Ilha. Open it from the + menu, the command palette ("Novo agente…") or the Ilha.
- **Memória (memory):** each agent you make keeps its own memory from one conversation to the next: your preferences, decisions, how the project works. It writes the notes itself while it works, and reads them when it opens, resumes or compacts its conversation. "Memória" in the agent's chat in the Escritório shows everything it knows; teach it something or make it forget a line there. It is a plain text file on this computer, `~/.config/bees/agentes/memoria/<agent>.md`. Works with Claude Code and agy.
- **Rotinas do agente (an agent's own routines):** ask an agent you made for something that repeats ("every weekday at 8, check if the site is up") and it proposes a routine. Once you approve it, the agent does it by itself at that time, even with its conversation closed, with the same role and memory, and reports back: every time, or only when something needs you. See, create, change, pause, run and read the reports in the "Rotinas" tab of the agent in the Escritório, or in the Plantão. These routines run on Claude Code, so they use your Claude plan. They run while Bees is open; a time missed with the computer off runs once, late.
- **Biblioteca (file library):** what your agents make for you to keep (reports, spreadsheets, images) goes to one place, and you can put your own files there for all of them to read. The "Biblioteca" button in the Escritório lists everything, with search, preview, "Abrir", "Ver na pasta" and "Usar com…", which starts a message to an agent with that file; each agent also has its own "Arquivos" tab, and a file it mentions in the conversation becomes a button. Deleting moves the file to a trash folder inside the library, with "Desfazer". It is a plain folder on this computer, `~/.config/bees/agentes/biblioteca`; nothing is uploaded.
- **Times (teams):** put two or more agents in one channel and ask once. One of them takes care of the request, hands parts to the others, and joins their answers into a single result. While it waits you see who is doing what ("0/1") and can stop one part or the whole request; `@Name` talks straight to one agent. Claude Code and agy work together, and an agent you made that is closed opens by itself. It is the "Times" button in the Escritório, and the Ilha shows the team too. The channel's conversation stays on this computer, in `~/.config/bees/times`; "Limpar conversa" erases it.
- **Fluxos (flows with your approval):** in "Times", the "Fluxos" tab lets you draw a path once and run it whenever you want: an agent does a step (or up to three at the same time), you check, another one continues. At a "Você confere" step nothing moves until you click "Aprovar" or "Pedir mudança", which sends it back to the agent with your comment. The ilha calls you and lets you answer right there. If an agent fails, the flow waits for you to try again or go on without it. A flow continues where it was after the app restarts.
- **Ilha (island, Windows):** a small black pill that stays at the top of the screen, over every app, with the agent's character on one side and its state on the other. It grows by itself for a few seconds when an agent asks something, fails or finishes. Click it to pick an answer or write one without opening Bees; drag it sideways to move it. Settings and the off switch are in the + menu ("Ilha…"). Needs Node.js, like the Escritório.
- **Abrir projeto (open project):** pick a folder in the system's folder picker and it opens as a new space with Claude Code (or another installed agent, or a plain terminal) already running there. Recent projects open with one click or a number key. If a space for that folder is already open, it doesn't open a copy: it goes to the chosen agent there, or opens that agent in a new tab of the same space (Claude Code and agy side by side on one project). Open it from the folder button beside "New space" in the sidebar, the + menu, the command palette ("Abrir projeto…") or `Ctrl+Shift+A` (`Cmd+Shift+A` on macOS).

Want the Escritório or Abrir projeto on a stock Herdr? Run `escritorio-local/abrir-escritorio.cmd`, or copy `defaults/mods/abrir-projeto` to `~/.config/herdr-app/mods/`: it is a plain Herdr mod.

## Get Bees for Windows

No Rust or build tools needed: GitHub builds it. Open the repository's **Actions** tab, pick the latest green **bees windows** run, and download **Bees-windows-x64** under Artifacts. Unzip it and run `instalar-bees.ps1` (or just `bees.exe`). Bees uses the same herdr-core (`hc`) as Herdr to run your terminals.

---

*The rest of this file is Herdr's own README, kept as it was upstream.*

# Herdr

Herdr is a desktop app for terminals and coding agents. Keep work in spaces, see which agents need you, and leave terminals running when you close the window.

## Install

### Linux and macOS

```sh
curl -fsSL https://releases.herdr.dev/app/install.sh | sh
```

Linux needs a desktop session and a working Vulkan driver. macOS builds are available for Apple Silicon; Intel Mac users can [build from source](#build-from-source). Linux builds are x86-64 and ARM64.

The installer adds Herdr to your apps and puts the command in `~/.local/bin`.
Add that folder to your PATH if the installer asks.
On macOS the app lives in `~/Applications/Herdr.app`.
For drag-and-drop installation on Apple Silicon, download [Herdr.dmg](https://releases.herdr.dev/app/Herdr.dmg) and drag Herdr to Applications.

On macOS (Apple Silicon), you can also install with [Homebrew](https://brew.sh/):

```sh
brew install --cask herdr-app
```

### Windows

Run in PowerShell on x64 Windows with curl and tar installed (Windows 10 1803 or newer):

```powershell
irm https://releases.herdr.dev/app/install.ps1 | iex
```

Herdr appears in the Start menu. The installer adds `%LOCALAPPDATA%\Programs\herdr-app` to your user PATH. Open a new terminal to pick it up.

The shell and PowerShell installers download and run code. Read the [shell installer](distribution/install.sh) or [PowerShell installer](distribution/install.ps1) first if you prefer.
They also install [herdr-core](https://github.com/herdrdev/herdr-core) if it is missing.
The app can help install or update a core it cannot use.

## Find your work

A **space** holds work on one machine, usually in one repo. Each space has **tabs**. Split a tab into **panes** to put terminals or mod panels beside each other.

An unnamed space follows its first terminal's folder. Name a space or tab when you want a label that stays.
New tabs start in the focused terminal's folder.

The agents sidebar brings agents from your spaces into one list, including workers started by another agent.
Agents that report status show as:

- **Working:** still busy.
- **Blocked:** waiting for you.
- **Done:** finished while you were looking elsewhere.
- **Idle:** not working, or a finished agent you have looked at.

Click an agent to see it. A worker without a pane opens in **peek**, over your tab. Keep it as a tab if you want it beside your other work.
Ctrl-click a live terminal address in terminal text to peek at it; use Cmd-click on macOS.
An address such as `t7` means a terminal on the same machine as the terminal showing it. `vps/t7` names one on another machine.

The window arranges terminals. The core runs them.
Closing the window leaves them running; closing a pane or tab ends its terminals.
After a reboot or core crash, kept panes come back in their last folders.
A program that tells the terminal how to resume it ([OSC 7577](https://www.superlogical.com/rex/docs/build/program-resume), pi does) starts again there; other panes get a fresh shell.

## Work on another machine

Add an SSH machine from Settings → Machines or the sidebar's Add machine action.
Pick a host from your SSH config or type how SSH reaches it.
Spaces on that machine run their terminals there, not on your computer.

Each machine keeps its spaces, tabs and splits in its core. Connected screens share that structure and the live terminals, but keep their own focus and zoom.
Remote work keeps running when your local window closes or your laptop sleeps, as long as the remote machine and core stay up.

## Make it yours

Open the command palette to find an action by name, or open Settings to change fonts, colors, sounds and other preferences.
Settings > Look also adjusts terminal line height, cell width and scroll speed. All default to 100%; layouts can override them with `terminal_line_height` (0.8–2), `terminal_cell_width` (0.8–2) and `terminal_scroll_speed` (0.1–5).
The built-in layouts include Herdr, Terminals and Herdr 98.
A **layout** arranges the window. **Mods** are small JavaScript programs that draw its panels, menus and dialogs.

Duplicate a shipped layout or mod before changing its structure or code. Your copies stay yours; Herdr updates the shipped ones on start.
Save a personal layout, mod or key file and the window reloads it.
A broken edit keeps the last good version and reports the error.

Ctrl+Shift+P shows every command and its key (Cmd+Shift+P on macOS). Change any key in `keys.json`; see [the keys section](defaults/AGENTS.md#keys-keysjson) of the mod guide for the format, including JSON objects for named, typed command arguments.

On macOS, Cmd+A selects the terminal's whole screen and scrollback, ready for Cmd+C.
In vim and other alternate-screen apps, it selects only that screen.
Linux and Windows keep Ctrl+A for the shell; bind `terminal.select_all` in `keys.json` if desired.

[Layouts and mods](docs/mods.md) · [Commands](docs/commands.md)

## Updates and privacy

Installed releases check for updates in the background and download a new app beside the running one. It takes over when you quit and reopen, or choose the update action. Your terminals keep running in the core.
Settings → Updates shows what is available. What's New opens after an update; you can open it again from the command palette.
Builds from source do not update themselves.

Usage telemetry is on by default in releases. Turn it off in Settings → Privacy.
Mods are trusted code, not sandboxed extensions. Read [security and privacy](docs/security.md) before installing someone else's mod.

## For agents

```sh
herdr-app --skill
```

This prints the agent guide for driving the window. The herdr-core skill points agents here.
Use herdr-core for running and coordinating programs; use the app to change what you see.

```sh
herdr-app ls
herdr-app status
herdr-app commands
```

The first two inspect the open window. The command list also works without one.
See the [command reference](docs/commands.md) for arguments.

## Build from source

For bugs, mod API requests and code contributions, see [Contributing](CONTRIBUTING.md).

Clone this repo with its submodules. Use Rust 1.95.0 and Zig 0.16.0, the versions used in [CI](.github/workflows/ci.yml).
Linux needs the development packages listed in that workflow.

```sh
git clone --recurse-submodules https://github.com/herdrdev/herdr-app.git
cd herdr-app
just build
just test
just install
```

Install [just](https://github.com/casey/just) to use these recipes.
The platform installer builds a release and adds the app to your desktop.
On Linux it links to this checkout, so keep the checkout in place.
Quit and reopen Herdr to use the new build.

Documentation checks also need [Bun](https://bun.sh): `just docs-check` checks generated pages and CLI examples; `just docs-generate` refreshes the reference pages.

To compare drawing changes on Windows, Linux or macOS, run the same fixed workloads against each build:

```sh
python scripts/bench.py --bin <app executable> --set spinners --seconds 20
```

The runner requires `hc` on PATH and uses the Python executable running the script. It prints a unique artifact folder with the run settings, counters and results, then stops its private app, terminals and core. Every set uses Python fixture programs; the default set’s TUI workload replaces historical `btop` measurements. `--only spinners` measures just the quiet native spinner scenario. `--set titles` runs eight agents whose titles spin after a prefix (`π ⠹ task`) on the main layout. Keep the window visible and the display awake, and compare the same window activity and display settings; inactive windows may draw at a lower rate. Windows records visibility, foreground activity and display Hz at each measurement boundary; other platforms mark these observations unavailable. Visibility does not establish occlusion. Draws are window render calls. Render-to-paint elapsed time stops before scene finalization, backend drawing, uploads and presentation; it is separate from OS process CPU time. Neither measures physical presentation or the FPS HUD’s derived MAX FPS.

`python scripts/bench_compare.py ghostty --root <artifact folder>` reuses a run’s fake agent for the macOS comparison. Benchmark checks: `python -m unittest discover -s scripts -p test_bench.py`.
