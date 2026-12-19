// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// node --test escritorio-local/fluxos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarEntrega } from "./entrega.mjs";
import { criarFluxos } from "./fluxos.mjs";
import { criarTimes, recadoCurto } from "./times.mjs";

function mundo(t) {
  const casa = mkdtempSync(join(tmpdir(), "bees-fluxos-")); t.after(() => rmSync(casa, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const m = { hora: 1000, recados: [], paradas: [], respostas: new Map(), ags: new Map(["iara", "nina", "caio"].map((n, i) => [n, { address: "t" + i, estado: "idle", cara: "", perguntando: false }])) };
  const nomes = { iara: "Iara", nina: "Nina", caio: "Caio" }, por = (a) => [...m.ags].find(([, x]) => x.address === a);
  const w = {
    avisar() {}, achar: (k) => m.ags.get(k) || null, conhecer: (k) => nomes[k] ? { nome: nomes[k], papel: "", cara: "" } : null, async abrir() {},
    async mandar(a, texto) { const [k, x] = por(a); m.recados.push({ quem: k, texto, id: texto.match(/#([0-9a-f]{8})/)?.[1] }); x.estado = "working"; },
    async interromper(a) { m.paradas.push(por(a)[0]); por(a)[1].estado = "idle"; }, arquivo: () => null,
    async resposta(a, id) { return m.respostas.get(id) || { chegou: true }; },
  };
  m.novo = () => { const agora = () => m.hora, entrega = criarEntrega({ mundo: w, agora }); m.times = criarTimes({ casa, mundo: w, agora, entrega }); m.f = criarFluxos({ casa, mundo: w, agora, entrega }); };
  m.novo(); m.casa = casa;
  m.passa = async (ms = 2000) => { m.hora += ms; await m.f.andar(); await m.times.andar(); };
  m.responder = async (quem, x) => { const r = m.recados.findLast((y) => y.quem === quem); m.respostas.set(r.id, typeof x === "string" ? { chegou: true, texto: x } : x); m.ags.get(quem).estado = "done"; await m.passa(); await m.passa(); };
  m.sit = (id) => m.f.resumo().find((x) => x.id === id).situacao;
  return m;
}
const ag = (...p) => ({ tipo: "agente", partes: p.map(([quem, texto]) => ({ quem, texto })) }), voce = (texto = "Está bom?") => ({ tipo: "voce", texto });
const post = (m, etapas = [ag(["iara", "escreva"]), voce(), ag(["nina", "revise"])]) => m.f.criar({ nome: "Post", etapas }).id;

test("anda, para em você e só segue com a aprovação", async (t) => {
  const m = mundo(t), id = post(m);
  m.f.rodar({ fluxo: id, pedido: "sobre abelhas" }); await m.passa();
  assert.equal(m.recados.length, 1); assert.match(m.recados[0].texto, /etapa 1 de 3[\s\S]*sobre abelhas[\s\S]*a pessoa confere/); assert.deepEqual(recadoCurto(m.recados[0].texto), { time: "Post", fluxo: true, texto: "escreva" });
  await m.responder("iara", "Era uma vez"); assert.equal(m.sit(id).estado, "sua");
  for (let i = 0; i < 5; i++) await m.passa(3600000);
  assert.equal(m.recados.length, 1, "nada anda sem você"); assert.match(m.f.resumo()[0].previa, /Era uma vez/);
  const { vez } = m.sit(id); m.f.responder({ fluxo: id, vez, acao: "aprovar", nota: "capricha no título" }); await m.passa();
  assert.equal(m.recados[1].quem, "nina"); assert.match(m.recados[1].texto, /Iara entregou ---\nEra uma vez[\s\S]*aprovou e disse: capricha no título/);
  assert.throws(() => m.f.responder({ fluxo: id, vez, acao: "aprovar" }), /já andou/);
  await m.responder("nina", "revisado"); assert.equal(m.sit(id).estado, "pronto");
  m.f.rodar({ fluxo: id, pedido: "" }); assert.equal(m.f.ver({ fluxo: id }).historico[0].resultado[0].texto, "revisado");
});
test("pedir mudança volta para o agente, com a versão dele e o comentário", async (t) => {
  const m = mundo(t), id = post(m); m.f.rodar({ fluxo: id }); await m.passa(); await m.responder("iara", "v1");
  const v1 = m.sit(id).vez; assert.throws(() => m.f.responder({ fluxo: id, vez: v1, acao: "mudar" }), /Escreva o que/);
  m.f.responder({ fluxo: id, vez: v1, acao: "mudar", nota: "mais curto" }); await m.passa();
  assert.equal(m.recados.length, 2); assert.match(m.recados[1].texto, /entregou:\nv1[\s\S]*pediu mudança:\nmais curto/);
  await m.responder("iara", "v2"); assert.equal(m.sit(id).estado, "sua"); assert.notEqual(m.sit(id).vez, v1);
  assert.throws(() => m.f.responder({ fluxo: id, vez: v1, acao: "aprovar" }), /já andou/, "clique velho não aprova a versão nova");
  m.f.responder({ fluxo: id, vez: m.sit(id).vez, acao: "aprovar" }); await m.passa(); assert.match(m.recados[2].texto, /entregou ---\nv2/); assert.doesNotMatch(m.recados[2].texto, /v1/);
});
test("dois ao mesmo tempo; a mudança pode ser só de um", async (t) => {
  const m = mundo(t), id = post(m, [ag(["iara", "texto"], ["caio", "dados"]), voce(), ag(["nina", "junte"])]); m.f.rodar({ fluxo: id }); await m.passa();
  assert.deepEqual(m.recados.map((r) => r.quem), ["iara", "caio"]); await m.responder("iara", "T"); assert.equal(m.sit(id).estado, "andando"); await m.responder("caio", "D"); assert.equal(m.sit(id).estado, "sua");
  const p = m.f.ver({ fluxo: id }).rodada.etapas[0].partes.find((x) => x.nome === "Caio"); m.f.responder({ fluxo: id, vez: m.sit(id).vez, acao: "mudar", nota: "fonte?", parte: p.id }); await m.passa();
  assert.equal(m.recados.length, 3); assert.equal(m.recados[2].quem, "caio"); await m.responder("caio", "D2"); m.f.responder({ fluxo: id, vez: m.sit(id).vez, acao: "aprovar" }); await m.passa();
  assert.match(m.recados[3].texto, /Iara entregou ---\nT[\s\S]*Caio entregou ---\nD2/);
});
test("falha espera você: tentar de novo ou seguir sem", async (t) => {
  const m = mundo(t), id = post(m, [ag(["iara", "a"]), ag(["nina", "b"])]); m.f.rodar({ fluxo: id }); await m.passa(); await m.responder("iara", { chegou: true, falha: "bateu no limite" });
  assert.equal(m.sit(id).estado, "erro"); assert.match(m.sit(id).texto, /Iara bateu no limite/); await m.passa(9e6); assert.equal(m.recados.length, 1);
  m.f.responder({ fluxo: id, vez: m.sit(id).vez, acao: "denovo" }); await m.passa(); assert.equal(m.recados.length, 2); await m.responder("iara", { chegou: true, falha: "bateu no limite" });
  m.f.responder({ fluxo: id, vez: m.sit(id).vez, acao: "seguir" }); await m.passa(); assert.match(m.recados[2].texto, /Iara não entregou/);
});
test("parar interrompe quem trabalha e nada segue", async (t) => {
  const m = mundo(t), id = post(m); m.f.rodar({ fluxo: id }); await m.passa(); assert.throws(() => m.f.rodar({ fluxo: id }), /já está rodando/); assert.throws(() => m.f.apagar({ fluxo: id }), /Pare antes/);
  await m.passa(); m.f.parar({ fluxo: id }); await m.passa(); assert.deepEqual(m.paradas, ["iara"]); assert.equal(m.sit(id).estado, "parado"); await m.passa(60000); assert.equal(m.recados.length, 1);
  m.f.apagar({ fluxo: id }); assert.deepEqual(readdirSync(join(m.casa, "fluxos")), []);
});
test("time e fluxo não usam o mesmo agente ao mesmo tempo", async (t) => {
  const m = mundo(t), id = post(m), time = m.times.criar({ nome: "T", membros: ["iara", "caio"] }).id; m.times.enviar({ time, texto: "x" }); await m.times.andar(); m.ags.get("iara").estado = "done";
  m.respostas.set(m.recados[0].id, { chegou: true }); m.f.rodar({ fluxo: id }); await m.f.andar(); assert.equal(m.recados.length, 1); await m.responder("iara", "ok"); await m.passa(); assert.equal(m.recados.length, 2);
});
test("continua depois de reiniciar, e mudar o fluxo não mexe na rodada", async (t) => {
  const m = mundo(t), id = post(m); m.f.rodar({ fluxo: id }); await m.passa(); m.f.mudar({ fluxo: id, nome: "Post", etapas: [ag(["caio", "outra coisa"])] });
  m.novo(); await m.responder("iara", "v1"); m.novo(); assert.equal(m.sit(id).estado, "sua"); m.f.responder({ fluxo: id, vez: m.sit(id).vez, acao: "aprovar" }); await m.passa(); assert.equal(m.recados.at(-1).quem, "nina");
});
test("regras de montar", (t) => {
  const m = mundo(t), erro = (etapas, re, nome = "N") => assert.throws(() => m.f.criar({ nome, etapas }), re);
  erro([], /pelo menos uma/); erro([voce()], /Antes de você/); erro([ag(["iara", "a"]), voce(), voce()], /Antes de você/); erro([ag(["iara", ""])], /Diga o que Iara/); erro([ag(["zé", "a"])], /Escolha um agente/); erro([ag(["iara", "a"], ["iara", "b"])], /duas vezes/); erro([ag(["iara", "a"])], /nome/, " ");
  post(m); erro([ag(["iara", "a"])], /Já existe/, "pôst"); assert.throws(() => m.f.ver({ fluxo: "../x" }), /não existe/);
});
