// A memória de cada agente: um arquivo de texto por agente, que ele mesmo escreve.
// Aqui ficam as regras para mostrar, ensinar e esquecer uma linha pelo Escritório.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const LIMITE = 60, TAMANHO = 400;
const ler = (arq) => { try { return readFileSync(arq, "utf8").replace(/^\ufeff/, ""); } catch (e) { if (e.code === "ENOENT") return ""; throw e; } };
function gravar(arq, linhas) {
  mkdirSync(dirname(arq), { recursive: true });
  const texto = linhas.join("\n").replace(/\n+$/, "");
  writeFileSync(arq + ".tmp", texto ? texto + "\n" : "");
  renameSync(arq + ".tmp", arq);
}
const doTexto = (t) => t.split(/\r?\n/);
/** O que aparece: sem o marcador da lista. `linha` é o original, para achar de novo na hora de esquecer. */
export function itens(arq) {
  return doTexto(ler(arq)).filter((l) => l.trim()).slice(0, 300).map((linha) => {
    const titulo = /^\s*#{1,6}\s+/.test(linha);
    return { linha, titulo, texto: linha.replace(/^\s*(#{1,6}|[-*•])\s+/, "").trim().slice(0, 1000) };
  });
}
/** Acrescenta uma linha no fim. `linha` (desfazer) volta como era; `texto` vira um item novo. */
export function lembrar(arq, { texto, linha }) {
  const nova = linha ? String(linha).replace(/[\r\n]+/g, " ").slice(0, 2000) : "- " + String(texto ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, TAMANHO);
  if (nova === "- " || !nova.trim()) throw new Error("Escreva o que ele deve lembrar.");
  const linhas = doTexto(ler(arq));
  while (linhas.length && !linhas.at(-1).trim()) linhas.pop();
  if (linhas.some((l) => l.trim() === nova.trim())) return;
  if (linhas.filter((l) => l.trim()).length >= LIMITE) throw new Error(`A memória dele está cheia (${LIMITE} itens). Esqueça algum antes.`);
  gravar(arq, [...linhas, nova]);
}
/** Tira uma linha. Lê o arquivo de novo, porque o agente pode ter mexido nele agora. */
export function esquecer(arq, linha) {
  const linhas = doTexto(ler(arq)), i = linhas.indexOf(String(linha ?? ""));
  if (i < 0) throw new Error("Essa linha já mudou. Veja a lista de novo.");
  linhas.splice(i, 1);
  gravar(arq, linhas);
}
