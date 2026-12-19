// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Times: vários agentes no mesmo pedido. Você escreve no canal do time; quem coordena responde ou
// passa partes para os outros; o Bees entrega, espera e devolve as respostas para virarem um
// resultado só. Aqui só mora a regra: falar com o terminal é com a ponte (objeto `mundo`).
//
// Cada time é um arquivo em <casa>/times/<id>.json, com a conversa do canal. Nada disso vai para log.
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";

const MAX_MEMBROS = 8, MAX_PARTES = 6, MAX_RODADAS = 3, MAX_MENSAGENS = 300;
const ABRIR_ATE = 120000, ASSENTAR = 4000, SEM_RESPOSTA = 12000, SEM_SINAL = 30000;
const novoId = () => randomBytes(4).toString("hex");
const corta = (s, n) => { s = String(s ?? "").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const linha = (s, n) => corta(String(s ?? "").replace(/\s+/g, " "), n);
const igual = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const ATIVAS = new Set(["fila", "abrindo", "trabalhando"]);

/** Separa o que a pessoa coordenadora disse das partes que ela passou ("PASSAR PARA Nina: …"). */
export function lerPassagens(texto, nomes) {
  const partes = [], fala = [];
  let atual = null;
  for (const l of String(texto ?? "").split(/\r?\n/)) {
    const m = l.match(/^\s*(?:[-*>]\s+)?[*_`]*PASSAR PARA\s+@?([^:*_`]{1,40}?)[*_`]*\s*:[*_`]*\s*(.*)$/i);
    const nome = m && nomes.find((n) => igual(n) === igual(m[1]));
    if (nome) { atual = { nome, texto: m[2] }; partes.push(atual); }
    else if (atual) atual.texto += "\n" + l;
    else fala.push(l);
  }
  return { fala: fala.join("\n").trim(), partes: partes.map((p) => ({ ...p, texto: p.texto.trim() })).filter((p) => p.texto) };
}

