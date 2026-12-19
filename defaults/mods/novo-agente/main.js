// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Novo agente: escolha o bichinho, o nome, o papel, o programa (Claude Code ou agy), o modelo
// e a pasta, e ele abre numa aba com o nome dele. Abre como diálogo: mod.open {name: "novo-agente"}.
//
// A ficha fica em <casa>/agentes.json e o papel em <casa>/agentes/<id>.md. A ponte do Escritório
// acha a ficha pela pasta e pelo nome da aba, e mostra o bichinho na ilha e no Escritório; a barra
// lateral usa a mesma ficha para devolver modelo e papel quando retoma a conversa.
// A primeira tarefa não é guardada.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { agents, appHome, checking, closeOverlay, exec, knownAgents, panes, pickFolder, props, readTextFile, run, spaces, theme } from "herdr";
import * as fs from "fs/promises";
import os from "os";
import {
  CORES, FORMAS, MODELOS, MODELOS_CLAUDE, NIVEL, NOMES, OLHOS,
  ajustesDoClaude, barras, chave, comando, idDe, lerModelosAgy, nomeLimpo, textoDoPapel,
} from "./modelos.js";

const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const sep = () => (appHome().includes("\\") ? "\\" : "/");
const caminho = (...p) => [appHome(), ...p].join(sep());
const um = (l) => l[Math.floor(Math.random() * l.length)];
const PROGRAMAS = ["claude", "agy"];
const CLAUDE = { key: "claude", name: "Claude Code", run: ["claude"], icon: "icons/claude.svg" };

