// First-run welcome over the live app; records finished/skipped in frame.welcomed.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Scrollbar } from "gpui-base";
import { spaces, run, theme, props, closeOverlay, setShared, shared, hc, appHome, readTextFile, writeTextFile, settings, layout, keys, window } from "herdr";

const I = (name) => `frame/welcome/${name}.svg`;
const W = (name) => `mods/workspace-chrome/${name}.svg`;
const PAGES = 5;
// Bees fork: the welcome speaks Portuguese (Brazil) or English; the choice is kept in shared "frame.lang".
const LANGS = [["pt", "PT"], ["en", "EN"]];
const STR = {
  en: {
    header: "Welcome to Bees", drag: "Drag to move", copy: "Copy", copied: "Copied",
    ask: "Read ~/.config/bees/AGENTS.md, then tell me what you can change in Bees.",
    migrate: "Read `herdr-app --skill`, then migrate my keybinds and settings from ~/.config/herdr/config.toml",
    appearance: "Appearance", size: "Size", appearances: ["System", "Light", "Dark"],
    p1Title: "Bees runs your terminals in the background",
    p1Sub: "The terminals and agents you open here don't live in this window. They run in herdr-core, a small background program on your computer. Close Bees, update it, or let it crash, and your agents keep working. Open it again and everything is where you left it, as long as the computer is on.",
    f1: ["Agents tell you when they need you", "A ring while one works, \u201cNeeds you\u201d when it asks something, a sound when it finishes."],
    f2: ["Agents can start helpers", "They show up under the agent that started them. Click one to watch it."],
    f3: ["Your other machines, in the same window", "A server or a Mac mini runs its own herdr-core, so its agents keep going even while this laptop sleeps."],
    herdr: ["Coming from herdr?", "This is a new app on a new core. Your herdr workspaces stay where they are; nothing moves over.", "Same idea as before: spaces, tabs and terminals.", "Want your keybinds and settings carried over? Give your agent this line:"],
    beesTitle: "What Bees adds",
    beesSub: "All of this comes ready. Nothing to set up.",
    b1: ["The office", (k) => `Your agents at work in a 3D office, one room per space. Whoever needs you gets a \u201c?\u201d over their head. Open it with ${k} or the hexagon by the agents list.`],
    b2: ["Chat with each agent", "Click an agent in the office to read its conversation and send it a message right there."],
    b3: ["Conversations that stay", "If the computer restarts, each Claude Code comes back in its terminal, in the same conversation."],
    b4: ["Open a project", (k) => `Pick a folder and it becomes a space with Claude Code already running (${k}).`],
    p2Title: "Add your other machines",
    p2Sub: "Pick a host from your ssh config. Bees connects, installs herdr-core there if it's missing, and lists that machine in the sidebar with its own spaces.",
    thisComputer: "This computer", here: "here", connected: "connected", offline: "offline", needsLogin: "needs a login",
    needsLoginRun: "needs a login: run", addMachine: "Add a machine",
    notNowMachine: "Not now? Add machine is in the machine menu at the bottom of the sidebar.",
    p3Title: "Choose your panels",
    p3Sub: "Bees comes with a couple of panels. Turn one on and it appears beside your terminals. Drag this window aside to see it. Later, the buttons in the tab bar open and close them.",
    panels: { files: ["Files", "The folder you're in as a tree. Open a file to read it, highlighted."], changes: ["Changes", "What your agents changed: every file with its diff, and a commit box."] },
    p3Tip: "Ask your agent for a board of your agents, your pull requests, a cost meter, or the sidebar on the right. Not sure what's possible? Ask it that too.",
    palTitle: "One key opens everything",
    palSub: "It opens the command palette, with every action by name and its key. It works the same in every layout.",
    p4Title: "Make it yours",
    p4Sub: "Every part of this window is a layout or a mod: plain files your agent can change or add to. Give it this line to start:",
    p4Then: "Then ask for anything: \u201cmove the sidebar to the right\u201d, \u201ca panel with my pull requests\u201d.",
    hcTitle: "Your terminals, outside this window too",
    hcSub: "hc is herdr-core's command line. In any terminal, hc ls lists everything running and hc attach t3 jumps into one. Your agents can use it to start and watch other agents for you. Tell them to read hc's help, or make it a skill.",
    moreTitle: "More examples in Settings",
    moreSub: "Settings \u203a Look has more layouts to try or start from, Bees 98 among them. Your agent can copy any of them and change anything.",
    feedback: "Something off or missing? Settings \u203a Send feedback. We read every one.",
    back: "Back", next: "Next", notNow: "Not now", done: "Done", openSpace: "Open a space",
  },
  pt: {
    header: "Boas-vindas ao Bees", drag: "Arraste para mover", copy: "Copiar", copied: "Copiado",
    ask: "Leia ~/.config/bees/AGENTS.md e me diga o que você consegue mudar no Bees.",
    migrate: "Leia `herdr-app --skill` e traga meus atalhos e configurações de ~/.config/herdr/config.toml",
    appearance: "Aparência", size: "Tamanho", appearances: ["Sistema", "Claro", "Escuro"],
    p1Title: "O Bees roda seus terminais por trás",
    p1Sub: "Os terminais e agentes que você abre aqui não moram nesta janela. Eles rodam no herdr-core, um programinha que fica rodando no seu computador. Feche o Bees, atualize ou deixe ele travar, e seus agentes continuam trabalhando. Abra de novo e está tudo onde você deixou, enquanto o computador estiver ligado.",
    f1: ["Os agentes avisam quando precisam de você", "Um anel enquanto trabalham, \u201cPrecisa de você\u201d quando perguntam algo e um som quando terminam."],
    f2: ["Agentes podem chamar ajudantes", "Eles aparecem embaixo do agente que os chamou. Clique num para acompanhar."],
    f3: ["Suas outras máquinas, na mesma janela", "Um servidor ou um Mac mini roda o próprio herdr-core, então os agentes de lá continuam mesmo com este notebook dormindo."],
    herdr: ["Vem do herdr?", "Este é um app novo, num núcleo novo. Seus workspaces do herdr ficam onde estão; nada é levado.", "A ideia é a mesma de antes: spaces, abas e terminais.", "Quer trazer seus atalhos e configurações? Passe esta linha para o seu agente:"],
    beesTitle: "O que o Bees traz a mais",
    beesSub: "Tudo isso já vem pronto. Nada para configurar.",
    b1: ["O escritório", (k) => `Seus agentes trabalhando num escritório 3D, uma sala por space. Quem precisa de você ganha um \u201c?\u201d na cabeça. Abra com ${k} ou pelo hexágono na lista de agentes.`],
    b2: ["Converse com cada agente", "Clique num agente no escritório para ler a conversa dele e mandar mensagem dali mesmo."],
    b3: ["Conversas que não se perdem", "Se o computador reiniciar, cada Claude Code volta no terminal onde estava, na mesma conversa."],
    b4: ["Abrir projeto", (k) => `Escolha uma pasta e ela vira um space com o Claude Code já rodando (${k}).`],
    p2Title: "Adicione suas outras máquinas",
    p2Sub: "Escolha um host do seu ssh config. O Bees conecta, instala o herdr-core lá se faltar e mostra essa máquina na barra lateral, com os spaces dela.",
    thisComputer: "Este computador", here: "aqui", connected: "conectada", offline: "desconectada", needsLogin: "precisa de login",
    needsLoginRun: "precisa de login: rode", addMachine: "Adicionar máquina",
    notNowMachine: "Agora não? Adicionar máquina fica no menu de máquinas, no pé da barra lateral.",
    p3Title: "Escolha seus painéis",
    p3Sub: "O Bees vem com dois painéis. Ligue um e ele aparece ao lado dos terminais. Arraste esta janela para o lado para ver. Depois, os botões da barra de abas abrem e fecham cada um.",
    panels: { files: ["Arquivos", "A pasta onde você está, em árvore. Abra um arquivo para ler, com cores."], changes: ["Mudanças", "O que seus agentes mudaram: cada arquivo com a diferença, e uma caixa de commit."] },
    p3Tip: "Peça ao seu agente um quadro dos seus agentes, seus pull requests, um medidor de gasto ou a barra lateral à direita. Não sabe o que dá para fazer? Pergunte isso também.",
    palTitle: "Uma tecla abre tudo",
    palSub: "Ela abre a paleta de comandos, com cada ação pelo nome e a tecla dela. Funciona igual em todo layout.",
    p4Title: "Deixe do seu jeito",
    p4Sub: "Cada parte desta janela é um layout ou um mod: arquivos simples que seu agente pode mudar ou acrescentar. Passe esta linha para começar:",
    p4Then: "Depois é só pedir: \u201cpassa a barra lateral para a direita\u201d, \u201cum painel com meus pull requests\u201d.",
    hcTitle: "Seus terminais, fora desta janela também",
    hcSub: "hc é a linha de comando do herdr-core. Em qualquer terminal, hc ls lista tudo que está rodando e hc attach t3 entra num deles. Seus agentes podem usar isso para abrir e acompanhar outros agentes por você. Peça para lerem a ajuda do hc, ou transforme isso numa skill.",
    moreTitle: "Mais exemplos nas configurações",
    moreSub: "Em Settings \u203a Look há mais layouts para testar ou usar de base, entre eles o Bees 98. Seu agente pode copiar qualquer um e mudar o que quiser.",
    feedback: "Algo errado ou faltando? Settings \u203a Send feedback. Lemos todos.",
    back: "Voltar", next: "Próximo", notNow: "Agora não", done: "Pronto", openSpace: "Abrir um space",
  },
};
function defaultLang() {
  const saved = shared("frame.lang");
  if (saved === "pt" || saved === "en") return saved;
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || "";
    if (loc && !/^pt/i.test(loc)) return "en";
  } catch {}
  return "pt";
}
const APPEARANCE_VALUES = [null, "light", "dark"];
// The panels the layout offers (its "panel-body" stack), as the tab bar's buttons.
const PANELS = [
  { id: "files", icon: "files" },
  { id: "changes", icon: "git-compare" },
];

