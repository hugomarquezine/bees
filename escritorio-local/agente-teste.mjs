#!/usr/bin/env node
// Agente de mentira para testar o escritório sem mexer em trabalho de verdade.
// Fala com o Herdr como um agente real (OSC 7501): trabalha, faz uma pergunta
// numerada igual à do Claude Code, espera a tecla e depois aceita recados de texto.
// Uso (dentro de um terminal do Herdr/Bees): node agente-teste.mjs [nome]

const nome = process.argv[2] || "teste";
const estado = s => process.stdout.write(`\x1b]7501;state=${s}:app=agente-teste\x1b\\`);
const titulo = t => process.stdout.write(`\x1b]0;${t}\x07`);
const esperar = ms => new Promise(r => setTimeout(r, ms));

const PERGUNTAS = [
  ["Posso apagar a pasta /antigo?", ["Sim", "Sim, e não pergunte de novo", "Não, e diga o que fazer"]],
  ["Publico a página nova agora?", ["Sim, publicar", "Não, espere eu revisar"]],
];

async function trabalhar(oque, ms) {
  titulo(`${nome}: ${oque}`); estado("working");
  console.log(`\n● ${oque}…`);
  await esperar(ms);
}

let rodada = 0;
async function perguntar() {
  const [q, ops] = PERGUNTAS[rodada++ % PERGUNTAS.length];
  console.log(`\n╭──────────────────────────────────────────╮`);
  console.log(` ${q}`);
  console.log("");
  ops.forEach((o, i) => console.log(` ${i === 0 ? "❯" : " "} ${i + 1}. ${o}`));
  console.log(`╰──────────────────────────────────────────╯`);
  estado("blocked");
  const tecla = await new Promise(ok => {
    process.stdin.setRawMode?.(true); process.stdin.resume();
    const f = d => { const s = d.toString(); if (s === "\x03") process.exit(0);
      if (/^[1-9]$/.test(s) && +s <= ops.length) { process.stdin.off("data", f); ok(s); }
      if (s === "\x1b") { process.stdin.off("data", f); ok("esc"); } };
    process.stdin.on("data", f);
  });
  process.stdin.setRawMode?.(false);
  console.log(tecla === "esc" ? "\n✗ Você cancelou." : `\n✓ Você escolheu: ${ops[+tecla - 1]}`);
}

async function esperarRecado() {
  titulo(`${nome}: terminou, esperando recado`); estado("idle");
  console.log("\nPronto. Mande um recado pelo escritório (ou digite aqui e Enter):");
  process.stdin.setRawMode?.(false); process.stdin.resume();
  const linha = await new Promise(ok => { let b = ""; const f = d => { b += d; const k = b.indexOf("\n") >= 0 ? b.indexOf("\n") : b.indexOf("\r"); if (k >= 0) { process.stdin.off("data", f); ok(b.slice(0, k).trim()); } }; process.stdin.on("data", f); });
  console.log(`\n✉ Recado recebido: “${linha}”`);
  return linha;
}

(async () => {
  for (;;) {
    await trabalhar("Organizando os arquivos do projeto", 6000);
    await perguntar();
    await trabalhar("Seguindo a sua resposta", 5000);
    const recado = await esperarRecado();
    await trabalhar(`Fazendo: ${recado.slice(0, 40)}`, 5000);
  }
})();
