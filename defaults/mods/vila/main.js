// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Colmeia: a sala dos agentes. Cada agente é uma abelha (no traço do ícone do
// Bees) com a sua plataforma, agrupadas por space, num cenário que a pessoa
// escolhe (Colmeia, Noite, Neon, Jardim; teclas 1 a 4, fica salvo).
// O status vem do Herdr core, ao vivo:
//   trabalhando: a abelha voa em oito sobre a plataforma, asas batendo, anel girando
//   precisa de você: plataforma vermelha pulsando, abelha tremendo com "!"
//   terminou: pousada, com uma gota de mel
//   parada: pousada, dormindo (zZz)
// O balão mostra há quanto tempo está assim e a tarefa (nome da aba ou do terminal).
// Clique numa abelha para ir ao terminal dela. Esc fecha.
// Abre como diálogo: mod.open {name: "vila"} (paleta, Ctrl+Shift+H, botão na barra lateral).
// Tudo anima nativo (loop/frames/spin); o único timer atualiza os minutos.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, closeOverlay, props, run, settings, window as appWindow } from "herdr";

const DIR = "mods/vila";
const KEY = "bees.colmeia.cena";

const STATES = {
  blocked: { word: "precisa de você", order: 0 },
  working: { word: "trabalhando", order: 1 },
  done: { word: "terminou", order: 2 },
  idle: { word: "parada", order: 3 },
};
const ORDER = ["blocked", "working", "done", "idle"];

// Cada cenário: arte de fundo, cores do texto e dos painéis, cor de cada status e as partículas.
const SCENES = [
  {
    id: "colmeia", name: "Colmeia", bg: "cena-colmeia.svg", base: "#120B04",
    text: "#FFF4DA", dim: "#C8AE7E", panel: "#0B0703B3", line: "#FFDB2240", bubble: "#0B0703E6",
    pad: "#2A1A08", state: { blocked: "#FF5A5F", working: "#FFDB22", done: "#4BE08F", idle: "#9C8B6E" },
    dots: { color: "#FFC233", size: 4, n: 22 },
  },
  {
    id: "noite", name: "Noite", bg: "cena-noite.svg", base: "#0B1130",
    text: "#EEF2FF", dim: "#9BA8D0", panel: "#070B1FB8", line: "#9BA8D040", bubble: "#070B1FE6",
    pad: "#1A2350", state: { blocked: "#FF6B7A", working: "#FFDB22", done: "#5CE6A0", idle: "#8C96B8" },
    dots: { color: "#E8FF7A", size: 5, n: 18, glow: true },
  },
  {
    id: "neon", name: "Neon", bg: "cena-neon.svg", base: "#070A1C",
    text: "#E8F7FF", dim: "#86A6CC", panel: "#04061299", line: "#18C8E855", bubble: "#040612E6",
    pad: "#0C1640", state: { blocked: "#FF3D71", working: "#18C8E8", done: "#3DFFA8", idle: "#5F6E96" },
    dots: { color: "#18C8E8", size: 3, n: 26 },
  },
  {
    id: "jardim", name: "Jardim", bg: "cena-jardim.svg", base: "#FFEBB8",
    text: "#121111", dim: "#6B5626", panel: "#FFFDF4CC", line: "#1211112E", bubble: "#FFFFFFF2",
    pad: "#FFFFFF", state: { blocked: "#E5243B", working: "#E0A100", done: "#1FA45B", idle: "#7A7466" },
    dots: { color: "#F5A300", size: 4, n: 16 },
  },
];

// Agentes de mentira para a demonstração (colmeia vazia ou botão "Ver demonstração").
const DEMO = (() => {
  const now = Date.now();
  const m = (n) => now - n * 60000;
  const a = (space, name, status, mins, task) => ({ demo: true, address: `demo-${space}-${name}`, space, space_name: space, status, since: m(mins), pane_name: name, tab_name: task });
  return [
    a("Site da gráfica", "home", "working", 7, "Refazer a home com o novo hero"),
    a("Site da gráfica", "checkout", "blocked", 2, "Qual gateway usar no checkout?"),
    a("Site da gráfica", "produtos", "working", 12, "Página de produto com variações"),
    a("Site da gráfica", "seo", "done", 4, "Metatags e sitemap"),
    a("MarQ Essential", "agenda", "working", 3, "Lembrete de retorno por WhatsApp"),
    a("MarQ Essential", "testes", "idle", 95, "Testes do convite de equipe"),
    a("Instagram", "roteiro", "done", 18, "Roteiro do Reel de segunda"),
  ];
})();