function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

function bound(action) {
  const k = keys().find((b) => b.section === "global" && b.action === action);
  return formatShortcut(k?.keys, window()?.platform === "macos");
}

function find(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

export default class Welcome extends View {
  init(_props, cx) {
    this.page = 1;
    this.machines = [];
    this.copied = null;
    this.appearance = null;
    this.lang = defaultLang();
    this.handle = cx.focus_handle();
    this.handle.focus();
    // It opens while the window is still starting, which takes the keyboard
    // back for its first pane: take it again once that's done.
    cx.timer.after(600, () => this.handle.focus());
    cx.spawn(async (cx) => {
      try {
        this.appearance = JSON.parse((await readTextFile(`${appHome()}/settings.json`)) ?? "{}").appearance ?? null;
      } catch {}
      await this.loadMachines();
      cx.notify();
    });
    // Machines added meanwhile (the Add a machine dialog) appear.
    cx.timer.every(3000, (cx) => {
      if (this.page !== 3) return;
      cx.spawn(async (cx) => {
        await this.loadMachines();
        cx.notify();
      });
    });
  }

  async loadMachines() {
    const r = await hc(["machine", "ls", "--json"]).catch(() => null);
    try {
      this.machines = r?.code === 0 ? (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary) : [];
    } catch {
      this.machines = [];
    }
  }

  get s() {
    return STR[this.lang] ?? STR.pt;
  }

  setLang(value, cx) {
    this.lang = value;
    setShared("frame.lang", value);
    cx.notify();
  }

  done(outcome) {
    setShared("frame.welcomed", outcome);
    closeOverlay(props().overlay);
  }

  start() {
    this.done("finished");
    if (spaces().length === 0) run("space.new");
  }

  setAppearance(value, cx) {
    this.appearance = value;
    cx.spawn(async (cx) => {
      const file = `${appHome()}/settings.json`;
      for (let i = 0; i < 3; i++) {
        const raw = await readTextFile(file);
        let p = {};
        try {
          p = raw ? JSON.parse(raw) : {};
        } catch {
          return;
        }
        if (value === null) delete p.appearance;
        else p.appearance = value;
        try {
          await writeTextFile(file, JSON.stringify(p, null, 2) + "\n", raw);
          break;
        } catch {}
      }
      cx.notify();
    });
    cx.notify();
  }

  // The panels picked: the tab bar shows a button for each.
  panels() {
    return shared("workspace.panels") ?? PANELS.map((p) => p.id);
  }

  togglePanel(id) {
    const on = this.panels().includes(id);
    const next = on ? this.panels().filter((x) => x !== id) : [...this.panels(), id];
    setShared("workspace.panels", next);
    const L = layout();
    if (!find(L, "panel")) return;
    if (on) {
      if (find(L, "panel-body")?.active === id || next.length === 0) run("layout.hide", { id: "panel" });
    } else {
      run("layout.select", { stack: "panel-body", child: id });
      run("layout.show", { id: "panel" });
    }
  }

  // Pieces -------------------------------------------------------------

  para(t, text) {
    return div().w_full().text_size(13).line_height("20px").text_color(t.muted).child(text);
  }

  title(t, text, sub) {
    return v_flex()
      .gap(6)
      .child(div().text_size(18).font_semibold().text_color(t.foreground).child(text))
      .when(Boolean(sub), (el) => el.child(this.para(t, sub)));
  }

  button(t, id, label, primary, onClick, icon) {
    return h_flex()
      .id(id)
      .h(34)
      .px(14)
      .gap(8)
      .items_center()
      .rounded(9)
      .cursor_pointer()
      .text_size(13)
      .font_medium()
      .when(primary, (el) => el.bg(t.solid).text_color(t.solid_foreground).hover((s) => s.opacity(0.88)))
      .when(!primary, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground).bg(t.hover)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(onClick)
      .child(label)
      .when(Boolean(icon), (el) => el.child(svg(I(icon)).size(14)));
  }

  segment(t, items, now, onPick) {
    return h_flex()
      .p(2)
      .gap(2)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.chrome)
      .children(
        items.map(([value, label]) =>
          div()
            .id(`w-seg-${String(value)}-${label}`)
            .px(11)
            .py(4)
            .rounded(6)
            .text_size(12.5)
            .cursor_pointer()
            .when(now === value, (el) => el.bg(t.popover).text_color(t.foreground).border_1().border_color(t.border).shadow_sm())
            .when(now !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => onPick(value, cx))
            .child(label),
        ),
      );
  }

  sizeControl(t) {
    const step = (id, label, cmd) =>
      div()
        .id(id)
        .w(28)
        .h(26)
        .rounded(6)
        .flex()
        .items_center()
        .justify_center()
        .text_size(14)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => run(cmd))
        .child(label);
    return h_flex()
      .p(2)
      .gap(2)
      .items_center()
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.chrome)
      .child(step("w-zoom-out", "\u2212", "app.zoom_out"))
      .child(div().w(44).text_size(12.5).text_color(t.foreground).flex().justify_center().child(`${Math.round((settings().zoom ?? 1) * 100)}%`))
      .child(step("w-zoom-in", "+", "app.zoom_in"));
  }

  feature(t, icon, [title, body]) {
    return h_flex()
      .gap(12)
      .items_start()
      .child(div().flex_none().w(32).h(32).rounded(9).bg(t.raised).border_1().border_color(t.border).flex().items_center().justify_center().child(svg(icon.includes("/") ? icon : I(icon)).size(16).text_color(t.accent)))
      .child(v_flex().flex_1().min_w(0).gap(3).child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(title)).child(this.para(t, body)));
  }

  copyLine(t, text, id = "w-copy") {
    const copied = this.copied === id;
    return v_flex()
      .gap(10)
      .p(12)
      .rounded(10)
      .bg(t.background)
      .border_1()
      .border_color(t.input)
      .child(div().text_size(13).line_height("20px").text_color(t.foreground).child(text))
      .child(
        h_flex().child(
          div()
            .id(id)
            .px(12)
            .py(5)
            .rounded(7)
            .cursor_pointer()
            .text_size(12.5)
            .font_medium()
            .bg(copied ? t.ansi2 + "22" : t.raised)
            .text_color(copied ? t.ansi2 : t.foreground)
            .border_1()
            .border_color(t.border)
            .hover((s) => s.bg(t.hover))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => {
              cx.write_to_clipboard(text);
              this.copied = id;
              cx.notify();
            })
            .child(copied ? this.s.copied : this.s.copy),
        ),
      );
  }

  comingFromHerdr(t) {
    return v_flex()
      .gap(12)
      .p(16)
      .rounded(12)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .child(
        h_flex()
          .gap(10)
          .items_center()
          .child(svg(I("terminal")).size(16).text_color(t.muted))
          .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(this.s.herdr[0])),
      )
      .child(this.para(t, this.s.herdr[1]))
      .child(this.para(t, this.s.herdr[2]))
      .child(this.para(t, this.s.herdr[3]))
      .child(this.copyLine(t, this.s.migrate, "w-migrate-copy"));
  }

  // Pages ---------------------------------------------------------------

  pageOne(t) {
    return v_flex()
      .gap(18)
      .child(this.title(t, this.s.p1Title, this.s.p1Sub))
      .child(this.feature(t, "bot", this.s.f1))
      .child(this.feature(t, "messages", this.s.f2))
      .child(this.feature(t, "layers", this.s.f3))
      .child(div().h(1).bg(t.border))
      .child(h_flex().gap(10).items_center().child(div().w(84).text_size(13).text_color(t.muted).child(this.s.appearance)).child(this.segment(t, APPEARANCE_VALUES.map((v, i) => [v, this.s.appearances[i]]), this.appearance, (v, cx) => this.setAppearance(v, cx))))
      .child(h_flex().gap(10).items_center().child(div().w(84).text_size(13).text_color(t.muted).child(this.s.size)).child(this.sizeControl(t)))
      .child(this.comingFromHerdr(t));
  }

  // Bees fork: what Bees adds on top of Herdr.
  pageBees(t) {
    const mac = window()?.platform === "macos";
    const key = (k) => (mac ? `Cmd+Shift+${k}` : `Ctrl+Shift+${k}`);
    const [t1, b1] = this.s.b1;
    const [t4, b4] = this.s.b4;
    return v_flex()
      .gap(18)
      .child(this.title(t, this.s.beesTitle, this.s.beesSub))
      .child(this.feature(t, W("hexagon"), [t1, b1(key("H"))]))
      .child(this.feature(t, "messages", this.s.b2))
      .child(this.feature(t, W("clock"), this.s.b3))
      .child(this.feature(t, W("folder-plus"), [t4, b4(key("A"))]));
  }

  machineRow(t, icon, name, note, ok) {
    return h_flex()
      .h(42)
      .px(12)
      .gap(10)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .child(svg(W(icon)).size(15).text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(name))
      .child(div().text_size(12).text_color(t.dim).child(note))
      .child(div().w(8).h(8).rounded(4).bg(ok ? t.ansi2 : t.dim));
  }

  pageTwo(t) {
    return v_flex()
      .gap(18)
      .child(this.title(t, this.s.p2Title, this.s.p2Sub))
      .child(
        v_flex()
          .rounded(12)
          .border_1()
          .border_color(t.border)
          .bg(t.background)
          .overflow_hidden()
          .child(this.machineRow(t, "monitor", this.s.thisComputer, this.s.here, true))
          .children(this.machines.map((m) => v_flex()
            .child(this.machineRow(t, "server", m.name, m.state === "connected" ? this.s.connected : m.state === "needs_login" ? this.s.needsLogin : m.state ? m.state.replace(/_/g, " ") : this.s.offline, m.state === "connected"))
            .when(m.state === "needs_login", el => el.child(v_flex().p(12).gap(6)
              .child(div().text_size(12).text_color(t.blocked).child(this.s.needsLoginRun))
              .child(this.copyLine(t, `hc machine login ${m.name}`, `w-login-copy-${m.name}`))))))
          .child(
            h_flex()
              .id("w-add-machine")
              .h(42)
              .px(12)
              .gap(10)
              .items_center()
              .cursor_pointer()
              .text_size(13)
              .text_color(t.accent)
              .hover((s) => s.bg(t.hover))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click(() => run("mod.open", { name: "machine-add" }))
              .child(svg(W("plus")).size(15))
              .child(this.s.addMachine),
          ),
      )
      .child(this.para(t, this.s.notNowMachine));
  }

  panelCard(t, p) {
    const on = this.panels().includes(p.id);
    const [title, about] = this.s.panels[p.id];
    return h_flex()
      .id(`w-panel-${p.id}`)
      .p(12)
      .gap(12)
      .items_start()
      .rounded(12)
      .border_1()
      .border_color(on ? t.accent : t.input)
      .when(on, (el) => el.bg(t.accent + "10"))
      .cursor_pointer()
      .hover((s) => s.border_color(on ? t.accent : t.ring))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        this.togglePanel(p.id);
        cx.notify();
      })
      .child(div().flex_none().w(32).h(32).rounded(9).bg(t.raised).border_1().border_color(t.border).flex().items_center().justify_center().child(svg(W(p.icon)).size(16).text_color(t.foreground)))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(4)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(title))
              .child(div().px(6).py(0.5).rounded(5).bg(t.hover).text_size(11).text_color(t.dim).child(`mods/${p.id}`)),
          )
          .child(this.para(t, about)),
      )
      .child(
        div()
          .flex_none()
          .mt(4)
          .w(34)
          .h(20)
          .rounded(10)
          .p(2)
          .bg(on ? t.accent : t.input)
          .flex()
          .when(on, (el) => el.justify_end())
          .child(div().w(16).h(16).rounded(8).bg(on ? t.accent_foreground : t.muted)),
      );
  }

  pageThree(t) {
    // The first look at this page asks: nothing is picked yet (skipping the
    // welcome leaves both on).
    if (shared("workspace.panels") === undefined || shared("workspace.panels") === null) setShared("workspace.panels", []);
    return v_flex()
      .gap(14)
      .child(this.title(t, this.s.p3Title, this.s.p3Sub))
      .children(PANELS.map((p) => this.panelCard(t, p)))
      .child(
        h_flex()
          .gap(10)
          .items_start()
          .p(12)
          .rounded(10)
          .bg(t.raised)
          .child(this.para(t, this.s.p3Tip)),
      );
  }

  pageFour(t) {
    const pal = bound("app.palette");
    return v_flex()
      .gap(16)
      .when(Boolean(pal), (el) =>
        el.child(
          h_flex()
            .gap(12)
            .items_center()
            .p(12)
            .rounded(10)
            .border_1()
            .border_color(t.accent)
            .bg(t.accent + "10")
            .child(div().flex_none().px(8).py(3).rounded(6).border_1().border_color(t.border).bg(t.raised).text_size(13).font_semibold().text_color(t.foreground).child(pal))
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(2)
                .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(this.s.palTitle))
                .child(this.para(t, this.s.palSub)),
            ),
        ),
      )
      .child(this.title(t, this.s.p4Title, this.s.p4Sub))
      .child(this.copyLine(t, this.s.ask))
      .child(this.para(t, this.s.p4Then))
      .child(
        v_flex()
          .gap(6)
          .p(12)
          .rounded(10)
          .bg(t.raised)
          .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(this.s.hcTitle))
          .child(this.para(t, this.s.hcSub)),
      )
      .child(
        v_flex()
          .gap(10)
          .p(12)
          .rounded(10)
          .bg(t.raised)
          .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(this.s.moreTitle))
          .child(this.para(t, this.s.moreSub)),
      )
      .child(this.para(t, this.s.feedback));
  }

  render() {
    const t = theme();
    const go = (page, cx) => {
      this.page = Math.max(1, Math.min(PAGES, page));
      cx.notify();
    };
    const dots = h_flex()
      .gap(5)
      .children([...Array(PAGES)].map((_, i) => i + 1).map((p) => div().w(p === this.page ? 16 : 6).h(6).rounded(3).bg(p === this.page ? t.foreground : t.input)));
    return v_flex()
      .id("welcome")
      .track_focus(this.handle)
      .size_full()
      .bg(t.popover)
      .on_key_down((e, cx) => {
        const k = e.key;
        const m = e.modifiers;
        if (k === "escape") return this.done("skipped");
        if (m.control || m.alt || m.platform) return;
        if (k === "enter" || k === "right") {
          if (this.page === PAGES) return k === "enter" ? this.start() : undefined;
          go(this.page + 1, cx);
        } else if (k === "left") go(this.page - 1, cx);
        else return;
        cx.stop_propagation();
      })
      .child(
        h_flex()
          .flex_none()
          .h(52)
          // Only the header drags the window, and only it shows the grab hand.
          .cursor_grab()
          .pl(20)
          .pr(12)
          .gap(10)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(image("frame/welcome/bees.png").w(24).h(24).rounded(6).flex_none())
          .child(div().text_size(14).font_semibold().text_color(t.foreground).child(this.s.header))
          .child(div().px(6).py(0.5).rounded(5).border_1().border_color(t.input).text_color(t.muted).text_size(10.5).font_semibold().child("BETA"))
          .child(div().flex_1())
          .child(div().text_size(11.5).text_color(t.dim).child(this.s.drag))
          .child(div().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(this.segment(t, LANGS, this.lang, (v, cx) => this.setLang(v, cx))))
          .child(
            div()
              .id("w-close")
              .w(26)
              .h(26)
              .rounded(7)
              .flex()
              .items_center()
              .justify_center()
              .text_color(t.muted)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click(() => this.done("skipped"))
              .child(svg(W("x")).size(14)),
          ),
      )
      // A bar that always shows: a page taller than the window should look it.
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(
            div()
              .id("w-body")
              .size_full()
              .overflow_y_scroll()
              // Padding inside, not on the scroll area: there it counts as
              // content and a page that fits still shows a bar.
              .child(div().px(22).pt(22).pb(20).child([this.pageOne, this.pageBees, this.pageTwo, this.pageThree, this.pageFour][this.page - 1].call(this, t))),
          )
          .child(Scrollbar.vertical("w-body").mode("always").absolute().inset_0()),
      )
      .child(
        h_flex()
          .flex_none()
          .px(16)
          .py(12)
          .gap(6)
          .items_center()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .border_t(1)
          .border_color(t.border)
          .child(div().pl(6).child(dots))
          .child(div().flex_1())
          .when(this.page > 1, (el) => el.child(this.button(t, "w-back", this.s.back, false, (_e, cx) => go(this.page - 1, cx))))
          .child(
            this.page < PAGES
              ? this.button(t, "w-next", this.page === 3 && !this.machines.length ? this.s.notNow : this.s.next, true, (_e, cx) => go(this.page + 1, cx), "arrow-right")
              : this.button(t, "w-start", spaces().length ? this.s.done : this.s.openSpace, true, () => this.start(), "arrow-right"),
          ),
      );
  }
}