// Todo recado do time começa com esta marca: é por ela que a ponte acha a resposta na conversa.
export const marca = (id) => `[time #${id}]`;
const INI = "Pedido:\n", FIM = "\n\n(Como o time funciona)";
/** No chat do agente, o recado do time aparece só com o pedido, sem as instruções. */
export function recadoCurto(texto) {
  const m = String(texto).match(/^\[time #[0-9a-f]{8}\] (?:Time|Partes) "([^"]*)"/);
  if (!m) return null;
  const a = texto.indexOf(INI), b = texto.lastIndexOf(FIM);
  return { time: m[1], texto: a < 0 ? "As partes voltaram. Junte tudo no resultado." : texto.slice(a + INI.length, b > a ? b : undefined) };
}

/**
 * mundo:
 *   achar(chave)        -> { address, estado, app, nome, papel, cara, perguntando } do agente aberto, ou null
 *   conhecer(chave)     -> { nome, papel, cara, programa } mesmo fechado, ou null
 *   abrir(chave)        -> abre um agente fechado (só quem tem ficha); rejeita se não der
 *   mandar(addr, texto), interromper(addr)
 *   resposta(addr, id, chave) -> { chegou, texto, resto, falha }: o que ele respondeu ao recado `id`; `resto` é a última fala,
 *                          se depois dela ele ainda mexeu em algo
 *   arquivo(chave, id)  -> caminho onde ele deve escrever, para programas de conversa ilegível; null no Claude Code
 *   avisar()            -> algo mudou na tela
 */
export function criarTimes({ casa, mundo, agora = Date.now }) {
  const PASTA = join(casa, "times");
  const times = new Map();
  try {
    for (const f of readdirSync(PASTA)) {
      if (!/^[0-9a-f]{8}\.json$/.test(f)) continue;
      try { const t = JSON.parse(readFileSync(join(PASTA, f), "utf8")); if (t?.id + ".json" === f && Array.isArray(t.membros)) times.set(t.id, t); } catch {}
    }
  } catch {}

  function gravar(t) {
    mkdirSync(PASTA, { recursive: true });
    const arq = join(PASTA, `${t.id}.json`);
    writeFileSync(arq + ".novo", JSON.stringify(t, null, 1) + "\n", { mode: 0o600 });
    renameSync(arq + ".novo", arq);
    mundo.avisar();
  }
  const acharTime = (id) => { const t = times.get(String(id)); if (!t) throw new Error("Esse time não existe mais."); return t; };
  const nomeDe = (t, chave) => mundo.conhecer(chave)?.nome || t.membros.find((m) => m.chave === chave)?.nome || "Agente";
  const dizer = (t, m) => { t.mensagens.push({ id: novoId(), em: agora(), ...m }); if (t.mensagens.length > MAX_MENSAGENS) t.mensagens.splice(0, t.mensagens.length - MAX_MENSAGENS); };
  const novaParte = (quem, texto) => ({ id: novoId(), quem, texto, estado: "fila", em: agora() });
  const ativas = (p) => [p.vez, ...p.partes].filter((x) => x && ATIVAS.has(x.estado));

  function limparCampos({ nome, instrucoes, membros, coordena }, t) {
    nome = String(nome ?? "").replace(/[\u0000-\u001f<>"`]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!nome) throw new Error("Dê um nome ao time.");
    if ([...times.values()].some((x) => x !== t && igual(x.nome) === igual(nome))) throw new Error(`Já existe um time chamado ${nome}.`);
    const lista = [...new Set((Array.isArray(membros) ? membros : []).map(String))];
    if (lista.length < 2) throw new Error("Escolha pelo menos dois agentes.");
    if (lista.length > MAX_MEMBROS) throw new Error(`Um time tem no máximo ${MAX_MEMBROS} agentes.`);
    const gente = lista.map((chave) => {
      const c = mundo.conhecer(chave), antes = t?.membros.find((m) => m.chave === chave);
      if (!c && !antes) throw new Error("Não achei um dos agentes. Abra a lista de novo.");
      return { chave, nome: c?.nome || antes.nome };
    });
    const nomes = gente.map((g) => igual(g.nome));
    const dobro = gente.find((g, i) => nomes.indexOf(igual(g.nome)) !== i);
    if (dobro) throw new Error(`Há dois agentes chamados ${dobro.nome}. Renomeie um deles antes.`);
    return { nome, instrucoes: corta(instrucoes, 2000), membros: gente, coordena: lista.includes(coordena) ? coordena : lista[0] };
  }

  // ---------------- os recados que os agentes recebem ----------------
  // O que rolou no canal e este agente ainda não viu (ele já tem na conversa dele o que ele mesmo fez).
  function novidades(t, quem) {
    const desde = t.vistos?.[quem] ?? 0;
    return t.mensagens.filter((m) => m.em > desde && m.de !== quem && m.para !== quem && m.tipo !== "aviso").slice(-8)
      .map((m) => `- ${m.de === "voce" ? "A pessoa" : nomeDe(t, m.de)}${m.para ? ` para ${nomeDe(t, m.para)}` : ""}: ${linha(m.texto, 500)}`).join("\n");
  }
  function ondeResponder(parte) {
    const arq = mundo.arquivo(parte.quem, parte.id);
    return arq ? `Escreva sua resposta completa, em Markdown, no arquivo ${arq} (crie o arquivo). É esse arquivo que o time lê.` : "Responda aqui mesmo: sua última mensagem é o que o time lê.";
  }
  const semBagunca = "Não abra outros agentes nem mande mensagens pelo hc: o Bees cuida disso.";
  function comoPassar(t, parte) {
    const um = t.membros.find((m) => m.chave !== parte.quem);
    return `Se outra pessoa do time fizer melhor uma parte, termine sua resposta com as passagens, uma para cada parte, neste formato:\n`
      + `PASSAR PARA ${nomeDe(t, um.chave)}: o que fazer, com tudo o que ela precisa saber\n`
      + `Depois de passar, pare: o Bees entrega, espera todo mundo e chama você de volta com as respostas. O que depende delas, faça só na volta. Passe só o que vale a pena; o resto, faça você.`;
  }
  function recado(t, p, parte) {
    const eu = nomeDe(t, parte.quem);
    const outros = t.membros.filter((m) => m.chave !== parte.quem).map((m) => { const c = mundo.conhecer(m.chave); return nomeDe(t, m.chave) + (c?.papel ? ` (${c.papel})` : ""); }).join(", ");
    const blocos = [];
    if (parte.volta) {
      blocos.push(`${marca(parte.id)} Partes "${t.nome}". As partes que você passou voltaram.`);
      blocos.push(`O que a pessoa pediu: ${linha(p.texto, 800)}`);
      for (const x of p.partes) blocos.push(x.estado === "pronta" ? `--- ${nomeDe(t, x.quem)} respondeu ---\n${corta(x.resposta, 6000)}`
        : x.estado === "parada" ? `--- ${nomeDe(t, x.quem)} não fez: a pessoa parou esta parte ---` : `--- ${nomeDe(t, x.quem)} não conseguiu: ${x.motivo || "parou no meio"} ---`);
      blocos.push(`Agora junte tudo em um resultado final para a pessoa, sem repetir o que já está claro.`
        + (p.rodada < MAX_RODADAS ? ` Só se ainda faltar algo importante, passe outra parte com "PASSAR PARA Nome: …".` : "") + ` ${ondeResponder(parte)}`);
      return blocos.join("\n\n");
    }
    const coordena = p.vez === parte;
    blocos.push(`${marca(parte.id)} Time "${t.nome}". Você é ${eu}${coordena ? " e cuida deste pedido" : `. Quem passou esta parte foi ${nomeDe(t, p.quem)}`}. No time também: ${outros}.`);
    if (t.instrucoes) blocos.push(`Combinados do time:\n${t.instrucoes}`);
    const antes = novidades(t, parte.quem);
    if (antes) blocos.push(`O que rolou no canal desde a sua última vez:\n${antes}`);
    blocos.push(INI + corta(parte.texto, 8000) + FIM);
    blocos.push(ondeResponder(parte) + " " + (coordena ? comoPassar(t, parte) : "Faça só esta parte.") + "\n" + semBagunca + " Fale em português do Brasil.");
    return blocos.join("\n\n");
  }

  // ---------------- o andamento ----------------
  function ocupado(chave) {  // um agente faz uma coisa de cada vez, mesmo estando em dois times
    for (const t of times.values()) for (const p of t.pedidos) for (const x of ativas(p)) if (x.quem === chave && x.estado === "trabalhando") return true;
    return false;
  }
  function falhar(parte, motivo) { parte.estado = "erro"; parte.motivo = motivo; parte.fim = agora(); }

  const enviando = new Set();  // recados saindo agora
  async function andarParte(t, p, parte) {
    const a = mundo.achar(parte.quem);
    if (parte.estado === "fila" || parte.estado === "abrindo") {
      if (!a) {
        if (parte.estado === "fila") {
          parte.estado = "abrindo"; parte.abriuEm = agora();
          mundo.abrir(parte.quem).catch((e) => { if (parte.estado === "abrindo") falhar(parte, e.message); });
          return true;
        }
        if (agora() - parte.abriuEm > ABRIR_ATE) { falhar(parte, "não abriu a tempo"); return true; }
        return false;
      }
      if (!["idle", "done"].includes(a.estado) || a.perguntando || ocupado(parte.quem)) { delete parte.livreEm; return false; }
      if (parte.estado === "abrindo") {  // acabou de abrir: espera assentar para o recado não se perder
        if (!parte.livreEm) { parte.livreEm = agora(); return false; }
        if (agora() - parte.livreEm < ASSENTAR) return false;
      }
      const texto = recado(t, p, parte);
      parte.estado = "trabalhando"; parte.mandadaEm = agora(); parte.trabalhou = false;
      (t.vistos ??= {})[parte.quem] = agora();
      // Sem esperar aqui: o envio aguarda quem estiver digitando no terminal, e os outros times não podem parar por isso.
      enviando.add(parte.id);
      mundo.mandar(a.address, texto)
        .catch((e) => { if (parte.estado === "trabalhando") falhar(parte, "não recebeu o recado: " + linha(e.message, 120)); })
        .finally(() => { enviando.delete(parte.id); parte.mandadaEm = agora(); });
      return true;
    }
    // trabalhando
    if (enviando.has(parte.id)) return false;
    if (!a) { if (!parte.sumiuEm) { parte.sumiuEm = agora(); return false; } if (agora() - parte.sumiuEm < 8000) return false; falhar(parte, "o agente foi fechado no meio"); return true; }
    delete parte.sumiuEm;
    if (a.estado === "working") { parte.trabalhou = true; delete parte.paradoEm; return false; }
    if (a.perguntando || a.estado === "blocked") { delete parte.paradoEm; return false; }
    if (!parte.paradoEm) parte.paradoEm = agora();
    const r = await mundo.resposta(a.address, parte.id, parte.quem);
    if (parte.estado !== "trabalhando") return true;  // pararam enquanto eu lia
    if (r?.falha) { falhar(parte, r.falha); return true; }
    if (r?.texto) { parte.estado = "pronta"; parte.resposta = r.texto; parte.fim = agora(); return true; }
    const parado = agora() - Math.max(parte.paradoEm, parte.mandadaEm);
    if (a.estado === "error" && parado > 5000) { falhar(parte, "parou com erro"); return true; }
    // O recado nem chegou (o agente ainda estava abrindo): manda de novo, uma vez.
    if (r && !r.chegou && !parte.trabalhou && !parte.repetiu && parado > SEM_SINAL) { parte.repetiu = true; parte.estado = "fila"; return true; }
    if ((parte.trabalhou || r?.chegou) && parado > SEM_RESPOSTA) {
      const arq = mundo.arquivo(parte.quem, parte.id);
      if (arq && !parte.lembrei) {
        parte.lembrei = true; parte.trabalhou = false; parte.mandadaEm = agora(); delete parte.paradoEm;
        try { await mundo.mandar(a.address, `Faltou escrever a resposta no arquivo ${arq}. Escreva nele agora.`); } catch {}
        return true;
      }
      if (r?.resto) { parte.estado = "pronta"; parte.resposta = r.resto; parte.fim = agora(); return true; }
      falhar(parte, "terminou sem escrever uma resposta"); return true;
    }
    if (parado > SEM_SINAL * 4) { falhar(parte, "não começou a trabalhar"); return true; }
    return false;
  }

  function andarPedido(t, p) {
    const v = p.vez;
    if (v && !ATIVAS.has(v.estado)) {
      p.vez = null;
      if (v.estado !== "pronta") {
        if (v.estado === "erro") dizer(t, { de: v.quem, tipo: "aviso", texto: `${nomeDe(t, v.quem)} ${v.motivo}.` });
        // Quem ia juntar falhou: o que os outros já fizeram não se perde, já está no canal.
        p.fim = agora(); return true;
      }
      const outros = t.membros.filter((m) => m.chave !== v.quem).map((m) => nomeDe(t, m.chave));
      const lido = p.rodada < MAX_RODADAS ? lerPassagens(v.resposta, outros) : { fala: v.resposta, partes: [] };
      if (!lido.partes.length) { dizer(t, { de: v.quem, tipo: p.rodada ? "final" : "fala", texto: v.resposta }); p.fim = agora(); return true; }
      if (lido.fala) dizer(t, { de: v.quem, tipo: "fala", texto: lido.fala });
      p.rodada++;
      p.partes = lido.partes.slice(0, MAX_PARTES).map((x) => novaParte(t.membros.find((m) => igual(nomeDe(t, m.chave)) === igual(x.nome)).chave, x.texto));
      for (const x of p.partes) dizer(t, { de: v.quem, para: x.quem, tipo: "passou", texto: x.texto });
      return true;
    }
    let mudou = false;
    for (const x of p.partes) if (!ATIVAS.has(x.estado) && !x.contada) {
      x.contada = mudou = true;
      if (x.estado === "pronta") dizer(t, { de: x.quem, para: p.quem, tipo: "parte", texto: x.resposta });
      else if (x.estado === "erro") dizer(t, { de: x.quem, tipo: "aviso", texto: `${nomeDe(t, x.quem)} ${x.motivo}.` });
    }
    if (!p.vez && p.partes.length && p.partes.every((x) => x.contada)) { p.vez = { ...novaParte(p.quem, p.texto), volta: true }; mudou = true; }
    return mudou;
  }

  let andando = false;
  async function andar() {
    if (andando) return; andando = true;
    try {
      for (const t of [...times.values()]) {
        let mudou = false;
        for (const p of [...t.pedidos]) {
          for (const x of ativas(p)) { if (p.fim) break; const antes = x.estado; if (await andarParte(t, p, x) || x.estado !== antes) mudou = true; }
          while (!p.fim && andarPedido(t, p)) mudou = true;
        }
        if (t.pedidos.some((p) => p.fim)) { t.pedidos = t.pedidos.filter((p) => !p.fim); mudou = true; }
        if (mudou && times.get(t.id) === t) gravar(t);
      }
    } finally { andando = false; }
  }

  // Se o recado acabou de sair, o agente pode ainda nem ter começado: espera ele começar para parar.
  async function interromper(x, cedo) {
    for (let i = 0; i < (cedo ? 30 : 1); i++) {
      const a = mundo.achar(x.quem);
      if (a && !enviando.has(x.id) && (a.estado === "working" || a.perguntando || a.estado === "blocked")) return mundo.interromper(a.address).catch(() => {});
      if (cedo) await new Promise((ok) => setTimeout(ok, 400));
    }
  }
  function pararPartes(lista) {
    for (const x of lista) {
      const trabalhava = x.estado === "trabalhando";
      x.estado = "parada"; x.fim = agora();
      if (trabalhava) interromper(x, !x.trabalhou && agora() - x.mandadaEm < 20000);
    }
  }

  // ---------------- o que aparece ----------------
  function andamento(t, p) {
    const deQuem = (x) => {
      const a = mundo.achar(x.quem), c = mundo.conhecer(x.quem);
      const estado = x.estado === "trabalhando" && a && (a.perguntando || a.estado === "blocked") ? "pergunta"
        : x.estado === "fila" && a && a.estado === "working" ? "ocupado" : x.estado;
      return { id: x.id, quem: x.quem, nome: nomeDe(t, x.quem), cara: a?.cara || c?.cara || "", address: a?.address || null, resumo: linha(x.texto, 160), estado, desde: x.mandadaEm || x.em };
    };
    const contam = p.partes;
    return { id: p.id, texto: linha(p.texto, 160), em: p.em, cuida: nomeDe(t, p.quem), prontas: contam.filter((x) => !ATIVAS.has(x.estado)).length, total: contam.length,
      juntando: !!p.vez?.volta, vez: p.vez ? deQuem(p.vez) : null, partes: p.vez?.volta ? [] : contam.map(deQuem) };
  }
  const gente = (t) => t.membros.map((m) => { const a = mundo.achar(m.chave), c = mundo.conhecer(m.chave);
    return { chave: m.chave, nome: nomeDe(t, m.chave), papel: c?.papel || "", cara: a?.cara || c?.cara || "", address: a?.address || null, aberto: !!a, coordena: m.chave === t.coordena }; });

  return {
    andar,
    /** Para a ilha e o Escritório: um resumo curto de cada time, sem a conversa. */
    resumo() {
      return [...times.values()].sort((a, b) => (b.mensagens.at(-1)?.em || b.em) - (a.mensagens.at(-1)?.em || a.em)).map((t) => {
        const ult = t.mensagens.findLast((m) => m.de !== "voce" && (m.tipo === "final" || m.tipo === "fala"));
        return { id: t.id, nome: t.nome, membros: gente(t), pedidos: t.pedidos.map((p) => andamento(t, p)),
          ultima: ult && { id: ult.id, nome: nomeDe(t, ult.de), texto: corta(ult.texto, 700), em: ult.em }, total: t.mensagens.length };
      });
    },
    /** Quem está trabalhando para um time agora: a ilha avisa pelo time, não por cada parte. */
    trabalhando() { const s = new Set(); for (const t of times.values()) for (const p of t.pedidos) for (const x of ativas(p)) s.add(x.quem); return s; },
    conversa({ time }) {
      const t = acharTime(time);
      return { id: t.id, nome: t.nome, instrucoes: t.instrucoes, coordena: t.coordena, membros: gente(t), pedidos: t.pedidos.map((p) => andamento(t, p)),
        mensagens: t.mensagens.slice(-150).map((m) => ({ ...m, nome: m.de === "voce" ? "Você" : nomeDe(t, m.de), cara: m.de === "voce" ? "" : mundo.achar(m.de)?.cara || mundo.conhecer(m.de)?.cara || "", paraNome: m.para ? nomeDe(t, m.para) : "" })) };
    },
    criar(d) {
      if (times.size >= 30) throw new Error("Já são 30 times. Apague um antes.");
      const t = { id: novoId(), em: agora(), ...limparCampos(d), mensagens: [], pedidos: [], vistos: {} };
      times.set(t.id, t); gravar(t); return { id: t.id };
    },
    mudar({ time, ...d }) {
      const t = acharTime(time), novo = limparCampos(d, t), ficam = new Set(novo.membros.map((m) => m.chave));
      if (t.pedidos.some((p) => [p.vez, ...p.partes].some((x) => x && ATIVAS.has(x.estado) && !ficam.has(x.quem)) || !ficam.has(p.quem))) throw new Error("Quem você tirou ainda está trabalhando para o time. Pare antes.");
      Object.assign(t, novo); gravar(t); return { id: t.id };
    },
    enviar({ time, texto }) {
      const t = acharTime(time);
      texto = String(texto ?? "").trim();
      if (!texto || texto.length > 4000) throw new Error("Mensagem vazia ou longa demais.");
      if (t.pedidos.length >= 5) throw new Error("Já são 5 pedidos andando neste time. Espere um terminar ou pare algum.");
      // "@Nina …" fala direto com a Nina; sem @, quem coordena cuida.
      let quem = t.coordena;
      if (texto.startsWith("@")) {
        const alvo = [...t.membros].sort((a, b) => nomeDe(t, b.chave).length - nomeDe(t, a.chave).length)
          .find((m) => { const n = igual(nomeDe(t, m.chave)), r = igual(texto.slice(1, 60)); return r.startsWith(n) && !/^[\p{L}\p{N}]/u.test(r.slice(n.length)); });
        if (!alvo) throw new Error("Não achei essa pessoa no time.");
        quem = alvo.chave;
        if (!texto.slice(1 + nomeDe(t, alvo.chave).length).replace(/^[\s,:]+/, "")) throw new Error("Escreva o pedido depois do nome.");
      }
      const p = { id: novoId(), em: agora(), texto, quem, rodada: 0, partes: [], vez: null };
      dizer(t, { de: "voce", para: quem, tipo: "fala", texto });
      p.vez = novaParte(quem, texto);
      t.pedidos.push(p); gravar(t); setTimeout(andar, 0).unref?.();
      return { para: nomeDe(t, quem) };
    },
    /** Para uma parte (as outras seguem) ou, sem `parte`, o pedido inteiro. */
    async parar({ time, pedido, parte }) {
      const t = acharTime(time), p = t.pedidos.find((x) => x.id === pedido) || (!pedido && t.pedidos[0]);
      if (!p) throw new Error("Esse pedido já terminou.");
      const x = parte && p.partes.find((y) => y.id === parte && ATIVAS.has(y.estado));
      if (parte && !x) throw new Error("Essa parte já terminou.");
      if (x) { pararPartes([x]); dizer(t, { de: x.quem, tipo: "aviso", texto: `Você parou ${nomeDe(t, x.quem)}. O time segue sem esta parte.` }); }
      else { const l = ativas(p); p.fim = agora(); t.pedidos = t.pedidos.filter((y) => y !== p); pararPartes(l); dizer(t, { de: p.quem, tipo: "aviso", texto: "Você parou este pedido." }); }
      gravar(t); setTimeout(andar, 0).unref?.();
    },
    limpar({ time }) {
      const t = acharTime(time);
      if (t.pedidos.length) throw new Error("O time está trabalhando. Espere terminar ou pare o pedido.");
      t.mensagens = []; t.vistos = {}; gravar(t);
    },
    apagar({ time }) {
      const t = acharTime(time);
      if (t.pedidos.length) throw new Error("O time está trabalhando. Espere terminar ou pare o pedido.");
      times.delete(t.id); try { unlinkSync(join(PASTA, `${t.id}.json`)); } catch {}
      mundo.avisar();
    },
  };
}
