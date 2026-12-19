// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Ilha: os ajustes da janelinha do topo da tela. Abre como diálogo: mod.open {name: "ilha"}
// (paleta, "Ilha…" no menu + ou "Ajustes da ilha" nela mesma). Só escreve <app home>/ilha.json;
// quem abre a janela é mods/sheet-side/ilha.js e quem a desenha é ilha.ps1.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, props, readTextFile, theme, writeTextFile } from "herdr";
import os from "os";

const json = (s) => { try { return JSON.parse(s) ?? {}; } catch { return {}; } };

export default class Ilha extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.ajustes = {};
    this.erro = "";
    this.windows = /^win/i.test(os.platform());
    if (checking()) return;
    cx.spawn(async (cx) => {
      this.ajustes = json(await readTextFile(this.arquivo("ilha.json")).catch(() => null));
      cx.notify();
    });
  }

  arquivo(nome) { return appHome() + (appHome().includes("\\") ? "\\" : "/") + nome; }

  mudar(novo, cx, lugar) {
    this.ajustes = { ...this.ajustes, ...novo };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (lugar) {
          const l = this.arquivo("ilha-lugar.json");
          await writeTextFile(l, JSON.stringify(lugar), await readTextFile(l));
        }
        const a = this.arquivo("ilha.json");
        const antes = await readTextFile(a);
        await writeTextFile(a, JSON.stringify({ ...json(antes), ...novo }), antes);
        this.erro = "";
      } catch { this.erro = "Não consegui guardar o ajuste. Tente de novo."; }
      cx.notify();
    });
  }

  chave(t, id, titulo, texto, campo) {
    const on = this.ajustes[campo] !== false;
    return h_flex().id(id).px(10).py(8).gap(12).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.mudar({ [campo]: !on, ...(campo === "ligada" && !on ? { vez: Date.now() } : {}) }, cx))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_color(t.foreground).child(titulo))
        .child(div().text_size(12).text_color(t.muted).child(texto)))
      .child(h_flex().w(34).h(20).p(2).flex_none().rounded(10).bg(on ? t.accent : t.border).when(on, (el) => el.justify_end())
        .child(div().size(16).rounded(8).bg(t.popover)));
  }

  render() {
    const t = theme();
    return v_flex().id("ilha").track_focus(this.handle).size_full().p(16).gap(8).rounded(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        closeOverlay(props().overlay);
        cx.stop_propagation();
      })
      .child(h_flex().items_center().px(10)
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Ilha"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .when(!this.windows, (el) => el.child(div().px(10).text_color(t.muted).child("Por enquanto a ilha só funciona no Windows.")))
      .when(this.windows, (el) => el
        .child(this.chave(t, "ilha-ligada", "Mostrar a ilha", "Fica no topo da tela, por cima dos outros programas.", "ligada"))
        .child(this.chave(t, "ilha-ociosa", "Mostrar quando está tudo calmo", "Desligado, ela só aparece se alguém trabalha ou precisa de você.", "ociosa"))
        .child(h_flex().px(10).pt(6).gap(12).items_center()
          .child(div().flex_1().text_size(12).text_color(t.muted).child("Arraste a ilha para os lados para mudar o lugar."))
          .child(h_flex().id("ilha-centro").h(28).px(10).items_center().rounded(7).border_1().border_color(t.border).cursor_pointer()
            .text_color(t.foreground).hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.mudar({ centro: Date.now() }, cx, { meio: 0.5 })).child("Voltar ao meio"))))
      .when(Boolean(this.erro), (el) => el.child(div().px(10).text_color(t.ansi1).child(this.erro)));
  }
}
