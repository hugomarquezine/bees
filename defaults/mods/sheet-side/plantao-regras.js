// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Plantão: as regras das rotinas, sem nada de app (dá para testar com
// um relógio falso). A mesma cópia vive em mods/plantao/regras.js, porque um mod
// não importa arquivos de outro: mude as duas juntas.

export const ARQUIVO = "plantao.json";
export const ESTADO = "plantao-estado.json";
export const PASTA = "plantao";          // <app home>/plantao/<id>/: rodada.md e relatórios
export const ESPACO = "Plantão";
/** A chave do shared() onde o vigia publica { rotinas, estado } ou { erro } para a tela. */
export const COMPARTILHADO = "plantao";
export const MAX_MINUTOS = 30;
export const MAX_RELATORIOS = 30;

const NOMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const UTEIS = [1, 2, 3, 4, 5];
const FIM = [0, 6];
const semAcento = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const dd = (n) => String(n).padStart(2, "0");
const hhmm = (min) => `${dd(Math.floor(min / 60))}:${dd(min % 60)}`;

// ---------------------------------------------------------------- quando

/**
 * Lê o "quando" de uma rotina, em português. Devolve null se não entender.
 *   todo dia 03:00 · todo dia 9h e 18h · segunda 08:30 · segunda e quinta às 9h
 *   dias úteis 08:00 · fim de semana 10h · todo dia 1º às 8h · dia 15 às 10h
 *   a cada 2 horas · a cada 30 min · a cada 2h em dias úteis · a cada hora entre 9h e 18h
 * Resultado: { horas: [minutos do dia] | null, cada: minutos | null, janela: [de, ate] | null,
 *              semana: [0..6] | null, mes: [1..31] | null }  (null = todo dia)
 */
export function lerQuando(texto) {
  let s = " " + semAcento(texto).replace(/-feira/g, "").replace(/[º°ª]/g, "").replace(/,/g, " , ") + " ";
  const q = { horas: null, cada: null, janela: null, semana: null, mes: null };
  const hora = "(\\d{1,2})(?:\\s*(?::|h)\\s*(\\d{2})?)?";
  const min = (h, m) => {
    const H = Number(h), M = Number(m ?? 0);
    return H <= 23 && M <= 59 ? H * 60 + M : NaN;
  };

  // "entre 9h e 18h" / "das 9h as 18h"
  s = s.replace(new RegExp(`\\b(?:entre|das?)\\s+${hora}\\s*(?:h(?:oras?)?\\b)?\\s*(?:e|as|a|ate)\\s+${hora}\\s*(?:h(?:oras?)?\\b)?`), (_x, h1, m1, h2, m2) => {
    q.janela = [min(h1, m1), min(h2, m2)];
    return " ";
  });
  if (q.janela && (q.janela.some(Number.isNaN) || q.janela[0] >= q.janela[1])) return null;

  // "a cada 2 horas", "a cada hora", "a cada 30 min", "a cada 2h"
  s = s.replace(/\ba cada\s+(\d+)?\s*(minutos?|min|m|horas?|h)\b/, (_x, n, u) => {
    q.cada = Number(n ?? 1) * (u.startsWith("h") ? 60 : 1);
    return " ";
  });
  if (q.cada !== null && (q.cada < 5 || q.cada > 24 * 60)) return null;

  // dias do mês: "dia 1", "dia 15", "dias 1 e 15" (número sem ":" ou "h" depois)
  s = s.replace(/\bdias?\s+((?:\d{1,2}(?!\s*(?::|h|\d))\s*(?:,|e)?\s*)+)/, (x, lista) => {
    const n = (lista.match(/\d{1,2}/g) ?? []).map(Number);
    if (!n.length || n.some((d) => d < 1 || d > 31)) { q.mes = []; return x; }
    q.mes = n;
    return " ";
  });
  if (q.mes && !q.mes.length) return null;

  // dias da semana
  const semana = new Set();
  s = s.replace(/\bdias? uteis\b/g, () => { UTEIS.forEach((d) => semana.add(d)); return " "; });
  s = s.replace(/\bfi(?:m|ns) de semana\b/g, () => { FIM.forEach((d) => semana.add(d)); return " "; });
  s = s.replace(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)s?\b/g, (_x, d) => { semana.add(DIAS.indexOf(d)); return " "; });
  if (semana.size) q.semana = [...semana].sort();

  // horários
  const horas = [];
  let ruim = false;
  s = s.replace(new RegExp(`\\b(\\d{1,2})\\s*(?::\\s*(\\d{2})|h\\s*(\\d{2})?\\b|\\s*horas?\\b)`, "g"), (_x, h, m1, m2) => {
    const v = min(h, m1 ?? m2);
    if (Number.isNaN(v)) ruim = true; else horas.push(v);
    return " ";
  });
  if (ruim) return null;

  // Sobrou só palavra de ligação? Então entendi tudo.
  const resto = s.replace(/\b(as|a|e|de|do|da|em|no|na|nos|nas|toda|todo|todas|todos|os|dia|dias|diario|diariamente|cada|mes|hora|horas|semana|o)\b|,/g, " ").trim();
  if (resto) return null;

  if (q.cada !== null) {
    if (horas.length) return null;      // "a cada 2h às 9h" não faz sentido
    if (q.mes) return null;
  } else {
    if (q.janela) return null;          // janela só com "a cada"
    if (!horas.length) return null;
    q.horas = [...new Set(horas)].sort((a, b) => a - b);
  }
  return q;
}

