// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Escritório: abre o escritório 3D dos agentes numa janela de app (Edge/Chrome sem abas).
// Os mods não desenham 3D, então o escritório é uma página servida pela ponte
// (ponte.mjs, Node, só em 127.0.0.1 e com código), que lê e responde os agentes pelo `hc`.
// Abre como diálogo: mod.open {name: "escritorio"} (paleta, Ctrl+Shift+H, botão na barra lateral);
// o diálogo só liga a ponte e fecha sozinho.

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, props, theme } from "herdr";
import os from "os";

// O sistema diz "windows" (não "win32"); o formato da pasta não serve para decidir.
const isWindows = () => /^win/i.test(os.platform());

export default class Escritorio extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.state = "abrindo";
    this.error = "";
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        await this.launch();
        closeOverlay(props().overlay);
      } catch (e) {
        this.state = "erro";
        this.error = String(e?.message ?? e);
        cx.notify();
      }
    });
  }

  async launch() {
    try { await exec("node", ["-v"], { timeout: 8000 }); }
    catch { throw new Error("O escritório precisa do Node.js. Instale em nodejs.org e tente de novo."); }
    const WIN = isWindows();
    const home = appHome();
    const ponte = [home, "mods", "escritorio", "ponte.mjs"].join(WIN ? "\\" : "/");
    const args = [ponte, "--janela", `--casa=${home}`];
    if (WIN) {
      // Start-Process solta a ponte do Bees (ela continua ligada) e sem janela preta.
      const q = (s) => `'"${s.replace(/'/g, "''")}"'`;
      // O pai deste PowerShell é o próprio Bees (ou Herdr): a ponte usa ele no "Mostrar no app".
      const app = `$a = (Get-Process -Id (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId -ErrorAction SilentlyContinue).Path`;
      const cmd = `${app}; $x = @(${args.map(q).join(",")}); if ($a) { $x += ('"--app=' + $a + '"') }; Start-Process -FilePath node -WindowStyle Hidden -ArgumentList $x`;
      const r = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", cmd], { timeout: 15000 });
      if (r.code !== 0) throw new Error(r.stderr.trim().slice(0, 300) || "Não consegui ligar a ponte.");
    } else {
      const q = (s) => `'${s.replace(/'/g, "'\''")}'`;
      const r = await exec("sh", ["-c", `nohup node ${args.map(q).join(" ")} >/dev/null 2>&1 &`], { timeout: 15000 });
      if (r.code !== 0) throw new Error(r.stderr.trim().slice(0, 300) || "Não consegui ligar a ponte.");
    }
  }

  render() {
    const t = theme();
    const erro = this.state === "erro";
    return v_flex().id("escritorio").track_focus(this.handle).size_full().p(18).gap(8).justify_center()
      .rounded(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        closeOverlay(props().overlay);
        cx.stop_propagation();
      })
      .child(div().text_size(15).font_semibold().text_color(t.foreground)
        .child(erro ? "Não deu para abrir o escritório" : "Abrindo o escritório…"))
      .child(div().text_color(erro ? t.ansi1 : t.muted)
        .child(erro ? this.error : "Ele abre numa janela própria em alguns segundos."))
      .when(erro, (el) => el.child(div().text_size(11).text_color(t.dim).child("Esc fecha")));
  }
}
