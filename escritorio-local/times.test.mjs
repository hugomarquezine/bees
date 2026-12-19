// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// node --test escritorio-local/times.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarTimes, lerPassagens, marca, recadoCurto } from "./times.mjs";

// Um mundo de mentira: três agentes, relógio na mão, e `responder` faz o papel do programa.
function mundo(t, { agy = [], fechados = [] } = {}) {
  const casa = mkdtempSync(join(tmpdir(), "bees-times-")); t.after(() => rmSync(casa, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const m = { casa, hora: 1000, recados: [], paradas: [], abertos: [], respostas: new Map(), ags: new Map() };
  for (const [i, n] of ["Bento", "Nina", "Caio"].entries()) if (!fechados.includes(n)) m.ags.set(n.toLowerCase(), { address: "t" + (i + 1), estado: "idle", cara: "", perguntando: false });
  const nomes = { bento: "Bento", nina: "Nina", caio: "Caio" };
  const porAddr = (a) => [...m.ags].find(([, x]) => x.address === a);
  m.mundo = {
    avisar() {}, achar: (k) => m.ags.get(k) || null, conhecer: (k) => nomes[k] ? { nome: nomes[k], papel: "", cara: "" } : null,
    async abrir(k) { m.abertos.push(k); },
    async mandar(a, texto) { const [k, x] = porAddr(a); m.recados.push({ quem: k, texto, id: texto.match(/#([0-9a-f]{8})/)?.[1] }); x.estado = "working"; },
    async interromper(a) { m.paradas.push(porAddr(a)[0]); porAddr(a)[1].estado = "idle"; },
    arquivo: (k, id) => agy.includes(k) ? `C:/x/${id}.md` : null,
    async resposta(a, id) { return m.respostas.get(id) || { chegou: m.recados.some((r) => r.id === id) }; },
  };
  m.novo = () => criarTimes({ casa, mundo: m.mundo, agora: () => m.hora });
  m.times = m.novo();
  m.passa = async (ms = 2000) => { m.hora += ms; await m.times.andar(); };
  m.responder = async (quem, texto) => { const r = m.recados.findLast((x) => x.quem === quem); m.respostas.set(r.id, { chegou: true, texto }); m.ags.get(quem).estado = "done"; await m.passa(); await m.passa(); };
  m.canal = (id) => m.times.conversa({ time: id }).mensagens.map((x) => `${x.nome}${x.paraNome ? ">" + x.paraNome : ""} ${x.tipo}: ${x.texto}`);
  return m;
}
const time = (m, extra = {}) => m.times.criar({ nome: "Site", membros: ["bento", "nina", "caio"], ...extra }).id;

test("lê as passagens e ignora nome que não é do time", () => {
  const r = lerPassagens("Vou dividir.\n**PASSAR PARA Nina:** revise o texto\ncom calma\n- PASSAR PARA caio: pesquise\nPASSAR PARA Zé: nada", ["Nina", "Caio"]);
  assert.equal(r.fala, "Vou dividir.");
  assert.deepEqual(r.partes.map((p) => p.nome), ["Nina", "Caio"]);
  assert.equal(r.partes[0].texto, "revise o texto\ncom calma");
});
test("pedido simples: quem coordena responde e acabou", async (t) => {
  const m = mundo(t), id = time(m);
  m.times.enviar({ time: id, texto: "oi" }); await m.passa();
  assert.equal(m.recados.length, 1); assert.equal(m.recados[0].quem, "bento");
  assert.ok(m.recados[0].texto.startsWith(marca(m.recados[0].id))); assert.deepEqual(recadoCurto(m.recados[0].texto), { time: "Site", texto: "oi" });
  await m.responder("bento", "olá");
  assert.deepEqual(m.canal(id), ["Você>Bento fala: oi", "Bento fala: olá"]);
  assert.equal(m.times.resumo()[0].pedidos.length, 0);
});
test("passa duas partes, mostra 1 de 2, junta no resultado final", async (t) => {
  const m = mundo(t), id = time(m);
  m.times.enviar({ time: id, texto: "faz a página" }); await m.passa();
  await m.responder("bento", "Divido.\nPASSAR PARA Nina: revise\nPASSAR PARA Caio: pesquise");
  assert.deepEqual(m.recados.slice(1).map((r) => r.quem), ["nina", "caio"]);
  await m.responder("nina", "revisado");
  let p = m.times.resumo()[0].pedidos[0]; assert.equal(`${p.prontas}/${p.total}`, "1/2"); assert.equal(m.recados.length, 3);
  await m.responder("caio", "achei");
  const volta = m.recados.at(-1); assert.equal(volta.quem, "bento"); assert.match(volta.texto, /Nina respondeu ---\nrevisado/); assert.match(volta.texto, /Caio respondeu ---\nachei/);
  await m.responder("bento", "pronto, juntei");
  assert.equal(m.canal(id).at(-1), "Bento final: pronto, juntei"); assert.equal(m.times.resumo()[0].pedidos.length, 0);
});
test("parar uma parte: o time segue sem ela; parar tudo interrompe quem trabalha", async (t) => {
  const m = mundo(t), id = time(m);
  m.times.enviar({ time: id, texto: "x" }); await m.passa();
  await m.responder("bento", "PASSAR PARA Nina: a\nPASSAR PARA Caio: b");
  const p = m.times.resumo()[0].pedidos[0];
  await m.times.parar({ time: id, pedido: p.id, parte: p.partes[0].id }); assert.deepEqual(m.paradas, ["nina"]);
  await m.responder("caio", "feito"); assert.match(m.recados.at(-1).texto, /Nina não fez: a pessoa parou/);
  await m.times.parar({ time: id, pedido: p.id }); assert.deepEqual(m.paradas, ["nina", "bento"]);
  await m.passa(); assert.equal(m.times.resumo()[0].pedidos.length, 0); assert.match(m.canal(id).at(-1), /Você parou este pedido/);
});
test("agente ocupado, perguntando ou em outro time: espera a vez", async (t) => {
  const m = mundo(t), a = time(m), b = time(m, { nome: "Blog", coordena: "bento" });
  m.ags.get("bento").estado = "working"; m.times.enviar({ time: a, texto: "1" }); m.times.enviar({ time: b, texto: "2" }); await m.passa();
  assert.equal(m.recados.length, 0);
  m.ags.get("bento").estado = "idle"; await m.passa(); await m.passa(); assert.equal(m.recados.length, 1);
  m.ags.get("bento").estado = "done"; m.ags.get("bento").perguntando = true; await m.passa(60000); assert.equal(m.recados.length, 1); assert.equal(m.times.resumo().flatMap((x) => x.pedidos)[0].vez.estado, "pergunta");
  m.ags.get("bento").perguntando = false; await m.responder("bento", "r"); await m.passa(); assert.equal(m.recados.length, 2);
});
test("fala direto com @Nome e recusa nome de fora", async (t) => {
  const m = mundo(t), id = time(m);
  assert.deepEqual(m.times.enviar({ time: id, texto: "@nina, olha isso" }), { para: "Nina" });
  assert.throws(() => m.times.enviar({ time: id, texto: "@Zé oi" }), /Não achei/); assert.throws(() => m.times.enviar({ time: id, texto: "@Nina" }), /depois do nome/);
  await m.passa(); await m.responder("nina", "vi"); m.times.enviar({ time: id, texto: "e aí?" }); await m.passa();
  assert.match(m.recados.at(-1).texto, /- A pessoa para Nina: @nina, olha isso\n- Nina: vi/);
});
test("abre quem está fechado, espera assentar; se não abrir, avisa no canal", async (t) => {
  const m = mundo(t, { fechados: ["Bento"] }), id = time(m);
  m.times.enviar({ time: id, texto: "x" }); await m.passa(); assert.deepEqual(m.abertos, ["bento"]);
  m.ags.set("bento", { address: "t1", estado: "idle" }); await m.passa(); assert.equal(m.recados.length, 0); await m.passa(5000); assert.equal(m.recados.length, 1);
  await m.responder("bento", "ok"); m.ags.delete("bento"); m.times.enviar({ time: id, texto: "y" }); await m.passa(); await m.passa(130000); assert.match(m.canal(id).at(-1), /não abriu a tempo/);
});
test("agy que esquece o arquivo ganha um lembrete, e falha só depois", async (t) => {
  const m = mundo(t, { agy: ["bento"] }), id = time(m);
  m.mundo.resposta = async () => null;
  m.times.enviar({ time: id, texto: "x" }); await m.passa(); await m.passa(); m.ags.get("bento").estado = "done"; await m.passa(); await m.passa(13000);
  assert.match(m.recados.at(-1).texto, /Faltou escrever a resposta no arquivo/);
  await m.passa(); m.ags.get("bento").estado = "done"; await m.passa(); await m.passa(13000); assert.match(m.canal(id).at(-1), /sem escrever uma resposta/);
});
test("agente fechado no meio e recado perdido", async (t) => {
  const m = mundo(t), id = time(m);
  m.times.enviar({ time: id, texto: "x" }); await m.passa(); m.ags.get("bento").estado = "idle"; m.recados[0].id = "outro";
  await m.passa(); await m.passa(31000); await m.passa(); assert.equal(m.recados.length, 2);
  await m.passa(); m.ags.delete("bento"); await m.passa(); await m.passa(9000); assert.match(m.canal(id).at(-1), /fechou antes de terminar/);
});
test("continua de onde parou quando a ponte reinicia", async (t) => {
  const m = mundo(t), id = time(m);
  m.times.enviar({ time: id, texto: "x" }); await m.passa(); m.times = m.novo(); await m.responder("bento", "voltei");
  assert.equal(m.recados.length, 1); assert.equal(m.canal(id).at(-1), "Bento fala: voltei");
});
test("limite de uso vira aviso, não resposta", async (t) => {
  const m = mundo(t), id = time(m);
  m.times.enviar({ time: id, texto: "x" }); await m.passa(); m.respostas.set(m.recados[0].id, { chegou: true, falha: "bateu no limite" }); m.ags.get("bento").estado = "error"; await m.passa();
  assert.equal(m.canal(id).at(-1), "Bento aviso: Bento bateu no limite."); assert.equal(m.times.resumo()[0].pedidos.length, 0);
});
test("regras de criar, mudar, limpar e apagar", async (t) => {
  const m = mundo(t), id = time(m);
  assert.throws(() => time(m), /Já existe/); assert.throws(() => time(m, { nome: "B", membros: ["bento"] }), /pelo menos dois/); assert.throws(() => time(m, { nome: "B", membros: ["bento", "x"] }), /Não achei/);
  m.times.enviar({ time: id, texto: "x" }); await m.passa();
  assert.throws(() => m.times.limpar({ time: id }), /trabalhando/); assert.throws(() => m.times.mudar({ time: id, nome: "Site", membros: ["nina", "caio"] }), /ainda está trabalhando/);
  await m.responder("bento", "ok"); m.times.mudar({ time: id, nome: "Site 2", membros: ["nina", "caio"] }); assert.equal(m.times.conversa({ time: id }).coordena, "nina");
  m.times.limpar({ time: id }); assert.deepEqual(m.canal(id), []); m.times.apagar({ time: id }); assert.deepEqual(readdirSync(join(m.casa, "times")), []);
  assert.throws(() => m.times.conversa({ time: "../x" }), /não existe/);
});
