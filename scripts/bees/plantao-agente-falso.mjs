// Added in the Bees fork of Herdr (2026-12): um agente de mentira para testar o Plantão.
// Faz o que o agy faria numa rodada: lê o rodada.md citado na mensagem e escreve o
// relatório no caminho que ele pede. Serve no teste (scripts/bees/plantao-teste.mjs)
// e no app de verdade, como agente de uma rotina:
//   "agente": "node <repo>/scripts/bees/plantao-agente-falso.mjs atencao"
// Uso: node plantao-agente-falso.mjs <ok|atencao|nada> [segundos] "<mensagem do Bees>"
//   ok / atencao  escreve o relatório com esse STATUS
//   nada          não escreve (para testar o tempo máximo)
//   segundos      espera antes de escrever (padrão 0)
import fs from "node:fs";

const [status = "ok", ...resto] = process.argv.slice(2);
const espera = /^\d+$/.test(resto[0] ?? "") ? Number(resto.shift()) : 0;
const mensagem = resto.join(" ");
const rodada = mensagem.match(/arquivo (.+?rodada\.md)/)?.[1];
if (!rodada) { console.error("não achei o rodada.md na mensagem:", mensagem); process.exit(2); }
const brief = fs.readFileSync(rodada, "utf8");
const destino = brief.match(/^Escreva em: (.+)$/m)?.[1]?.trim();
if (!destino) { console.error("o rodada.md não diz onde escrever o relatório"); process.exit(2); }
const anterior = brief.match(/O relatório anterior está em (.+?\.md)\./)?.[1] ?? null;

setTimeout(() => {
  if (status === "nada") return;
  const mudou = anterior ? `Comparei com ${anterior.split(/[\\/]/).pop()}: nada novo.` : "Primeira rodada.";
  fs.writeFileSync(destino, [
    `STATUS: ${status}`,
    status === "ok" ? "Tudo certo." : "Achei uma coisa para você olhar.",
    mudou,
    "(agente de teste)",
    "",
    "Detalhes: relatório escrito pelo agente falso do Plantão.",
    "",
  ].join("\n"));
  console.log("relatório escrito em", destino);
}, espera * 1000);