function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

// "agora", "3 min", "2 h", "4 d"
function ago(since) {
  if (!since) return "";
  const s = Math.max(0, (Date.now() - since) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
}

const nameOf = (a) => a.pane_name || a.program?.name || a.app || a.title || "agente";
const taskOf = (a) => a.tab_name || a.title || "";

// Tamanho de uma estação (abelha + plataforma + nome).
const SW = 184;
const SH = 214;
const BW = 84; // abelha: 120x96 em 0.7
const BH = 67;

export default class Colmeia extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    const saved = globalThis.localStorage?.getItem(KEY);
    this.scene = Math.max(0, SCENES.findIndex((s) => s.id === saved));
    this.demo = false;
    this.size = { width: 1100, height: 720 };
    // Só os minutos do balão dependem do relógio: um redesenho a cada 30 s, e nada com a janela escondida.
    cx.timer.every(30000, (cx) => { if (appWindow()?.visible !== false) cx.notify(); });
  }

  pick(i, cx) {
    this.scene = i;
    globalThis.localStorage?.setItem(KEY, SCENES[i].id);
    cx?.notify();
  }

  go(a) {
    if (a.demo) return;
    closeOverlay(props().overlay);
    run("pane.focus", { pane: a.pane });
  }

  // A abelha, com as asas atrás. Asas batendo = duas camadas que se alternam.
  bee(a, flying) {
    const body = image(`${DIR}/${a.status === "idle" ? "abelha-dorme.svg" : "abelha.svg"}`).absolute().left(0).top(0).w(BW).h(BH);
    const wings = flying
      ? [
          image(`${DIR}/asas-cima.svg`).absolute().left(0).top(0).w(BW).h(BH).loop("opacity", { from: 1, to: 0, period: 120, easing: "linear" }),
          image(`${DIR}/asas-baixo.svg`).absolute().left(0).top(0).w(BW).h(BH).loop("opacity", { from: 0, to: 1, period: 120, easing: "linear" }),
        ]
      : [image(`${DIR}/asas-baixo.svg`).absolute().left(0).top(0).w(BW).h(BH)];
    return div().relative().w(BW).h(BH).children([...wings, body]);
  }

  station(sc, a) {
    const color = sc.state[a.status] ?? sc.state.idle;
    const h = hash(a.address);
    const flip = h % 2 === 0;
    const home = (SW - BW) / 2;
    const padTop = 132;
    const restTop = padTop - BH + 18;
    let sprite = div().absolute().w(BW).h(BH);
    let shadow = div().absolute().top(padTop + 13).h(10).rounded_full().bg("#00000055");
    if (a.status === "working") {
      // Voo em oito: esquerda/direita num ritmo, sobe/desce no dobro. Cada abelha tem o seu ritmo.
      const period = 2400 + (h % 9) * 160;
      const [l0, l1] = flip ? [home - 22, home + 22] : [home + 22, home - 22];
      sprite = sprite.left(home).top(40).loop("left", { from: l0, to: l1, period }).loop("top", { from: 30, to: 54, period: period / 2 });
      shadow = shadow.w(46).left(home + 19).loop("left", { from: l0 + 19, to: l1 + 19, period }).loop("opacity", { from: 0.35, to: 0.8, period: period / 2 });
    } else if (a.status === "blocked") {
      sprite = sprite.left(home).top(46).loop("left", { from: home - 3, to: home + 3, period: 160, easing: "linear" });
      shadow = shadow.w(52).left(home + 16);
    } else {
      sprite = sprite.left(home).top(restTop).when(a.status === "idle", (el) => el.opacity(0.78));
      shadow = shadow.w(60).left(home + 12);
    }
    sprite = sprite.child(this.bee(a, a.status === "working" || a.status === "blocked"));
    if (a.status === "blocked") {
      sprite = sprite.child(div().absolute().left(BW - 16).top(-8).w(24).h(24).rounded_full().bg(color).border_2().border_color("#121111")
        .flex().items_center().justify_center().text_size(14).font_extrabold().text_color("#FFFFFF").child("!")
        .loop("opacity", { from: 0.55, to: 1, period: 700 }));
    } else if (a.status === "done") {
      sprite = sprite.child(image(`${DIR}/gota.svg`).absolute().left(BW - 10).top(-6).w(22).h(26).loop("top", { from: -8, to: -2, period: 1600 }));
    } else if (a.status === "idle") {
      sprite = sprite.child(div().absolute().left(BW - 8).top(-14).text_size(13).font_bold().text_color(sc.dim).frames(["z", "zZ", "zZz", "zZz", ""], 480).child("z"));
    }

    const since = ago(a.since);
    const task = taskOf(a);
    const bubble = h_flex().absolute().left(6).top(0).w(SW - 12).h(28).px(10).gap(6).items_center().rounded(14)
      .bg(sc.bubble).border_1().border_color(a.status === "blocked" ? color : sc.line)
      .child(div().w(8).h(8).rounded_full().bg(color).flex_none()
        .when(a.status !== "idle" && a.status !== "done", (el) => el.loop("opacity", { from: 0.35, to: 1, period: a.status === "blocked" ? 600 : 1400 })))
      .child(div().flex_none().text_size(11).font_semibold().text_color(sc.text).child(since || STATES[a.status]?.word || ""))
      .when(Boolean(task), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(sc.dim).child(task)));

    const pad = div().absolute().left((SW - 120) / 2).top(padTop).w(120).h(44)
      .child(svg(`${DIR}/pad.svg`).absolute().left(0).top(0).w(120).h(44).text_color(sc.pad).opacity(0.92))
      .child(svg(`${DIR}/pad-borda.svg`).absolute().left(0).top(0).w(120).h(44).text_color(color)
        .when(a.status === "blocked", (el) => el.loop("opacity", { from: 0.3, to: 1, period: 900 }))
        .when(a.status === "idle", (el) => el.opacity(0.5)));
    const glow = svg(`${DIR}/brilho.svg`).absolute().left((SW - 168) / 2).top(padTop - 20).w(168).h(84).text_color(color)
      .when(a.status === "working", (el) => el.loop("opacity", { from: 0.18, to: 0.42, period: 2000 }))
      .when(a.status === "blocked", (el) => el.loop("opacity", { from: 0.15, to: 0.6, period: 900 }))
      .when(a.status === "done", (el) => el.opacity(0.3))
      .when(a.status === "idle", (el) => el.opacity(0.08));

    return div().id(`abelha-${a.address}`).relative().w(SW).h(SH).flex_none().rounded(16).cursor_pointer()
      .hover((s) => s.bg(sc.line))
      .on_click(() => this.go(a))
      .tooltip(`${nameOf(a)}: ${STATES[a.status]?.word ?? a.status}${a.space_name ? ` · ${a.space_name}` : ""}${task ? `\n${task}` : ""}`)
      .child(glow)
      .when(a.status === "working", (el) => el.child(svg(`${DIR}/anel.svg`).absolute().left((SW - 116) / 2).top(30).w(116).h(116).text_color(color).opacity(0.38).spin(5200 + (h % 5) * 400)))
      .child(pad)
      .child(shadow)
      .child(sprite)
      .child(bubble)
      .child(v_flex().absolute().left(0).top(padTop + 48).w(SW).items_center().gap(1)
        .child(div().max_w(SW - 16).truncate().text_size(13).font_bold().text_color(sc.text).child(nameOf(a)))
        .child(div().text_size(11).font_semibold().text_color(color).child(STATES[a.status]?.word ?? a.status)));
  }

  // Pólen, vaga-lumes ou faíscas, conforme o cenário: só loops nativos.
  particles(sc) {
    const { width, height } = this.size;
    const out = [];
    for (let i = 0; i < sc.dots.n; i++) {
      const h = hash(`${sc.id}-${i}`);
      const x = (h % 1000) / 1000 * width;
      const y = ((h >>> 10) % 1000) / 1000 * height;
      const rise = 18 + (h % 40);
      const period = 3200 + ((h >>> 4) % 9) * 600;
      const s = sc.dots.size + (h % 3);
      let dot = div().absolute().left(x).top(y).w(s).h(s).rounded_full().bg(sc.dots.color)
        .loop("top", { from: y, to: y - rise, period })
        .loop("opacity", { from: 0.05, to: sc.dots.glow ? 0.95 : 0.6, period: period * 0.7 });
      if (sc.dots.glow) {
        dot = div().absolute().left(x - s).top(y - s).w(s * 3).h(s * 3).rounded_full().bg(`${sc.dots.color}33`)
          .loop("top", { from: y - s, to: y - s - rise, period })
          .loop("opacity", { from: 0, to: 0.9, period: period * 0.7 })
          .child(div().absolute().left(s).top(s).w(s).h(s).rounded_full().bg(sc.dots.color));
      }
      out.push(dot);
    }
    return out;
  }

  // Fundo cobrindo o diálogo inteiro (imagem 16:10 recortada ao centro).
  backdrop(sc) {
    const { width, height } = this.size;
    const ratio = 1.6;
    let w = width;
    let h = width / ratio;
    if (h < height) {
      h = height;
      w = height * ratio;
    }
    return div().absolute().inset_0().overflow_hidden().bg(sc.base)
      .child(image(`${DIR}/${sc.bg}`).absolute().left((width - w) / 2).top((height - h) / 2).w(w).h(h))
      .children(this.particles(sc));
  }

  kpi(sc, status, n) {
    const color = sc.state[status];
    return v_flex().w(132).px(14).py(8).gap(1).rounded(14).bg(sc.panel).border_1().border_color(n > 0 ? `${color}88` : sc.line)
      .child(h_flex().items_center().gap(7)
        .child(div().w(9).h(9).rounded_full().bg(color).opacity(n > 0 ? 1 : 0.35)
          .when(n > 0 && (status === "blocked" || status === "working"), (el) => el.loop("opacity", { from: 0.35, to: 1, period: status === "blocked" ? 600 : 1400 })))
        .child(div().text_size(26).font_extrabold().text_color(n > 0 ? sc.text : sc.dim).child(String(n))))
      .child(div().text_size(11).font_semibold().text_color(sc.dim).child(STATES[status].word));
  }

  scenePicker(sc) {
    return h_flex().gap(6).items_center().children(SCENES.map((s, i) => {
      const on = s.id === sc.id;
      return v_flex().id(`cena-${s.id}`).items_center().gap(3).p(4).rounded(10).cursor_pointer()
        .border_2().border_color(on ? sc.state.working : "#00000000")
        .hover((st) => st.bg(sc.line))
        .on_click((_e, cx) => this.pick(i, cx))
        .tooltip(`${s.name} (${i + 1})`)
        .child(div().w(52).h(32).rounded(6).overflow_hidden().border_1().border_color(sc.line).bg(s.base)
          .child(image(`${DIR}/${s.bg}`).w(52).h(32)))
        .child(div().text_size(10).font_semibold().text_color(on ? sc.text : sc.dim).child(s.name));
    }));
  }

  header(sc, list) {
    const n = (st) => list.filter((a) => a.status === st).length;
    const spaces = new Set(list.map((a) => a.space)).size;
    return h_flex().flex_none().flex_wrap().items_center().gap(14).p(14).rounded(18).bg(sc.panel).border_1().border_color(sc.line)
      .child(div().relative().w(64).h(56).flex_none()
        .child(div().absolute().left(2).top(6).w(60).h(48)
          .child(image(`${DIR}/asas-cima.svg`).absolute().left(0).top(0).w(60).h(48).loop("opacity", { from: 1, to: 0, period: 140, easing: "linear" }))
          .child(image(`${DIR}/asas-baixo.svg`).absolute().left(0).top(0).w(60).h(48).loop("opacity", { from: 0, to: 1, period: 140, easing: "linear" }))
          .child(image(`${DIR}/abelha.svg`).absolute().left(0).top(0).w(60).h(48))
          .loop("top", { from: 3, to: 9, period: 1800 }))
        .child(image(`${DIR}/coroa.svg`).absolute().left(8).top(0).w(20).h(14).loop("top", { from: -3, to: 3, period: 1800 })))
      .child(v_flex().gap(2).min_w(0)
        .child(h_flex().items_center().gap(8)
          .child(div().text_size(22).font_extrabold().text_color(sc.text).child("Colmeia"))
          .when(this.demo, (el) => el.child(div().px(8).py(2).rounded(8).bg(sc.state.working).text_size(10).font_bold().text_color("#121111").child("DEMONSTRAÇÃO"))))
        .child(div().text_size(12).text_color(sc.dim).child(list.length === 0 ? "nenhum agente aberto"
          : `${list.length} ${list.length === 1 ? "agente" : "agentes"} em ${spaces} ${spaces === 1 ? "space" : "spaces"}`)))
      .child(div().flex_1())
      .child(h_flex().gap(8).children(ORDER.map((s) => this.kpi(sc, s, n(s)))))
      .child(div().w(1).h(48).bg(sc.line))
      .child(this.scenePicker(sc));
  }

  group(sc, g) {
    const sorted = [...g.bees].sort((x, y) => (STATES[x.status]?.order ?? 9) - (STATES[y.status]?.order ?? 9));
    const need = g.bees.filter((a) => a.status === "blocked").length;
    return v_flex().flex_none().gap(4).p(10).rounded(20).bg(sc.panel).border_1().border_color(need ? `${sc.state.blocked}66` : sc.line)
      .child(h_flex().items_center().gap(8).px(6)
        .child(svg("mods/workspace-chrome/hexagon.svg").w(14).h(14).text_color(sc.state.working))
        .child(div().text_size(12).font_extrabold().text_color(sc.text).child(g.name.toUpperCase()))
        .child(div().text_size(11).text_color(sc.dim).child(`${g.bees.length} ${g.bees.length === 1 ? "abelha" : "abelhas"}`))
        .when(need > 0, (el) => el.child(div().px(7).py(1).rounded(8).bg(sc.state.blocked).text_size(10).font_bold().text_color("#FFFFFF")
          .child(need === 1 ? "1 precisa de você" : `${need} precisam de você`))))
      .child(h_flex().flex_wrap().gap(6).children(sorted.map((a) => this.station(sc, a))));
  }

  empty(sc) {
    return v_flex().flex_1().items_center().justify_center().gap(10)
      .child(div().relative().w(150).h(120)
        .child(image(`${DIR}/asas-baixo.svg`).absolute().left(0).top(0).w(150).h(120))
        .child(image(`${DIR}/abelha-dorme.svg`).absolute().left(0).top(0).w(150).h(120))
        .child(div().absolute().left(132).top(-6).text_size(18).font_bold().text_color(sc.dim).frames(["z", "zZ", "zZz", "zZz", ""], 480).child("z")))
      .child(div().text_size(18).font_extrabold().text_color(sc.text).child("A colmeia está vazia"))
      .child(div().text_size(13).text_color(sc.dim).child("Abra um agente (Claude Code, Codex…) num space e ele aparece aqui como abelha."))
      .child(div().id("ver-demo").mt(6).px(16).py(8).rounded(12).bg(sc.state.working).cursor_pointer()
        .hover((s) => s.opacity(0.85))
        .on_click((_e, cx) => { this.demo = true; cx.notify(); })
        .child(div().text_size(13).font_bold().text_color("#121111").child("Ver demonstração")));
  }

  render(cx) {
    const sc = SCENES[this.scene] ?? SCENES[0];
    const real = agents();
    if (real.length > 0) this.demo = false;
    const list = this.demo ? DEMO : real;
    const groups = [];
    for (const a of list) {
      let g = groups.find((x) => x.space === a.space);
      if (!g) groups.push((g = { space: a.space, name: a.space_name || "Space", bees: [] }));
      g.bees.push(a);
    }
    // Spaces com alguém precisando de você primeiro.
    groups.sort((x, y) => Number(y.bees.some((a) => a.status === "blocked")) - Number(x.bees.some((a) => a.status === "blocked")));
    return div().id("colmeia").track_focus(this.handle).relative().size_full().min_h(0).rounded(8).overflow_hidden().text_size(13)
      .on_size_change((px, cx) => {
        // Vem em pixels da janela; o resto do mod fala em pixels do script.
        const zoom = Number(settings()?.zoom) || 1;
        const size = { width: px.width / zoom, height: px.height / zoom };
        if (Math.abs(size.width - this.size.width) > 1 || Math.abs(size.height - this.size.height) > 1) {
          this.size = size;
          cx.notify();
        }
      })
      .on_key_down((e, cx) => {
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        const i = ["1", "2", "3", "4"].indexOf(e.key);
        if (i >= 0) {
          this.pick(i, cx);
          cx.stop_propagation();
        } else if (e.key === "escape") {
          closeOverlay(props().overlay);
          cx.stop_propagation();
        }
      })
      .child(this.backdrop(sc))
      .child(v_flex().absolute().inset_0().p(16).gap(14)
        .child(this.header(sc, list))
        .child(list.length === 0
          ? this.empty(sc)
          : v_flex().id("colmeia-favos").flex_1().min_h(0).gap(14).overflow_y_scrollbar()
              .children(groups.map((g) => this.group(sc, g))))
        .child(h_flex().flex_none().justify_center().gap(16).text_size(11).text_color(sc.dim)
          .child(div().child("Clique numa abelha pra ir ao terminal"))
          .child(div().child("1–4 troca o cenário"))
          .when(this.demo, (el) => el.child(div().id("sair-demo").cursor_pointer().text_color(sc.text).font_semibold()
            .on_click((_e, cx) => { this.demo = false; cx.notify(); }).child("Sair da demonstração")))
          .child(div().child("Esc fecha"))));
  }
}