const listaPt = (itens) => itens.length <= 1 ? itens.join("") : itens.slice(0, -1).join(", ") + " e " + itens[itens.length - 1];

function nomeDosDias(semana) {
  const k = semana.join(",");
  if (k === UTEIS.join(",")) return "dias úteis";
  if (k === FIM.join(",")) return "fim de semana";
  if (semana.length === 1) return `${semana[0] === 0 || semana[0] === 6 ? "todo" : "toda"} ${NOMES[semana[0]]}`;
  return listaPt(semana.map((d) => NOMES[d]));
}

/** O texto que a tela mostra para um quando já lido. */
export function descreverQuando(q) {
  if (!q) return "horário inválido";
  if (q.cada !== null) {
    const cada = q.cada % 60 === 0 ? (q.cada === 60 ? "a cada hora" : `a cada ${q.cada / 60} horas`) : `a cada ${q.cada} min`;
    const janela = q.janela ? `, das ${hhmm(q.janela[0])} às ${hhmm(q.janela[1])}` : "";
    const dias = q.semana ? `, ${nomeDosDias(q.semana).replace(/^(todo|toda) /, "")}` : "";
    return cada + janela + dias;
  }
  const horas = listaPt(q.horas.map(hhmm));
  if (q.mes) return `todo dia ${listaPt(q.mes.map((d) => (d === 1 ? "1º" : String(d))))} do mês às ${horas}`;
  if (q.semana) return `${nomeDosDias(q.semana)} às ${horas}`;
  return `todo dia às ${horas}`;
}

const diaServe = (q, d) => (!q.semana || q.semana.includes(d.getDay())) && (!q.mes || q.mes.includes(d.getDate()));

/** Os horários (minutos do dia) em que a rotina roda num dia que serve. */
function horariosDoDia(q) {
  if (q.horas) return q.horas;
  const [de, ate] = q.janela ?? [0, 24 * 60 - 1];
  const lista = [];
  for (let m = de; m <= ate; m += q.cada) lista.push(m);
  return lista;
}

function noDia(base, minutos) {
  const d = new Date(base);
  d.setHours(Math.floor(minutos / 60), minutos % 60, 0, 0);
  return d.getTime();
}

/** A hora marcada mais recente que já passou (ms), na hora local. */
export function ultimaVez(q, agora) {
  if (!q) return null;
  const horarios = horariosDoDia(q).slice().reverse();
  const dia = new Date(agora);
  for (let i = 0; i < 400; i++) {
    if (diaServe(q, dia)) for (const m of horarios) { const t = noDia(dia, m); if (t <= agora) return t; }
    dia.setDate(dia.getDate() - 1);
  }
  return null;
}

/** A próxima hora marcada (ms), para a tela. */
export function proximaVez(q, agora) {
  if (!q) return null;
  const horarios = horariosDoDia(q);
  const dia = new Date(agora);
  for (let i = 0; i < 400; i++) {
    if (diaServe(q, dia)) for (const m of horarios) { const t = noDia(dia, m); if (t > agora) return t; }
    dia.setDate(dia.getDate() + 1);
  }
  return null;
}

// ---------------------------------------------------------------- aprovação

