// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Colmeia: o escritório dos agentes. Cada agente é o Zumbi, a abelha mascote do
// Bees, com fone, mesa, monitor e cadeira, numa sala por space, num cenário que
// a pessoa escolhe (Colmeia, Noite, Neon, Jardim; teclas 1 a 4, fica salvo).
// O status vem do Herdr core, ao vivo:
//   trabalhando: sentado, digitando, código correndo na tela
//   precisa de você: levanta da mesa, pula e acena com os dois braços, "!" vermelho
//   terminou: sai pra dar uma volta com uma caneca de café
//   parada: cochila na mesa (zZz), tela apagada
// Quando o status muda, a abelha anda da mesa até o corredor (e volta).
// O balão mostra há quanto tempo está assim e a tarefa (nome da aba ou do terminal).
// Clique numa mesa para ir ao terminal do agente. Esc fecha.
// Abre como diálogo: mod.open {name: "vila"} (paleta, Ctrl+Shift+H, botão na barra lateral).
// Tudo anima nativo (loop/frames/transition); o único timer atualiza os minutos.
// Truque: o loop de opacidade é limitado a 0..1, então um loop de -20 a 21
// vira um pisca-pisca seco (passos, piscadas, mãos digitando).

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, closeOverlay, props, run, settings, window as appWindow } from "herdr";

const DIR = "mods/vila";
const KEY = "bees.colmeia.cena";

const STATES = {
  blocked: { word: "precisa de você" },
  working: { word: "trabalhando" },
  done: { word: "terminou" },
  idle: { word: "parada" },
};
const ORDER = ["blocked", "working", "done", "idle"];

// Cada cenário: arte de fundo, cores do texto, dos painéis e dos móveis, cor de cada status e as partículas.
const SCENES = [
  {
    id: "colmeia", name: "Colmeia", bg: "cena-colmeia.svg", base: "#1E1207",
    text: "#FFF4DA", dim: "#C8AE7E", panel: "#0B0703A6", line: "#FFDB2240", bubble: "#0B0703E6", rug: "#FFDB2212",
    wood: "#8A5A2B", device: "#2A1D12", screen: "#0E0A06", ink: "#121111", chair: "#5A3517", plate: "#FFF4DA",
    state: { blocked: "#FF5A5F", working: "#FFDB22", done: "#4BE08F", idle: "#9C8B6E" },
    dots: { color: "#FFC233", size: 4, n: 14 },
  },
  {
    id: "noite", name: "Noite", bg: "cena-noite.svg", base: "#0B1033",
    text: "#EEF2FF", dim: "#9BA8D0", panel: "#070B1FA6", line: "#9BA8D040", bubble: "#070B1FE6", rug: "#9BA8D012",
    wood: "#3B4A8C", device: "#1B2350", screen: "#070B1F", ink: "#070A1A", chair: "#26305F", plate: "#EEF2FF",
    state: { blocked: "#FF6B7A", working: "#FFDB22", done: "#5CE6A0", idle: "#8C96B8" },
    dots: { color: "#E8FF7A", size: 5, n: 10, glow: true },
  },
  {
    id: "neon", name: "Neon", bg: "cena-neon.svg", base: "#05071A",
    text: "#E8F7FF", dim: "#86A6CC", panel: "#04061299", line: "#18C8E855", bubble: "#040612E6", rug: "#18C8E814",
    wood: "#0D1838", device: "#111C44", screen: "#030614", ink: "#18C8E8", chair: "#0D1838", plate: "#E8F7FF",
    state: { blocked: "#FF3D71", working: "#18C8E8", done: "#3DFFA8", idle: "#5F6E96" },
    dots: { color: "#18C8E8", size: 3, n: 16 },
  },
  {
    id: "jardim", name: "Jardim", bg: "cena-jardim.svg", base: "#EBCB92",
    text: "#121111", dim: "#6B5626", panel: "#FFFDF4C2", line: "#1211112E", bubble: "#FFFFFFF2", rug: "#1211110D",
    wood: "#F2D3A0", device: "#FFFFFF", screen: "#23324A", ink: "#121111", chair: "#3DAA6E", plate: "#121111",
    state: { blocked: "#E5243B", working: "#E0A100", done: "#1FA45B", idle: "#7A7466" },
    dots: { color: "#F5A300", size: 4, n: 10 },
  },
];

