// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Plantão: a tela das rotinas. Lista, adiciona, edita, pausa e pede "rodar
// agora". Quem abre as abas na hora é a barra lateral (sheet-side/plantao.js),
// que publica as rotinas e o estado no shared("plantao"). Aqui só se lê isso e,
// quando você clica, se edita <app home>/plantao.json.

import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { appHome, closeOverlay, home, pickFolder, props, readTextFile, setShared, shared, theme, writeTextFile } from "herdr";
import { ARQUIVO, COMPARTILHADO, comandoDe, descreverQuando, lerQuando, proximaVez } from "./regras.js";

const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const sep = () => (home().includes("\\") ? "\\" : "/");
const caminho = (nome) => appHome() + sep() + nome;
const dd = (n) => String(n).padStart(2, "0");
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "hoje 03:00", "amanhã 03:00", "seg 08:30", "12/12 03:00". */
function quandoFoi(ms, agora = Date.now()) {
  if (!ms) return "nunca";
  const d = new Date(ms);
  const hora = `${dd(d.getHours())}:${dd(d.getMinutes())}`;
  const dia = (x) => new Date(x).toDateString();
  if (dia(ms) === dia(agora)) return `hoje ${hora}`;
  if (dia(ms) === dia(agora + 86400000)) return `amanhã ${hora}`;
  if (dia(ms) === dia(agora - 86400000)) return `ontem ${hora}`;
  if (Math.abs(ms - agora) < 6 * 86400000) return `${SEMANA[d.getDay()]} ${hora}`;
  return `${dd(d.getDate())}/${dd(d.getMonth() + 1)} ${hora}`;
}

const idDe = (nome, usados) => {
  const raiz = String(nome).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "rotina";
  let id = raiz;
  for (let i = 2; usados.has(id); i++) id = `${raiz}-${i}`;
  return id;
};

