// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Abrir projeto: escolhe uma pasta no seletor do sistema e abre como um space novo,
// já com o agente escolhido rodando lá (Claude Code por padrão).
// Abre como diálogo: mod.open {name: "abrir-projeto"} (paleta, atalho ou botão).
// Enter: escolher pasta. 1-9: abrir um recente. Esc: fechar.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, knownAgents, pickFolder, props, run, spaces, theme } from "herdr";

const RECENT = "abrir-projeto.recentes";
const CHOICE = "abrir-projeto.agente";
const MAX_RECENT = 9;

// Funciona com caminhos do Windows (C:\dev\x) e de Linux/macOS (/home/x).
const clean = (p) => p.replace(/[\\/]+$/, "");
const base = (p) => clean(p).split(/[\\/]/).pop() || p;
const same = (a, b) => clean(a).replace(/\\/g, "/").toLowerCase() === clean(b).replace(/\\/g, "/").toLowerCase();

function readRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(list) ? list.filter((p) => typeof p === "string") : [];
  } catch {
    return [];
  }
}

export default class AbrirProjeto extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.recent = readRecent();
    this.choice = localStorage.getItem(CHOICE) ?? "claude";
    this.agents = [];
    this.picking = false;
    if (checking()) return;
    cx.spawn(async (cx) => {
      // Só desta máquina: o seletor de pastas também é só desta máquina.
      try { this.agents = (await knownAgents({ on: null })).filter((a) => a.installed); }
      catch { this.failed = true; }
      cx.notify();
    });
  }

  // O que roda no space novo: o agente escolhido, ou só o terminal.
  argv() {
    if (this.choice === "terminal") return undefined;
    const agent = this.agents.find((a) => a.key === this.choice);
    if (agent) return agent.run;
    return this.choice === "claude" ? ["claude"] : undefined;
  }

  remember(folder) {
    this.recent = [folder, ...this.recent.filter((p) => !same(p, folder))].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT, JSON.stringify(this.recent));
  }

  open(folder) {
    this.remember(folder);
    closeOverlay(props().overlay);
    const argv = this.argv();
    // Já tem um space desta pasta aqui? Não abre outro igual: se o agente escolhido já roda
    // nele, vai até ele; se não (ex.: tem Claude e você escolheu o agy), abre uma aba nova
    // com esse agente no mesmo space, na mesma pasta.
    const existing = spaces().find((s) => s.machine === null && s.folder && same(s.folder, folder));
    if (existing) {
      const running = agents().find((a) => a.space === existing.id && a.program?.key === this.choice);
      if (running) run("agent.focus", { terminal: running.address });
      else if (argv) run("tab.new", { space: existing.id, folder, argv });
      else run("space.select", { id: existing.id });
      return;
    }
    const args = { folder, machine: "" };
    if (argv) args.argv = argv;
    run("space.new", args);
  }

  pick(cx) {
    if (this.picking) return;
    this.picking = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let folder = null;
      try { folder = await pickFolder({ prompt: "Abrir projeto" }); }
      catch { this.error = "Não consegui abrir o seletor de pastas."; }
      this.picking = false;
      if (folder) this.open(folder);
      else cx.notify();
    });
  }

  choose(key, cx) {
    this.choice = key;
    localStorage.setItem(CHOICE, key);
    cx.notify();
  }

  chip(t, key, label, icon, tint) {
    const on = this.choice === key;
    const mark = icon ? (tint ? svg(icon).size(13).text_color(t.foreground) : image(icon).size(13)) : svg("mods/workspace-chrome/terminal.svg").size(13);
    return h_flex().id(`agente-${key}`).h(28).px(10).gap(6).items_center().rounded(7).flex_none().cursor_pointer()
      .border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : t.popover)
      .text_color(on ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.choose(key, cx))
      .child(mark).child(label);
  }

  render() {
    const t = theme();
    const agents = this.agents.length ? this.agents : [{ key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false }];
    const recent = this.recent;
    return v_flex().id("abrir-projeto").track_focus(this.handle).size_full().min_h(0).p(16).gap(12)
      .rounded(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (e.key === "enter") this.pick(cx);
        else if (/^[1-9]$/.test(e.key) && recent[Number(e.key) - 1]) this.open(recent[Number(e.key) - 1]);
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Abrir projeto"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(div().text_size(11).text_color(t.dim).child("Rodar no space novo"))
      .child(h_flex().gap(6).flex_wrap()
        .children(agents.map((a) => this.chip(t, a.key, a.name, a.icon, a.tint)))
        .child(this.chip(t, "terminal", "Só terminal", null, false)))
      .child(h_flex().id("escolher-pasta").h(36).px(14).gap(8).items_center().justify_center().rounded(8).cursor_pointer()
        .bg(t.solid).text_color(t.solid_foreground).hover((s) => s.opacity(0.88))
        .on_click((_e, cx) => this.pick(cx))
        .child(svg("mods/workspace-chrome/folder-plus.svg").size(15))
        .child(this.picking ? "Escolhendo…" : "Escolher pasta…")
        .child(div().text_size(11).opacity(0.7).child("Enter")))
      .when(Boolean(this.error), (el) => el.child(div().text_color(t.ansi1).child(this.error ?? "")))
      .when(recent.length > 0, (el) => el
        .child(div().pt(4).text_size(11).text_color(t.dim).child("Recentes"))
        .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar()
          .children(recent.map((p, i) => h_flex().id(`recente-${i}`).h(30).px(8).gap(10).items_center().rounded(7).flex_none().cursor_pointer()
            .hover((s) => s.bg(t.selected))
            .on_click(() => this.open(p))
            .child(svg("mods/workspace-chrome/folder.svg").size(14).text_color(t.muted))
            .child(div().text_color(t.foreground).child(base(p)))
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(p))
            .child(div().text_size(11).text_color(t.dim).child(String(i + 1)))))));
  }
}