/** Pede cuidado: apaga, publica, faz deploy ou mexe em banco. Só para avisar na tela. */
export function sensivel(rotina) {
  // "não apague", "nem publique", "sem remover": proibir não é pedir. Só a negação colada no verbo
  // conta ("não esqueça de apagar" continua sensível).
  const s = semAcento(`${rotina?.tarefa ?? ""} ${rotina?.entrega ?? ""}`)
    .replace(/\b(nao|nem|sem|nunca|jamais)\s+((pode|deve|vai|se)\s+)?(apag|delet|remov|exclu|drop|truncat|publi|push|merge|lanc|cobr|migra|alter|insert|update)\w*/g, " ");
  return /\b(apag|delet|remov|exclu|drop|truncat|deploy|publi|push|merge|release|lanc|banco|database|supabase|postgres|sql|migra|insert|update|alter|grant|revoke|pagament|cobr)/.test(s);
}

/**
 * A assinatura do que a rotina faz (tarefa, pasta, agente). Só a tela grava
 * `aprovacao` com ela, quando você aprova, ativa ou salva à mão. Se um agente
 * (o montador, a Recepção) mudar o que a rotina faz, a assinatura não bate e
 * ela não roda até você aprovar de novo. Mudar só o horário não pede aprovação.
 */
export function assinatura(rotina) {
  const partes = [String(rotina?.tarefa ?? "").trim(), String(rotina?.pasta ?? "").trim(), programaDe(rotina)];
  if (rotina?.dono) partes.push(String(rotina.dono), String(rotina.modo ?? ""));
  const s = JSON.stringify(partes);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

export const liberada = (rotina) => rotina?.proposta !== true && rotina?.aprovacao === assinatura(rotina);

// ---------------------------------------------------------------- rotina do próprio agente

/** Quem roda: o programa escrito na rotina. Sem nada escrito, a rotina de um agente usa o Claude Code; as outras, o agy. */
export const programaDe = (rotina) => String(rotina?.agente ?? "").trim() || (rotina?.dono ? "claude" : "agy");

/** A pasta dos relatórios, a partir da casa do Bees. A do agente é dele: ele pode escrever nela. */
export const pastaDe = (rotina) => (rotina?.dono ? ["agentes", "rotinas", String(rotina.dono), String(rotina.id)] : [PASTA, String(rotina.id)]);

export const idDaRotina = (dono, nome) => `${dono}-${nome}`.slice(0, 64);

/**
 * Um agente propôs (ou mudou, ou pausou) uma rotina dele, num arquivo <nome>.json. Muda `lista`.
 * Entra sempre como proposta: só a pessoa aprova. Devolve { erro } ou { tipo, rotina }.
 */
export function receberProposta(lista, dono, nome, dados) {
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) return { erro: "o arquivo não é um JSON de rotina" };
  const id = idDaRotina(dono, nome);
  const atual = lista.find((r) => r?.id === id);
  if (atual && atual.dono !== dono) return { erro: "já existe outra rotina com esse nome" };
  if (dados.pausar === true) {
    if (!atual) return { erro: "não existe rotina com esse nome para pausar" };
    atual.ativa = false;
    return { tipo: "pausada", rotina: atual };
  }
  const texto = (v, n) => String(v ?? "").trim().slice(0, n);
  const novo = { nome: texto(dados.nome, 60) || nome, quando: texto(dados.quando, 80), tarefa: texto(dados.tarefa, 8000) };
  if (!novo.tarefa) return { erro: "falta a tarefa" };
  if (!lerQuando(novo.quando)) return { erro: `não entendi o horário "${novo.quando}"` };
  for (const [k, n] of [["resumo", 200], ["entrega", 300], ["cuidado", 300], ["pasta", 400]]) if (texto(dados[k], n)) novo[k] = texto(dados[k], n);
  if (["claude", "agy"].includes(dados.agente)) novo.agente = dados.agente;
  if (MODOS.includes(dados.modo)) novo.modo = dados.modo;
  if (Number(dados.maxMinutos) >= 1) novo.maxMinutos = Math.min(24 * 60, Math.round(Number(dados.maxMinutos)));
  novo.avisar = dados.avisar === true;
  if (!atual) {
    const rotina = { id, dono, ...novo, proposta: true, ativa: false };
    lista.push(rotina);
    return { tipo: "nova", rotina };
  }
  const { anterior, proposta, ...antes } = atual;
  // Uma proposta que nunca foi aprovada não tem versão de antes para voltar.
  const volta = anterior ?? (proposta ? null : antes);
  for (const k of Object.keys(atual)) if (!["id", "dono", "ativa", "aprovacao", "rodarAgora"].includes(k)) delete atual[k];
  Object.assign(atual, novo, { proposta: true }, volta ? { anterior: volta } : {});
  return { tipo: "mudança", rotina: atual };
}

