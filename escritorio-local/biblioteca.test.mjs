import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abreDireto, achar, apagar, desfazer, guardar, lerTexto, listar, nomeSeguro } from "./biblioteca.mjs";

const base = mkdtempSync(join(tmpdir(), "bib-")), raiz = join(base, "biblioteca");
test.after(() => rmSync(base, { recursive: true, force: true }));
mkdirSync(join(raiz, "bento-1", "site"), { recursive: true });
writeFileSync(join(raiz, "bento-1", "site", "plano.md"), "\ufeff# Plano"); utimesSync(join(raiz, "bento-1", "site", "plano.md"), 1000, 1000);
writeFileSync(join(raiz, "bento-1", "foto.png"), "x"); writeFileSync(join(raiz, "bento-1", ".oculto"), "x"); writeFileSync(join(raiz, "bento-1", "meio.tmp"), "x");
writeFileSync(join(raiz, "solto.md"), "sem dono"); writeFileSync(join(base, "segredo.md"), "fora");

test("lista por dono, do mais novo para o mais velho, sem escondidos", () => {
  assert.deepEqual(listar(raiz).map((x) => [x.id, x.dono, x.tipo]), [["bento-1/foto.png", "bento-1", "imagem"], ["bento-1/site/plano.md", "bento-1", "texto"]]);
  assert.deepEqual(listar(join(base, "nada")), []);
  assert.equal(lerTexto(raiz, "bento-1/site/plano.md").texto, "# Plano");
});
test("não sai da pasta, nem por atalho", () => {
  for (const id of ["../segredo.md", "bento-1/../../segredo.md", "bento-1\\..\\..\\segredo.md", "/etc/passwd", "C:/x/y", "bento-1/.oculto", "solto.md", "", null, "bento-1/plano.md:x"]) assert.throws(() => achar(raiz, id));
  mkdirSync(join(base, "fora")); writeFileSync(join(base, "fora", "a.md"), "fora");
  symlinkSync(join(base, "fora"), join(raiz, "bento-1", "atalho"), "junction");
  assert.throws(() => achar(raiz, "bento-1/atalho/a.md")); assert.ok(!listar(raiz).some((x) => x.id.includes("atalho")));
});
test("guarda o que a pessoa põe, sem trocar o que já existe", async () => {
  async function* p(...x) { for (const y of x) yield Buffer.from(y); }
  assert.equal(await guardar(raiz, "Meu logo.txt", p("a", "b")), "pessoa/Meu-logo.txt");
  assert.equal(await guardar(raiz, "Meu logo.txt", p("c")), "pessoa/Meu-logo-2.txt");
  assert.equal(readFileSync(join(raiz, "pessoa", "Meu-logo.txt"), "utf8"), "ab");
  await assert.rejects(guardar(raiz, "g.bin", p("1234", "5678"), 6), /passa de/);
  await assert.rejects(guardar(raiz, "g.bin", (async function* () { yield Buffer.from("1"); throw new Error("caiu"); })()), /caiu/);
  assert.equal(readdirSync(join(raiz, "pessoa")).length, 2, "não sobra pedaço");
});
test("nomes difíceis e o que pode abrir direto", () => {
  assert.equal(nomeSeguro("..\\..\\a/b.txt"), "ab.txt"); assert.equal(nomeSeguro("con.txt"), "_con.txt"); assert.equal(nomeSeguro("???"), "arquivo"); assert.equal(nomeSeguro("ação 1.pdf"), "ação-1.pdf");
  assert.ok(abreDireto("a.PDF")); for (const n of ["a.exe", "a.bat", "a.lnk", "a.js", "a.ps1", "a.hta", "a", "a.pdf.exe"]) assert.ok(!abreDireto(n), n);
});
test("apagar vai para a lixeira e dá para desfazer", () => {
  const v = apagar(raiz, "bento-1/site/plano.md");
  assert.ok(!listar(raiz).some((x) => x.nome === "plano.md")); assert.ok(existsSync(join(raiz, ".lixeira", v)));
  desfazer(raiz, "bento-1/site/plano.md", v); assert.equal(lerTexto(raiz, "bento-1/site/plano.md").texto, "# Plano");
  assert.throws(() => desfazer(raiz, "bento-1/site/plano.md", v)); assert.throws(() => desfazer(raiz, "bento-1/site/plano.md", "../.."));
});
