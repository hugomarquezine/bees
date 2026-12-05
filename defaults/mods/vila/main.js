// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Colmeia: cada agente é uma abelhinha orb (esfera de vidro leitoso com mel
// líquido por dentro, asinhas de vidro, antenas acesas e rosto de traço branco)
// que vive num cenário com profundidade: o salão da colmeia, o jardim no pôr do
// sol, a noite ou o estúdio de vidro (teclas 1 a 4). Cada agente tem o seu posto
// (um favo, uma flor), em fileiras que vão para o fundo; os spaces ficam lado a
// lado, cada um com a sua placa. O status vem do Herdr core, ao vivo:
//   trabalhando: voa do posto até o fundo do cenário e volta, sem parar
//   precisa de você: sai do posto e voa até a luz "precisa de você", junto com
//     as outras que estão esperando, com ondas de luz em volta
//   terminou: dá voltas em oito em cima do posto, sorrindo
//   parada: sentada no posto; parada há mais de 20 min, dorme sem cor (zZz)
// Quando o status muda, a abelha voa até o lugar novo (transição nativa).
// Clique numa abelha ou num posto para ir ao terminal do agente. Esc fecha.
// Abre como diálogo: mod.open {name: "vila"} (paleta, Ctrl+Shift+H, botão na barra lateral).
// Tudo anima nativo (loop/frames/spin/transition); o único timer atualiza os minutos.
// A abelha vem em camadas (orb/) numa caixa de 200 unidades; RECT diz onde fica
// cada camada. Os cenários (mundo/) são fundo, luz e primeiro plano, que andam
// devagar em velocidades diferentes para dar profundidade.
// Truque: o loop de opacidade é limitado a 0..1, então um loop de 14 a 0
// junto com outro de -13 a 1 vira uma troca seca (a piscada).

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, closeOverlay, props, run, settings, window as appWindow } from "herdr";

const DIR = "mods/vila";
const ORB = `${DIR}/orb`;
const WORLD = `${DIR}/mundo`;
const KEY = "bees.colmeia.cena";
const SLEEP_AFTER = 20 * 60000;

const STATES = {
  blocked: { word: "precisa de você" },
  working: { word: "trabalhando" },
  done: { word: "terminou" },
  idle: { word: "parada" },
};
const ORDER = ["blocked", "working", "done", "idle"];

// Cores de cada abelha (c1 clara, c2 média, c3 forte, c4 escura, c5 e c6 acentos). Mel aparece mais.
const PALETTES = {
  mel: ["#FFE9A3", "#FFC23D", "#E88A06", "#3D1F00", "#F2A20C", "#FFB020"],
  ambar: ["#FFB36B", "#FF7A3D", "#E0461F", "#5A1405", "#C2321A", "#FF5A2A"],
  ciano: ["#2BE6FA", "#1F7BFF", "#1A22E8", "#070C7A", "#2A1BFF", "#1060FF"],
  violeta: ["#D2B6FF", "#9B6BFF", "#5B2EE6", "#1C0866", "#7B2BFF", "#6A3DF0"],
  menta: ["#8CFFDA", "#1FD69B", "#0E9471", "#03301F", "#12B486", "#1FBF8A"],
  rosa: ["#FFB3DA", "#FF5FA8", "#D42A72", "#4A0723", "#E6338B", "#FF4F98"],
  sono: ["#F0E8D6", "#D9C9A6", "#B8A585", "#4A4236", "#C7B593", "#D3C29E"],
};
const DEAL = ["mel", "mel", "mel", "ambar", "ciano", "violeta", "menta", "rosa"];

// Onde fica cada camada da abelha na caixa de 200 x 200 (x, y, largura, altura).
const RECT = {
  sombra: [40, 172, 120, 28],
  glow: [0, 70, 200, 130],
  asas: [6, 14, 188, 70],
  antenas: [56, 8, 88, 64],
  casca: [26, 40, 148, 148],
  nucleo: [42.2, 52.2, 115.6, 115.6],
  aro: [38, 48, 124, 124],
  reflexo: [40, 50, 120, 120],
  rosto: [67, 93, 66, 44],
};