// ---------------------------------------------------------------- rodada

export const MODOS = ["accept-edits", "auto", "plan"];
const MODO_CLAUDE = { "accept-edits": "acceptEdits", auto: "auto", plan: "plan" };

/** O modo de permissão: accept-edits (padrão: edita arquivos sem perguntar, pergunta antes de rodar comandos), auto ou plan. */
export const modoDe = (rotina) => (MODOS.includes(rotina?.modo) ? rotina.modo : "accept-edits");

/**
 * O comando da aba: o agy por padrão, que não gasta o plano do Claude. `dir` é a
 * pasta da rodada (o agente precisa poder escrever o relatório lá); `mensagem` é
 * curta: só aponta para rodada.md. `dono` (rotina de um agente): { programa, modelo, papel, ajustes },
 * com os caminhos do papel e dos ajustes dele; sem `modo` escrito, valem as permissões de sempre.
 */
export function comandoDe(rotina, mensagem, dir, dono = null) {
  const agente = programaDe(rotina);
  // Palavras separadas por espaço; aspas juntam um caminho com espaços ("C:/Meus Programas/x").
  const partes = [...agente.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const nome = semAcento(partes[0]).replace(/\.exe$/, "").split(/[\\/]/).pop();
  const modo = modoDe(rotina);
  // O PowerShell 5.1 do Windows quebra um argumento que tem aspas duplas: vira várias palavras.
  mensagem = String(mensagem).replace(/"([^"]*)"/g, "“$1”").replaceAll('"', "”");
  if (dono && partes.length === 1 && (nome === "agy" || nome === "claude")) {
    const modelo = dono.modelo && dono.programa === nome ? ["--model", dono.modelo] : [];
    const permissao = MODOS.includes(rotina.modo) ? (nome === "agy" ? ["--mode", modo] : ["--permission-mode", MODO_CLAUDE[modo]]) : [];
    if (nome === "agy") return [partes[0], ...modelo, "--add-dir", dono.pasta, ...permissao, "-i", `Leia o arquivo ${dono.papel}: ele diz quem você é. Depois: ${mensagem}`];
    return [partes[0], ...modelo, "--append-system-prompt-file", dono.papel, ...(dono.ajustes ? ["--settings", dono.ajustes] : []), "--add-dir", dir, ...permissao, "--", mensagem];
  }
  if (partes.length === 1 && nome === "agy") return [partes[0], "--add-dir", dir, "--mode", modo, "-i", mensagem];
  if (partes.length === 1 && nome === "claude") return [partes[0], "--add-dir", dir, "--permission-mode", MODO_CLAUDE[modo], "--", mensagem];
  if (partes.length === 1 && nome === "gemini") return [partes[0], "--include-directories", dir, "-i", mensagem];
  return [...partes, mensagem];
}

export const nomeDaAba = (rotina) => `${ESPACO}: ${String(rotina?.nome ?? rotina?.id ?? "rotina").trim()}`;

/** "2026-12-08-0300": o nome do relatório (ordena por data). */
export function carimbo(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}-${dd(d.getHours())}${dd(d.getMinutes())}`;
}

/** O texto de rodada.md: o que o agente lê para fazer a rodada. */
export function textoDaRodada(rotina, { relatorio, anterior, agora, maxMinutos }) {
  return [
    `# Rodada do Plantão: ${rotina.nome ?? rotina.id}`,
    "",
    `Você é um agente aberto sozinho pelo Bees, na hora marcada (${new Date(agora).toLocaleString("pt-BR")}).`,
    ...(rotina.dono ? ["Esta rotina é sua: use o que está na sua memória e anote nela o que servir para a próxima vez."] : []),
    "Ninguém está olhando agora: trabalhe sozinho, sem esperar respostas, e termine escrevendo o relatório.",
    `Pasta de trabalho: ${rotina.pasta || "(a pasta onde você abriu)"}`,
    `Tempo máximo: ${maxMinutos} minutos. Depois disso o Bees fecha esta aba.`,
    "",
    "## A tarefa",
    "",
    String(rotina.tarefa ?? "").trim(),
    "",
    ...(rotina.entrega ? ["## A entrega", "", String(rotina.entrega).trim(), ""] : []),
    "## O relatório (obrigatório)",
    "",
    `Escreva em: ${relatorio}`,
    "",
    "Formato, em português simples:",
    "",
    "```",
    "STATUS: ok            (ou STATUS: atencao, se a pessoa precisa olhar ou decidir algo)",
    "<linha 1 do resumo>",
    "<linha 2 do resumo>",
    "<linha 3 do resumo>",
    "",
    "<detalhes: o que você olhou, o que achou, o que sugere>",
    "```",
    "",
    "A primeira linha é exatamente `STATUS: ok` ou `STATUS: atencao`. Depois, um resumo de 3 linhas.",
    anterior
      ? `O relatório anterior está em ${anterior}. Leia antes de começar e diga no resumo o que mudou desde ele.`
      : "Esta é a primeira rodada: não há relatório anterior.",
    "",
    "## Regras",
    "",
    "- Nunca mostre, copie ou grave senhas, chaves, tokens ou connection strings. Cite só onde estão.",
    "- Nada que apague, publique, faça deploy, pague ou mude banco de dados, a menos que a tarefa acima peça com essas palavras. Na dúvida, não faça: sugira no relatório e use STATUS: atencao.",
    "- Se travar (sem acesso, sem permissão, erro), não insista de outro jeito: escreva o relatório com STATUS: atencao explicando.",
    "- Escreva o relatório de uma vez, no fim. Depois disso, pare.",
    "",
  ].join("\n");
}