// No Windows o Bees abre o agente pelo PowerShell. O 5.1 perde as aspas de um argumento se elas
// não vierem com barra; o 7 (pwsh, que o Bees prefere quando existe) cuida disso sozinho.
async function paraOShell(s) {
  if (!s.includes('"') || !/^win/i.test(os.platform())) return s;
  const pwsh = await exec("where.exe", ["pwsh.exe"], { timeout: 8000 }).then((r) => r.code === 0, () => false);
  return pwsh ? s : s.replace(/(\\*)"/g, '$1$1\\"');
}

function cara(a, tam, estado = "livre") {
  const camada = (arq) => image(`mods/novo-agente/caras/${arq}.png`).absolute().top(0).left(0).size(tam);
  return div().relative().size(tam).flex_none().child(camada(`corpo-${a.forma}-${a.cor}`)).child(camada(`rosto-${a.forma}-${a.olhos}-${estado}`));
}

export default class NovoAgente extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.overlay = props()?.overlay ?? null;
    this.salvos = [];
    this.usados = new Set();
    this.programas = [CLAUDE];
    this.agy = null;  // null: ainda não li; [] : não consegui
    this.erro = "";
    this.abrindo = false;
    this.programa = "claude";
    this.modelo = "";
    const m = MODELOS[0];
    this.rosto = { forma: m.forma, cor: m.cor, olhos: m.olhos };
    this.atual = m.papel;
    const foco = panes().find((p) => p.focused);
    this.campos = {
      nome: InputState.new({ value: m.nome, placeholder: "Nome" }),
      papel: InputState.new({ value: m.papel, placeholder: "Ex.: Programador" }),
      pasta: InputState.new({ value: (foco && spaces().find((s) => s.active)?.machine === null ? foco.cwd : "") ?? "", placeholder: "Pasta onde ele trabalha" }),
      instrucoes: TextareaState.new({ value: m.instrucoes, placeholder: "Como ele deve trabalhar", rows: 5 }),
      tarefa: TextareaState.new({ value: "", placeholder: "Opcional. Ele começa por aqui assim que abrir.", rows: 2 }),
    };
    for (const c of Object.values(this.campos)) c.on("change", (_e, cx) => { this.erro = ""; cx.notify(); });
    if (checking()) return;
    cx.spawn(async (cx) => {
      const [fichas, equipe, programas] = await Promise.all([
        this.lerFichas(),
        readTextFile(caminho("escritorio-equipe.json")).then(json, () => null),
        knownAgents({ on: null }).catch(() => null),
      ]);
      this.salvos = fichas;
      this.usados = new Set([...fichas.map((f) => f.nome), ...Object.values(equipe?.nomes ?? {})]);
      this.programas = programas ? programas.filter((p) => p.installed && PROGRAMAS.includes(this.chaveDoPrograma(p))) : [CLAUDE];
      if (!this.programas.some((p) => this.chaveDoPrograma(p) === this.programa) && this.programas[0]) this.trocarPrograma(this.chaveDoPrograma(this.programas[0]), cx);
      if (this.campos.nome.value() === m.nome) this.campos.nome.set_value(this.nomeLivre(m.nome));
      cx.notify();
    });
  }

  // O programa que o Bees chama de "antigravity" é o agy.
  chaveDoPrograma(p) { const b = String(p.run?.[0] ?? p.key).split(/[\\/]/).pop().replace(/\.(exe|cmd)$/i, ""); return b === "agy" ? "agy" : b === "claude" ? "claude" : p.key; }

  async lerFichas() {
    const d = json(await readTextFile(caminho("agentes.json")).catch(() => ""));
    return Array.isArray(d?.agentes) ? d.agentes.filter((a) => a && typeof a.nome === "string" && typeof a.pasta === "string") : [];
  }

  nomeLivre(preferido) {
    if (preferido && !this.usados.has(preferido)) return preferido;
    const livre = NOMES.filter((n) => !this.usados.has(n));
    return livre.length ? um(livre) : `${preferido || NOMES[0]} ${this.usados.size + 1}`;
  }

  usarModelo(m, cx) {
    this.atual = m ? m.papel : "";
    if (m) this.rosto = { forma: m.forma, cor: m.cor, olhos: m.olhos };
    this.campos.nome.set_value(this.nomeLivre(m?.nome ?? um(NOMES)));
    this.campos.papel.set_value(m?.papel ?? "");
    this.campos.instrucoes.set_value(m?.instrucoes ?? "");
    this.erro = "";
    cx.notify();
  }

  // Um agente que você já criou: volta com tudo, inclusive a pasta.
  usarSalvo(f, cx) {
    this.atual = `salvo:${f.id}`;
    this.rosto = { forma: f.forma, cor: f.cor, olhos: f.olhos };
    this.programa = PROGRAMAS.includes(f.programa) ? f.programa : "claude";
    this.modelo = f.modelo ?? "";
    this.campos.nome.set_value(f.nome);
    this.campos.papel.set_value(f.papel ?? "");
    this.campos.pasta.set_value(f.pasta);
    this.campos.instrucoes.set_value(f.instrucoes ?? "");
    this.erro = "";
    if (this.programa === "agy") this.lerAgy(cx);
    cx.notify();
  }

  trocarPrograma(p, cx) {
    if (p === this.programa) return;
    this.programa = p;
    this.modelo = "";
    if (p === "agy") this.lerAgy(cx);
    cx.notify();
  }

  lerAgy(cx) {
    if (this.agy || this.lendoAgy) return;
    this.lendoAgy = true;
    cx.spawn(async (cx) => {
      try { this.agy = lerModelosAgy((await exec("agy", ["models"], { timeout: 30000 })).stdout); }
      catch { this.agy = []; }
      this.lendoAgy = false;
      cx.notify();
    });
  }

  sortear(cx) {
    this.rosto = { forma: um(FORMAS)[0], cor: um(CORES)[0], olhos: um(OLHOS)[0] };
    cx.notify();
  }

  escolherPasta(cx) {
    if (this.escolhendo) return;
    this.escolhendo = true;
    cx.spawn(async (cx) => {
      try { const p = await pickFolder({ prompt: "Pasta do agente" }); if (p) this.campos.pasta.set_value(p); }
      catch { this.erro = "Não consegui abrir o seletor de pastas."; }
      this.escolhendo = false;
      cx.notify();
    });
  }

  abrir(cx) {
    if (this.abrindo) return;
    const v = Object.fromEntries(Object.entries(this.campos).map(([k, c]) => [k, c.value().trim()]));
    const nome = nomeLimpo(v.nome);
    const pasta = v.pasta.replace(/^"|"$/g, "");
    const prog = this.programas.find((p) => this.chaveDoPrograma(p) === this.programa);
    this.erro = !nome ? "Dê um nome ao agente."
      : ["recepção", "plantão"].includes(nome.toLowerCase()) ? "Esse nome já é de uma sala do Bees."
      : !pasta ? "Escolha a pasta onde ele trabalha."
      : !prog ? "Não achei o Claude Code nem o agy neste computador."
      : this.jaAberto(pasta, nome) ? `${nome} já está aberto nesta pasta. Troque o nome ou a pasta.`
      : "";
    cx.notify();
    if (this.erro) return;
    this.abrindo = true;
    cx.spawn(async (cx) => {
      try {
        if (!(await fs.exists(pasta))) throw new Error("Essa pasta não existe.");
        await this.gravarEAbrir({ nome, pasta, papel: v.papel, instrucoes: v.instrucoes, tarefa: v.tarefa }, prog);
        this.fechar();
      } catch (e) {
        this.erro = String(e?.message ?? e);
        this.abrindo = false;
        cx.notify();
      }
    });
  }

  jaAberto(pasta, nome) {
    const s = new Set(spaces().filter((x) => x.machine === null).flatMap((x) => x.tabs ?? []).filter((t) => t.name === nome).map((t) => t.id));
    return agents().some((a) => s.has(a.tab) && panes().some((p) => p.terminal === a.address && barras(p.cwd) === barras(pasta)));
  }

  async gravarEAbrir({ nome, pasta, papel, instrucoes, tarefa }, prog) {
    const id = idDe(pasta, nome);
    const pastaDosPapeis = caminho("agentes");
    const arquivo = caminho("agentes", `${id}.md`);
    const memoria = caminho("agentes", "memoria", `${id}.md`), ajustes = caminho("agentes", `${id}.json`);
    await fs.mkdir(caminho("agentes", "memoria"), { recursive: true });
    if (!(await fs.exists(memoria))) await fs.writeFile(memoria, "");  // quem volta com o mesmo nome e pasta continua com a memória
    const rotinas = caminho("agentes", "rotinas", id), plantao = caminho("plantao.json");
    await fs.mkdir(caminho("agentes", "rotinas", id, "propostas"), { recursive: true });
    const biblioteca = { minha: caminho("agentes", "biblioteca", id), todas: caminho("agentes", "biblioteca") };
    await fs.mkdir(biblioteca.minha, { recursive: true });
    await fs.writeFile(arquivo, textoDoPapel({ nome, papel, instrucoes, memoria, rotinas: { id, rotinas, lista: plantao }, biblioteca }));
    await fs.writeFile(ajustes, JSON.stringify(ajustesDoClaude(memoria, { rotinas, lista: plantao, biblioteca }), null, 2) + "\n");
    const ficha = { id, nome, papel, instrucoes, ...this.rosto, programa: this.programa, modelo: this.modelo, pasta, em: Date.now() };
    const k = chave(pasta, nome);
    const lista = (await this.lerFichas()).filter((f) => chave(f.pasta, f.nome) !== k);
    await fs.writeFile(caminho("agentes.json"), JSON.stringify({ agentes: [ficha, ...lista] }, null, 2) + "\n");

    const { argv, task } = comando({ programa: this.programa, modelo: this.modelo, run: prog.run, arquivo, ajustes, pastaDosPapeis, tarefa: await paraOShell(tarefa) });
    const space = spaces().find((s) => s.machine === null && s.folder && barras(s.folder) === barras(pasta));
    const args = { folder: pasta, argv, ...(task ? { task } : {}) };
    if (space) run("tab.new", { ...args, space: space.id, name: nome });
    else run("space.new", { ...args, machine: "", tab: nome });
  }

  fechar() {
    if (this.overlay) closeOverlay(this.overlay);
    this.overlay = null;
  }

  // ------------------------------------------------------------ desenho

  titulo(t, texto) { return div().text_size(11.5).text_color(t.muted).child(texto); }

  campo(t, rotulo, el) { return v_flex().gap(5).flex_none().child(this.titulo(t, rotulo)).child(el); }

  entrada(t, estado) {
    return Input.new(estado).h(32).px(9).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground);
  }

  texto(t, estado, h) {
    return Textarea.new(estado).h(h).p(9).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground);
  }

  opcao(t, id, rotulo, ligado, aoClicar, marca) {
    return h_flex().id(id).h(28).px(10).gap(6).items_center().rounded(7).flex_none().cursor_pointer().text_size(12.5)
      .border_1().border_color(ligado ? t.accent : t.border).bg(ligado ? t.selected : t.popover)
      .text_color(ligado ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => aoClicar(cx))
      .when(Boolean(marca), (el) => el.child(marca)).child(rotulo);
  }

  cartao(t, id, rosto, nome, ligado, aoClicar) {
    return v_flex().id(id).w(86).py(7).px(4).gap(3).items_center().rounded(10).flex_none().cursor_pointer()
      .border_1().border_color(ligado ? t.accent : t.popover).when(ligado, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => aoClicar(cx))
      .child(rosto ? cara(rosto, 44) : div().size(44).flex().items_center().justify_center().text_size(22).text_color(t.muted).child("+"))
      .child(div().max_w(80).truncate().text_size(12).text_color(t.foreground).child(nome));
  }

  modelos(t) {
    const marcar = (id, rotulo) => this.opcao(t, `modelo-${id || "padrao"}`, rotulo, this.modelo === id, (cx) => { this.modelo = id; cx.notify(); });
    if (this.programa === "claude") return h_flex().gap(6).flex_wrap().children(MODELOS_CLAUDE.map(([id, r]) => marcar(id, r)));
    const familia = (this.agy ?? []).find((f) => f.niveis.some((n) => n.id === this.modelo));
    return v_flex().gap(6)
      .child(h_flex().gap(6).flex_wrap().child(marcar("", "Padrão"))
        .children((this.agy ?? []).map((f, i) => this.opcao(t, `familia-${i}`, f.nome, f === familia, (cx) => {
          this.modelo = (f.niveis.find((n) => n.nivel === "medium") ?? f.niveis[0]).id;
          cx.notify();
        }))))
      .when(!this.agy, (el) => el.child(this.titulo(t, "Lendo os modelos do agy…")))
      .when(this.agy?.length === 0, (el) => el.child(this.titulo(t, "Não consegui ler os modelos do agy. Ele abre no padrão.")))
      .when(Boolean(familia) && familia.niveis.length > 1, (el) => el.child(h_flex().gap(6).items_center().flex_wrap()
        .child(this.titulo(t, "Esforço")).children(familia.niveis.map((n) => marcar(n.id, NIVEL[n.nivel] ?? "Normal")))));
  }

  aparencia(t) {
    const r = this.rosto;
    const mudar = (campo, v) => (_e, cx) => { this.rosto = { ...this.rosto, [campo]: v }; cx.notify(); };
    return v_flex().w(318).flex_none().gap(12)
      .child(v_flex().items_center().flex_none().py(4).child(cara(r, 128)))
      .child(this.entrada(t, this.campos.nome).flex_none())
      .child(h_flex().gap(4).flex_wrap().children(FORMAS.map(([f]) => div().id(`forma-${f}`).p(4).rounded(9).cursor_pointer()
        .border_1().border_color(r.forma === f ? t.accent : t.popover).when(r.forma === f, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
        .on_click(mudar("forma", f)).child(cara({ ...r, forma: f }, 36)))))
      .child(h_flex().gap(7).flex_wrap().children(CORES.map(([c, h]) => div().id(`cor-${c}`).size(34).rounded(17).p(4).cursor_pointer()
        .border_2().border_color(r.cor === c ? t.accent : t.popover).on_click(mudar("cor", c)).child(div().size_full().rounded(13).bg(h)))))
      .child(h_flex().gap(6).flex_wrap().children(OLHOS.map(([o, n]) => this.opcao(t, `olhos-${o}`, n, r.olhos === o, (cx) => mudar("olhos", o)(null, cx)))))
      .child(this.opcao(t, "sortear", "Sortear outro", false, (cx) => this.sortear(cx)).justify_center());
  }

  formulario(t) {
    const c = this.campos;
    return v_flex().id("novo-agente-form").flex_1().min_w(0).min_h(0).gap(11).pr(8).overflow_y_scrollbar()
      .child(this.campo(t, "Papel", this.entrada(t, c.papel)))
      .child(this.campo(t, "Como ele trabalha", this.texto(t, c.instrucoes, 104)))
      .child(this.campo(t, "Programa", h_flex().gap(6).flex_wrap().children(this.programas.map((p) => {
        const k = this.chaveDoPrograma(p);
        const marca = p.icon ? (p.tint ? svg(p.icon).size(13).text_color(t.foreground) : image(p.icon).size(13)) : null;
        return this.opcao(t, `programa-${k}`, k === "agy" ? "Antigravity (agy)" : p.name, this.programa === k, (cx) => this.trocarPrograma(k, cx), marca);
      }))))
      .child(this.campo(t, "Modelo", this.modelos(t)))
      .child(this.campo(t, "Pasta", h_flex().gap(6).child(this.entrada(t, c.pasta).flex_1())
        .child(this.opcao(t, "escolher-pasta", "Escolher…", false, (cx) => this.escolherPasta(cx)).h(32))))
      .child(this.campo(t, "Primeira tarefa", this.texto(t, c.tarefa, 52)));
  }

  render() {
    const t = theme();
    return v_flex().id("novo-agente").track_focus(this.handle).size_full().min_h(0).p(18).gap(14).rounded(8)
      .bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.fechar();
        else if (e.key === "enter" && (e.modifiers.control || e.modifiers.platform)) this.abrir(cx);
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().items_center().flex_none().child(div().flex_1().text_size(16).font_semibold().child("Novo agente"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(h_flex().id("novo-agente-modelos").gap(4).flex_none().overflow_x_scroll()
        .child(this.cartao(t, "do-zero", null, "Do zero", this.atual === "", (cx) => this.usarModelo(null, cx)))
        .children(this.salvos.slice(0, 8).map((f) => this.cartao(t, `salvo-${f.id}`, f, f.nome, this.atual === `salvo:${f.id}`, (cx) => this.usarSalvo(f, cx))))
        .when(this.salvos.length > 0, (el) => el.child(div().w(1).my(8).mx(4).flex_none().bg(t.border)))
        .children(MODELOS.map((m) => this.cartao(t, `pronto-${m.forma}`, m, m.papel, this.atual === m.papel, (cx) => this.usarModelo(m, cx)))))
      .child(div().h(1).flex_none().bg(t.border))
      .child(h_flex().flex_1().min_h(0).gap(26).items_stretch().child(this.aparencia(t)).child(this.formulario(t)))
      .child(h_flex().flex_none().gap(8).items_center()
        .child(div().flex_1().text_size(12.5).text_color(t.blocked).child(this.erro))
        .child(this.opcao(t, "cancelar", "Cancelar", false, () => this.fechar()).h(34).px(14))
        .child(h_flex().id("abrir-agente").h(34).px(16).items_center().rounded(8).cursor_pointer().text_size(13).font_semibold()
          .bg(t.accent).text_color(t.background).when(this.abrindo, (el) => el.opacity(0.6)).hover((s) => s.opacity(0.9))
          .on_click((_e, cx) => this.abrir(cx)).child(this.abrindo ? "Abrindo…" : "Abrir agente")));
  }
}
