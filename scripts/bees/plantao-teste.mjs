// Added in the Bees fork of Herdr (2026-12): teste do Plantão com relógio falso.
// Roda o vigia de verdade (defaults/mods/sheet-side/plantao.js) com um módulo
// "herdr" falso, o relógio adiantado à mão e um home de teste numa pasta
// temporária. Não abre o app nem fala com o core.
//   node scripts/bees/plantao-teste.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const lado = path.join(raiz, "defaults", "mods", "sheet-side");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bees-plantao-"));
const homeTeste = path.join(tmp, "home");
fs.mkdirSync(homeTeste);

// As duas cópias das regras (o vigia e a tela) têm de ser iguais, tirando o cabeçalho.
const corpo = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n").split("\n").slice(4).join("\n");
assert.equal(corpo(path.join(raiz, "defaults", "mods", "plantao", "regras.js")), corpo(path.join(lado, "plantao-regras.js")),
  "plantao/regras.js e sheet-side/plantao-regras.js ficaram diferentes");

// O módulo "herdr" falso: arquivos de verdade no home de teste, core e janela de mentira.
fs.writeFileSync(path.join(tmp, "herdr-fake.mjs"), `
import fs from "node:fs";
export const H = { home: ${JSON.stringify(homeTeste)}, vivos: [], runs: [], notes: [], shared: {} };
export const appHome = () => H.home;
export const home = () => ${JSON.stringify(process.platform === "win32" ? "C:\\\\Users\\\\x" : "/home/x")};
export async function readTextFile(p) { try { return fs.readFileSync(p, "utf8"); } catch { return null; } }
export async function writeTextFile(p, t, expected) {
  if ((await readTextFile(p)) !== expected) throw new Error("changed");
  fs.writeFileSync(p, t);
  return null;
}
export async function hc() { return { code: 0, stdout: JSON.stringify({ terminals: H.vivos }), stderr: "" }; }
export function spaces() { return H.espaco ? [{ id: "s9", name: "Plantão", machine: null }] : []; }
export function run(name, args) {
  H.runs.push({ name, args, at: Date.now() });
  if (name === "space.new") H.espaco = true;
  H.vivos.push({ address: "t" + H.runs.length, state: "live", agent: "agy.exe", where: "Plantão / " + (name === "space.new" ? args.tab : args.name) });
  return null;
}
export function notify(n) { H.notes.push(n); return "n"; }
export function setShared(k, v) { H.shared[k] = JSON.parse(JSON.stringify(v)); return null; }
`);
fs.copyFileSync(path.join(lado, "plantao-regras.js"), path.join(tmp, "plantao-regras.mjs"));
fs.writeFileSync(path.join(tmp, "plantao.mjs"), fs.readFileSync(path.join(lado, "plantao.js"), "utf8")
  .replace('from "herdr"', 'from "./herdr-fake.mjs"').replace('from "./plantao-regras.js"', 'from "./plantao-regras.mjs"'));
const carregar = (f) => import(pathToFileURL(path.join(tmp, f)).href);
const { H } = await carregar("herdr-fake.mjs");
const { vigiarPlantao } = await carregar("plantao.mjs");
const { lerQuando, ultimaVez, proximaVez, comandoDe, descreverQuando } = await carregar("plantao-regras.mjs");

// --- regras puras ---
assert.deepEqual(lerQuando("todo dia 03:00"), { dia: null, h: 3, m: 0 });
assert.deepEqual(lerQuando("Segunda-feira às 8h30"), { dia: 1, h: 8, m: 30 });
assert.deepEqual(lerQuando("sábado 18h"), { dia: 6, h: 18, m: 0 });
assert.deepEqual(lerQuando("toda quarta 07:05"), { dia: 3, h: 7, m: 5 });
assert.equal(lerQuando("amanhã 03:00"), null);
assert.equal(lerQuando("todo dia 25:00"), null);
assert.equal(descreverQuando(lerQuando("domingo 09:00")), "todo domingo às 09:00");
const seg10 = new Date(2026, 11, 7, 10, 0).getTime(); // segunda 07/12/2026 10:00
assert.equal(ultimaVez(lerQuando("todo dia 03:00"), seg10), new Date(2026, 11, 7, 3, 0).getTime());
assert.equal(ultimaVez(lerQuando("todo dia 11:00"), seg10), new Date(2026, 11, 6, 11, 0).getTime());
assert.equal(ultimaVez(lerQuando("segunda 10:00"), seg10), seg10);
assert.equal(ultimaVez(lerQuando("segunda 10:01"), seg10), new Date(2026, 10, 30, 10, 1).getTime());
assert.equal(ultimaVez(lerQuando("sexta 09:00"), seg10), new Date(2026, 11, 4, 9, 0).getTime());
assert.equal(proximaVez(lerQuando("sexta 09:00"), seg10), new Date(2026, 11, 11, 9, 0).getTime());
assert.deepEqual(comandoDe({ tarefa: "faz X" }), ["agy", "-i", "faz X"]);
assert.deepEqual(comandoDe({ agente: "claude", tarefa: "faz X" }), ["claude", "faz X"]);
console.log("regras: ok");

// --- o vigia de verdade, com relógio falso e arquivos num home de teste ---
const arq = path.join(H.home, "plantao.json");
const est = () => JSON.parse(fs.readFileSync(path.join(H.home, "plantao-estado.json"), "utf8")).rotinas;
let agora = seg10;
Date.now = () => agora;