/** Lê um relatório: { status: "ok" | "atencao", resumo } ou null se ainda não está no formato. */
export function lerRelatorio(texto) {
  if (typeof texto !== "string") return null;
  const linhas = texto.replace(/\r\n/g, "\n").split("\n");
  const i = linhas.findIndex((l) => l.trim() !== "");
  const m = i >= 0 ? semAcento(linhas[i]).replace(/[*`#]/g, "").match(/^status:\s*(ok|atencao)\b/) : null;
  if (!m) return null;
  const resumo = linhas.slice(i + 1).map((l) => l.trim()).filter(Boolean).slice(0, 3).join("\n");
  return { status: m[1], resumo };
}

// ---------------------------------------------------------------- decidir

/**
 * O que fazer com uma rotina agora. Muda `est` (o estado guardado dela) e diz
 * se abre a aba. Regras:
 * - rotina nova não roda pelo horário que já passou antes de ela existir;
 * - várias horas perdidas (PC desligado) viram uma só: roda uma vez, atrasada;
 * - pausada: a hora passa sem rodar, e ao reativar não roda a perdida;
 * - proposta ou sem a sua aprovação: não roda (nem com "Rodar agora");
 * - nunca abre de novo se a anterior ainda está rodando;
 * - "Rodar agora" (rodarAgora mais novo que o último atendido) roda mesmo pausada.
 */
export function decidir(rotina, est, agora, rodando) {
  let mudou = false;
  const pedido = Number(rotina.rodarAgora ?? 0);
  // Primeira vez que vê a rotina: a hora que já passou e um pedido velho não contam.
  if (!est.base) { est.base = agora; est.atendido = pedido < agora - 600000 ? pedido : 0; mudou = true; }
  const livre = liberada(rotina);
  const avisar = (texto) => { if (est.aviso !== texto) { est.aviso = texto; mudou = true; } };
  if (pedido > Number(est.atendido ?? 0)) {
    est.atendido = pedido;
    if (!livre) { est.aviso = rotina.proposta ? "É uma proposta: aprove antes de rodar." : "Precisa da sua aprovação antes de rodar."; return { abrir: false, mudou: true }; }
    if (rodando) { est.aviso = "Pedido ignorado: ainda está rodando."; return { abrir: false, mudou: true }; }
    est.aviso = null;
    return { abrir: true, mudou: true, motivo: "pedido" };
  }
  const q = lerQuando(rotina.quando);
  const vez = ultimaVez(q, agora);
  if (vez === null) { avisar("Horário inválido."); return { abrir: false, mudou }; }
  if (est.aviso === "Horário inválido.") avisar(null);
  if (vez <= Math.max(Number(est.ultimo ?? 0), est.base)) return { abrir: false, mudou };
  // A hora passou. Pausada, proposta ou sem aprovação: passa sem rodar (como se tivesse
  // rodado), para que aprovar ou reativar depois não rode uma hora velha.
  est.ultimo = agora;
  if (rotina.ativa === false || !livre) return { abrir: false, mudou: true };
  if (rodando) { est.aviso = "Pulou um horário: a anterior ainda estava rodando."; return { abrir: false, mudou: true }; }
  est.aviso = agora - vez > 5 * 60000 ? "Rodou atrasada (o PC estava desligado na hora)." : null;
  return { abrir: true, mudou: true, motivo: "hora" };
}
