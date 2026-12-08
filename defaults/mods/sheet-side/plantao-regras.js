// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Plantão: as regras de hora das rotinas, sem nada de app (dá para testar com
// um relógio falso). A mesma cópia vive em mods/plantao/regras.js, porque um mod
// não importa arquivos de outro: mude as duas juntas.

export const ARQUIVO = "plantao.json";
export const ESTADO = "plantao-estado.json";
export const ESPACO = "Plantão";
/** A chave do shared() onde o vigia publica { rotinas, estado } ou { erro } para a tela. */
export const COMPARTILHADO = "plantao";

const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const NOMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const semAcento = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** "todo dia 03:00", "segunda 08:30", "sexta-feira 18h" -> { dia: null | 0..6, h, m }, ou null. */
export function lerQuando(texto) {
  const s = semAcento(texto).replace(/-feira/g, "");
  const hora = s.match(/(\d{1,2})\s*(?::|h)\s*(\d{2})?\s*$/);
  if (!hora) return null;
  const h = Number(hora[1]);
  const m = Number(hora[2] ?? 0);
  if (h > 23 || m > 59) return null;
  const antes = s.slice(0, hora.index).replace(/\bas\b|\b(a|de|toda|todo)\b/g, " ").trim();
  if (antes === "" || antes === "dia" || antes === "dias" || antes === "diario") return { dia: null, h, m };
  const dia = DIAS.findIndex((d) => antes === d || antes === d + "s");
  return dia >= 0 ? { dia, h, m } : null;
}

const doisDigitos = (n) => String(n).padStart(2, "0");

/** O texto que a tela mostra para um quando já lido. */
export function descreverQuando(q) {
  if (!q) return "horário inválido";
  const hora = `${doisDigitos(q.h)}:${doisDigitos(q.m)}`;
  return q.dia === null ? `todo dia às ${hora}` : `toda ${NOMES[q.dia]} às ${hora}`.replace("toda sábado", "todo sábado").replace("toda domingo", "todo domingo");
}

/** A hora marcada mais recente que já passou (ms), na hora local. */
export function ultimaVez(q, agora) {
  if (!q) return null;
  const d = new Date(agora);
  d.setHours(q.h, q.m, 0, 0);
  if (q.dia === null) {
    if (d.getTime() > agora) d.setDate(d.getDate() - 1);
  } else {
    let volta = (d.getDay() - q.dia + 7) % 7;
    if (volta === 0 && d.getTime() > agora) volta = 7;
    d.setDate(d.getDate() - volta);
  }
  return d.getTime();
}

/** A próxima hora marcada (ms), para a tela. */
export function proximaVez(q, agora) {
  if (!q) return null;
  const d = new Date(ultimaVez(q, agora));
  d.setDate(d.getDate() + (q.dia === null ? 1 : 7));
  return d.getTime();
}

/** O comando da aba: o agy por padrão, que não gasta o plano do Claude. */
export function comandoDe(rotina) {
  const agente = String(rotina?.agente ?? "").trim() || "agy";
  const tarefa = String(rotina?.tarefa ?? "").trim();
  const partes = agente.split(/\s+/);
  const nome = semAcento(partes[0]).replace(/\.exe$/, "");
  if (partes.length === 1 && (nome === "agy" || nome === "gemini")) return [partes[0], "-i", tarefa];
  return [...partes, tarefa];
}

export const nomeDaAba = (rotina) => `${ESPACO}: ${String(rotina?.nome ?? rotina?.id ?? "rotina").trim()}`;

const SHELLS = /^(powershell|pwsh|cmd|bash|zsh|fish|sh|nu|dash|ksh)(\.exe)?$/i;

/**
 * O agente da rotina ainda roda? Procura em `hc ls` um terminal vivo na aba dela
 * (`where` = "espaço / aba") cujo programa não seja só o shell: o agente roda
 * dentro do shell, que continua aberto depois que ele termina.
 */
export function estaRodando(rotina, terminais) {
  const fim = " / " + nomeDaAba(rotina);
  return (terminais ?? []).some((t) => t.state === "live" && String(t.where ?? "").endsWith(fim)
    && !SHELLS.test(String(t.agent ?? "").split(/[\\/]/).pop()));
}

/**
 * O que fazer com uma rotina agora. Muda `est` (o estado guardado dela) e diz
 * se abre a aba. Regras:
 * - rotina nova não roda pelo horário que já passou antes de ela existir;
 * - várias horas perdidas (PC desligado) viram uma só: roda uma vez, atrasada;
 * - pausada: a hora passa sem rodar, e ao reativar não roda a perdida;
 * - nunca abre de novo se a anterior ainda está rodando;
 * - "Rodar agora" (rodarAgora mais novo que o último atendido) roda mesmo pausada.
 */
export function decidir(rotina, est, agora, rodando) {
  let mudou = false;
  const pedido = Number(rotina.rodarAgora ?? 0);
  // Primeira vez que vê a rotina: a hora que já passou e um pedido velho não contam.
  if (!est.base) { est.base = agora; est.atendido = pedido < agora - 600000 ? pedido : 0; mudou = true; }
  if (pedido > Number(est.atendido ?? 0)) {
    est.atendido = pedido;
    if (rodando) { est.aviso = "Pedido ignorado: ainda está rodando."; return { abrir: false, mudou: true }; }
    est.aviso = null;
    return { abrir: true, mudou: true, motivo: "pedido" };
  }
  const q = lerQuando(rotina.quando);
  const vez = ultimaVez(q, agora);
  if (vez === null) {
    if (est.aviso !== "Horário inválido.") { est.aviso = "Horário inválido."; mudou = true; }
    return { abrir: false, mudou };
  }
  if (vez <= Math.max(Number(est.ultimo ?? 0), est.base)) return { abrir: false, mudou };
  est.ultimo = agora;
  if (rotina.ativa === false) { est.aviso = null; return { abrir: false, mudou: true }; }
  if (rodando) { est.aviso = "Pulou um horário: a anterior ainda estava rodando."; return { abrir: false, mudou: true }; }
  est.aviso = agora - vez > 5 * 60000 ? "Rodou atrasada (o PC estava desligado na hora)." : null;
  return { abrir: true, mudou: true, motivo: "hora" };
}
