// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Colmeia (a vila de agentes): cada agente é uma abelha num favo, agrupadas por space.
// A abelha muda com o status que o Herdr core informa:
//   trabalhando: abelha amarela voando no favo
//   precisa de você: favo vermelho piscando, abelha com "!"
//   terminou: abelha verde com uma gota de mel
//   parada: abelha cinza dormindo (zZz)
// Clique numa abelha para ir ao terminal dela. Esc fecha.
// Abre como diálogo: mod.open {name: "vila"} (paleta, Ctrl+Shift+B, botão na barra lateral).
// Arte provisória: as abelhas e o favo são placeholders até a identidade final.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, closeOverlay, props, run, theme } from "herdr";

const DIR = "mods/vila";
const LOOK = {
  working: { word: "trabalhando", bee: "abelha-trabalhando.svg", order: 1 },
  blocked: { word: "precisa de você", bee: "abelha-precisa.svg", order: 0 },
  done: { word: "terminou", bee: "abelha-pronta.svg", order: 2 },
  idle: { word: "parada", bee: "abelha-dormindo.svg", order: 3 },
};
const ZZZ = ["z", "zZ", "zZz", "zZz", " "];

// "agora", "3 min", "2 h", "4 d"
function ago(since) {
  if (!since) return "";
  const s = Math.max(0, (Date.now() - since) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
}

function nameOf(a) {
  return a.pane_name || a.tab_name || a.title || a.program?.name || a.app || "agente";
}

export default class Vila extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  go(a) {
    closeOverlay(props().overlay);
    run("pane.focus", { pane: a.pane });
  }

  cell(t, a) {
    const look = LOOK[a.status] ?? LOOK.idle;
    const color = t[a.status] ?? t.dim;
    const bee = image(`${DIR}/${look.bee}`).w(56).h(56);
    const sprite = div().absolute().left(22).top(26).w(56).h(56)
      .when(a.status === "working", (el) => el.loop("top", { from: 26, to: 19, period: 420 }))
      .when(a.status === "idle", (el) => el.opacity(0.65))
      .child(bee);
    return v_flex().id(`abelha-${a.address}`).w(124).p(6).gap(4).items_center().rounded(10).flex_none().cursor_pointer()
      .hover((s) => s.bg(t.selected))
      .on_click(() => this.go(a))
      .tooltip(`${nameOf(a)}: ${look.word}${a.space_name ? ` · ${a.space_name}` : ""}`)
      .child(div().relative().w(100).h(112).flex_none()
        .child(svg(`${DIR}/favo.svg`).absolute().left(0).top(0).w(100).h(112).text_color(color).opacity(a.focused ? 0.32 : 0.18))
        .child(svg(`${DIR}/favo-borda.svg`).absolute().left(0).top(0).w(100).h(112).text_color(color)
          .when(a.status === "blocked", (el) => el.loop("opacity", { from: 0.25, to: 1, period: 900 })))
        .child(sprite)
        .when(a.status === "idle", (el) => el.child(div().absolute().left(70).top(14).text_size(12).font_semibold().text_color(t.dim).frames(ZZZ, 450).child("z"))))
      .child(div().w_full().truncate().text_center().text_size(12).font_semibold().text_color(t.foreground).child(nameOf(a)))
      .child(h_flex().gap(4).items_center().text_size(11)
        .child(div().text_color(color).child(look.word))
        .when(Boolean(a.since), (el) => el.child(div().text_color(t.dim).child(`· ${ago(a.since)}`))));
  }

  count(t, status, n) {
    return h_flex().gap(5).items_center().px(8).h(24).rounded(12).border_1().border_color(t.border)
      .child(div().w(8).h(8).rounded_full().bg(t[status] ?? t.dim))
      .child(div().text_size(11).text_color(t.muted).child(`${n} ${LOOK[status].word}`));
  }

  render() {
    const t = theme();
    const list = agents();
    // Agrupa por space, na ordem do app.
    const groups = [];
    for (const a of list) {
      let g = groups.find((x) => x.space === a.space);
      if (!g) groups.push((g = { space: a.space, name: a.space_name || "Space", bees: [] }));
      g.bees.push(a);
    }
    const n = (st) => list.filter((a) => a.status === st).length;
    return v_flex().id("vila").track_focus(this.handle).size_full().min_h(0).p(16).gap(12)
      .rounded(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        if (e.key !== "escape") return;
        closeOverlay(props().overlay);
        cx.stop_propagation();
      })
      .child(h_flex().items_center().gap(10)
        .child(image(`${DIR}/abelha-trabalhando.svg`).w(26).h(26))
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Colmeia"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(h_flex().gap(6).flex_wrap()
        .children(["blocked", "working", "done", "idle"].filter((s) => n(s) > 0).map((s) => this.count(t, s, n(s)))))
      .child(list.length === 0
        ? v_flex().flex_1().items_center().justify_center().gap(8).text_color(t.muted)
            .child(image(`${DIR}/abelha-dormindo.svg`).w(64).h(64).opacity(0.7))
            .child(div().text_color(t.foreground).child("A colmeia está vazia"))
            .child(div().text_size(12).child("Abra um agente (Claude Code, Codex…) num space e ele aparece aqui como abelha."))
        : v_flex().id("vila-favos").flex_1().min_h(0).gap(14).overflow_y_scrollbar()
            .children(groups.map((g) => v_flex().gap(6).flex_none()
              .child(div().text_size(11).font_semibold().text_color(t.dim).child(g.name.toUpperCase()))
              .child(h_flex().flex_wrap().gap(4)
                .children([...g.bees].sort((x, y) => (LOOK[x.status]?.order ?? 9) - (LOOK[y.status]?.order ?? 9)).map((a) => this.cell(t, a)))))));
  }
}