// Ritmo de cada estado: flutuar, tinta (dois quadros que se misturam), asas e rosto.
const MOTION = {
  working: { float: 5000, ink: [1300, 1700], wings: 140, face: "foco", blink: true, glow: 4600 },
  blocked: { float: 3400, ink: [3000, 3700], wings: 160, face: "aflito", blink: true, glow: 1000 },
  done: { float: 4000, ink: [5000, 6000], wings: 260, face: "feliz", blink: false, glow: 1400 },
  idle: { float: 5000, ink: [6300, 7700], wings: 2600, face: "parada", blink: true, glow: 4600 },
  sleep: { float: 8000, ink: [12000, 15000], wings: 0, face: "dorme", blink: false, glow: 9000 },
};

// Cada cenário: arte (fundo, luz, primeiro plano, posto), cores e partículas.
// O posto é uma caixa de 240 x 170; a abelha senta no centro da face de cima (120, 52).
const SCENES = [
  {
    id: "colmeia", name: "Colmeia", posto: "posto-colmeia.png", luzPosto: "posto-luz.svg", base: "#1A0F04",
    text: "#FFF4DA", dim: "#E2C48C", panel: "#140B03C7", line: "#FFDB2240", glass: "#FFF4DA1F",
    state: { blocked: "#FF5A5F", working: "#FFC23D", done: "#4BE08F", idle: "#C8B48C" },
    dots: { n: 22, far: [5, 10], near: [26, 44] }, light: [0.55, 1, 7000],
  },
  {
    id: "jardim", name: "Jardim", posto: "posto-jardim.png", luzPosto: "flor-luz.svg", base: "#1E3358",
    text: "#FFF8F0", dim: "#F3D2BE", panel: "#1A1424B3", line: "#FFE2A84D", glass: "#FFF8F01F",
    state: { blocked: "#FF5A6E", working: "#FFD35C", done: "#7CF2B4", idle: "#E8D7C8" },
    dots: { n: 20, far: [5, 9], near: [22, 40] }, light: [0.35, 1, 9000],
  },
  {
    id: "noite", name: "Noite", posto: "posto-noite.png", luzPosto: "posto-luz.svg", base: "#04061A",
    text: "#EEF2FF", dim: "#A9B6E0", panel: "#060A22C7", line: "#9BA8D040", glass: "#EEF2FF14",
    state: { blocked: "#FF6B7A", working: "#FFDB22", done: "#5CE6A0", idle: "#8C96B8" },
    dots: { n: 26, far: [4, 8], near: [18, 32] }, light: [0.3, 1, 11000],
  },
  {
    id: "vidro", name: "Vidro", posto: "posto-vidro.png", luzPosto: "posto-luz.svg", base: "#EEF2FB",
    text: "#141A3A", dim: "#4A5480", panel: "#FFFFFFB3", line: "#2A3A8026", glass: "#FFFFFF80",
    state: { blocked: "#E5243B", working: "#E88A06", done: "#12A36B", idle: "#7C84A6" },
    dots: { n: 18, far: [6, 12], near: [28, 46] }, light: [0.5, 1, 8000],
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
    a("MarQ Essential", "convites", "blocked", 1, "Pode apagar os convites antigos?"),
    a("MarQ Essential", "testes", "idle", 95, "Testes do convite de equipe"),
    a("MarQ Essential", "relatorio", "idle", 6, "Relatório de faltas do mês"),
    a("Instagram", "roteiro", "done", 18, "Roteiro do Reel de segunda"),
    a("Instagram", "legendas", "working", 9, "Legendas da semana"),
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
const asleep = (a) => statusOf(a) === "idle" && a.since && Date.now() - a.since > SLEEP_AFTER;
const modeOf = (a) => (asleep(a) ? "sleep" : statusOf(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const HEADER = 76;   // altura da barra de cima
const FOOTER = 24;
const PODW = 240;    // caixa do posto na arte
const PODH = 170;
const SEAT = [120, 52]; // centro da face de cima do posto, na arte

export default class Colmeia extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    const saved = globalThis.localStorage?.getItem(KEY);
    this.scene = Math.max(0, SCENES.findIndex((s) => s.id === saved));
    this.demo = false;
    this.size = { width: 1100, height: 720 };
    // Só os minutos e o sono dependem do relógio: um redesenho a cada 30 s, e nada com a janela escondida.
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

  // A abelha orb inteira, em `size` px. `pal` é o nome da paleta; `mode` é o status ou "sleep".
  orb(pal, mode, size, seed = 0, shadow = true) {
    const c = PALETTES[pal];
    const mo = MOTION[mode];
    const k = size / 200;
    const at = (name, el, dx = 0, dy = 0) => {
      const [x, y, w, h] = RECT[name];
      return el.absolute().left((x + dx) * k).top((y + dy) * k).w(w * k).h(h * k);
    };
    const png = (name, file) => at(name, image(`${ORB}/${file}.png`));
    const mask = (name, file, color) => at(name, svg(`${ORB}/${file}.svg`)).text_color(color);
    // Escala por igual, presa num ponto (fx, fy em fração da camada), indo e voltando.
    const pulse = (name, el, s, period, fx = 0.5, fy = 0.5, easing = "ease-in-out") => {
      const [x, y, w, h] = RECT[name].map((v) => v * k);
      return el.loop("width", { from: w, to: w * s, period, easing }).loop("height", { from: h, to: h * s, period, easing })
        .loop("left", { from: x, to: x + w * (1 - s) * fx, period, easing })
        .loop("top", { from: y, to: y + h * (1 - s) * fy, period, easing });
    };
    const off = (seed % 7) * 230;

    // Asas: batem encolhendo presas no encaixe (embaixo, no meio).
    let wings = png("asas", "orb-asas");
    if (mo.wings) wings = pulse("asas", wings, 0.78, mo.wings, 0.5, 1, "linear").loop("opacity", { from: 0.7, to: 1, period: mo.wings });
    else wings = at("asas", wings, 0, 10).opacity(0.55);

    let antennae = png("antenas", `orb-antenas-${pal}`);
    if (mode !== "sleep") antennae = antennae.loop("left", { from: RECT.antenas[0] * k - 1.5 * k, to: RECT.antenas[0] * k + 1.5 * k, period: 2800 + off });

    // Núcleo: três quadros de tinta que se misturam; anda um pouco pros lados.
    const [p1, p2] = mo.ink;
    const nx = RECT.nucleo[0] * k;
    const core = at("nucleo", div())
      .loop("left", { from: nx - 3 * k, to: nx + 3 * k, period: 8500 + off })
      .child(image(`${ORB}/orb-nucleo-${pal}-0.png`).absolute().left(0).top(0).size_full())
      .child(image(`${ORB}/orb-nucleo-${pal}-1.png`).absolute().left(0).top(0).size_full().loop("opacity", { from: 0, to: 1, period: p1 + off }))
      .child(image(`${ORB}/orb-nucleo-${pal}-2.png`).absolute().left(0).top(0).size_full().loop("opacity", { from: 0, to: 0.9, period: p2 + off }));

    // Rosto, com piscada.
    const face = [];
    if (mo.blink) {
      const period = 4400 + (seed % 5) * 260;
      face.push(png("rosto", `orb-rosto-${mo.face}`).loop("opacity", { from: 14, to: 0, period, easing: "linear" }));
      face.push(png("rosto", `orb-rosto-${mo.face}-pisca`).loop("opacity", { from: -13, to: 1, period, easing: "linear" }));
    } else {
      face.push(png("rosto", `orb-rosto-${mo.face}`));
    }
    let faceBox = div().absolute().left(0).top(0).w(size).h(size).children(face);
    if (mode === "working") faceBox = faceBox.loop("left", { from: -3 * k, to: 3 * k, period: 7000 + off });

    const rx = RECT.reflexo[0] * k;
    let body = div().absolute().left(0).top(0).w(size).h(size)
      .child(wings)
      .child(antennae)
      .child(png("casca", "orb-casca-a"))
      .child(png("casca", "orb-casca-b").loop("opacity", { from: 0, to: 1, period: 14000 }))
      .child(core)
      .child(mask("reflexo", "orb-linhas", "#FFFFFF").opacity(0.1).spin(16000))
      .child(png("aro", "orb-aro"))
      .child(mask("aro", "orb-arco-1", c[0]).opacity(0.35).spin(11000))
      .child(mask("aro", "orb-arco-2", c[2]).opacity(0.28).spin(11000))
      .child(mask("aro", "orb-arco-3", c[4]).opacity(0.24).spin(11000))
      .child(mask("aro", "orb-fio", "#FFFFFF").opacity(0.8).spin(14000))
      .child(png("reflexo", "orb-reflexo").loop("left", { from: rx - 2.4 * k, to: rx + 2.4 * k, period: 6000 }))
      .child(faceBox);
    if (mode === "sleep") {
      body = body.child(div().absolute().left(150 * k).top(34 * k).text_size(Math.max(11, 16 * k)).font_bold().text_color(c[0])
        .frames(["z", "zZ", "zZz", "zZz", ""], 520).child("z"));
    }

    const layers = [];
    if (shadow) layers.push(png("sombra", "orb-sombra").loop("opacity", { from: 1, to: 0.6, period: mo.float }));
    layers.push(png("glow", `orb-glow-${pal}`).loop("opacity", { from: 0.65, to: 1, period: mo.glow }));
    if (mode === "blocked") {
      // Ondas de luz em volta: nascem no tamanho da esfera, crescem e somem.
      for (const [period, color] of [[2600, c[0]], [3400, c[1]]]) {
        const d0 = 120 * k;
        const ring = svg(`${ORB}/orb-onda.svg`).absolute().text_color(color);
        const cx0 = 100 * k;
        const cy0 = 110 * k;
        layers.push(ring
          .loop("width", { from: d0 * 0.9, to: d0 * 1.6, period, easing: "linear" })
          .loop("height", { from: d0 * 0.9, to: d0 * 1.6, period, easing: "linear" })
          .loop("left", { from: cx0 - d0 * 0.45, to: cx0 - d0 * 0.8, period, easing: "linear" })
          .loop("top", { from: cy0 - d0 * 0.45, to: cy0 - d0 * 0.8, period, easing: "linear" })
          .loop("opacity", { from: 1.1, to: -0.6, period, easing: "linear" }));
      }
    }
    layers.push(div().absolute().left(0).top(0).w(size).h(size)
      .loop("top", { from: 0, to: -7 * k, period: mo.float + off })
      .child(body));
    return div().relative().w(size).h(size).flex_none().children(layers);
  }

  paletteOf(a) {
    if (asleep(a)) return "sono";
    return DEAL[hash(a.address) % DEAL.length];
  }

  // ---------- o mundo ----------

  // Onde fica cada posto. Fileiras que vão para o fundo (menores e mais altas);
  // os spaces ocupam colunas vizinhas, então cada um fica num pedaço do cenário.
  layout(list, world) {
    const { x: wx, y: wy, w: ww, h: wh } = world;
    const n = list.length;
    const maxCols = Math.max(2, Math.floor(ww / 200));
    const rows = n <= 3 ? 1 : clamp(Math.max(2, Math.ceil(n / maxCols)), 2, 4);
    const cols = Math.max(1, Math.ceil(n / rows));
    const colW = ww / cols;
    const gap = rows === 1 ? 0 : Math.min(0.26, 0.5 / (rows - 1 + 0.6));
    const front = clamp(Math.min(colW * 0.86, wh * 0.3, 250), 84, 250);
    const slots = list.map((a, i) => {
      const c = Math.floor(i / rows);
      const r = i % rows; // 0 é a fileira da frente
      const s = 1 - 0.16 * r;
      const podW = front * s;
      const shift = rows > 1 ? (r % 2 ? 0.22 : -0.22) * colW : 0;
      const x = clamp(wx + colW * (c + 0.5) + shift, wx + podW / 2, wx + ww - podW / 2);
      const base = wy + wh * (0.88 - r * gap); // pé do posto
      return { a, c, r, s, x, base, podW, podH: podW * PODH / PODW };
    });
    // As placas dos spaces, em cima das colunas de cada um.
    const bands = [];
    for (const sl of slots) {
      let b = bands.find((x) => x.space === sl.a.space);
      if (!b) bands.push((b = { space: sl.a.space, name: sl.a.space_name || "Space", c0: sl.c, c1: sl.c, n: 0 }));
      b.c1 = Math.max(b.c1, sl.c);
      b.n++;
    }
    for (const b of bands) {
      b.x = wx + colW * b.c0;
      b.w = colW * (b.c1 - b.c0 + 1);
    }
    return { slots, bands, colW, rows, front };
  }

  // Fundo, luz e primeiro plano cobrindo o diálogo; cada um anda devagar num ritmo.
  layer(file, drift, period, extra = (el) => el) {
    const { width, height } = this.size;
    const ratio = 1.6;
    let w = width * 1.05;
    let h = w / ratio;
    if (h < height * 1.05) {
      h = height * 1.05;
      w = h * ratio;
    }
    const left = (width - w) / 2;
    const top = (height - h) / 2;
    let el = image(`${WORLD}/${file}`).absolute().left(left).top(top).w(w).h(h);
    if (drift) el = el.loop("left", { from: left - drift * width, to: left + drift * width, period });
    return extra(el);
  }

  // Pólen ou vaga-lumes em duas distâncias: longe (pequenos, lentos) e perto (grandes, rápidos).
  particles(sc, near) {
    const { width, height } = this.size;
    const out = [];
    const n = near ? Math.round(sc.dots.n / 3) : sc.dots.n;
    const [s0, s1] = near ? sc.dots.near : sc.dots.far;
    for (let i = 0; i < n; i++) {
      const h = hash(`${sc.id}-${near ? "p" : "l"}-${i}`);
      const x = ((h % 1000) / 1000) * width;
      const y = HEADER + (((h >>> 10) % 1000) / 1000) * (height - HEADER);
      const s = s0 + ((h >>> 3) % 100) / 100 * (s1 - s0);
      const rise = (near ? 60 : 24) + (h % 40);
      const sway = (near ? 40 : 14) + ((h >>> 6) % 20);
      const period = (near ? 5200 : 7000) + ((h >>> 4) % 9) * 700;
      out.push(image(`${WORLD}/ponto-${sc.id}.png`).absolute().left(x).top(y).w(s).h(s)
        .loop("top", { from: y, to: y - rise, period })
        .loop("left", { from: x - sway, to: x + sway, period: period * 1.37 })
        .loop("opacity", { from: near ? 0 : 0.1, to: near ? 0.55 : 0.95, period: period * 0.61 }));
    }
    return out;
  }

  // O posto de um agente, com a luz do status na beira de cima.
  pod(sc, sl) {
    const st = statusOf(sl.a);
    const mode = modeOf(sl.a);
    const color = sc.state[st];
    let light = svg(`${WORLD}/${sc.luzPosto}`).absolute().left(0).top(0).w(sl.podW).h(sl.podH).text_color(color);
    if (st === "blocked") light = light.loop("opacity", { from: 0.2, to: 1, period: 700 });
    else if (st === "working") light = light.loop("opacity", { from: 0.45, to: 1, period: 1800 });
    else light = light.opacity(mode === "sleep" ? 0.15 : 0.5);
    // Fileiras do fundo ficam um pouco mais apagadas (névoa).
    return div().id(`posto-${sl.a.address}`).absolute().left(sl.x - sl.podW / 2).top(sl.base - sl.podH).w(sl.podW).h(sl.podH)
      .cursor_pointer().on_click(() => this.go(sl.a)).tooltip(this.tip(sl.a))
      .opacity(1 - 0.12 * sl.r)
      .child(image(`${WORLD}/${sc.posto}`).absolute().left(0).top(0).w(sl.podW).h(sl.podH))
      .child(light);
  }

  tip(a) {
    const st = statusOf(a);
    const task = taskOf(a);
    return `${nameOf(a)}: ${asleep(a) ? "dormindo" : STATES[st].word}${a.space_name ? ` · ${a.space_name}` : ""}${task ? `\n${task}` : ""}`;
  }

  // Onde a abelha fica quando não está voando: sentada no posto ou pairando em cima.
  seat(sl, bee) {
    const k = sl.podW / PODW;
    const sx = sl.x - sl.podW / 2 + SEAT[0] * k;
    const sy = sl.base - sl.podH + SEAT[1] * k;
    // A esfera tem o centro em (100, 110) e a base em y = 170 na caixa de 200.
    return { left: sx - bee / 2, top: sy - bee * 0.8 };
  }

  // Uma abelha voando. A caixa de fora vai até o lugar dela (e voa quando o lugar muda);
  // as de dentro fazem a viagem, o arco e o pairar.
  flyer(sc, a, bee, pos, motion, tag) {
    const h = hash(a.address);
    const mode = modeOf(a);
    let travel = div().absolute().left(0).top(0).w(bee).h(bee);
    let arc = div().absolute().left(0).top(0).w(bee).h(bee);
    if (motion.trip) {
      const { dx, dy, period, lift } = motion.trip;
      travel = travel.loop("left", { from: 0, to: dx, period }).loop("top", { from: 0, to: dy, period });
      arc = arc.loop("top", { from: 0, to: -lift, period: period / 2 });
    }
    let hover = div().absolute().left(0).top(0).w(bee).h(bee);
    if (motion.hover) {
      const [ax, ay, px, py] = motion.hover;
      hover = hover.loop("left", { from: -ax, to: ax, period: px }).loop("top", { from: -ay, to: ay, period: py });
    }
    hover = hover.child(this.orb(this.paletteOf(a), mode, bee, h, false));
    if (tag) hover = hover.child(tag);
    return div().id(`voo-${a.address}`).absolute().left(pos.left).top(pos.top).w(bee).h(bee)
      .transition("left", { duration: 1800, easing: "ease-in-out" })
      .transition("top", { duration: 1800, easing: "ease-in-out" })
      .cursor_pointer().on_click(() => this.go(a)).tooltip(this.tip(a))
      .child(travel.child(arc.child(hover)));
  }

  // A placa de nome embaixo do posto.
  plate(sc, sl) {
    const a = sl.a;
    const st = statusOf(a);
    const mode = modeOf(a);
    const color = sc.state[st];
    const since = ago(a.since);
    const word = st === "blocked" ? "foi te chamar" : mode === "sleep" ? "dormindo" : STATES[st].word;
    const w = Math.max(96, sl.podW * 0.92);
    const big = sl.r === 0;
    return v_flex().id(`placa-${a.address}`).absolute().left(sl.x - w / 2).top(sl.base - 4).w(w).items_center()
      .child(v_flex().max_w(w).px(8).py(3).gap(0).items_center().rounded(10).bg(sc.panel).border_1()
        .border_color(st === "blocked" ? `${color}AA` : sc.line).cursor_pointer()
        .hover((s) => s.bg(sc.glass)).on_click(() => this.go(a)).tooltip(this.tip(a))
        .child(div().max_w(w - 16).truncate().text_size(big ? 13 : 12).font_extrabold().text_color(sc.text).child(nameOf(a)))
        .child(h_flex().gap(5).items_center()
          .child(div().w(6).h(6).rounded_full().bg(color)
            .when(st === "working" || st === "blocked", (d) => d.loop("opacity", { from: 0.3, to: 1, period: st === "blocked" ? 600 : 1400 })))
          .child(div().max_w(w - 30).truncate().text_size(10).font_semibold().text_color(sc.dim).child(`${word}${since ? ` · ${since}` : ""}`))));
  }

  world(sc, list) {
    const { width, height } = this.size;
    const world = { x: 24, y: HEADER + 30, w: Math.max(240, width - 48), h: Math.max(220, height - HEADER - 30 - FOOTER - 34) };
    const { slots, bands, colW, front } = this.layout(list, world);
    const beeFront = front * 0.82;
    const out = [];
    const blocked = slots.filter((sl) => statusOf(sl.a) === "blocked");

    // Luz "precisa de você": no alto, no meio; quem está esperando voa pra cá.
    const callX = world.x + world.w / 2;
    const callY = world.y + world.h * 0.1;
    const callBee = clamp(Math.min(beeFront * 0.78, world.w / Math.max(1, blocked.length) * 0.85), 56, 130);
    const callHalf = Math.min(world.w * 0.35, Math.max(130, blocked.length * callBee * 0.55));
    const callPos = blocked.map((sl, i) => {
      const n = blocked.length;
      const spread = Math.min(callBee * 0.95, (world.w * 0.6) / n);
      return { left: callX - callBee / 2 + (i - (n - 1) / 2) * spread, top: callY - callBee * 0.5 + (i % 2 ? -callBee * 0.12 : callBee * 0.08) };
    });

    // Placas dos spaces.
    for (const b of bands) {
      const need = slots.filter((sl) => sl.a.space === b.space && statusOf(sl.a) === "blocked").length;
      out.push(h_flex().absolute().left(b.x).top(HEADER + 4).w(b.w).justify_center()
        .child(h_flex().px(10).py(3).gap(7).items_center().rounded(12).bg(sc.panel).border_1().border_color(need ? `${sc.state.blocked}88` : sc.line)
          .child(svg("mods/workspace-chrome/hexagon.svg").w(12).h(12).text_color(sc.state.working))
          .child(div().max_w(Math.max(60, b.w - 90)).truncate().text_size(11).font_extrabold().text_color(sc.text).child(b.name.toUpperCase()))
          .child(div().text_size(10).text_color(sc.dim).child(String(b.n)))));
    }

    if (blocked.length) {
      const rw = callHalf * 2;
      const rh = rw * 0.4;
      const color = sc.state.blocked;
      out.push(svg(`${WORLD}/chamado.svg`).absolute().left(callX - rw / 2).top(callY + callBee * 0.35 - rh / 2).w(rw).h(rh).text_color(color)
        .loop("opacity", { from: 0.35, to: 1, period: 900 }));
      out.push(h_flex().absolute().left(callX - 120).top(callY + callBee * 0.35 + rh * 0.42).w(240).justify_center()
        .child(div().px(10).py(3).rounded(10).bg(color).text_size(11).font_extrabold().text_color("#FFFFFF")
          .child(blocked.length === 1 ? "1 PRECISA DE VOCÊ" : `${blocked.length} PRECISAM DE VOCÊ`)));
    }

    // Do fundo para a frente: postos e as abelhas daquela fileira.
    const rows = [...new Set(slots.map((sl) => sl.r))].sort((p, q) => q - p);
    for (const r of rows) {
      const row = slots.filter((sl) => sl.r === r);
      for (const sl of row) out.push(this.pod(sc, sl));
      for (const sl of row) {
        const st = statusOf(sl.a);
        if (st === "blocked") continue;
        const mode = modeOf(sl.a);
        const bee = beeFront * sl.s;
        const h = hash(sl.a.address);
        const seat = this.seat(sl, bee);
        let pos = seat;
        let motion = {};
        if (mode === "working") {
          // Pairando em cima do posto; de tempos em tempos voa até o fundo e volta.
          pos = { left: seat.left, top: seat.top - bee * 0.28 };
          let tx = clamp(sl.x + ((h % 200) / 100 - 1) * colW * 0.9, world.x + bee / 2, world.x + world.w - bee / 2);
          const ty = world.y + world.h * (0.04 + ((h >>> 5) % 100) / 100 * 0.18);
          // Não atravessa o grupo que está te chamando: desvia pro lado.
          if (blocked.length && Math.abs(tx - callX) < callHalf + bee / 2) tx = callX + Math.sign(tx - callX || 1) * (callHalf + bee * 0.7);
          motion = {
            trip: { dx: tx - bee / 2 - pos.left, dy: ty - pos.top, period: 8000 + (h % 9) * 900, lift: bee * 0.5 },
            hover: [bee * 0.06, bee * 0.05, 1500 + (h % 5) * 130, 1100 + (h % 4) * 90],
          };
        } else if (mode === "done") {
          pos = { left: seat.left, top: seat.top - bee * 0.32 };
          motion = { hover: [bee * 0.22, bee * 0.12, 3200, 1600] };
        } else if (mode === "idle") {
          motion = { hover: [0, bee * 0.02, 3000, 2600] };
        } else {
          pos = { left: seat.left, top: seat.top + bee * 0.06 };
        }
        out.push(this.flyer(sc, sl.a, bee, pos, motion));
      }
    }

    // Quem precisa de você, junto na luz, com o nome embaixo.
    blocked.forEach((sl, i) => {
      const h = hash(sl.a.address);
      const tag = h_flex().absolute().left(-30).top(callBee * 0.92).w(callBee + 60).justify_center()
        .child(div().max_w(callBee + 60).truncate().px(7).py(1).rounded(8).bg(sc.panel).text_size(10).font_bold().text_color(sc.text).child(nameOf(sl.a)));
      out.push(this.flyer(sc, sl.a, callBee, callPos[i], { hover: [callBee * 0.05, callBee * 0.07, 1300 + (h % 5) * 110, 900 + (h % 3) * 80] }, tag));
    });
    return { nodes: out, plates: slots.map((sl) => this.plate(sc, sl)) };
  }

  kpi(sc, status, n) {
    const color = sc.state[status];
    return h_flex().px(10).py(5).gap(7).items_center().rounded(12).bg(sc.panel).border_1().border_color(n > 0 ? `${color}88` : sc.line)
      .child(div().w(8).h(8).rounded_full().bg(color).opacity(n > 0 ? 1 : 0.35)
        .when(n > 0 && (status === "blocked" || status === "working"), (el) => el.loop("opacity", { from: 0.35, to: 1, period: status === "blocked" ? 600 : 1400 })))
      .child(div().text_size(18).font_extrabold().text_color(n > 0 ? sc.text : sc.dim).child(String(n)))
      .child(div().text_size(11).font_semibold().text_color(sc.dim).child(STATES[status].word));
  }

  scenePicker(sc) {
    return h_flex().gap(4).items_center().children(SCENES.map((s, i) => {
      const on = s.id === sc.id;
      return v_flex().id(`cena-${s.id}`).items_center().gap(2).p(3).rounded(9).cursor_pointer()
        .border_2().border_color(on ? sc.state.working : "#00000000")
        .hover((st) => st.bg(sc.glass))
        .on_click((_e, cx) => this.pick(i, cx))
        .tooltip(`${s.name} (${i + 1})`)
        .child(div().w(48).h(30).rounded(6).overflow_hidden().border_1().border_color(sc.line).bg(s.base)
          .child(image(`${WORLD}/${s.id}-fundo.jpg`).w(48).h(30)))
        .child(div().text_size(10).font_semibold().text_color(on ? sc.text : sc.dim).child(s.name));
    }));
  }

  header(sc, list) {
    const n = (st) => list.filter((a) => statusOf(a) === st).length;
    const spaces = new Set(list.map((a) => a.space)).size;
    return h_flex().absolute().left(12).top(10).right(12).h(HEADER - 14).items_center().gap(12).px(10).rounded(18).bg(sc.panel).border_1().border_color(sc.line)
      .child(this.orb("mel", "done", 52, 3))
      .child(v_flex().gap(1).min_w(0)
        .child(h_flex().items_center().gap(8)
          .child(div().text_size(20).font_extrabold().text_color(sc.text).child("Colmeia"))
          .when(this.demo, (el) => el.child(div().px(8).py(2).rounded(8).bg(sc.state.working).text_size(10).font_bold().text_color("#121111").child("DEMONSTRAÇÃO"))))
        .child(div().text_size(12).text_color(sc.dim).child(list.length === 0 ? "nenhum agente aberto"
          : `${list.length} ${list.length === 1 ? "abelha" : "abelhas"} em ${spaces} ${spaces === 1 ? "space" : "spaces"}`)))
      .child(div().flex_1())
      .when(this.size.width > 900, (el) => el.child(h_flex().gap(6).children(ORDER.map((s) => this.kpi(sc, s, n(s))))))
      .child(div().w(1).h(40).bg(sc.line))
      .child(this.scenePicker(sc));
  }

  empty(sc) {
    return v_flex().absolute().inset_0().items_center().justify_center().gap(10)
      .child(this.orb("sono", "sleep", 150, 1))
      .child(v_flex().items_center().gap(6).px(22).py(14).rounded(16).bg(sc.panel).border_1().border_color(sc.line)
        .child(div().text_size(18).font_extrabold().text_color(sc.text).child("A colmeia está vazia"))
        .child(div().text_size(13).text_color(sc.dim).child("Abra um agente (Claude Code, Codex…) num space e uma abelha aparece aqui."))
        .child(div().id("ver-demo").mt(6).px(16).py(8).rounded(12).bg(sc.state.working).cursor_pointer()
          .hover((s) => s.opacity(0.85))
          .on_click((_e, cx) => { this.demo = true; cx.notify(); })
          .child(div().text_size(13).font_bold().text_color("#121111").child("Ver demonstração"))));
  }

  render(cx) {
    const sc = SCENES[this.scene] ?? SCENES[0];
    const real = agents();
    if (real.length > 0) this.demo = false;
    const list = this.demo ? DEMO : real;
    // Agentes na ordem dos spaces; cada um mantém o lugar quando o status muda.
    const order = [];
    for (const a of list) if (!order.includes(a.space)) order.push(a.space);
    const sorted = [...list].sort((p, q) => order.indexOf(p.space) - order.indexOf(q.space));
    const [l0, l1, lp] = sc.light;
    const scene = list.length ? this.world(sc, sorted) : null;
    return div().id("colmeia").track_focus(this.handle).relative().size_full().min_h(0).rounded(8).overflow_hidden().text_size(13).bg(sc.base)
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
      .child(this.layer(`${sc.id}-fundo.jpg`, 0.008, 26000))
      .child(this.layer(`${sc.id}-luz.png`, 0.004, 31000, (el) => el.loop("opacity", { from: l0, to: l1, period: lp })))
      .children(this.particles(sc, false))
      .when(Boolean(scene), (el) => el.children(scene.nodes))
      .child(this.layer(`${sc.id}-frente.png`, 0.018, 19000))
      .children(this.particles(sc, true))
      .when(Boolean(scene), (el) => el.children(scene.plates))
      .when(!scene, (el) => el.child(this.empty(sc)))
      .child(this.header(sc, list))
      .child(h_flex().absolute().left(0).right(0).bottom(6).justify_center().gap(16).text_size(11).text_color(sc.dim)
        .child(div().child("Clique numa abelha pra ir ao terminal"))
        .child(div().child("1–4 troca o cenário"))
        .when(this.demo, (el) => el.child(div().id("sair-demo").cursor_pointer().text_color(sc.text).font_semibold()
          .on_click((_e, cx) => { this.demo = false; cx.notify(); }).child("Sair da demonstração")))
        .child(div().child("Esc fecha")));
  }
}
