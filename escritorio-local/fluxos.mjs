// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Fluxos: um caminho de etapas que você monta uma vez e roda quando quiser. Cada etapa é de um ou mais
// agentes ao mesmo tempo, ou é sua: "Você confere", onde nada anda até você aprovar ou pedir mudança.
// Cada fluxo é um arquivo em <casa>/fluxos/<id>.json, com a última rodada dentro. Nada disso vai para log.
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ATIVAS, FIM, INI, corta, criarEntrega, igual, linha, marca, novoId, semBagunca } from "./entrega.mjs";

const MAX_FLUXOS = 30, MAX_ETAPAS = 12, MAX_JUNTOS = 3, MAX_HISTORICO = 10;
const idBom = (v) => /^[0-9a-f]{8}$/.test(String(v)) ? v : novoId();

export function criarFluxos({ casa, mundo, agora = Date.now, entrega = criarEntrega({ mundo, agora }) }) {
  const PASTA = join(casa, "fluxos");
  const { andarParte, pararPartes, novaParte, estadoVisivel } = entrega;
  const fluxos = new Map();
  try {
    for (const f of readdirSync(PASTA)) {
      if (!/^[0-9a-f]{8}\.json$/.test(f)) continue;
      try { const x = JSON.parse(readFileSync(join(PASTA, f), "utf8")); if (x?.id + ".json" === f && Array.isArray(x.etapas)) fluxos.set(x.id, x); } catch {}
    }
  } catch {}
  const viva = (f) => f.rodada && !f.rodada.fim ? f.rodada : null;
  const atual = (r) => r.etapas[r.passo];
  const ativas = (f) => { const r = viva(f), e = r && atual(r); return e?.estado === "andando" ? e.feitas.filter((x) => ATIVAS.has(x.estado)) : []; };
  entrega.registrar(() => [...fluxos.values()].flatMap(ativas));

  function gravar(f) {
    f.mexeu = agora();
    mkdirSync(PASTA, { recursive: true });
    const arq = join(PASTA, `${f.id}.json`);
    writeFileSync(arq + ".novo", JSON.stringify(f, null, 1) + "\n", { mode: 0o600 });
    renameSync(arq + ".novo", arq);
    mundo.avisar();
  }
  const achar = (id) => { const f = fluxos.get(String(id)); if (!f) throw new Error("Esse fluxo não existe mais."); return f; };
  const nomeDe = (p) => mundo.conhecer(p.quem)?.nome || p.nome || "Agente";
  const caraDe = (p) => mundo.achar(p.quem)?.cara || mundo.conhecer(p.quem)?.cara || "";

  function limpar({ nome, etapas }, f) {
    nome = String(nome ?? "").replace(/[\u0000-\u001f<>"`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!nome) throw new Error("Dê um nome ao fluxo.");
    if ([...fluxos.values()].some((x) => x !== f && igual(x.nome) === igual(nome))) throw new Error(`Já existe um fluxo chamado ${nome}.`);
    if (!Array.isArray(etapas) || !etapas.length) throw new Error("O fluxo precisa de pelo menos uma etapa.");
    if (etapas.length > MAX_ETAPAS) throw new Error(`Um fluxo tem no máximo ${MAX_ETAPAS} etapas.`);
    const antigos = new Map((f?.etapas || []).flatMap((e) => e.partes || []).map((p) => [p.quem, p.nome]));
    const lista = etapas.map((e, i) => {
      if (e?.tipo === "voce") {
        if (!i || etapas[i - 1]?.tipo === "voce") throw new Error("Antes de você conferir, um agente precisa entregar algo.");
        return { id: idBom(e.id), tipo: "voce", texto: corta(e.texto, 500) };
      }
      const partes = Array.isArray(e?.partes) ? e.partes : [];
      if (!partes.length) throw new Error(`Escolha um agente na etapa ${i + 1}.`);
      if (partes.length > MAX_JUNTOS) throw new Error(`Até ${MAX_JUNTOS} agentes ao mesmo tempo na mesma etapa.`);
      if (new Set(partes.map((p) => p?.quem)).size !== partes.length) throw new Error(`Na etapa ${i + 1}, o mesmo agente aparece duas vezes.`);
      return { id: idBom(e.id), tipo: "agente", partes: partes.map((p) => {
        const quem = String(p?.quem ?? ""), nome = mundo.conhecer(quem)?.nome || antigos.get(quem), texto = corta(p?.texto, 4000);
        if (!nome) throw new Error(`Escolha um agente na etapa ${i + 1}.`);
        if (!texto) throw new Error(`Diga o que ${nome} faz na etapa ${i + 1}.`);
        return { quem, nome, texto };
      }) };
    });
    if (new Set(lista.map((e) => e.id)).size !== lista.length) for (const e of lista) e.id = novoId();
    return { nome, etapas: lista };
  }

  // ---------------- o recado de cada etapa ----------------
  function recado(f, r, e, parte) {
    const n = r.etapas.indexOf(e), seguinte = r.etapas[n + 1];
    const blocos = [`${marca(parte.id)} Fluxo "${f.nome}", etapa ${n + 1} de ${r.etapas.length}. Você é ${nomeDe(parte)}.`];
    if (r.pedido) blocos.push(`O que a pessoa pediu nesta rodada:\n${corta(r.pedido, 4000)}`);
    const antes = r.etapas.slice(0, n), ult = antes.findLastIndex((x) => x.tipo === "agente");
    antes.forEach((x, i) => {
      if (x.tipo === "voce") { if (x.nota) blocos.push(`A pessoa conferiu, aprovou e disse: ${corta(x.nota, 2000)}`); return; }
      for (const p of x.feitas) blocos.push(p.estado === "pronta" ? `--- Etapa ${i + 1}, ${nomeDe(p)} entregou ---\n${corta(p.resposta, i === ult ? 8000 : 1500)}` : `--- Etapa ${i + 1}, ${nomeDe(p)} não entregou ---`);
    });
    if (parte.nota) blocos.push(`Você já fez esta etapa. O que você entregou:\n${corta(parte.antes, 8000)}`, `A pessoa conferiu e pediu mudança:\n${corta(parte.nota, 4000)}\nRefaça e entregue a versão completa, não só o que mudou.`);
    blocos.push(INI + corta(parte.texto, 4000) + FIM);
    blocos.push(`Faça só esta etapa e não adiante as próximas.${seguinte?.tipo === "voce" ? " Depois dela a pessoa confere e decide se segue." : ""} Se criar um arquivo para a pessoa, salve na sua pasta da biblioteca, se você tiver uma, e diga o caminho completo.\n${entrega.ondeResponder(parte, "o Bees")}\n${semBagunca} Fale em português do Brasil.`);
    return blocos.join("\n\n");
  }

  // ---------------- o andamento ----------------
  function comecar(r, i) {
    const e = r.etapas[i];
    if (!e) { r.fim = agora(); r.como = "pronto"; return; }
    r.passo = i;
    if (e.tipo === "voce") esperarVoce(e, "sua");
    else { e.estado = "andando"; e.feitas = e.partes.map((p) => ({ ...novaParte(p.quem, p.texto), nome: p.nome })); }
  }
  // `vez` muda a cada parada: um clique atrasado nunca aprova outra coisa.
  function esperarVoce(e, estado) { e.estado = estado; e.vez = novoId(); e.desde = agora(); }
  const refazer = (p, extra) => ({ ...novaParte(p.quem, p.texto), nome: p.nome, ...extra });

  let andando = false;
  async function andar() {
    if (andando) return; andando = true;
    try {
      for (const f of [...fluxos.values()]) {
        const r = viva(f); if (!r) continue;
        const e = atual(r); if (e.estado !== "andando") continue;
        let mudou = false;
        for (const x of e.feitas) if (ATIVAS.has(x.estado)) { const era = x.estado; if (await andarParte(x, () => recado(f, r, e, x)) || x.estado !== era) mudou = true; }
        if (viva(f) !== r || atual(r) !== e) continue;  // pararam enquanto eu esperava
        if (e.estado === "andando" && !e.feitas.some((x) => ATIVAS.has(x.estado))) {
          if (e.feitas.some((x) => x.estado === "erro")) esperarVoce(e, "erro");
          else { e.estado = "pronta"; comecar(r, r.passo + 1); }
          mudou = true;
        }
        if (mudou && fluxos.get(f.id) === f) gravar(f);
      }
    } finally { andando = false; }
  }
  const jaja = () => setTimeout(() => andar().catch(() => {}), 0).unref?.();

  // ---------------- o que aparece ----------------
  const gente = (f) => { const v = new Map(); for (const e of f.etapas) for (const p of e.partes || []) if (!v.has(p.quem)) v.set(p.quem, { nome: nomeDe(p), cara: caraDe(p) }); return [...v.values()]; };
  const entregas = (r) => { const e = r.etapas.slice(0, r.passo + 1).findLast((x) => x.tipo === "agente" && x.feitas?.some((p) => p.estado === "pronta")); return e ? e.feitas.filter((p) => p.estado === "pronta") : []; };
  function situacao(f) {
    const r = f.rodada; if (!r) return { estado: "novo" };
    if (r.fim) return { estado: r.como, em: r.fim };
    const e = atual(r), base = { etapa: r.passo + 1, vez: e.vez, em: e.desde || r.em };
    if (e.estado === "sua") return { ...base, estado: "sua", texto: e.texto || "Veja se está bom para seguir." };
    if (e.estado === "erro") return { ...base, estado: "erro", quem: e.feitas.filter((x) => x.estado === "erro").map(nomeDe).join(" e "), texto: e.feitas.filter((x) => x.estado === "erro").map((x) => `${nomeDe(x)} ${x.motivo}.`).join(" ") };
    return { ...base, em: r.em, estado: "andando", texto: e.feitas.filter((x) => ATIVAS.has(x.estado)).map((x) => `${nomeDe(x)} ${{ pergunta: "precisa de você", fila: "na fila", ocupado: "terminando outra coisa antes", abrindo: "abrindo" }[estadoVisivel(x)] || "trabalhando"}`).join(", ") };
  }
  const verParte = (p) => ({ id: p.id, quem: p.quem, nome: nomeDe(p), cara: caraDe(p), address: mundo.achar(p.quem)?.address || null, texto: p.texto, estado: estadoVisivel(p), resposta: p.resposta || "", motivo: p.motivo || "", nota: p.nota || "", desde: p.mandadaEm || p.em });

  return {
    andar,
    trabalhando: () => new Set([...fluxos.values()].flatMap(ativas).map((x) => x.quem)),
    /** Para a ilha e a lista do Escritório, sem os textos inteiros. */
    resumo() {
      return [...fluxos.values()].sort((a, b) => (b.rodada?.em || b.em) - (a.rodada?.em || a.em)).map((f) => ({
        id: f.id, nome: f.nome, mexeu: f.mexeu, membros: gente(f), etapas: f.etapas.length, ...(f.rodada && { total: f.rodada.etapas.length }), situacao: situacao(f),
        previa: f.rodada ? corta(entregas(f.rodada).map((p) => `${nomeDe(p)} entregou:\n${p.resposta}`).join("\n\n"), 700) : "",
      }));
    },
    ver({ fluxo }) {
      const f = achar(fluxo), r = f.rodada;
      return { id: f.id, nome: f.nome, mexeu: f.mexeu, situacao: situacao(f),
        etapas: f.etapas.map((e) => e.tipo === "voce" ? e : { ...e, partes: e.partes.map((p) => ({ ...p, nome: nomeDe(p), cara: caraDe(p) })) }),
        rodada: r && { id: r.id, em: r.em, fim: r.fim || null, como: r.como || "", pedido: r.pedido, passo: r.passo,
          etapas: r.etapas.map((e) => ({ id: e.id, tipo: e.tipo, texto: e.texto || "", estado: e.estado || "espera", vez: e.vez || "", nota: e.nota || "", partes: (e.feitas || e.partes || []).map((p) => e.feitas ? verParte(p) : { quem: p.quem, nome: nomeDe(p), cara: caraDe(p), texto: p.texto, estado: "" }) })) },
        historico: f.historico || [] };
    },
    criar(d) {
      if (fluxos.size >= MAX_FLUXOS) throw new Error(`Já são ${MAX_FLUXOS} fluxos. Apague um antes.`);
      const f = { id: novoId(), em: agora(), ...limpar(d), rodada: null, historico: [] };
      fluxos.set(f.id, f); gravar(f); return { id: f.id };
    },
    // A rodada leva uma cópia das etapas: mudar o fluxo no meio vale só para a próxima.
    mudar({ fluxo, ...d }) { const f = achar(fluxo); Object.assign(f, limpar(d, f)); gravar(f); return { id: f.id }; },
    rodar({ fluxo, pedido }) {
      const f = achar(fluxo); if (viva(f)) throw new Error("Esse fluxo já está rodando.");
      if (f.rodada) {
        const r = f.rodada;
        f.historico = [{ id: r.id, em: r.em, como: r.como, pedido: linha(r.pedido, 200), resultado: entregas(r).map((p) => ({ nome: nomeDe(p), texto: corta(p.resposta, 6000) })) }, ...(f.historico || [])].slice(0, MAX_HISTORICO);
      }
      f.rodada = { id: novoId(), em: agora(), pedido: corta(pedido, 4000), passo: 0, etapas: structuredClone(f.etapas) };
      comecar(f.rodada, 0); gravar(f); jaja(); return { id: f.id };
    },
    /** A sua vez. aprovar | mudar (com nota) na parada; denovo | seguir quando um agente não conseguiu. */
    responder({ fluxo, vez, acao, nota, parte }) {
      const f = achar(fluxo), r = viva(f), e = r && atual(r);
      if (!e || !["sua", "erro"].includes(e.estado) || e.vez !== vez) throw new Error("Essa etapa já andou. Veja como está agora.");
      nota = corta(nota, 4000);
      if (e.estado === "sua" && acao === "aprovar") { e.estado = "pronta"; e.nota = nota; comecar(r, r.passo + 1); }
      else if (e.estado === "sua" && acao === "mudar") {
        if (!nota) throw new Error("Escreva o que precisa mudar.");
        const i = r.passo - 1, a = r.etapas[i];
        if (parte && !a.feitas.some((x) => x.id === parte)) throw new Error("Não achei de quem é a mudança.");
        a.feitas = a.feitas.map((x) => parte && x.id !== parte ? x : refazer(x, { nota, antes: x.resposta || "" }));
        a.estado = "andando"; e.estado = "espera"; delete e.vez; r.passo = i;
      } else if (e.estado === "erro" && acao === "denovo") {
        e.feitas = e.feitas.map((x) => x.estado === "erro" ? refazer(x, x.nota ? { nota: x.nota, antes: x.antes } : {}) : x); e.estado = "andando";
      } else if (e.estado === "erro" && acao === "seguir") { e.estado = "pronta"; comecar(r, r.passo + 1); }
      else throw new Error("Não entendi a resposta.");
      gravar(f); jaja();
    },
    parar({ fluxo }) {
      const f = achar(fluxo), r = viva(f); if (!r) throw new Error("Esse fluxo já terminou.");
      const l = ativas(f); r.fim = agora(); r.como = "parado"; pararPartes(l); gravar(f);
    },
    apagar({ fluxo }) {
      const f = achar(fluxo); if (viva(f)) throw new Error("O fluxo está rodando. Pare antes.");
      fluxos.delete(f.id); try { unlinkSync(join(PASTA, `${f.id}.json`)); } catch {}
      mundo.avisar();
    },
  };
}
