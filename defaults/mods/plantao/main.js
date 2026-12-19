// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Plantão: a tela das rotinas. Você diz o que quer ("todo dia 7h vê se algum site
// caiu") e um Claude Code (o montador, MONTAR.md) monta a rotina e grava como
// proposta; aqui você aprova, ajusta conversando ou descarta. Também lista as
// rotinas com o último resultado (✓ ok, ! atenção, ✗ não terminou), pausa, roda
// agora e abre o relatório. Aberto com props { relatorio }, mostra um relatório.
// Quem roda na hora é a barra lateral (sheet-side/plantao.js), que publica as
// rotinas e o estado no shared("plantao"); aqui só se lê isso e, quando você
// clica, se edita <app home>/plantao.json. Só esta tela grava `aprovacao`.

import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea, TextView } from "gpui-base";
import { appHome, checking, closeOverlay, home, pickFolder, props, readTextFile, run, setShared, shared, spaces, theme, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import {
  ARQUIVO, COMPARTILHADO, ESPACO, MAX_MINUTOS, PASTA,
  assinatura, descreverQuando, lerQuando, lerRelatorio, liberada, programaDe, proximaVez, sensivel,
} from "./regras.js";

const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const sep = () => (home().includes("\\") ? "\\" : "/");
const caminho = (...partes) => [appHome(), ...partes].join(sep());
const dd = (n) => String(n).padStart(2, "0");
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const RELATORIO = /^\d{4}-\d{2}-\d{2}-\d{4}\.md$/;
const ABA_MONTADOR = "Montar rotina";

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

/** "2026-12-08-0300.md" -> "08/12 03:00". */
const nomeDoRelatorio = (n) => n.replace(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.md$/, "$3/$2 $4:$5");

const idDe = (nome, usados) => {
  const raiz = String(nome).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "rotina";
  let id = raiz;
  for (let i = 2; usados.has(id); i++) id = `${raiz}-${i}`;
  return id;
};

/** Os campos que um ajuste mudou, em português ("horário, tarefa"). */
function mudancas(r) {
  const a = r.anterior;
  if (!a || typeof a !== "object") return "";
  const nomes = { nome: "nome", quando: "horário", pasta: "pasta", tarefa: "tarefa", entrega: "entrega", agente: "agente", modo: "permissões", maxMinutos: "tempo máximo" };
  return Object.keys(nomes).filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(r[k] ?? null)).map((k) => nomes[k]).join(", ");
}