export default class Plantao extends View {
  init(_props, cx) {
    this.form = null;      // null: lista; { id? } editando
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  /** O que o vigia publicou: { rotinas, estado } ou { erro }; null antes da primeira volta. */
  publicado() {
    const p = shared(COMPARTILHADO);
    return p && typeof p === "object" ? p : null;
  }

  /** Lê de novo, aplica a mudança e grava; se alguém mudou o arquivo no meio, avisa. */
  mudar(cx, mudanca) {
    cx.spawn(async (cx) => {
      const texto = await readTextFile(caminho(ARQUIVO)).catch(() => null);
      const dados = texto === null ? { rotinas: [] } : json(texto);
      if (!Array.isArray(dados?.rotinas)) { this.aviso = `O arquivo ${ARQUIVO} está com erro: corrija ou apague antes.`; cx.notify(); return; }
      mudanca(dados.rotinas);
      const novo = JSON.stringify(dados, null, 2) + "\n";
      try {
        await writeTextFile(caminho(ARQUIVO), novo, texto);
        // Mostra já; o vigia confirma na próxima volta (até 15 s).
        const { erro: _erro, ...antes } = this.publicado() ?? {};
        setShared(COMPARTILHADO, { ...antes, rotinas: dados.rotinas.filter((r) => r && typeof r === "object" && r.id) });
      } catch { this.aviso = "O arquivo mudou enquanto você editava. Tente de novo."; }
      cx.notify();
    });
  }

  alternar(cx, id) {
    this.mudar(cx, (lista) => { const r = lista.find((x) => x.id === id); if (r) r.ativa = r.ativa === false; });
  }

  rodarAgora(cx, id) {
    this.mudar(cx, (lista) => { const r = lista.find((x) => x.id === id); if (r) r.rodarAgora = Date.now(); });
    this.aviso = "Pedido feito: a aba abre em até 15 segundos, no space Plantão.";
  }

  apagar(cx, id) {
    if (this.confirmarApagar !== id) { this.confirmarApagar = id; cx.notify(); return; }
    this.confirmarApagar = null;
    this.mudar(cx, (lista) => { const i = lista.findIndex((x) => x.id === id); if (i >= 0) lista.splice(i, 1); });
  }

  abrirForm(cx, rotina) {
    const r = rotina ?? { nome: "", quando: "todo dia 03:00", pasta: "", agente: "agy", tarefa: "" };
    this.form = { id: rotina?.id ?? null, erro: null };
    this.campos = {
      nome: InputState.new({ value: r.nome ?? "", placeholder: "Ex.: Pacotes com falha de segurança" }),
      quando: InputState.new({ value: r.quando ?? "", placeholder: "todo dia 03:00  ou  segunda 08:30" }),
      pasta: InputState.new({ value: r.pasta ?? "", placeholder: "Pasta onde o agente trabalha" }),
      agente: InputState.new({ value: r.agente ?? "agy", placeholder: "agy" }),
      tarefa: TextareaState.new({ value: r.tarefa ?? "", placeholder: "O que o agente deve fazer, com uma entrega clara.", rows: 6 }),
    };
    for (const c of Object.values(this.campos)) c.on("change", (_e, cx) => cx.notify());
    this.campos.nome.focus();
    cx.notify();
  }

  fecharForm(cx) {
    for (const c of Object.values(this.campos ?? {})) c.release();
    this.campos = null;
    this.form = null;
    cx.notify();
  }

  salvar(cx) {
    const v = Object.fromEntries(Object.entries(this.campos).map(([k, c]) => [k, c.value().trim()]));
    const erro = !v.nome ? "Dê um nome à rotina."
      : !lerQuando(v.quando) ? "Não entendi o horário. Use \"todo dia 03:00\" ou \"segunda 08:30\"."
      : !v.pasta ? "Escolha a pasta."
      : !v.tarefa ? "Escreva a tarefa."
      : null;
    if (erro) { this.form.erro = erro; cx.notify(); return; }
    const id = this.form.id;
    this.mudar(cx, (lista) => {
      const atual = id ? lista.find((x) => x.id === id) : null;
      const dados = { nome: v.nome, quando: v.quando, pasta: v.pasta, agente: v.agente || "agy", tarefa: v.tarefa };
      if (atual) Object.assign(atual, dados);
      else lista.push({ id: idDe(v.nome, new Set(lista.map((x) => x.id))), ativa: true, ...dados });
    });
    this.fecharForm(cx);
  }

  escolherPasta(cx) {
    cx.spawn(async (cx) => {
      const pasta = await pickFolder({ prompt: "Pasta da rotina" }).catch(() => null);
      if (pasta && this.campos) this.campos.pasta.set_value(pasta);
      cx.notify();
    });
  }

  botao(t, id, texto, acao, tipo = "normal") {
    const forte = tipo === "forte";
    const perigo = tipo === "perigo";
    return h_flex().id(id).h(28).px(11).flex_none().items_center().rounded(7).text_size(12).font_medium().cursor_pointer()
      .border_1().border_color(forte ? t.solid : t.input).bg(forte ? t.solid : t.raised)
      .text_color(forte ? t.solid_foreground : perigo ? t.blocked : t.foreground)
      .hover((s) => s.opacity(0.88)).on_click(acao).child(texto);
  }

  linha(t, r, agora) {
    const est = this.publicado()?.estado?.[r.id] ?? {};
    const q = lerQuando(r.quando);
    const ativa = r.ativa !== false;
    const rodando = Boolean(est.rodando);
    const selo = rodando ? ["Rodando agora", t.working ?? t.accent] : ativa ? ["Ativa", t.accent] : ["Pausada", t.dim];
    const programa = comandoDe(r)[0];
    const detalhes = [
      descreverQuando(q),
      ativa && q ? `próxima: ${quandoFoi(proximaVez(q, agora), agora)}` : null,
      `última: ${quandoFoi(est.aberta, agora)}`,
      programa,
    ].filter(Boolean).join("  ·  ");
    return v_flex().id(`rotina-${r.id}`).gap(5).p(12).rounded(9).border_1().border_color(t.border).bg(t.background)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().child(String(r.nome ?? r.id)))
        .child(h_flex().h(20).px(8).items_center().rounded(10).border_1().border_color(selo[1]).text_size(11).text_color(selo[1]).child(selo[0])))
      .child(div().text_size(12).text_color(t.muted ?? t.dim).child(detalhes))
      .child(div().text_size(11.5).text_color(t.dim).truncate().child(String(r.pasta || "pasta não definida")))
      .when(Boolean(est.aviso), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(est.aviso)))
      .child(h_flex().pt(4).gap(6)
        .child(this.botao(t, `agora-${r.id}`, "Rodar agora", (_e, cx) => this.rodarAgora(cx, r.id), "forte"))
        .child(this.botao(t, `pausa-${r.id}`, ativa ? "Pausar" : "Ativar", (_e, cx) => this.alternar(cx, r.id)))
        .child(this.botao(t, `editar-${r.id}`, "Editar", (_e, cx) => this.abrirForm(cx, r)))
        .child(div().flex_1())
        .child(this.botao(t, `apagar-${r.id}`, this.confirmarApagar === r.id ? "Confirmar apagar" : "Apagar",
          (_e, cx) => this.apagar(cx, r.id), "perigo")));
  }

  lista(t) {
    const agora = Date.now();
    const p = this.publicado();
    const rotinas = Array.isArray(p?.rotinas) ? p.rotinas : [];
    const vazio = Boolean(p) && !p.erro && rotinas.length === 0;
    return v_flex().flex_1().min_h(0).gap(10)
      .child(v_flex().id("plantao-lista").flex_1().min_h(0).gap(8).overflow_y_scrollbar()
        .when(!p, (el) => el.child(div().py(18).text_size(12.5).text_color(t.dim).line_height("19px")
          .child("Lendo as rotinas… O Plantão começa uns segundos depois de abrir o Bees, com a barra lateral do layout principal.")))
        .when(Boolean(p?.erro), (el) => el.child(div().text_size(12.5).text_color(t.blocked).child(String(p?.erro ?? ""))))
        .when(vazio, (el) => el.child(div().py(18).text_size(12.5).text_color(t.dim).line_height("19px")
          .child("Nenhuma rotina ainda. Na primeira vez, o Bees deixa aqui uma checagem de segurança do Supabase, desligada, como exemplo.")))
        .children(rotinas.map((r) => this.linha(t, r, agora))))
      .when(Boolean(this.aviso), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(this.aviso)))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(11.5).text_color(t.dim).child("Abre no space Plantão. O agy não gasta o plano do Claude."))
        .child(this.botao(t, "plantao-nova", "+ Nova rotina", (_e, cx) => this.abrirForm(cx, null), "forte")));
  }

  campo(t, rotulo, elemento, dica) {
    return v_flex().gap(5)
      .child(div().text_size(11.5).text_color(t.dim).child(rotulo))
      .child(elemento)
      .when(Boolean(dica), (el) => el.child(div().text_size(11).text_color(t.dim).child(dica)));
  }

  entrada(t, estado) {
    return Input.new(estado).h(32).px(9).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground);
  }

  formulario(t) {
    const c = this.campos;
    const q = lerQuando(c.quando.value());
    return v_flex().flex_1().min_h(0).gap(12)
      .child(v_flex().id("plantao-form").flex_1().min_h(0).gap(12).overflow_y_scrollbar()
        .child(this.campo(t, "Nome", this.entrada(t, c.nome)))
        .child(this.campo(t, "Quando", this.entrada(t, c.quando), q ? `Entendi: ${descreverQuando(q)}.` : "Ex.: todo dia 03:00, segunda 08:30, sexta 18h."))
        .child(this.campo(t, "Pasta", h_flex().gap(6).child(this.entrada(t, c.pasta).flex_1())
          .child(this.botao(t, "plantao-pasta", "Escolher…", (_e, cx) => this.escolherPasta(cx)))))
        .child(this.campo(t, "Agente", this.entrada(t, c.agente), "agy (padrão, não gasta o plano do Claude), claude ou codex."))
        .child(this.campo(t, "Tarefa", Textarea.new(c.tarefa).h(130).p(9).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground))))
      .when(Boolean(this.form.erro), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.form.erro)))
      .child(h_flex().gap(8).justify_end()
        .child(this.botao(t, "plantao-cancelar", "Cancelar", (_e, cx) => this.fecharForm(cx)))
        .child(this.botao(t, "plantao-salvar", this.form.id ? "Salvar" : "Adicionar", (_e, cx) => this.salvar(cx), "forte")));
  }

  tecla(e, cx) {
    if (e.key !== "escape") return;
    cx.stop_propagation();
    if (this.form) this.fecharForm(cx);
    else closeOverlay(props()?.overlay);
  }

  render() {
    const t = theme();
    const titulo = this.form ? (this.form.id ? "Editar rotina" : "Nova rotina") : "Plantão";
    return v_flex().id("plantao").track_focus(this.handle).on_key_down((e, cx) => this.tecla(e, cx))
      .size_full().min_h(0).p(18).gap(12).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center()
        .child(v_flex().flex_1().gap(2)
          .child(div().text_size(15).font_semibold().child(titulo))
          .when(!this.form, (el) => el.child(div().text_size(12).text_color(t.dim).child("Agentes que abrem sozinhos na hora marcada, cada um com uma tarefa."))))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(this.form ? this.formulario(t) : this.lista(t));
  }
}