let espera = null;
const cx = { spawn(fn) { fn(cx); return {}; }, sleep(ms) { agora += ms; return new Promise((r) => { espera = r; }); } };
const volta = async () => { const r = espera; espera = null; r(); for (let i = 0; i < 20 && !espera; i++) await new Promise((r) => setImmediate(r)); };
const ate = async (ms) => { const fim = agora + ms; while (agora < fim) await volta(); };
const gravar = (fn) => { const d = JSON.parse(fs.readFileSync(arq, "utf8")); fn(d.rotinas); fs.writeFileSync(arq, JSON.stringify(d, null, 2)); };
const abertas = (nome) => H.runs.filter((r) => (r.args.name === "Plantão" ? r.args.tab : r.args.name) === "Plantão: " + nome);

vigiarPlantao(cx);
await new Promise((r) => setImmediate(r));
await volta();                                  // fim da espera inicial: primeira volta
await volta();
const ex = JSON.parse(fs.readFileSync(arq, "utf8")).rotinas;
assert.equal(ex.length, 1); assert.equal(ex[0].id, "seguranca-supabase"); assert.equal(ex[0].ativa, false);
assert.match(ex[0].tarefa, /SOMENTE LEITURA/); assert.deepEqual(comandoDe(ex[0]).slice(0, 2), ["agy", "-i"]);
assert.equal(H.shared.plantao?.rotinas?.[0]?.id, "seguranca-supabase", "publica as rotinas para a tela");
console.log("1 exemplo criado, desligado, publicado para a tela: ok");

// rotina nova às 10:05 todo dia (agora: 10:00 e pouco)
gravar((l) => l.push({ id: "teste", nome: "Teste", ativa: true, quando: "todo dia 10:05", pasta: "D:\\proj", tarefa: "olá" }));
await ate(4 * 60000);
assert.equal(abertas("Teste").length, 0, "não roda antes da hora");
await ate(2 * 60000);
assert.equal(abertas("Teste").length, 1, "roda na hora");
const r1 = abertas("Teste")[0];
assert.equal(r1.name, "space.new"); assert.deepEqual(r1.args.argv, ["agy", "-i", "olá"]); assert.equal(r1.args.folder, "D:\\proj"); assert.equal(r1.args.focus, false);
await ate(30 * 60000);
assert.equal(abertas("Teste").length, 1, "uma vez só");
console.log("2 roda na hora, uma vez, num space Plantão, com agy -i: ok");

// dia seguinte, a de ontem ainda rodando: pula
await ate(24 * 3600000);
assert.equal(abertas("Teste").length, 1, "não abre de novo enquanto roda");
assert.match(est().teste.aviso, /ainda estava rodando/);
assert.equal(H.shared.plantao.estado.teste.rodando, true);
console.log("3 não abre duas vezes enquanto a anterior roda: ok");

// termina; PC "desligado" por 3 dias (o relógio pula); ao voltar roda uma vez só
// O agy terminou: o shell da aba continua aberto, só com o powershell.
H.vivos = H.vivos.map((t) => ({ ...t, agent: "powershell.exe" }));
await volta();
agora += 3 * 86400000;
await ate(10 * 60000);
assert.equal(abertas("Teste").length, 2, "recupera uma vez só depois de desligado");
assert.equal(abertas("Teste")[1].name, "tab.new", "usa o space Plantão que já existe");
assert.match(est().teste.aviso, /atrasada/);
console.log("4 agente terminou (shell aberto), PC desligado 3 dias: recupera uma vez só: ok");
// O agy terminou: o shell da aba continua aberto, só com o powershell.
H.vivos = H.vivos.map((t) => ({ ...t, agent: "powershell.exe" }));

// pausada: a hora passa sem rodar; ao reativar não roda a perdida
gravar((l) => { l.find((r) => r.id === "teste").ativa = false; });
await ate(26 * 3600000);
const n = abertas("Teste").length;
assert.equal(n, 2, "pausada não roda");
gravar((l) => { l.find((r) => r.id === "teste").ativa = true; });
await ate(5 * 60000);
assert.equal(abertas("Teste").length, 2, "reativar não roda a perdida");
console.log("5 pausar e reativar: ok");

// rodar agora (até pausada) e pedido repetido enquanto roda
gravar((l) => { const r = l.find((r) => r.id === "teste"); r.ativa = false; r.rodarAgora = agora; });
await ate(20000);
assert.equal(abertas("Teste").length, 3, "rodar agora abre");
gravar((l) => { l.find((r) => r.id === "teste").rodarAgora = agora; });
await ate(90000);
assert.equal(abertas("Teste").length, 3, "rodar agora enquanto roda é ignorado");
assert.match(est().teste.aviso, /ainda está rodando/);
console.log("6 rodar agora, e não duplica: ok");

// semanal + exemplo nunca rodou + rotina apagada some do estado
H.vivos = []; 
gravar((l) => l.push({ id: "sem", nome: "Semanal", quando: "quarta 09:00", pasta: "D:\\a", agente: "claude", tarefa: "t" }));
await ate(8 * 86400000);
assert.equal(abertas("Semanal").length, 1, "semanal: uma vez por semana");
assert.equal(new Date(abertas("Semanal")[0].at).getDay(), 3);
assert.deepEqual(abertas("Semanal")[0].args.argv, ["claude", "t"]);
assert.equal(abertas("Segurança Supabase").length, 0, "exemplo desligado nunca roda");
gravar((l) => l.splice(l.findIndex((r) => r.id === "sem"), 1));
await ate(30000);
assert.equal(est().sem, undefined);
console.log("7 semanal, exemplo desligado, apagar: ok");

// arquivo com erro: não mexe em nada
fs.writeFileSync(arq, "{ quebrado");
const antes = H.runs.length;
await ate(2 * 86400000);
assert.equal(H.runs.length, antes);
assert.match(H.shared.plantao.erro, /com erro/);
console.log("8 arquivo com erro não roda nada e avisa a tela: ok");
console.log("TUDO OK");
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(0);