export default class Plantao extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.handle = cx.focus_handle();
    if (p.relatorio) { this.abrirRelatorio(cx, String(p.relatorio), p.titulo); return; }
    this.overlay = p.overlay ?? null;
    this.form = null;          // edição à mão: { id?, erro }
    this.ajuste = null;        // { id, input }: "o que mudar?" de uma rotina
    this.confirmar = null;     // "aprovar:<id>" / "descartar:<id>" / "apagar:<id>": pede o segundo clique
    this.abertas = new Set();  // propostas com a tarefa à mostra
    this.pedido = TextareaState.new({ placeholder: "Ex.: todo dia útil às 7h, vê se algum dos meus sites caiu e me diz qual.", rows: 3 });
    this.pedido.on("change", (_e, cx) => cx.notify());
    this.pedido.focus();
  }

  /** O que o vigia publicou: { rotinas, estado } ou { erro }; null antes da primeira volta. */
  publicado() {
    const p = shared(COMPARTILHADO);
    return p && typeof p === "object" ? p : null;
  }

  fechar() { if (this.overlay) closeOverlay(this.overlay); }

  // ------------------------------------------------------------ gravar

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

  /** Uma ação que pede o segundo clique (aprovar algo sensível, descartar, apagar). */
  segundoClique(cx, chave) {
    if (this.confirmar === chave) { this.confirmar = null; return true; }
    this.confirmar = chave;
    cx.notify();
    return false;
  }

  aprovar(cx, r) {
    if ((sensivel(r) || r.cuidado) && !this.segundoClique(cx, "aprovar:" + r.id)) return;
    this.mudar(cx, (lista) => {
      const x = lista.find((y) => y.id === r.id);
      if (!x) return;
      delete x.proposta; delete x.anterior;
      x.ativa = true;
      x.aprovacao = assinatura(x);
    });
    this.aviso = `"${r.nome ?? r.id}" aprovada. Roda ${descreverQuando(lerQuando(r.quando))}.`;
  }

  descartar(cx, r) {
    if (!this.segundoClique(cx, "descartar:" + r.id)) return;
    this.mudar(cx, (lista) => {
      const i = lista.findIndex((y) => y.id === r.id);
      if (i < 0) return;
      const antes = lista[i].anterior;
      // Ajuste descartado: volta a versão de antes. Rotina nova: some.
      if (antes && typeof antes === "object") lista[i] = { ...antes, id: r.id };
      else lista.splice(i, 1);
    });
  }

  alternar(cx, r) {
    const ligar = r.ativa === false || !liberada(r);
    this.mudar(cx, (lista) => {
      const x = lista.find((y) => y.id === r.id);
      if (!x) return;
      x.ativa = ligar;
      if (ligar) x.aprovacao = assinatura(x);   // ligar pela tela é aprovar o que ela faz
    });
  }

  rodarAgora(cx, r) {
    if (!liberada(r)) { this.aviso = "Aprove a rotina antes de rodar."; cx.notify(); return; }
    this.mudar(cx, (lista) => { const x = lista.find((y) => y.id === r.id); if (x) x.rodarAgora = Date.now(); });
    this.aviso = "Pedido feito: a aba abre em até 15 segundos, no space Plantão.";
  }

  apagar(cx, r) {
    if (!this.segundoClique(cx, "apagar:" + r.id)) return;
    this.mudar(cx, (lista) => { const i = lista.findIndex((y) => y.id === r.id); if (i >= 0) lista.splice(i, 1); });
  }

  // ------------------------------------------------------------ montador (Claude Code)

  /** Abre o montador: um Claude Code com MONTAR.md, já com a sua mensagem. */
  montar(cx, mensagem) {
    cx.spawn(async (cx) => {
      try {
        const s = sep();
        const casa = appHome();
        const pasta = caminho(PASTA, "montar");
        await fs.mkdir(pasta, { recursive: true });
        const modelo = await fs.readFile(caminho("mods", "plantao", "MONTAR.md"), "utf8");
        await fs.writeFile(pasta + s + "CLAUDE.md", modelo.replaceAll("{{ARQUIVO}}", casa + s + ARQUIVO).replaceAll("{{CASA}}", casa));
        this.fechar();
        const argv = ["claude", "--add-dir", casa, "--"];  // "--": o pedido (task) vem depois e não é mais uma pasta
        const espaco = spaces().find((x) => x.machine === null && x.name === ESPACO);
        if (espaco) run("tab.new", { space: espaco.id, name: ABA_MONTADOR, folder: pasta, argv, task: mensagem });
        else run("space.new", { name: ESPACO, tab: ABA_MONTADOR, folder: pasta, argv, task: mensagem, machine: "" });
      } catch (e) {
        this.aviso = "Não consegui abrir o montador: " + String(e?.message ?? e).slice(0, 160);
        cx.notify();
      }
    });
  }

  montarNova(cx) {
    const texto = this.pedido.value().trim();
    if (!texto) { this.pedido.focus(); return; }
    this.montar(cx, `Quero uma rotina nova no Plantão: ${texto}`);
  }

  abrirAjuste(cx, r) {
    this.ajuste?.input.release();
    const input = InputState.new({ placeholder: "O que mudar? Ex.: passa pra 7h, inclui o EIXO" });
    input.on("submit", (_e, cx) => this.mandarAjuste(cx, r));
    input.on("change", (_e, cx) => cx.notify());
    this.ajuste = { id: r.id, input };
    input.focus();
    cx.notify();
  }

  mandarAjuste(cx, r) {
    const texto = this.ajuste?.input.value().trim() ?? "";
    this.montar(cx, `Ajustar a rotina "${r.nome ?? r.id}" (id ${r.id}) do Plantão. ` + (texto ? `O que mudar: ${texto}` : "Pergunte o que a pessoa quer mudar."));
  }

  // ------------------------------------------------------------ abrir coisas

  verRelatorio(relatorio, nome) {
    this.fechar();
    run("tab.new", { mod: "plantao", props: { relatorio, titulo: nome }, name: `Relatório: ${nome}` });
  }

  verAba(terminal) {
    this.fechar();
    run("agent.focus", { terminal });
  }

  // ------------------------------------------------------------ edição à mão

  abrirForm(cx, rotina) {
    const r = rotina ?? { nome: "", quando: "dias úteis 07:00", pasta: "", agente: "agy", tarefa: "", entrega: "", maxMinutos: MAX_MINUTOS };
    this.form = { id: rotina?.id ?? null, erro: null };
    this.campos = {
      nome: InputState.new({ value: r.nome ?? "", placeholder: "Ex.: Sites no ar" }),
      quando: InputState.new({ value: r.quando ?? "", placeholder: "dias úteis 07:00 · a cada 2 horas · segunda e quinta às 9h" }),
      pasta: InputState.new({ value: r.pasta ?? "", placeholder: "Pasta onde o agente trabalha" }),
      agente: InputState.new({ value: programaDe(r), placeholder: "agy" }),
      entrega: InputState.new({ value: r.entrega ?? "", placeholder: "O que sai no fim. Ex.: lista dos sites fora do ar" }),
      maxMinutos: InputState.new({ value: String(r.maxMinutos ?? MAX_MINUTOS), placeholder: String(MAX_MINUTOS) }),
      tarefa: TextareaState.new({ value: r.tarefa ?? "", placeholder: "O que o agente deve fazer, para alguém que não sabe nada da conversa.", rows: 6 }),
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
    const max = Number(v.maxMinutos);
    const erro = !v.nome ? "Dê um nome à rotina."
      : !lerQuando(v.quando) ? "Não entendi o horário. Exemplos: \"dias úteis 07:00\", \"a cada 2 horas\", \"segunda e quinta às 9h\"."
      : !v.pasta ? "Escolha a pasta."
      : !v.tarefa ? "Escreva a tarefa."
      : !(max >= 1 && max <= 1440) ? "O tempo máximo é em minutos, de 1 a 1440."
      : null;
    if (erro) { this.form.erro = erro; cx.notify(); return; }
    const id = this.form.id;
    this.mudar(cx, (lista) => {
      const atual = id ? lista.find((x) => x.id === id) : null;
      const dados = { nome: v.nome, quando: v.quando, pasta: v.pasta, agente: v.agente || programaDe({ dono: atual?.dono }), entrega: v.entrega, maxMinutos: max, tarefa: v.tarefa };
      const x = atual ?? { id: idDe(v.nome, new Set(lista.map((y) => y.id))), ativa: true };
      Object.assign(x, dados);
      delete x.proposta; delete x.anterior;
      x.aprovacao = assinatura(x);  // escrita por você, na tela: aprovada
      if (!atual) lista.push(x);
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

  // ------------------------------------------------------------ relatório (aba)

  abrirRelatorio(cx, arquivo, titulo) {
    this.relatorio = { arquivo, titulo: titulo ? String(titulo) : "Relatório", texto: null, irmaos: [], erro: null };
    if (checking()) return;
    cx.spawn(async (cx) => { await this.lerRelatorio(); cx.notify(); });
  }

  async lerRelatorio() {
    const rel = this.relatorio;
    rel.texto = await readTextFile(rel.arquivo).catch(() => null);
    rel.erro = rel.texto === null ? "Não achei este relatório (os mais antigos que os 30 últimos são apagados)." : null;
    const dir = rel.arquivo.replace(/[\\/][^\\/]+$/, "");
    const nomes = await fs.readdir(dir).catch(() => []);
    rel.irmaos = nomes.filter((n) => RELATORIO.test(n)).sort().reverse().slice(0, 8).map((n) => dir + sep() + n);
  }

  trocarRelatorio(cx, arquivo) {
    this.relatorio.arquivo = arquivo;
    cx.spawn(async (cx) => { await this.lerRelatorio(); cx.notify(); });
  }

  // ------------------------------------------------------------ desenho

  botao(t, id, texto, acao, tipo = "normal") {
    const forte = tipo === "forte";
    const perigo = tipo === "perigo";
    return h_flex().id(id).h(28).px(11).flex_none().items_center().rounded(7).text_size(12).font_medium().cursor_pointer()
      .border_1().border_color(forte ? t.solid : t.input).bg(forte ? t.solid : t.raised)
      .text_color(forte ? t.solid_foreground : perigo ? t.blocked : t.foreground)
      .hover((s) => s.opacity(0.88)).on_click(acao).child(texto);
  }

  link(t, id, texto, acao) {
    return div().id(id).flex_none().text_size(12).text_color(t.accent).cursor_pointer().hover((s) => s.opacity(0.8)).on_click(acao).child(texto);
  }

  selo(t, texto, cor) {
    return h_flex().h(20).px(8).flex_none().items_center().rounded(10).border_1().border_color(cor).text_size(11).text_color(cor).child(texto);
  }

  linhaRotulo(t, rotulo, valor) {
    return h_flex().gap(8).items_start().text_size(12)
      .child(div().w(92).flex_none().text_color(t.dim).child(rotulo))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(String(valor)));
  }

  caixaAjuste(t, r) {
    if (this.ajuste?.id !== r.id) return null;
    return h_flex().gap(6).pt(4).items_center()
      .child(Input.new(this.ajuste.input).flex_1().h(30).px(9).rounded(8).border_1().border_color(t.accent).bg(t.background).text_size(12.5).text_color(t.foreground))
      .child(this.botao(t, `ajuste-ir-${r.id}`, "Ajustar conversando", (_e, cx) => this.mandarAjuste(cx, r), "forte"))
      .child(this.botao(t, `ajuste-x-${r.id}`, "Cancelar", (_e, cx) => { this.ajuste.input.release(); this.ajuste = null; cx.notify(); }));
  }

  cartaoProposta(t, r) {
    const q = lerQuando(r.quando);
    const ajuste = r.anterior && typeof r.anterior === "object";
    const risco = r.cuidado || (sensivel(r) ? "A tarefa fala em apagar, publicar, deploy ou banco. Leia antes de aprovar." : "");
    const aberta = this.abertas.has(r.id);
    const ajusteBox = this.caixaAjuste(t, r);
    return v_flex().id(`proposta-${r.id}`).gap(6).p(12).rounded(9).border_1().border_color(t.accent).bg(t.background)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().child(String(r.nome ?? r.id)))
        .child(this.selo(t, ajuste ? "Ajuste proposto" : "Proposta", t.accent)))
      .when(Boolean(r.resumo), (el) => el.child(div().text_size(12.5).text_color(t.foreground).line_height("18px").child(String(r.resumo))))
      .when(ajuste && Boolean(mudancas(r)), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(`Muda: ${mudancas(r)}.`)))
      .child(v_flex().gap(3).pt(2)
        .when(Boolean(r.dono), (el) => el.child(this.linhaRotulo(t, "Agente", this.publicado()?.donos?.[r.dono] ?? "agente apagado")))
        .child(this.linhaRotulo(t, "Quando", q ? descreverQuando(q) : `"${r.quando ?? ""}" (não entendi este horário)`))
        .child(this.linhaRotulo(t, "Pasta", r.pasta || "não definida"))
        .child(this.linhaRotulo(t, "Entrega", r.entrega || "não definida"))
        .child(this.linhaRotulo(t, "Tempo máximo", `${Number(r.maxMinutos) || MAX_MINUTOS} min · ${programaDe(r)}${r.modo === "auto" ? " · roda comandos sem perguntar" : ""}`)))
      .when(Boolean(risco), (el) => el.child(div().text_size(12).text_color(t.blocked).line_height("17px").child("⚠ " + risco)))
      .when(aberta, (el) => el.child(div().p(9).rounded(7).bg(t.raised).text_size(11.5).text_color(t.muted ?? t.dim).line_height("17px").child(String(r.tarefa ?? ""))))
      .child(h_flex().pt(4).gap(6).items_center()
        .child(this.botao(t, `aprovar-${r.id}`, this.confirmar === "aprovar:" + r.id ? "Confirmar aprovação" : "Aprovar",
          (_e, cx) => this.aprovar(cx, r), "forte"))
        .child(this.botao(t, `ajustar-${r.id}`, "Ajustar", (_e, cx) => this.abrirAjuste(cx, r)))
        .child(this.link(t, `tarefa-${r.id}`, aberta ? "Esconder tarefa" : "Ver tarefa", (_e, cx) => {
          if (aberta) this.abertas.delete(r.id); else this.abertas.add(r.id);
          cx.notify();
        }))
        .child(div().flex_1())
        .child(this.botao(t, `descartar-${r.id}`, this.confirmar === "descartar:" + r.id ? (ajuste ? "Voltar à versão de antes" : "Confirmar descartar") : "Descartar",
          (_e, cx) => this.descartar(cx, r), "perigo")))
      .when(Boolean(ajusteBox), (el) => el.child(ajusteBox));
  }

  linhaResultado(t, r, est, agora) {
    if (est.rodada) {
      const rd = est.rodada;
      return h_flex().gap(8).items_center().text_size(12)
        .child(div().text_color(t.working ?? t.accent).child(`Rodando desde ${quandoFoi(rd.inicio, agora)} (máx. ${rd.maxMinutos} min)`))
        .when(Boolean(rd.terminal), (el) => el.child(this.link(t, `aba-${r.id}`, "Ver aba", () => this.verAba(rd.terminal))));
    }
    const res = est.resultado;
    if (!res) return div().text_size(12).text_color(t.dim).child("Ainda não rodou.");
    const [marca, cor, rotulo] = res.status === "ok" ? ["✓", t.done ?? t.accent, "ok"]
      : res.status === "atencao" ? ["!", t.blocked, "pede atenção"]
      : ["✗", t.ansi1 ?? t.blocked, "não terminou"];
    const primeira = String(res.resumo ?? "").split("\n")[0];
    return h_flex().gap(8).items_center().text_size(12).min_w(0)
      .child(div().w(14).flex_none().font_semibold().text_color(cor).child(marca))
      .child(div().flex_none().text_color(cor).child(`${quandoFoi(res.quando, agora)} · ${rotulo}`))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted ?? t.dim).child(primeira))
      .when(Boolean(res.relatorio), (el) => el.child(this.link(t, `rel-${r.id}`, "Ver relatório", () => this.verRelatorio(res.relatorio, r.nome ?? r.id))));
  }

  linha(t, r, agora) {
    const est = this.publicado()?.estado?.[r.id] ?? {};
    const q = lerQuando(r.quando);
    const livre = liberada(r);
    const ativa = r.ativa !== false && livre;
    const selo = est.rodada ? ["Rodando agora", t.working ?? t.accent]
      : !livre && r.ativa !== false ? ["Precisa aprovar", t.blocked]
      : ativa ? ["Ativa", t.accent] : ["Pausada", t.dim];
    const detalhes = [
      q ? descreverQuando(q) : "horário inválido",
      ativa && q ? `próxima: ${quandoFoi(proximaVez(q, agora), agora)}` : null,
      r.dono ? `${this.publicado()?.donos?.[r.dono] ?? "agente apagado"}, no ${programaDe(r)}` : programaDe(r),
    ].filter(Boolean).join("  ·  ");
    const ajusteBox = this.caixaAjuste(t, r);
    return v_flex().id(`rotina-${r.id}`).gap(5).p(12).rounded(9).border_1().border_color(t.border).bg(t.background)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().child(String(r.nome ?? r.id)))
        .child(this.selo(t, selo[0], selo[1])))
      .child(div().text_size(12).text_color(t.muted ?? t.dim).child(detalhes))
      .when(Boolean(r.resumo), (el) => el.child(div().text_size(12).text_color(t.dim).truncate().child(String(r.resumo))))
      .child(this.linhaResultado(t, r, est, agora))
      .when(Boolean(est.aviso), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(est.aviso)))
      .child(h_flex().pt(4).gap(6).items_center()
        .child(this.botao(t, `agora-${r.id}`, "Rodar agora", (_e, cx) => this.rodarAgora(cx, r), livre ? "forte" : "normal"))
        .child(this.botao(t, `pausa-${r.id}`, !livre ? "Aprovar e ativar" : r.ativa === false ? "Ativar" : "Pausar", (_e, cx) => this.alternar(cx, r)))
        .child(this.botao(t, `conversar-${r.id}`, "Ajustar conversando", (_e, cx) => this.abrirAjuste(cx, r)))
        .child(this.link(t, `editar-${r.id}`, "Editar à mão", (_e, cx) => this.abrirForm(cx, r)))
        .child(div().flex_1())
        .child(this.botao(t, `apagar-${r.id}`, this.confirmar === "apagar:" + r.id ? "Confirmar apagar" : "Apagar", (_e, cx) => this.apagar(cx, r), "perigo")))
      .when(Boolean(ajusteBox), (el) => el.child(ajusteBox));
  }

  caixaPedido(t) {
    const vazio = !this.pedido.value().trim();
    return v_flex().gap(8).p(12).rounded(10).border_1().border_color(t.input).bg(t.raised)
      .child(div().text_size(13.5).font_semibold().child("O que você quer que rode sozinho?"))
      .child(Textarea.new(this.pedido).h(62).p(9).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground))
      .child(h_flex().gap(10).items_center()
        .child(div().flex_1().text_size(11.5).text_color(t.dim).line_height("16px")
          .child("Um Claude Code pergunta só o que faltar e monta a rotina. Ela chega aqui como proposta, para você aprovar."))
        .child(this.link(t, "plantao-mao", "Preencher à mão", (_e, cx) => this.abrirForm(cx, null)))
        .child(this.botao(t, "plantao-montar", "Montar rotina", (_e, cx) => this.montarNova(cx), vazio ? "normal" : "forte")));
  }

  titulo(t, texto) {
    return div().pt(4).text_size(11.5).font_semibold().text_color(t.dim).child(texto);
  }

  lista(t) {
    const agora = Date.now();
    const p = this.publicado();
    const todas = Array.isArray(p?.rotinas) ? p.rotinas : [];
    const propostas = todas.filter((r) => r.proposta === true);
    const rotinas = todas.filter((r) => r.proposta !== true);
    return v_flex().flex_1().min_h(0).gap(10)
      .child(this.caixaPedido(t))
      .child(v_flex().id("plantao-lista").flex_1().min_h(0).gap(8).overflow_y_scrollbar()
        .when(!p, (el) => el.child(div().py(14).text_size(12.5).text_color(t.dim).line_height("19px")
          .child("Lendo as rotinas… O Plantão começa uns segundos depois de abrir o Bees, com a barra lateral do layout principal.")))
        .when(Boolean(p?.erro), (el) => el.child(div().text_size(12.5).text_color(t.blocked).child(String(p?.erro ?? ""))))
        .when(propostas.length > 0, (el) => el.child(this.titulo(t, `Para aprovar (${propostas.length})`))
          .children(propostas.map((r) => this.cartaoProposta(t, r))))
        .when(rotinas.length > 0, (el) => el.child(this.titulo(t, "Rotinas")).children(rotinas.map((r) => this.linha(t, r, agora))))
        .when(Boolean(p) && !p.erro && todas.length === 0, (el) => el.child(div().py(14).text_size(12.5).text_color(t.dim)
          .child("Nenhuma rotina ainda. Escreva acima o que você quer que rode sozinho."))))
      .when(Boolean(this.aviso), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(this.aviso)))
      .child(div().text_size(11).text_color(t.dim).child("Rodam no space Plantão. As dos seus agentes usam o Claude; as outras, o agy. Só avisam quando algo pede atenção."));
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
        .child(this.campo(t, "Quando", this.entrada(t, c.quando), q ? `Entendi: ${descreverQuando(q)}.`
          : "Ex.: dias úteis 07:00 · todo dia 9h e 18h · segunda e quinta às 9h · a cada 2 horas · dia 15 às 10h"))
        .child(this.campo(t, "Pasta", h_flex().gap(6).child(this.entrada(t, c.pasta).flex_1())
          .child(this.botao(t, "plantao-pasta", "Escolher…", (_e, cx) => this.escolherPasta(cx)))))
        .child(h_flex().gap(10)
          .child(this.campo(t, "Agente", this.entrada(t, c.agente), "agy (padrão), claude ou codex").flex_1())
          .child(this.campo(t, "Tempo máximo (min)", this.entrada(t, c.maxMinutos)).w(140)))
        .child(this.campo(t, "Entrega", this.entrada(t, c.entrega)))
        .child(this.campo(t, "Tarefa", Textarea.new(c.tarefa).h(130).p(9).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground),
          "O relatório (STATUS: ok ou atencao, resumo de 3 linhas) e o relatório anterior o Bees põe em cada rodada.")))
      .when(Boolean(this.form.erro), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.form.erro)))
      .child(h_flex().gap(8).justify_end()
        .child(this.botao(t, "plantao-cancelar", "Cancelar", (_e, cx) => this.fecharForm(cx)))
        .child(this.botao(t, "plantao-salvar", this.form.id ? "Salvar" : "Adicionar", (_e, cx) => this.salvar(cx), "forte")));
  }

  telaRelatorio(t) {
    const rel = this.relatorio;
    const lido = lerRelatorio(rel.texto);
    const [cor, rotulo] = lido?.status === "ok" ? [t.done ?? t.accent, "✓ ok"] : lido?.status === "atencao" ? [t.blocked, "! pede atenção"] : [t.dim, ""];
    const nome = rel.arquivo.split(/[\\/]/).pop();
    return v_flex().id("plantao-relatorio").size_full().min_h(0).p(16).gap(10).bg(t.background).text_color(t.foreground)
      .child(h_flex().gap(10).items_center()
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(15).font_semibold().truncate().child(rel.titulo))
          .child(div().text_size(11.5).text_color(t.dim).child(`Relatório de ${nomeDoRelatorio(nome)}`)))
        .when(Boolean(rotulo), (el) => el.child(this.selo(t, rotulo, cor)))
        .child(this.botao(t, "rel-recarregar", "Recarregar", (_e, cx) => this.trocarRelatorio(cx, rel.arquivo))))
      .when(rel.irmaos.length > 1, (el) => el.child(h_flex().gap(6).flex_wrap()
        .children(rel.irmaos.map((a, i) => {
          const atual = a === rel.arquivo;
          return div().id(`rel-${i}`).px(8).h(22).flex().items_center().rounded(6).text_size(11.5).cursor_pointer()
            .bg(atual ? t.selected : t.raised).text_color(atual ? t.foreground : t.muted ?? t.dim)
            .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.trocarRelatorio(cx, a))
            .child(nomeDoRelatorio(a.split(/[\\/]/).pop()));
        }))))
      .child(div().h(1).bg(t.border))
      .child(v_flex().id("rel-texto").flex_1().min_h(0).overflow_y_scrollbar().text_size(13)
        .when(rel.texto === null && !rel.erro, (el) => el.child(div().text_color(t.dim).child("Lendo…")))
        .when(Boolean(rel.erro), (el) => el.child(div().text_color(t.blocked).child(rel.erro)))
        .when(typeof rel.texto === "string", (el) => el.child(TextView.markdown("rel-md", rel.texto).selectable(true))));
  }

  tecla(e, cx) {
    if (e.key !== "escape") return;
    cx.stop_propagation();
    if (this.form) this.fecharForm(cx);
    else if (this.ajuste) { this.ajuste.input.release(); this.ajuste = null; cx.notify(); }
    else this.fechar();
  }

  render() {
    const t = theme();
    if (this.relatorio) return this.telaRelatorio(t);
    const titulo = this.form ? (this.form.id ? "Editar rotina" : "Nova rotina à mão") : "Plantão";
    return v_flex().id("plantao").track_focus(this.handle).on_key_down((e, cx) => this.tecla(e, cx))
      .size_full().min_h(0).p(18).gap(12).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center()
        .child(v_flex().flex_1().gap(2)
          .child(div().text_size(15).font_semibold().child(titulo))
          .when(!this.form, (el) => el.child(div().text_size(12).text_color(t.dim).child("Agentes que trabalham sozinhos na hora marcada e só chamam você quando precisa."))))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(this.form ? this.formulario(t) : this.lista(t));
  }
}
