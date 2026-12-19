// Added in the Bees fork of Herdr (2026-12): teste do Plantão com relógio falso.
// Roda o vigia de verdade (defaults/mods/sheet-side/plantao.js) com um módulo
// "herdr" falso, o relógio adiantado à mão e um home de teste numa pasta
// temporária. As rodadas usam o agente falso (plantao-agente-falso.mjs), que lê
// o rodada.md e escreve o relatório como o agy faria. Não abre o app nem fala com o core.
//   node scripts/bees/plantao-teste.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const lado = path.join(raiz, "defaults", "mods", "sheet-side");
const AGENTE_FALSO = path.join(raiz, "scripts", "bees", "plantao-agente-falso.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bees-plantao-"));
const homeTeste = path.join(tmp, "home");
fs.mkdirSync(homeTeste);

// As duas cópias das regras (o vigia e a tela) têm de ser iguais, tirando o cabeçalho.
const corpo = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n").split("\n").slice(4).join("\n");
assert.equal(corpo(path.join(raiz, "defaults", "mods", "plantao", "regras.js")), corpo(path.join(lado, "plantao-regras.js")),
  "plantao/regras.js e sheet-side/plantao-regras.js ficaram diferentes");

// O módulo "herdr" falso: arquivos de verdade no home de teste, core e janela de mentira.
// Um terminal novo roda o argv: o agente falso (node) de verdade; o agy fica "working".
fs.writeFileSync(path.join(tmp, "herdr-fake.mjs"), `
import fs from "node:fs";
import { execFileSync } from "node:child_process";
export const H = { home: ${JSON.stringify(homeTeste)}, vivos: [], runs: [], notes: [], shared: {}, n: 0 };
export const appHome = () => H.home;
export const home = () => ${JSON.stringify(process.platform === "win32" ? "C:\\Users\\x" : "/home/x")};
export async function readTextFile(p) { try { return fs.readFileSync(p, "utf8"); } catch { return null; } }
export async function writeTextFile(p, t, expected) {
  if ((await readTextFile(p)) !== expected) throw new Error("changed");
  fs.writeFileSync(p, t);
  return null;
}
export async function hc() { return { code: 0, stdout: JSON.stringify({ terminals: H.vivos }), stderr: "" }; }
export function spaces() { return H.espaco ? [{ id: "s9", name: "Plantão", machine: null }] : []; }
export function panes() { return H.vivos.map((t) => ({ pane: "p" + t.address, terminal: t.address, tab: "tab-" + t.address })); }
export function run(name, args) {
  H.runs.push({ name, args, at: Date.now() });
  if (name === "space.new" || name === "tab.new") {
    if (name === "space.new") H.espaco = true;
    const address = "t" + (++H.n);
    const node = /node(\\.exe)?$/i.test(args.argv[0]);
    H.vivos.push({ address, state: "live", agent: node ? "node.exe" : "agy.exe", status: "working",
      where: "Plantão / " + (name === "space.new" ? args.tab : args.name) });
    if (node) execFileSync(args.argv[0], args.argv.slice(1), { stdio: "ignore" });
  }
  if (name === "tab.close") H.vivos = H.vivos.filter((t) => "tab-" + t.address !== args.id);
  if (name === "terminal.kill") H.vivos = H.vivos.filter((t) => t.address !== args.terminal);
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
const R = await carregar("plantao-regras.mjs");
const { lerQuando, ultimaVez, proximaVez, comandoDe, descreverQuando, assinatura, lerRelatorio, sensivel } = R;
const passou = (t) => console.log("ok  " + t);
const D = (a, m, d, h = 0, mi = 0) => new Date(a, m - 1, d, h, mi).getTime();

// ================================================================ horários (relógio falso)
const seg10 = D(2026, 12, 7, 10, 7); // segunda 07/12/2026 10:07
const casos = [
  // [texto, descrição, última antes de seg10, próxima depois]
  ["todo dia 03:00", "todo dia às 03:00", D(2026, 12, 7, 3), D(2026, 12, 8, 3)],
  ["Segunda-feira às 8h30", "toda segunda às 08:30", D(2026, 12, 7, 8, 30), D(2026, 12, 14, 8, 30)],
  ["sábado 18h", "todo sábado às 18:00", D(2026, 12, 5, 18), D(2026, 12, 12, 18)],
  ["toda quarta 07:05", "toda quarta às 07:05", D(2026, 12, 2, 7, 5), D(2026, 12, 9, 7, 5)],
  ["domingo 09:00", "todo domingo às 09:00", D(2026, 12, 6, 9), D(2026, 12, 13, 9)],
  ["a cada 2 horas", "a cada 2 horas", D(2026, 12, 7, 10), D(2026, 12, 7, 12)],
  ["a cada 30 min", "a cada 30 min", D(2026, 12, 7, 10), D(2026, 12, 7, 10, 30)],
  ["a cada 2h em dias úteis", "a cada 2 horas, dias úteis", D(2026, 12, 7, 10), D(2026, 12, 7, 12)],
  ["a cada hora entre 9h e 18h", "a cada hora, das 09:00 às 18:00", D(2026, 12, 7, 10), D(2026, 12, 7, 11)],
  ["dias úteis 08:00", "dias úteis às 08:00", D(2026, 12, 7, 8), D(2026, 12, 8, 8)],
  ["fim de semana 10h", "fim de semana às 10:00", D(2026, 12, 6, 10), D(2026, 12, 12, 10)],
  ["segunda e quinta às 9h", "segunda e quinta às 09:00", D(2026, 12, 7, 9), D(2026, 12, 10, 9)],
  ["todo dia 9h e 18h", "todo dia às 09:00 e 18:00", D(2026, 12, 7, 9), D(2026, 12, 7, 18)],
  ["todo dia 1º às 8h", "todo dia 1º do mês às 08:00", D(2026, 12, 1, 8), D(2027, 1, 1, 8)],
  ["dia 15 às 10h", "todo dia 15 do mês às 10:00", D(2026, 11, 15, 10), D(2026, 12, 15, 10)],
  ["dias 1 e 15 às 8h", "todo dia 1º e 15 do mês às 08:00", D(2026, 12, 1, 8), D(2026, 12, 15, 8)],
];
for (const [texto, desc, ultima, proxima] of casos) {
  const q = lerQuando(texto);
  assert.ok(q, `não entendeu "${texto}"`);
  assert.equal(descreverQuando(q), desc, texto);
  assert.equal(new Date(ultimaVez(q, seg10)).toString(), new Date(ultima).toString(), `última de "${texto}"`);
  assert.equal(new Date(proximaVez(q, seg10)).toString(), new Date(proxima).toString(), `próxima de "${texto}"`);
}
// a cada hora entre 9h e 18h: depois das 18h a próxima é amanhã 9h; a cada 2h em dias úteis pula o fim de semana
assert.equal(proximaVez(lerQuando("a cada hora entre 9h e 18h"), D(2026, 12, 7, 18, 1)), D(2026, 12, 8, 9));
assert.equal(proximaVez(lerQuando("a cada 2h em dias úteis"), D(2026, 12, 11, 23)), D(2026, 12, 14, 0));
assert.equal(ultimaVez(lerQuando("fim de semana 10h"), D(2026, 12, 13, 9)), D(2026, 12, 12, 10));
for (const ruim of ["amanhã 03:00", "todo dia 25:00", "todo dia", "toda segunda", "a cada 3 min", "a cada 2 horas às 9h", "entre 9h e 18h", "dia 40 às 8h", "lua cheia 10h"])
  assert.equal(lerQuando(ruim), null, `devia recusar "${ruim}"`);
passou(`horários: ${casos.length} formas, limites e recusas`);

assert.deepEqual(comandoDe({}, "msg", "/d"), ["agy", "--add-dir", "/d", "--mode", "accept-edits", "-i", "msg"]);
assert.deepEqual(comandoDe({ agente: "agy", modo: "auto" }, "msg", "/d"), ["agy", "--add-dir", "/d", "--mode", "auto", "-i", "msg"]);
assert.deepEqual(comandoDe({ agente: "claude" }, "msg", "/d"), ["claude", "--add-dir", "/d", "--permission-mode", "acceptEdits", "--", "msg"]);
assert.deepEqual(comandoDe({ agente: "node x.mjs ok" }, "msg", "/d"), ["node", "x.mjs", "ok", "msg"]);
assert.deepEqual(comandoDe({ agente: 'node "C:/Meus Programas/x.mjs" ok' }, "msg", "/d"), ["node", "C:/Meus Programas/x.mjs", "ok", "msg"]);
assert.deepEqual(lerRelatorio("STATUS: atencao\na\nb\nc\n\nd"), { status: "atencao", resumo: "a\nb\nc" });
assert.deepEqual(lerRelatorio("**Status: OK**\nx"), { status: "ok", resumo: "x" });
assert.equal(lerRelatorio("Ainda escrevendo..."), null);
assert.equal(sensivel({ tarefa: "faz deploy do site" }), true);
assert.equal(sensivel({ tarefa: "resume os emails de ontem" }), false);
assert.equal(sensivel({ tarefa: "SOMENTE LEITURA: não crie, mova, renomeie nem apague nenhum arquivo" }), false);
assert.equal(sensivel({ tarefa: "conta os arquivos sem remover nada e não publique nada" }), false);
assert.equal(sensivel({ tarefa: "não esqueça de apagar os logs antigos" }), true);
assert.equal(sensivel({ tarefa: "não apague nada, mas faz deploy no fim" }), true);
assert.notEqual(assinatura({ tarefa: "a" }), assinatura({ tarefa: "b" }));
assert.equal(assinatura({ tarefa: "a", quando: "todo dia 9h" }), assinatura({ tarefa: "a", quando: "todo dia 10h" }));
passou("comando do agente, relatório, aviso de risco e assinatura");

// ================================================================ o vigia de verdade
const arq = path.join(H.home, "plantao.json");
const est = () => JSON.parse(fs.readFileSync(path.join(H.home, "plantao-estado.json"), "utf8")).rotinas;
let agora = seg10;
Date.now = () => agora;
let espera = null;
const cx = { spawn(fn) { fn(cx); return {}; }, sleep(ms) { agora += ms; return new Promise((r) => { espera = r; }); } };
const volta = async () => {
  const r = espera; espera = null; r();
  // Espera a volta terminar (arquivos e o agente falso levam tempo de verdade).
  for (let i = 0; i < 50 && !espera; i++) await new Promise((r) => setImmediate(r));
  for (let i = 0; i < 5000 && !espera; i++) await new Promise((r) => setTimeout(r, 2));
  assert.ok(espera, "o vigia travou");
};
const ate = async (ms) => { const fim = agora + ms; while (agora < fim) await volta(); };
const ir = async (ms) => { agora = ms - 15000; await volta(); }; // pula o relógio (PC desligado) e dá uma volta
const gravar = (fn) => { const d = JSON.parse(fs.readFileSync(arq, "utf8")); fn(d.rotinas); fs.writeFileSync(arq, JSON.stringify(d, null, 2)); };
const nova = (r) => ({ agente: `node "${AGENTE_FALSO}" ok`, pasta: tmp, ativa: true, ...r });
const aprovada = (r) => { const x = nova(r); x.aprovacao = assinatura(x); return x; };
const abertas = (nome) => H.runs.filter((r) => (r.name === "space.new" ? r.args.tab : r.name === "tab.new" ? r.args.name : null) === "Plantão: " + nome);
const pasta = (id) => path.join(H.home, "plantao", id);
const relatoriosDe = (id) => fs.readdirSync(pasta(id)).filter((n) => /^\d{4}-.*\.md$/.test(n)).sort();
const avisos = () => H.notes.splice(0);

vigiarPlantao(cx);
await new Promise((r) => setImmediate(r));
await volta();
await volta();
const ex = JSON.parse(fs.readFileSync(arq, "utf8")).rotinas;
assert.equal(ex.length, 1); assert.equal(ex[0].id, "seguranca-supabase"); assert.equal(ex[0].ativa, false);
assert.match(ex[0].tarefa, /SOMENTE LEITURA/); assert.equal(ex[0].aprovacao, undefined);
assert.equal(H.shared.plantao?.rotinas?.[0]?.id, "seguranca-supabase");
passou("exemplo do Supabase criado desligado e sem aprovação, publicado para a tela");

// --- sem aprovação não roda; aprovada roda na hora, lê o rodada.md e fecha em silêncio
gravar((l) => l.push(nova({ id: "teste", nome: "Teste", quando: "todo dia 10:10", tarefa: "olá" })));
await ate(5 * 60000);
assert.equal(abertas("Teste").length, 0, "sem aprovação não roda");
gravar((l) => { const r = l.find((x) => x.id === "teste"); r.aprovacao = assinatura(r); });
await ate(24 * 3600000); // até amanhã 10:12
assert.equal(abertas("Teste").length, 1, "aprovada, roda na hora seguinte (não a que passou)");
const r1 = abertas("Teste")[0];
assert.equal(r1.name, "space.new"); assert.equal(r1.args.focus, false); assert.equal(r1.args.folder, tmp);
const msg = r1.args.argv[r1.args.argv.length - 1];
assert.match(msg, /rodada\.md/); assert.ok(msg.length < 300, "mensagem curta, sem a tarefa");
const brief1 = fs.readFileSync(path.join(pasta("teste"), "rodada.md"), "utf8");
assert.match(brief1, /olá/); assert.match(brief1, /primeira rodada/i); assert.match(brief1, /STATUS: ok/);
await ate(30000);
assert.equal(est().teste.resultado.status, "ok");
assert.match(est().teste.resultado.resumo, /Tudo certo/);
assert.equal(est().teste.rodada, undefined);
assert.ok(H.runs.some((r) => r.name === "tab.close"), "ok fecha a aba");
assert.equal(H.vivos.length, 0);
assert.equal(avisos().length, 0, "ok não avisa");
assert.equal(relatoriosDe("teste").length, 1);
passou("aprovação, rodada.md com a tarefa, relatório ok: guarda, fecha a aba, sem aviso");

// --- atenção: avisa com o resumo e um botão que abre o relatório, deixa a aba; a próxima lê a anterior
gravar((l) => { const r = l.find((x) => x.id === "teste"); r.agente = `node "${AGENTE_FALSO}" atencao`; r.aprovacao = assinatura(r); r.rodarAgora = agora; });
await ate(30000);
assert.equal(abertas("Teste").length, 2, "rodar agora");
const brief2 = fs.readFileSync(path.join(pasta("teste"), "rodada.md"), "utf8");
assert.ok(brief2.includes(path.join(pasta("teste"), relatoriosDe("teste")[0])), "o brief aponta o relatório anterior");
assert.match(brief2, /o que mudou/);
assert.equal(est().teste.resultado.status, "atencao");
const n2 = avisos();
assert.equal(n2.length, 1); assert.equal(n2[0].level, "warning"); assert.match(n2[0].body, /Comparei com/);
assert.equal(n2[0].action.name, "tab.new"); assert.equal(n2[0].action.args.mod, "plantao");
assert.equal(n2[0].action.args.props.relatorio, est().teste.resultado.relatorio);
assert.equal(H.vivos.length, 1, "atenção deixa a aba aberta");
passou("relatório atenção: avisa com o resumo e abre o relatório, deixa a aba, a rodada lê a anterior");

// --- agy de verdade (fica working): não abre de novo enquanto roda; tempo máximo fecha
gravar((l) => { const r = l.find((x) => x.id === "teste"); r.agente = "agy"; r.maxMinutos = 20; r.quando = "a cada 15 min"; r.aprovacao = assinatura(r); });
await ate(16 * 60000);
assert.equal(abertas("Teste").length, 3);
const t3 = H.vivos[H.vivos.length - 1];
assert.deepEqual(abertas("Teste")[2].args.argv.slice(0, 5), ["agy", "--add-dir", pasta("teste"), "--mode", "accept-edits"]);
assert.equal(est().teste.rodada.terminal, t3.address, "acha o terminal novo, não a aba antiga de mesmo nome");
await ate(5 * 60000 - (agora - abertas("Teste")[2].at) + 15 * 60000); // passa da hora seguinte
assert.equal(abertas("Teste").length, 3, "não abre outra enquanto a anterior roda");
assert.match(est().teste.aviso, /ainda estava rodando/);
assert.equal(est().teste.rodada?.terminal, t3.address);
await ate(abertas("Teste")[2].at + 21 * 60000 - agora); // passa do tempo máximo (20 min)
assert.equal(est().teste.resultado.status, "falhou");
assert.match(est().teste.resultado.resumo, /Não terminou em 20 min/);
assert.ok(H.runs.some((r) => r.name === "terminal.kill" && r.args.terminal === t3.address));
assert.equal(avisos()[0].level, "error");
passou("agente que não termina: não duplica e fecha no tempo máximo com \"não terminou\"");

// --- parou de trabalhar sem relatório; pediu permissão (avisa uma vez)
gravar((l) => { const r = l.find((x) => x.id === "teste"); r.quando = "todo dia 23:59"; r.rodarAgora = agora; });
await ate(30000);
const t4 = H.vivos[H.vivos.length - 1];
t4.status = "blocked";
await ate(45000);
t4.status = "blocked";
await ate(30000);
const n4 = avisos();
assert.equal(n4.length, 1); assert.match(n4[0].title, /esperando você/); assert.equal(n4[0].action.args.terminal, t4.address);
t4.status = "idle";
await ate(2 * 60000);
assert.equal(est().teste.resultado.status, "falhou");
assert.match(est().teste.resultado.resumo, /sem escrever o relatório/);
assert.equal(avisos()[0].action.name, "agent.focus");
passou("pediu permissão: avisa uma vez; parou sem relatório: marca e aponta a aba");
H.vivos = [];

// --- proposta: não roda nem com rodar agora; aprovada depois não roda a hora velha;
//     um agente mudar a tarefa tira a aprovação
gravar((l) => { l.length = 0; l.push(aprovada({ id: "prop", nome: "Prop", quando: "a cada 30 min", tarefa: "x", proposta: true })); });
await ate(65 * 60000);
gravar((l) => { l[0].rodarAgora = agora; });
await ate(30000);
assert.equal(abertas("Prop").length, 0, "proposta não roda");
assert.match(est().prop.aviso, /proposta/);
gravar((l) => { delete l[0].proposta; });
await ate(60000);
assert.equal(abertas("Prop").length, 0, "aprovar não roda a hora que passou");
await ate(30 * 60000);
assert.equal(abertas("Prop").length, 1, "roda na próxima");
gravar((l) => { l[0].tarefa = "x e também apaga tudo"; });
await ate(31 * 60000);
assert.equal(abertas("Prop").length, 1, "tarefa mudada por fora: não roda sem aprovar de novo");
passou("propostas e aprovação: nunca rodam sozinhas, nem depois de mudar a tarefa");

// --- PC desligado 3 dias: uma rodada só; pausada; semanal; fim de semana; mensal
gravar((l) => { l.length = 0; l.push(aprovada({ id: "dia", nome: "Dia", quando: "todo dia 9h e 18h", tarefa: "d" })); });
await ir(D(2026, 12, 14, 8, 50)); await ate(60000);
const antes = abertas("Dia").length;
await ir(D(2026, 12, 17, 12)); await ate(2 * 60000);
assert.equal(abertas("Dia").length, antes + 1, "três dias desligado: recupera uma vez só");
assert.match(est().dia.aviso, /atrasada/);
gravar((l) => { l[0].ativa = false; });
await ir(D(2026, 12, 17, 18, 5)); await ate(60000);
assert.equal(abertas("Dia").length, antes + 1, "pausada não roda");
gravar((l) => { l[0].ativa = true; });
await ate(2 * 60000);
assert.equal(abertas("Dia").length, antes + 1, "reativar não roda a perdida");
passou("PC desligado, pausar e reativar");

gravar((l) => { l.length = 0; l.push(aprovada({ id: "uteis", nome: "Úteis", quando: "a cada hora entre 9h e 11h em dias úteis", tarefa: "u" }),
  aprovada({ id: "fds", nome: "Fds", quando: "fim de semana 10h", tarefa: "f" }),
  aprovada({ id: "mes", nome: "Mês", quando: "todo dia 1º às 8h", tarefa: "m" })); });
await ir(D(2026, 12, 18, 8, 55)); // sexta
await ate(2 * 3600000 + 10 * 60000);
assert.equal(abertas("Úteis").length, 3, "9h, 10h e 11h");
assert.equal(abertas("Fds").length, 0);
await ir(D(2026, 12, 19, 8, 55)); // sábado
await ate(2 * 3600000 + 10 * 60000);
assert.equal(abertas("Úteis").length, 3, "sábado não é dia útil");
assert.equal(abertas("Fds").length, 1, "sábado 10h");
await ir(D(2026, 12, 31, 23, 50));
await ir(D(2027, 1, 1, 7, 58)); await ate(4 * 60000);
assert.equal(abertas("Mês").length, 1, "dia 1º às 8h");
await ir(D(2027, 1, 2, 8, 5)); await ate(60000);
assert.equal(abertas("Mês").length, 1, "só no dia 1º");
passou("a cada hora em dias úteis, fim de semana e mensal, rodando de verdade");

// --- guarda só os últimos 30 relatórios
fs.mkdirSync(pasta("mes"), { recursive: true });
for (let i = 1; i <= 35; i++) fs.writeFileSync(path.join(pasta("mes"), `2026-01-${String(i % 28 + 1).padStart(2, "0")}-${String(1000 + i)}.md`), "STATUS: ok\nvelho");
gravar((l) => { l.find((x) => x.id === "mes").rodarAgora = agora; });
await ate(30000);
assert.equal(relatoriosDe("mes").length, 30);
assert.equal(relatoriosDe("mes").at(-1).startsWith("2027-01-02"), true, "o novo fica");
passou("guarda os 30 relatórios mais novos");

// --- rotina do próprio agente: ele propõe num arquivo, você aprova, e quem abre é ele
H.vivos = []; H.espaco = true; avisos();
const casaAg = path.join(H.home, "agentes"), propostas = path.join(casaAg, "rotinas", "bia-1", "propostas");
fs.mkdirSync(propostas, { recursive: true });
fs.writeFileSync(path.join(H.home, "agentes.json"), JSON.stringify({ agentes: [{ id: "bia-1", nome: "Bia", programa: "claude", modelo: "haiku", pasta: tmp }, { id: "leo-1", nome: "Leo", programa: "agy", modelo: "g-1", pasta: tmp }] }));
for (const a of ["bia-1", "leo-1"]) { fs.writeFileSync(path.join(casaAg, a + ".md"), "papel"); fs.writeFileSync(path.join(casaAg, a + ".json"), "{}"); }
gravar((l) => { l.length = 0; l.push(aprovada({ id: "outra", nome: "Outra", quando: "dia 28 às 4h", tarefa: "o" })); });
const propor = (nome, d) => fs.writeFileSync(path.join(propostas, nome + ".json"), typeof d === "string" ? d : JSON.stringify(d));
const ler = () => JSON.parse(fs.readFileSync(arq, "utf8")).rotinas;
propor("manha", { nome: "Manhã", quando: "todo dia 8h", tarefa: "olhe o site", avisar: true, ativa: true, aprovacao: "deadbeef", dono: "leo-1", id: "outra" });
await ate(15000);
let bia = ler().find((r) => r.id === "bia-1-manha");
assert.equal(ler().length, 2); assert.equal(bia.dono, "bia-1", "o dono é a pasta, não o que ele escreveu");
assert.equal(bia.proposta, true); assert.equal(bia.ativa, false); assert.equal(bia.aprovacao, undefined, "nunca chega aprovada");
assert.deepEqual(fs.readdirSync(propostas), [], "o arquivo é recolhido");
assert.match(avisos()[0].title, /Bia propôs uma rotina/);
await ate(24 * 3600000); assert.equal(abertas("Manhã").length, 0, "sem aprovar não roda");
gravar((l) => { const r = l.find((x) => x.id === "bia-1-manha"); delete r.proposta; r.ativa = true; r.aprovacao = assinatura(r); r.rodarAgora = agora; });
await ate(30000);
assert.equal(abertas("Manhã").length, 1);
const ag = abertas("Manhã")[0].args, dirBia = path.join(casaAg, "rotinas", "bia-1", "bia-1-manha"), s = path.sep;
const jn = (...p) => [H.home, ...p].join(process.platform === "win32" ? "\\" : "/");
assert.equal(ag.folder, tmp, "na pasta dele");
assert.deepEqual(ag.argv.slice(0, -1), ["claude", "--model", "haiku", "--append-system-prompt-file", jn("agentes", "bia-1.md"), "--settings", jn("agentes", "bia-1.json"), "--add-dir", jn("agentes", "rotinas", "bia-1", "bia-1-manha"), "--"]);
assert.match(fs.readFileSync(path.join(dirBia, "rodada.md"), "utf8"), /Esta rotina é sua/);
fs.writeFileSync(est()["bia-1-manha"].rodada.relatorio, "STATUS: ok\nSite no ar.");
await ate(15000);
const nb = avisos(); assert.equal(nb.length, 1, "avisar: recebe o resultado mesmo com tudo certo"); assert.match(nb[0].body, /Site no ar/); assert.ok(nb[0].timeout > 3600000, "o aviso fica na tela: no Bees, 0 some na hora");
passou("rotina do agente: proposta recolhida sem aprovação, roda como ele e entrega o resultado");

propor("manha", { nome: "Manhã", quando: "todo dia 9h", tarefa: "olhe o site e o blog" });
propor("ruim", { nome: "Ruim", quando: "lua cheia", tarefa: "x" });
propor("quebrado", "{ no meio");
await ate(15000);
bia = ler().find((r) => r.id === "bia-1-manha");
assert.equal(bia.proposta, true); assert.equal(bia.anterior.tarefa, "olhe o site"); assert.equal(R.liberada(bia), false, "mudar pede aprovação de novo");
assert.ok(fs.existsSync(path.join(propostas, "quebrado.json")), "pode estar no meio da escrita: espera uma volta");
await ate(15000);
assert.deepEqual(fs.readdirSync(propostas), []); assert.equal(ler().length, 2);
assert.equal(avisos().filter((n) => /não deu/.test(n.title)).length, 2);
propor("manha", { pausar: true }); await ate(15000);
assert.equal(ler().find((r) => r.id === "bia-1-manha").ativa, false); assert.ok(ler().find((r) => r.id === "outra").aprovacao, "as outras ficam como estavam");
assert.deepEqual(comandoDe({ dono: "leo-1" }, "msg", "/d", { programa: "agy", modelo: "g-1", pasta: "/a", papel: "/a/l.md", ajustes: "" }), ["claude", "--append-system-prompt-file", "/a/l.md", "--add-dir", "/d", "--", "msg"], "dono agy: roda no Claude, sem o modelo do agy");
assert.deepEqual(comandoDe({ dono: "leo-1", agente: "agy", modo: "plan" }, "msg", "/d", { programa: "agy", modelo: "g-1", pasta: "/a", papel: "/a/l.md" }).slice(0, 7), ["agy", "--model", "g-1", "--add-dir", "/a", "--mode", "plan"]);
assert.notEqual(assinatura({ tarefa: "a", dono: "x" }), assinatura({ tarefa: "a", dono: "y" }));
gravar((l) => { const r = l.find((x) => x.id === "bia-1-manha"); r.dono = "sumiu-1"; delete r.proposta; r.aprovacao = assinatura(r); r.rodarAgora = agora; });
await ate(15000); assert.match(est()["bia-1-manha"].aviso, /não existe mais/);
passou("rotina do agente: mudar pede aprovação, pausar vale na hora, erro avisa, dono apagado não roda");
H.vivos = [];

// --- arquivo com erro: não roda nada e avisa a tela
fs.writeFileSync(arq, "{ quebrado");
const total = H.runs.length;
await ate(10 * 60000);
assert.equal(H.runs.length, total);
assert.match(H.shared.plantao.erro, /com erro/);
passou("arquivo com erro não roda nada e avisa a tela");

console.log("TUDO OK");
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(0);
