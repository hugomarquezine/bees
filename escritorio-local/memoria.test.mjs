import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { esquecer, itens, lembrar } from "./memoria.mjs";
import { ajustesDoClaude, comando, textoDaMemoria } from "../defaults/mods/novo-agente/modelos.js";

const arquivo = (t) => { const d = mkdtempSync(join(tmpdir(), "bees-memoria-")); t.after(() => rmSync(d, { recursive: true, force: true, maxRetries: 5 })); return join(d, "memoria", "bento.md"); };
test("sem arquivo, a memória está vazia; ensinar cria", (t) => {
  const a = arquivo(t); assert.deepEqual(itens(a), []);
  lembrar(a, { texto: "  usa\nponto   e vírgula " }); lembrar(a, { texto: "usa ponto e vírgula" });
  assert.equal(readFileSync(a, "utf8"), "- usa ponto e vírgula\n");
  assert.throws(() => lembrar(a, { texto: "  " }), /Escreva/);
});
test("esquecer tira só aquela linha e desfazer devolve como era", (t) => {
  const a = arquivo(t); lembrar(a, { texto: "um" });
  writeFileSync(a, "# Projeto\r\n* um\r\n\r\n- dois\r\n");
  assert.deepEqual(itens(a).map((x) => [x.texto, x.titulo]), [["Projeto", true], ["um", false], ["dois", false]]);
  esquecer(a, "* um"); assert.throws(() => esquecer(a, "* um"), /já mudou/);
  assert.deepEqual(itens(a).map((x) => x.texto), ["Projeto", "dois"]);
  lembrar(a, { linha: "* um" }); assert.equal(itens(a).at(-1).linha, "* um");
});
test("tem limite", (t) => { const a = arquivo(t); for (let i = 0; i < 60; i++) lembrar(a, { texto: "item " + i }); assert.throws(() => lembrar(a, { texto: "mais" }), /cheia/); });
test("o Claude recebe a memória ao abrir e pode escrever só nela", () => {
  const arq = "C:\\Users\\Ana Lu\\.config\\bees\\agentes\\memoria\\b-1.md", s = ajustesDoClaude(arq);
  assert.deepEqual(s.permissions.allow, ["Read(//c/Users/Ana Lu/.config/bees/agentes/memoria/b-1.md)", "Edit(//c/Users/Ana Lu/.config/bees/agentes/memoria/b-1.md)"]);
  assert.match(s.hooks.SessionStart[0].hooks[0].command, /cat "C:\/Users\/Ana Lu\/.*b-1\.md"$/);
  assert.equal(ajustesDoClaude("/home/ana/m.md").permissions.allow[0], "Read(//home/ana/m.md)");
  assert.deepEqual(comando({ programa: "claude", run: ["claude"], arquivo: "a.md", ajustes: "a.json" }).argv, ["claude", "--append-system-prompt-file", "a.md", "--settings", "a.json"]);
  assert.ok(textoDaMemoria(arq).includes(arq));
});
