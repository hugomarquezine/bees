// A entrega de um pedido a um agente: espera ele estar livre (ou abre), manda o recado, espera a resposta,
// lembra uma vez e para. É a mesma para os Times e os Fluxos. O `mundo` está descrito em times.mjs.
import { randomBytes } from "node:crypto";

const ABRIR_ATE = 120000, ASSENTAR = 4000, SEM_RESPOSTA = 12000, SEM_SINAL = 30000;
export const novoId = () => randomBytes(4).toString("hex");
export const corta = (s, n) => { s = String(s ?? "").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
export const linha = (s, n) => corta(String(s ?? "").replace(/\s+/g, " "), n);
export const igual = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const ATIVAS = new Set(["fila", "abrindo", "trabalhando"]);
// Todo recado do Bees começa com esta marca: é por ela que a ponte acha a resposta na conversa.
export const marca = (id) => `[time #${id}]`;
export const INI = "Pedido:\n", FIM = "\n\n(Como o time funciona)";
export const semBagunca = "Não abra outros agentes nem mande mensagens pelo hc: o Bees cuida disso.";

export function criarEntrega({ mundo, agora = Date.now }) {
  const fontes = [];  // quem usa esta entrega: cada função devolve as partes ativas de agora
  function ocupado(chave) {  // um agente faz uma coisa de cada vez, mesmo estando em dois times ou fluxos
    for (const f of fontes) for (const x of f()) if (x.quem === chave && x.estado === "trabalhando") return true;
    return false;
  }
  function falhar(parte, motivo) { parte.estado = "erro"; parte.motivo = motivo; parte.fim = agora(); }

  const enviando = new Set();  // recados saindo agora
  /** `montar()` devolve o recado na hora de mandar; o que mudou desde o pedido entra nele. */
  async function andarParte(parte, montar) {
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
      const texto = montar();
      parte.estado = "trabalhando"; parte.mandadaEm = agora(); parte.trabalhou = false;
      // Sem esperar aqui: o envio aguarda quem estiver digitando no terminal, e os outros times não podem parar por isso.
      enviando.add(parte.id);
      mundo.mandar(a.address, texto)
        .catch((e) => { if (parte.estado === "trabalhando") falhar(parte, "não recebeu o recado: " + linha(e.message, 120)); })
        .finally(() => { enviando.delete(parte.id); parte.mandadaEm = agora(); });
      return true;
    }
    // trabalhando
    if (enviando.has(parte.id)) return false;
    if (!a) { if (!parte.sumiuEm) { parte.sumiuEm = agora(); return false; } if (agora() - parte.sumiuEm < 8000) return false; falhar(parte, "fechou antes de terminar"); return true; }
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

  return {
    andarParte, pararPartes,
    registrar: (f) => { fontes.push(f); },
    novaParte: (quem, texto) => ({ id: novoId(), quem, texto, estado: "fila", em: agora() }),
    ondeResponder(parte, quemLe) {
      const arq = mundo.arquivo(parte.quem, parte.id);
      return arq ? `Escreva sua resposta completa, em Markdown, no arquivo ${arq} (crie o arquivo). É esse arquivo que ${quemLe} lê.` : `Responda aqui mesmo: sua última mensagem é o que ${quemLe} lê.`;
    },
    /** O estado que a pessoa vê: "pergunta" e "ocupado" dependem do agente agora. */
    estadoVisivel(x) {
      const a = mundo.achar(x.quem);
      return x.estado === "trabalhando" && a && (a.perguntando || a.estado === "blocked") ? "pergunta" : x.estado === "fila" && a && a.estado === "working" ? "ocupado" : x.estado;
    },
  };
}