// Agentes de mentira para a demonstração (escritório vazio ou botão "Ver demonstração").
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
const statusOf = (a) => (STATES[a.status] ? a.status : "idle");

// Uma mesa: 176 x 236. Balão em cima, mesa no meio, corredor embaixo.
const CW = 176;
const CH = 236;
const GAP = 8;
const ZW = 70; // o Zumbi: 100x120 em 0.7
const ZH = 84;
const DESK = { left: 3, top: 50, w: 170, h: 96 };
const SEAT = { left: 81, top: 39 };
const LANE = { left: (CW - ZW) / 2, top: 148 };

// Dois quadros que se alternam de forma seca: um aparece quando o outro some.
const blinkA = (el, period) => el.loop("opacity", { from: -20, to: 21, period, easing: "linear" });
const blinkB = (el, period) => el.loop("opacity", { from: 21, to: -20, period, easing: "linear" });
const layer = (file, w = ZW, h = ZH) => image(`${DIR}/${file}`).absolute().left(0).top(0).w(w).h(h);
const tinted = (file, color, w = ZW, h = ZH) => svg(`${DIR}/${file}`).absolute().left(0).top(0).w(w).h(h).text_color(color);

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

  // O rosto, com piscada (o rosto aberto some por um instante e o de olhos fechados aparece).
  face(open, h, w = ZW, hh = ZH) {
    const period = 3400 + (h % 7) * 300;
    return [
      layer(open, w, hh).loop("opacity", { from: 14, to: 0, period, easing: "linear" }),
      layer("ze-pisca.svg", w, hh).loop("opacity", { from: -13, to: 1, period, easing: "linear" }),
    ];
  }

  // O Zumbi inteiro, conforme o status. Sentado não tem pernas (a mesa cobre) nem braços (vêm depois da mesa).
  zumbi(sc, a, h) {
    const st = statusOf(a);
    const color = sc.state[st];
    const layers = [];
    if (st === "done") {
      layers.push(blinkA(layer("ze-passo-a.svg"), 380), blinkB(layer("ze-passo-b.svg"), 380));
    } else if (st === "blocked") {
      layers.push(layer("ze-pernas.svg"));
    }
    layers.push(layer("ze-corpo.svg"));
    if (st === "working") layers.push(...this.face("ze-foco.svg", h));
    else if (st === "idle") layers.push(layer("ze-dorme.svg"));
    else if (st === "done") layers.push(layer("ze-feliz.svg"));
    else layers.push(layer("ze-aflito.svg"));
    layers.push(tinted("ze-fone.svg", color));
    if (st === "blocked") {
      layers.push(blinkA(layer("ze-bracos-cima.svg"), 280), blinkB(layer("ze-bracos-meio.svg"), 280));
    } else if (st === "done") {
      layers.push(layer("ze-caneca.svg"));
    }
    let bee = div().absolute().left(0).top(0).w(ZW).h(ZH).children(layers);
    if (st === "blocked") {
      bee = bee.loop("top", { from: 0, to: -8, period: 560 })
        .child(div().absolute().left(ZW - 14).top(-6).w(22).h(22).rounded_full().bg(color).border_2().border_color("#121111")
          .flex().items_center().justify_center().text_size(13).font_extrabold().text_color("#FFFFFF").child("!")
          .loop("opacity", { from: 0.55, to: 1, period: 600 }));
    } else if (st === "done") {
      bee = bee.loop("top", { from: 0, to: -3, period: 190 });
    } else if (st === "working") {
      bee = bee.loop("top", { from: 0, to: 2, period: 700 });
    } else {
      bee = bee.top(6).opacity(0.9)
        .child(div().absolute().left(ZW - 10).top(-10).text_size(13).font_bold().text_color(sc.dim).frames(["z", "zZ", "zZz", "zZz", ""], 480).child("z"));
    }
    const away = st === "blocked" || st === "done";
    const shadow = div().absolute().left(14).top(ZH - 7).w(42).h(8).rounded_full().bg("#00000059");
    let inner = div().absolute().left(0).top(0).w(ZW).h(ZH);
    if (st === "done") {
      // Passeio pelo corredor: vai e volta, cada abelha no seu ritmo.
      const period = 6400 + (h % 7) * 500;
      const reach = 44;
      inner = inner.loop("left", h % 2 ? { from: -reach, to: reach, period } : { from: reach, to: -reach, period });
    }
    if (away) inner = inner.child(shadow);
    if (st === "blocked") {
      inner = inner.child(svg(`${DIR}/brilho.svg`).absolute().left(-25).top(ZH - 30).w(120).h(50).text_color(color)
        .loop("opacity", { from: 0.15, to: 0.6, period: 900 }));
    }
    inner = inner.child(bee);
    const at = away ? LANE : SEAT;
    // Quando o status muda, a abelha anda até o novo lugar.
    return div().id(`zumbi-${a.address}`).absolute().left(at.left).top(at.top).w(ZW).h(ZH)
      .transition("left", { duration: 900 }).transition("top", { duration: 900 })
      .child(inner);
  }

  desk(sc, a, h) {
    const st = statusOf(a);
    const color = sc.state[st];
    const d = (file, c) => tinted(file, c, DESK.w, DESK.h);
    let code = d("mesa-codigo.svg", color);
    if (st === "working") code = code.loop("opacity", { from: 0.45, to: 1, period: 900 + (h % 5) * 120 });
    else if (st === "blocked") code = code.loop("opacity", { from: 0.2, to: 1, period: 600 });
    else code = code.opacity(st === "idle" ? 0.12 : 0.6);
    return div().absolute().left(DESK.left).top(DESK.top).w(DESK.w).h(DESK.h)
      .child(d("mesa-tampo.svg", sc.wood))
      .child(image(`${DIR}/mesa-sombra.svg`).absolute().left(0).top(0).w(DESK.w).h(DESK.h))
      .child(d("mesa-aparelho.svg", sc.device))
      .child(d("mesa-tela.svg", sc.screen))
      .child(code)
      .child(d("mesa-linha.svg", sc.ink))
      .child(v_flex().absolute().left(8).top(64).w(154).h(28).items_center().justify_center().gap(2)
        .child(div().max_w(140).truncate().text_size(12).font_extrabold().text_color(sc.plate).child(nameOf(a)))
        .child(div().px(6).rounded(6).bg(color).text_size(9).font_bold().text_color("#121111").child(STATES[st].word)));
  }

  // Braços digitando (ou largados na mesa, dormindo): desenhados por cima da mesa.
  hands(a, h) {
    const st = statusOf(a);
    if (st !== "working" && st !== "idle") return null;
    const arms = st === "working"
      ? [blinkA(layer("ze-digita-a.svg"), 300 + (h % 3) * 40), blinkB(layer("ze-digita-b.svg"), 300 + (h % 3) * 40)]
      : [layer("ze-digita-a.svg")];
    let el = div().absolute().left(SEAT.left).top(SEAT.top).w(ZW).h(ZH).children(arms);
    if (st === "working") el = el.loop("top", { from: SEAT.top, to: SEAT.top + 2, period: 700 });
    else el = el.top(SEAT.top + 6).opacity(0.9);
    return el;
  }

  cell(sc, a, bubble = true) {
    const st = statusOf(a);
    const color = sc.state[st];
    const h = hash(a.address);
    const task = taskOf(a);
    const since = ago(a.since);
    const glow = svg(`${DIR}/brilho.svg`).absolute().left(-22).top(34).w(130).h(80).text_color(color)
      .when(st === "working", (el) => el.loop("opacity", { from: 0.12, to: 0.32, period: 2000 }))
      .when(st === "blocked", (el) => el.loop("opacity", { from: 0.1, to: 0.45, period: 600 }))
      .when(st === "done", (el) => el.opacity(0.15))
      .when(st === "idle", (el) => el.opacity(0));
    const chair = div().absolute().left(SEAT.left + 6).top(SEAT.top + 39).w(64).h(60)
      .child(tinted("cadeira.svg", sc.chair, 64, 60))
      .child(tinted("cadeira-linha.svg", sc.ink, 64, 60));
    const hands = this.hands(a, h);
    let el = div().id(`mesa-${a.address}`).relative().w(CW).h(CH).flex_none().rounded(16).cursor_pointer()
      .hover((s) => s.bg(sc.line))
      .on_click(() => this.go(a))
      .tooltip(`${nameOf(a)}: ${STATES[st].word}${a.space_name ? ` · ${a.space_name}` : ""}${task ? `\n${task}` : ""}`)
      .child(glow)
      .child(chair)
      .child(this.zumbi(sc, a, h))
      .child(this.desk(sc, a, h));
    if (hands) el = el.child(hands);
    if (bubble) {
      el = el.child(h_flex().absolute().left(6).top(4).w(CW - 12).h(26).px(10).gap(6).items_center().rounded(13)
        .bg(sc.bubble).border_1().border_color(st === "blocked" ? color : sc.line)
        .child(div().w(8).h(8).rounded_full().bg(color).flex_none()
          .when(st === "working" || st === "blocked", (d) => d.loop("opacity", { from: 0.35, to: 1, period: st === "blocked" ? 600 : 1400 })))
        .child(div().flex_none().text_size(11).font_semibold().text_color(sc.text).child(since || STATES[st].word))
        .when(Boolean(task), (b) => b.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(sc.dim).child(task))));
    }
    return el;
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

  // O Zumbi do cabeçalho, acenando.
  mascot(sc) {
    const w = 56;
    const h = 67;
    return div().relative().w(w).h(h).flex_none()
      .child(div().absolute().left(0).top(0).w(w).h(h).loop("top", { from: 0, to: -3, period: 1400 })
        .child(layer("ze-pernas.svg", w, h))
        .child(layer("ze-corpo.svg", w, h))
        .children(this.face("ze-rosto.svg", 3, w, h))
        .child(tinted("ze-fone.svg", sc.state.working, w, h))
        .child(blinkA(layer("ze-aceno-a.svg", w, h), 520))
        .child(blinkB(layer("ze-aceno-b.svg", w, h), 520)));
  }

  header(sc, list) {
    const n = (st) => list.filter((a) => statusOf(a) === st).length;
    const spaces = new Set(list.map((a) => a.space)).size;
    return h_flex().flex_none().flex_wrap().items_center().gap(14).p(12).rounded(18).bg(sc.panel).border_1().border_color(sc.line)
      .child(this.mascot(sc))
      .child(v_flex().gap(2).min_w(0)
        .child(h_flex().items_center().gap(8)
          .child(div().text_size(22).font_extrabold().text_color(sc.text).child("Colmeia"))
          .when(this.demo, (el) => el.child(div().px(8).py(2).rounded(8).bg(sc.state.working).text_size(10).font_bold().text_color("#121111").child("DEMONSTRAÇÃO"))))
        .child(div().text_size(12).text_color(sc.dim).child(list.length === 0 ? "nenhum agente aberto"
          : `${list.length} ${list.length === 1 ? "agente" : "agentes"} em ${spaces} ${spaces === 1 ? "sala" : "salas"}`)))
      .child(div().flex_1())
      .child(h_flex().gap(8).children(ORDER.map((s) => this.kpi(sc, s, n(s)))))
      .child(div().w(1).h(48).bg(sc.line))
      .child(this.scenePicker(sc));
  }

  // Uma sala por space: mesas em fileiras, com corredor na frente de cada fileira.
  room(sc, g) {
    const need = g.bees.filter((a) => statusOf(a) === "blocked").length;
    const inner = Math.max(CW, this.size.width - 32 - 22);
    const cols = Math.max(1, Math.floor((inner + GAP) / (CW + GAP)));
    const slots = g.bees.length + Math.min(2, cols * Math.ceil(g.bees.length / cols) - g.bees.length);
    const rows = Math.ceil(slots / cols);
    const at = (i) => ({ left: (i % cols) * (CW + GAP), top: Math.floor(i / cols) * (CH + GAP) });
    const floor = [];
    for (let r = 0; r < rows; r++) {
      floor.push(div().absolute().left(-4).top(r * (CH + GAP) + 140).w(inner + 8).h(CH - 140).rounded(14).bg(sc.rug));
    }
    const cells = g.bees.map((a, i) => div().absolute().left(at(i).left).top(at(i).top).child(this.cell(sc, a)));
    // Sobrou lugar na fileira: cafeteira e planta (o café de quem terminou).
    const decor = ["cafe.svg", "planta.svg"].slice(0, slots - g.bees.length).map((file, k) => {
      const p = at(g.bees.length + k);
      const [w, h] = file === "cafe.svg" ? [90, 130] : [90, 120];
      return image(`${DIR}/${file}`).absolute().left(p.left + (CW - w) / 2).top(p.top + CH - h - 10).w(w).h(h);
    });
    return v_flex().flex_none().gap(8).p(10).rounded(20).bg(sc.panel).border_1().border_color(need ? `${sc.state.blocked}66` : sc.line)
      .child(h_flex().items_center().gap(8).px(6)
        .child(svg("mods/workspace-chrome/hexagon.svg").w(14).h(14).text_color(sc.state.working))
        .child(div().text_size(12).font_extrabold().text_color(sc.text).child(g.name.toUpperCase()))
        .child(div().text_size(11).text_color(sc.dim).child(`${g.bees.length} ${g.bees.length === 1 ? "abelha" : "abelhas"}`))
        .when(need > 0, (el) => el.child(div().px(7).py(1).rounded(8).bg(sc.state.blocked).text_size(10).font_bold().text_color("#FFFFFF")
          .child(need === 1 ? "1 precisa de você" : `${need} precisam de você`))))
      .child(div().relative().w(inner).h(rows * CH + (rows - 1) * GAP)
        .children(floor).children(decor).children(cells));
  }

  empty(sc) {
    const sleeper = { demo: true, address: "vazia", status: "idle", pane_name: "zumbi" };
    return v_flex().flex_1().items_center().justify_center().gap(10)
      .child(this.cell(sc, sleeper, false))
      .child(div().text_size(18).font_extrabold().text_color(sc.text).child("O escritório está vazio"))
      .child(div().text_size(13).text_color(sc.dim).child("Abra um agente (Claude Code, Codex…) num space e ele senta numa mesa aqui."))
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
    // Salas na ordem em que os spaces aparecem; mesas não mudam de lugar quando o status muda.
    const groups = [];
    for (const a of list) {
      let g = groups.find((x) => x.space === a.space);
      if (!g) groups.push((g = { space: a.space, name: a.space_name || "Space", bees: [] }));
      g.bees.push(a);
    }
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
          : v_flex().id("colmeia-salas").flex_1().min_h(0).gap(14).overflow_y_scrollbar()
              .children(groups.map((g) => this.room(sc, g))))
        .child(h_flex().flex_none().justify_center().gap(16).text_size(11).text_color(sc.dim)
          .child(div().child("Clique numa mesa pra ir ao terminal"))
          .child(div().child("1–4 troca o cenário"))
          .when(this.demo, (el) => el.child(div().id("sair-demo").cursor_pointer().text_color(sc.text).font_semibold()
            .on_click((_e, cx) => { this.demo = false; cx.notify(); }).child("Sair da demonstração")))
          .child(div().child("Esc fecha"))));
  }
}
