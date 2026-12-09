// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Recepção: um Claude Code fixo, num space próprio ("Recepção"), que recebe os seus pedidos
// e passa cada um para o agente certo (pelo `hc`), sem mandar nada para quem está trabalhando.
// Abre como diálogo: mod.open {name: "recepcao"} (paleta, menu +); o diálogo prepara a pasta
// da Recepção e fecha sozinho. Se ela já está aberta, só leva você até ela.
//
// A pasta é <casa do Bees>/recepcao. Lá ficam:
//   CLAUDE.md              as instruções (RECEPCAO.md deste mod), reescritas a cada abertura
//   projetos.md            o que a Recepção aprendeu sobre onde fica cada projeto (nunca apagado)
//   app.sh                 atalho para o comando do Bees desta janela (herdr-app do ...)
//   .claude/settings.json  libera só `hc` e `app.sh` sem perguntar (criado uma vez; seu depois disso)

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { agents, appHome, checking, closeOverlay, exec, props, run, spaces, theme } from "herdr";
import * as fs from "fs/promises";
import os from "os";

// O sistema diz "windows" (não "win32"); o formato da pasta não serve para decidir.
const isWindows = () => /^win/i.test(os.platform());
const clean = (p) => String(p).replace(/[\\/]+$/, "");
const same = (a, b) => clean(a).replace(/\\/g, "/").toLowerCase() === clean(b).replace(/\\/g, "/").toLowerCase();
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

const PROJETOS = `# Projetos que a Recepção conhece

Uma linha por projeto: nome (e apelidos) e a pasta. A Recepção lê e completa esta lista.
Pode editar à vontade: o Bees nunca reescreve este arquivo.

`;

const PERMISSOES = {
  permissions: {
    allow: ["Bash(hc:*)", "Bash(sh ./app.sh:*)", "Bash(./app.sh:*)", "Bash(mkdir:*)", "Edit(./projetos.md)", "Write(./projetos.md)"],
  },
};

export default class Recepcao extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.overlay = props()?.overlay ?? null;  // guardado já: trocar de space muda os props
    this.state = "abrindo";
    this.error = "";
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        await this.launch();
        this.fechar();
      } catch (e) {
        this.state = "erro";
        this.error = String(e?.message ?? e);
        cx.notify();
      }
    });
  }

  async launch() {
    const WIN = isWindows();
    const casa = clean(appHome());
    const sep = WIN && casa.includes("\\") ? "\\" : "/";  // o mesmo jeito da casa (o Windows aceita os dois)
    const pasta = casa + sep + "recepcao";

    // Já aberta neste computador? Só vai até ela.
    const space = spaces().find((s) => s.machine === null && s.folder && same(s.folder, pasta));
    if (space && agents().some((a) => a.space === space.id)) {
      this.fechar();
      run("space.select", { id: space.id });
      return;
    }

    await this.preparar(casa, pasta, sep, WIN);
    this.fechar();
    if (space) run("tab.new", { space: space.id, folder: pasta, argv: ["claude"] });
    else run("space.new", { name: "Recepção", folder: pasta, machine: "", argv: ["claude"] });
  }

  async preparar(casa, pasta, sep, WIN) {
    await fs.mkdir(pasta + sep + ".claude", { recursive: true });
    const app = await this.programaDoApp(WIN);

    const modelo = await fs.readFile(casa + sep + "mods" + sep + "recepcao" + sep + "RECEPCAO.md", "utf8");
    const instrucoes = modelo.replaceAll("{{CASA}}", casa).replaceAll("{{PASTA}}", pasta);
    await escreverSeMudou(pasta + sep + "CLAUDE.md", instrucoes);

    // O comando do Bees desta janela (e não outro Herdr que esteja no PATH).
    const lista = [app, "bees", "herdr-app"].filter(Boolean);
    const atalho = [
      "#!/bin/sh",
      "# Escrito pelo Bees: o comando do app desta janela. Uso: sh ./app.sh do space.new --folder ...",
      `BEES_HOME=${shq(casa)}; HERDR_APP_HOME=${shq(casa)}; export BEES_HOME HERDR_APP_HOME`,
      `for p in ${lista.map(shq).join(" ")}; do`,
      `  if [ -x "$p" ] || command -v "$p" >/dev/null 2>&1; then exec "$p" "$@"; fi`,
      "done",
      'echo "Não achei o comando do Bees (herdr-app)." >&2; exit 1',
      "",
    ].join("\n");
    await escreverSeMudou(pasta + sep + "app.sh", atalho);

    if (!(await fs.exists(pasta + sep + "projetos.md"))) await fs.writeFile(pasta + sep + "projetos.md", PROJETOS);
    const cfg = pasta + sep + ".claude" + sep + "settings.json";
    if (!(await fs.exists(cfg))) await fs.writeFile(cfg, JSON.stringify(PERMISSOES, null, 2) + "\n");
  }

  // O programa do Bees que está rodando: no Windows, o pai do PowerShell que o exec abre.
  async programaDoApp(WIN) {
    if (!WIN) return null;
    try {
      const cmd = `$p = (Get-Process -Id (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId -ErrorAction SilentlyContinue).Path; if ($p) { $p.Replace('\\', '/') }`;
      const r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", cmd], { timeout: 15000 });
      const p = r.stdout.trim();
      return /(bees|herdr-app)\.exe$/i.test(p) ? p : null;
    } catch {
      return null;
    }
  }

  fechar() {
    if (this.overlay) closeOverlay(this.overlay);
    this.overlay = null;
  }

  render() {
    const t = theme();
    const erro = this.state === "erro";
    return v_flex().id("recepcao").track_focus(this.handle).size_full().p(18).gap(8).justify_center()
      .rounded(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        this.fechar();
        cx.stop_propagation();
      })
      .child(div().text_size(15).font_semibold().text_color(t.foreground)
        .child(erro ? "Não deu para abrir a Recepção" : "Abrindo a Recepção…"))
      .child(div().text_color(erro ? t.ansi1 : t.muted)
        .child(erro ? this.error : "Ela abre num space próprio. Diga o que você quer e ela passa para o agente certo."))
      .when(erro, (el) => el.child(div().text_size(11).text_color(t.dim).child("Esc fecha")));
  }
}

async function escreverSeMudou(arquivo, texto) {
  const antes = (await fs.exists(arquivo)) ? await fs.readFile(arquivo, "utf8") : null;
  if (antes !== texto) await fs.writeFile(arquivo, texto);
}
