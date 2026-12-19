// A biblioteca: os arquivos que os agentes entregam e os que você põe para eles.
// É uma pasta comum: <raiz>/<id do agente>/… é dele, <raiz>/pessoa/… é sua. O dono é a pasta, não há lista à parte.
import { createWriteStream, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, extname, join, sep } from "node:path";

export const PESSOA = "pessoa", MAX_ARQUIVO = 100 * 1048576;
const MAX_LISTA = 500, MAX_TEXTO = 200000, FUNDO = 5, LIXEIRA = ".lixeira";
const IMAGEM = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml" };
const TEXTO = new Set([".md", ".txt", ".csv", ".tsv", ".json", ".html", ".css", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".py", ".sql", ".xml", ".yml", ".yaml", ".toml", ".log", ".srt", ".vtt"]);
// Só o que abre num leitor. O resto (programas, atalhos, scripts) a tela mostra na pasta, sem executar.
const ABRE = new Set([...Object.keys(IMAGEM), ".md", ".txt", ".csv", ".tsv", ".json", ".log", ".srt", ".vtt", ".pdf", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".rtf", ".mp3", ".wav", ".m4a", ".ogg", ".mp4", ".webm", ".mov", ".zip", ".html"]);
const escondido = (n) => n.startsWith(".") || n.startsWith("~$") || /\.(tmp|part)$/i.test(n);
export const tipoDe = (nome) => { const e = extname(nome).toLowerCase(); return IMAGEM[e] ? "imagem" : TEXTO.has(e) ? "texto" : "outro"; };
export const abreDireto = (nome) => ABRE.has(extname(nome).toLowerCase());
export const mimeDe = (nome) => IMAGEM[extname(nome).toLowerCase()] || "application/octet-stream";

/** Tudo que há na biblioteca, do mais novo para o mais velho. Atalhos para fora da pasta não entram. */
export function listar(raiz) {
  const saida = [];
  const andar = (dir, partes) => {
    let nomes; try { nomes = readdirSync(dir); } catch { return; }
    for (const n of nomes) {
      if (escondido(n)) continue;
      const p = join(dir, n);
      let s; try { s = lstatSync(p); } catch { continue; }   // sumiu agora
      if (s.isDirectory()) { if (partes.length < FUNDO) andar(p, [...partes, n]); }
      else if (s.isFile() && partes.length) saida.push({ id: [...partes, n].join("/"), nome: n, dono: partes[0], tamanho: s.size, em: s.mtimeMs, tipo: tipoDe(n), abre: abreDireto(n) });
    }
  };
  andar(raiz, []);
  return saida.sort((a, b) => b.em - a.em).slice(0, MAX_LISTA);
}
/** O caminho de um item da lista. Nunca sai da biblioteca, nem por atalho. */
export function achar(raiz, id) {
  const partes = String(id ?? "").split("/");
  if (partes.length < 2 || partes.some((p) => !p || p === ".." || escondido(p) || /[\\:\u0000]/.test(p))) throw new Error("Não achei esse arquivo.");
  const p = join(raiz, ...partes);
  let dentro = false; try { dentro = lstatSync(p).isFile() && realpathSync(p).startsWith(realpathSync(raiz) + sep); } catch {}
  if (!dentro) throw new Error("Esse arquivo não está mais na biblioteca.");
  return p;
}
export function lerTexto(raiz, id) {
  const p = achar(raiz, id);
  if (tipoDe(p) !== "texto") throw new Error("Esse tipo de arquivo não aparece aqui.");
  const b = readFileSync(p);
  return { texto: b.subarray(0, MAX_TEXTO).toString("utf8").replace(/^\ufeff/, ""), cortado: b.length > MAX_TEXTO };
}
export function nomeSeguro(nome) {
  let n = String(nome ?? "").normalize("NFC").replace(/[\u0000-\u001f<>:"/\\|?*]/g, "").replace(/\s+/g, "-").replace(/^[.~$-]+/, "").replace(/[. ]+$/, "");
  const e = extname(n).slice(0, 12); n = basename(n, extname(n)).slice(0, 80) + e;
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = "_" + n;
  return n && n !== e ? n : "arquivo" + e;
}
/** Um nome livre: "foto.png" vira "foto-2.png" se já houver outra. */
function livre(p) {
  if (!existsSync(p)) return p;
  const e = extname(p), raiz = p.slice(0, p.length - e.length);
  for (let i = 2; ; i++) if (!existsSync(`${raiz}-${i}${e}`)) return `${raiz}-${i}${e}`;
}
/** Guarda o que a pessoa pôs. Só aparece na lista depois de chegar inteiro. */
export async function guardar(raiz, nome, partes, max = MAX_ARQUIVO) {
  const dir = join(raiz, PESSOA); mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.${randomBytes(6).toString("hex")}.tmp`), saida = createWriteStream(tmp, { flags: "wx" });
  let erro = null; saida.on("error", (e) => { erro = e; });
  const fim = () => new Promise((ok) => { saida.once("close", ok); saida.end(); });
  try {
    let n = 0;
    for await (const c of partes) {
      if ((n += c.length) > max) throw new Error(`O arquivo passa de ${Math.round(max / 1048576)} MB.`);
      if (erro) throw erro;
      if (!saida.write(c)) await new Promise((ok) => { saida.once("drain", ok); saida.once("close", ok); });
    }
    await fim(); if (erro) throw erro;
    const p = livre(join(dir, nomeSeguro(nome)));
    renameSync(tmp, p);
    return `${PESSOA}/${basename(p)}`;
  } catch (e) { await fim(); rmSync(tmp, { force: true }); throw e; }
}
/** Apagar é ir para a lixeira da própria biblioteca. Devolve o código para desfazer. */
export function apagar(raiz, id) {
  const p = achar(raiz, id), volta = randomBytes(6).toString("hex"), para = join(raiz, LIXEIRA, volta, ...id.split("/"));
  mkdirSync(dirname(para), { recursive: true }); renameSync(p, para);
  return volta;
}
export function desfazer(raiz, id, volta) {
  if (!/^[0-9a-f]{12}$/.test(String(volta))) throw new Error("Não dá para desfazer.");
  const de = achar(join(raiz, LIXEIRA, volta), id), para = livre(join(raiz, ...id.split("/")));
  mkdirSync(dirname(para), { recursive: true }); renameSync(de, para);
  rmSync(join(raiz, LIXEIRA, volta), { recursive: true, force: true });
}
