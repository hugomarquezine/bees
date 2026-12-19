#!/usr/bin/env node
// Ponte local do Escritório: lê os agentes do Herdr/Bees (pelo `hc`, o motor do Herdr)
// e entrega para a página do escritório. Só escuta em 127.0.0.1 e exige um código
// gerado a cada início. Não usa nenhuma dependência.
//
// Uso: node ponte.mjs [--porta=47900] [--abrir | --janela] [--casa=<pasta>] [--app=<bees.exe>]
//   --abrir   abre no navegador padrão
//   --janela  abre numa janela de app (Edge/Chrome sem abas); é o que o botão do Bees usa
//   --casa    pasta onde fica o código da ponte em uso, para reabrir sem ligar outra
//   --app     programa do Bees/Herdr usado no "Abrir no Bees"
// Abre: http://127.0.0.1:47900/?t=<código que aparece no terminal>

import { createServer } from "node:http";
import { spawn, execFile } from "node:child_process";
import { existsSync, statSync, readFileSync, writeFileSync, mkdirSync, openSync, readSync, closeSync, fstatSync, unlinkSync, readdirSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { homedir, cpus, totalmem, freemem, hostname } from "node:os";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";
import { esquecer, itens, lembrar } from "./memoria.mjs";
import { criarEntrega } from "./entrega.mjs";
import { criarFluxos } from "./fluxos.mjs";
import { criarTimes, marca, recadoCurto } from "./times.mjs";
import * as biblioteca from "./biblioteca.mjs";

const DIR = dirname(fileURLToPath(import.meta.url));
const PORTA = Number((process.argv.find(a => a.startsWith("--porta=")) || "--porta=47900").split("=")[1]);
const TOKEN = randomBytes(24).toString("hex");
// Versão = impressão do próprio arquivo: quando o Bees atualiza, a ponte nova troca a velha.
const VERSAO = ["ponte", "times", "entrega", "fluxos", "memoria", "biblioteca"].reduce((h, f) => h.update(readFileSync(join(DIR, f + ".mjs"))), createHash("sha256")).digest("hex").slice(0, 12);
const HC = process.env.HC_BIN || "hc";
const arg = (nome) => { const a = process.argv.find(x => x.startsWith(`--${nome}=`)); return a ? a.slice(nome.length + 3) : null; };
const CASA = arg("casa") || join(homedir(), ".config", "bees");
const ARQ_PONTE = join(CASA, "escritorio-ponte.json");

// O programa do app para "Abrir no Bees": o que veio em --app, o Bees instalado, ou o Herdr.
function programasDoApp() {
  const lista = [arg("app"), process.env.HERDR_APP_BIN,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "bees", "bees.exe")].filter(p => p && existsSync(p));
  return [...new Set([...lista, "herdr-app"])];
}

// Janela de app: Edge ou Chrome com --app (sem abas nem barra), senão o navegador padrão.
function abrirJanela(url, comoApp) {
  if (process.platform === "win32") {
    const pf = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    const nav = comoApp && pf.flatMap(d => [join(d, "Microsoft", "Edge", "Application", "msedge.exe"),
      join(d, "Google", "Chrome", "Application", "chrome.exe")]).find(p => existsSync(p));
    if (nav) spawn(nav, [`--app=${url}`, "--window-size=1440,900"], { detached: true, stdio: "ignore" }).unref();
    else execFile("cmd", ["/c", "start", "", url], { windowsHide: true });
  } else execFile(process.platform === "darwin" ? "open" : "xdg-open", [url]);
}
const QUER_ABRIR = process.argv.includes("--abrir") || process.argv.includes("--janela");
const COMO_APP = process.argv.includes("--janela");

// ---------------- estado dos agentes ----------------
let terminais = new Map();       // address -> terminal cru do hc
const perguntas = new Map();     // address -> { texto, opcoes, lidoEm }
let versao = 0;
const clientes = new Set();

function rodar(args, { timeout = 8000 } = {}) {
  return new Promise((ok, falha) => {
    execFile(HC, args, { timeout, windowsHide: true, maxBuffer: 8 << 20 }, (err, stdout, stderr) => {
      if (err) return falha(new Error((stderr || err.message).toString().trim().slice(0, 300)));
      ok(stdout.toString());
    });
  });
}

// Lê a tela de um agente travado e tenta achar a pergunta e as opções numeradas
// (o formato das perguntas do Claude Code: "❯ 1. Yes" / "  2. No").
function lerPergunta(texto) {
  const linhas = texto.replace(/\r/g, "").split("\n").map(l => l.replace(/[│╭╮╰╯─]+/g, " ").replace(/\s+$/, ""));
  let fim = linhas.length - 1;
  while (fim > 0 && !linhas[fim].trim()) fim--;
  const opcoes = [];
  let i = fim, primeira = -1;
  for (; i >= 0 && i > fim - 40; i--) {
    const m = linhas[i].match(/^\s*(?:[❯>›]\s*)?(\d)[.)]\s+(.+?)\s*$/);
    if (m) { opcoes.unshift({ n: m[1], texto: m[2].trim() }); primeira = i; }
    else if (opcoes.length && linhas[i].trim() && !/^\s{4,}\S/.test(linhas[i])) break;
  }
  // tira duplicadas e garante sequência 1,2,3...
  const vistas = new Set(); const ops = opcoes.filter(o => !vistas.has(o.n) && vistas.add(o.n));
  let pergunta = "";
  const de = primeira >= 0 ? primeira - 1 : fim;
  for (let j = de; j >= 0 && j > de - 15; j--) {
    const l = linhas[j].trim();
    if (!l) { if (pergunta) break; continue; }
    pergunta = pergunta ? l + " " + pergunta : l;
    if (/\?\s*$/.test(l) && pergunta.length > 8) break;
    if (pergunta.length > 240) break;
  }
  if (!ops.length) { const m = lerMenu(linhas); if (m) return m; }
  return { texto: pergunta.slice(0, 300), opcoes: ops.slice(0, 9) };
}

// Menus sem número (o "confia nesta pasta?" do Claude Code e do agy): "❯ Opção marcada" e "  Outra",
// logo acima de "Enter to confirm". Escolher = andar com as setas até ela e apertar Enter.
function lerMenu(linhas) {
  const rodape = linhas.findLastIndex(l => /enter (to )?(confirm|select)/i.test(l));
  if (rodape < 1) return null;
  const itens = []; let cursor = -1;
  for (let i = rodape - 1; i >= 0 && i > rodape - 12; i--) {
    const l = linhas[i];
    if (!l.trim()) { if (itens.length) break; continue; }
    const m = l.match(/^\s*([❯>›])\s+(\S.*)$/) || l.match(/^\s{2,}(\S.*)$/);
    if (!m) break;
    const marcada = m.length === 3;
    itens.unshift(marcada ? m[2].trim() : m[1].trim());
    if (marcada) cursor = itens.length;  // conta de baixo; acerta abaixo
  }
  if (itens.length < 2 || cursor < 0) return null;
  cursor = itens.length - cursor;  // índice de cima para baixo
  const tela = linhas.join("\n");
  const confianca = /Is this a project you created or one you trust|Do you trust the contents of this project/i.test(tela);
  const pasta = (tela.match(/Accessing workspace:\s*\n\s*(\S[^\n]*)/i) || [])[1]?.trim() || "";
  const traduz = t => !confianca ? t
    : /^yes, i trust/i.test(t) ? "Sim, confio nesta pasta"
    : /^no, continue without/i.test(t) ? "Não, continuar sem as permissões dela"
    : /^no, exit/i.test(t) ? "Não, sair" : t;
  let texto = "";
  if (confianca) texto = `O ${/Antigravity CLI/i.test(tela) ? "agy" : "Claude Code"} quer saber se você confia nesta pasta${pasta ? ` (${curto(pasta, 120)})` : ""}. Confiando, ele pode ler, editar e rodar arquivos nela${/pre-approves/i.test(tela) ? ", e usa as permissões que a pasta já traz" : ""}.`;
  else for (let j = rodape - itens.length - 1; j >= 0 && j > rodape - 20; j--) { const l = linhas[j].trim(); if (l) { texto = l; break; } }
  const sim = confianca ? itens.findIndex(t => /^yes, i trust/i.test(t)) : -1;
  return { texto: texto.slice(0, 300), opcoes: itens.slice(0, 9).map((t, i) => ({ n: String(i + 1), texto: curto(traduz(t), 80) })),
    menu: { cursor }, sugerida: sim >= 0 ? String(sim + 1) : null };
}

async function atualizarPergunta(t) {
  try {
    const out = JSON.parse(await rodar(["read", t.address, "--json"]));
    perguntas.set(t.address, { ...lerPergunta(out.text || ""), lidoEm: Date.now() });
  } catch (e) {
    perguntas.set(t.address, { texto: "", opcoes: [], lidoEm: Date.now(), erro: e.message });
  }
}

function ehAgente(t) { return t.state === "live" && t.status && t.status.app; }
// A Recepção (mod recepcao): marcada por ela mesma, ou aberta na pasta <casa>/recepcao.
const barras = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
const PASTA_RECEPCAO = barras(join(CASA, "recepcao"));
function ehRecepcao(t) {
  if (t.labels && t.labels["bees.recepcao"]) return true;
  return barras(t.cwd) === PASTA_RECEPCAO;
}

function resumo() {
  const lista = [], noTime = new Set([...times.trabalhando(), ...fluxos.trabalhando()]);
  for (const t of terminais.values()) {
    if (!ehAgente(t)) continue;
    const onde = (t.labels && t.labels.where) || t.where || "";
    const [espaco, aba] = onde.split(" / ");
    const pend = pendentes.get(t.address);
    const p = pend || perguntas.get(t.address);
    lista.push({
      address: t.address,
      app: t.status.app,
      estado: pend ? "blocked" : t.status.state,  // working | blocked | done | idle | error
      desde: t.status_ms || null,
      titulo: t.title || "",
      nome: nomeDe(t),
      papel: nomeLimpo(fichaDe(t)?.papel, 40),
      ficha: arqMemoria(fichaDe(t)) ? fichaDe(t).id : "",
      cara: caraDe(t),
      recado: recados.has(t.address) && Date.now() - recados.get(t.address).em < 30000 ? recados.get(t.address) : null,
      espaco: espaco || "",
      sala: salaDe(t, espaco),
      aba: aba || "",
      pasta: t.cwd || "",
      recepcao: ehRecepcao(t),
      noTime: noTime.has(chaveDe(t)),
      pergunta: (pend || t.status.state === "blocked") && p ? { texto: p.texto, opcoes: p.opcoes, livre: p.livre || null, sugerida: p.sugerida || null } : null,
    });
  }
  lista.sort((a, b) => a.sala.localeCompare(b.sala) || a.nome.localeCompare(b.nome) || a.address.localeCompare(b.address, undefined, { numeric: true }));
  return { versao, agentes: lista, setores: equipe.setores, times: times.resumo(), fluxos: fluxos.resumo(), em: Date.now() };
}

function avisarClientes() {
  versao++;
  const dados = `data: ${JSON.stringify(resumo())}\n\n`;
  for (const res of clientes) res.write(dados);
}

async function aplicarFoto(lista) {
  const novo = new Map(lista.map(t => [t.address, t]));
  const leituras = [];
  for (const t of novo.values()) {
    const antes = terminais.get(t.address);
    const travado = ehAgente(t) && t.status.state === "blocked";
    const mudou = !antes || !antes.status || antes.status.state !== t.status?.state || antes.status_ms !== t.status_ms;
    if (travado && (mudou || !perguntas.has(t.address))) leituras.push(t);
    if (!travado) perguntas.delete(t.address);
    // Começou a trabalhar: veio recado de outro agente? (o escritório mostra um pontinho voando entre as mesas)
    if (ehAgente(t) && t.status.state === "working" && antes?.status?.state !== "working" && t.status.app === "claude-code")
      setTimeout(() => verRecado(t.address).catch(() => {}), 1500);
  }
  terminais = novo;
  await Promise.all(leituras.map(atualizarPergunta));
  avisarClientes();
  times.andar(); fluxos.andar().catch(() => {});
}

// Quem mandou o último recado para este agente: a Recepção ("Pedido que chegou pela Recepção")
// ou outro agente (`<hc from="t3">`). Só guarda de quem veio e quando, nunca o texto.
const recados = new Map();  // address -> { de, em }
async function verRecado(address) {
  const arq = await arquivoDaConversa(address);
  if (!arq) return;
  const ult = mensagensDe(arq, 200000).mensagens.filter(m => m.tipo === "texto" && m.quem === "voce").pop();
  const bruto = lerFim(arq, 200000).split("\n").reverse().find(l => /"type":"user"/.test(l)) || "";
  let de = null;
  if (ult && /^Pedido que chegou pela Recepção/i.test(ult.texto)) de = [...terminais.values()].find(t => ehAgente(t) && ehRecepcao(t))?.address || null;
  else { const m = bruto.match(/<hc from=\\?"?([A-Za-z0-9_/-]{1,40})/); if (m) de = m[1]; }
  if (!de || de === address) return;
  recados.set(address, { de, em: Date.now() });
  avisarClientes();
}

// Segue o `hc events`: cada linha com `terminals` é uma foto completa.
// Qualquer outra linha (mudança parcial) pede uma foto nova.
let pedindoFoto = false;
async function tirarFoto() {
  if (pedindoFoto) return; pedindoFoto = true;
  try {
    const p = spawn(HC, ["events", "--json"], { windowsHide: true });
    let buf = "";
    const linha = await new Promise((ok, falha) => {
      const tm = setTimeout(() => { p.kill(); falha(new Error("hc events não respondeu")); }, 6000);
      p.stdout.on("data", d => { buf += d; const k = buf.indexOf("\n"); if (k >= 0) { clearTimeout(tm); p.kill(); ok(buf.slice(0, k)); } });
      p.on("error", e => { clearTimeout(tm); falha(e); });
    });
    const d = JSON.parse(linha);
    if (Array.isArray(d.terminals)) await aplicarFoto(d.terminals);
  } catch (e) {
    console.error("[ponte] não consegui ler os agentes:", e.message);
  } finally { pedindoFoto = false; }
}

function seguirEventos() {
  const p = spawn(HC, ["events", "--json"], { windowsHide: true });
  let buf = "";
  p.stdout.on("data", d => {
    buf += d;
    let k;
    while ((k = buf.indexOf("\n")) >= 0) {
      const l = buf.slice(0, k); buf = buf.slice(k + 1);
      if (!l.trim()) continue;
      try {
        const d = JSON.parse(l);
        if (Array.isArray(d.terminals)) aplicarFoto(d.terminals); else tirarFoto();
      } catch { tirarFoto(); }
    }
  });
  p.on("exit", () => { console.error("[ponte] o hc events parou; tentando de novo em 2s"); setTimeout(seguirEventos, 2000); });
  p.on("error", e => console.error("[ponte] hc não encontrado:", e.message));
}
// rede de segurança: uma foto a cada 5s, caso algum evento se perca
setInterval(tirarFoto, 5000);

// ---------------- ações (lista fechada) ----------------
const ADDR = /^(?:[\w.-]+\/)?t\d+[a-z]?$/;
function agenteVivo(address) {
  const t = terminais.get(address);
  return t && ehAgente(t) ? t : null;
}
// ---------------- conversa (o chat do escritório) ----------------
// O Claude Code grava qual conversa cada processo usa em ~/.claude/sessions/<pid>.json
// e a conversa em ~/.claude/projects/<pasta codificada>/<id>.jsonl. Lemos só o fim do arquivo.
const CLAUDE = join(homedir(), ".claude");
const pastaCodificada = (cwd) => String(cwd).replace(/[^A-Za-z0-9]/g, "-");
function lerFim(arquivo, bytes = 3 << 20) {
  const fd = openSync(arquivo, "r");
  try {
    const tam = fstatSync(fd).size, ini = Math.max(0, tam - bytes);
    const buf = Buffer.alloc(tam - ini);
    readSync(fd, buf, 0, buf.length, ini);
    const txt = buf.toString("utf8");
    return ini > 0 ? txt.slice(txt.indexOf("\n") + 1) : txt;
  } finally { closeSync(fd); }
}
const curto = (v, n) => { const t = String(v ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
function dicaDaFerramenta(nome, ent = {}) {
  const alvo = ent.file_path || ent.path || ent.notebook_path || ent.pattern || ent.url || ent.query || ent.description || ent.command || ent.prompt || "";
  return curto(String(alvo).replace(/^.*[\\/](?=[^\\/]+$)/, ""), 70);
}
// AskUserQuestion: a pergunta do Claude Code com opções. O Herdr marca o agente como
// "terminou" enquanto ela espera, então a pergunta pendente vem da conversa.
function perguntaDe(ent) {
  const qs = Array.isArray(ent?.questions) ? ent.questions : [];
  const texto = qs.map(q => curto(q?.question, 300)).filter(Boolean).join("\n");
  const q = qs.length === 1 && !qs[0]?.multiSelect ? qs[0] : null;
  const opcoes = q && Array.isArray(q.options)
    ? q.options.slice(0, 8).map((o, i) => ({ n: String(i + 1), texto: curto(o?.label, 80), desc: curto(o?.description, 200) })) : [];
  // o Claude Code põe "Type something" logo depois das opções: é por ele que vai uma resposta livre
  return { texto, opcoes, livre: opcoes.length ? String(opcoes.length + 1) : null };
}
function mensagensDe(arquivo, bytes, max = 120) {
  const saida = [];
  let pendente = null;  // { id, texto, opcoes, livre }
  for (const linha of lerFim(arquivo, bytes).split("\n")) {
    if (!linha.trim()) continue;
    let o; try { o = JSON.parse(linha); } catch { continue; }
    if ((o.type !== "user" && o.type !== "assistant") || o.isSidechain || o.isMeta) continue;
    const c = o.message?.content;
    const partes = typeof c === "string" ? [{ type: "text", text: c }] : Array.isArray(c) ? c : [];
    for (const p of partes) {
      if (p.type === "tool_result" && pendente && p.tool_use_id === pendente.id) {
        const r = typeof p.content === "string" ? p.content : Array.isArray(p.content) ? p.content.map(x => x?.text || "").join(" ") : "";
        const resp = [...r.matchAll(/"=\s*"([^"]*)"/g)].map(m => m[1].trim()).filter(Boolean).join("\n");
        saida.push({ quem: "voce", tipo: "texto", texto: (resp || "Respondeu no app").slice(0, 2000), em: o.timestamp || null });
        pendente = null;
        continue;
      }
      if (p.type === "tool_use" && o.type === "assistant" && p.name === "AskUserQuestion") {
        const q = perguntaDe(p.input);
        pendente = { id: p.id, ...q };
        saida.push({ quem: "agente", tipo: "texto", texto: q.texto || "Fez uma pergunta.", em: o.timestamp || null });
        continue;
      }
      if (p.type === "text") {
        // mensagem longa: o Claude Code embrulha em <pasted_content id="…">, mas o texto é da pessoa
        const t = String(p.text || "").replace(/<\/?pasted_content\b[^>]*>/g, "").trim();
        if (!t || t.startsWith("<")) continue; // comandos internos e avisos do sistema
        if (o.isApiErrorMessage) { saida.push({ quem: "agente", tipo: "texto", texto: t.slice(0, 500), falhou: true, em: o.timestamp || null }); continue; }  // limite de uso, login, rede
        const quem = o.type === "user" ? "voce" : "agente";
        const ult = saida[saida.length - 1];
        if (ult && ult.quem === quem && quem === "agente" && ult.tipo === "texto") ult.texto += "\n\n" + t;
        else saida.push({ quem, tipo: "texto", texto: t.slice(0, 12000), em: o.timestamp || null });
      } else if (p.type === "tool_use" && o.type === "assistant") {
        saida.push({ quem: "agente", tipo: "ferramenta", nome: curto(p.name, 40), dica: dicaDaFerramenta(p.name, p.input || {}), em: o.timestamp || null });
      }
    }
  }
  return { mensagens: saida.slice(-max), pendente: pendente && { texto: pendente.texto, opcoes: pendente.opcoes, livre: pendente.livre } };
}
// O arquivo da conversa de um agente Claude Code: null se não for um, "" se ainda não tem.
async function arquivoDaConversa(address) {
  const t = terminais.get(address);
  if (!t) throw new Error("Esse agente não está mais aberto.");
  const d = JSON.parse(await rodar(["get", address, "--json"]));
  const pid = d.foreground?.pid;
  if (!pid || !(d.status?.app === "claude-code" || /^claude(\.exe)?$/i.test(d.foreground?.name || ""))) return null;
  let sessao; try { sessao = JSON.parse(readFileSync(join(CLAUDE, "sessions", `${pid}.json`), "utf8")); } catch {}
  if (!sessao?.sessionId || !/^[0-9a-f-]{8,64}$/i.test(sessao.sessionId)) return "";
  const arq = join(CLAUDE, "projects", pastaCodificada(sessao.cwd || d.cwd), `${sessao.sessionId}.jsonl`);
  return existsSync(arq) ? arq : "";
}
async function conversaDoAgente(address) {
  const arq = await arquivoDaConversa(address);
  if (arq === null) return { suportado: false, mensagens: [] };
  if (!arq) return { suportado: true, mensagens: [] };
  const { mensagens, pendente } = mensagensDe(arq);
  marcarPendente(address, pendente);
  return { suportado: true, mensagens: mensagens.map(m => {
    const r = m.quem === "voce" && recadoCurto(m.texto);
    return r ? { ...m, time: r.time, fluxo: r.fluxo, texto: r.texto } : m;
  }) };
}

// A cada 3 s vê se algum Claude Code parado está esperando resposta (AskUserQuestion).
// Só relê a conversa quando o arquivo mudou.
const pendentes = new Map();   // address -> { texto, opcoes, livre }
const vistos = new Map();      // address -> { arq, mtime }
function marcarPendente(address, p) {
  const antes = JSON.stringify(pendentes.get(address) || null);
  if (p) pendentes.set(address, p); else pendentes.delete(address);
  if (antes !== JSON.stringify(p || null)) avisarClientes();
}
let olhando = false;
async function olharPendentes() {
  if (olhando) return; olhando = true;
  try {
    for (const t of [...terminais.values()]) {
      // parado ou travado: a pergunta da conversa traz descrição e resposta livre, a da tela não
      const parado = ehAgente(t) && t.status.app === "claude-code" && ["done", "idle", "blocked"].includes(t.status.state);
      if (!parado) { if (pendentes.has(t.address)) marcarPendente(t.address, null); vistos.delete(t.address); continue; }
      try {
        const v = vistos.get(t.address);
        const arq = v?.arq || await arquivoDaConversa(t.address);
        if (!arq) continue;
        const mtime = statSync(arq).mtimeMs;
        if (v && v.mtime === mtime) continue;  // nada novo na conversa
        vistos.set(t.address, { arq, mtime });
        marcarPendente(t.address, mensagensDe(arq, 256 << 10).pendente);
      } catch { vistos.delete(t.address); }
    }
    for (const a of [...pendentes.keys()]) if (!terminais.has(a)) pendentes.delete(a);
  } finally { olhando = false; }
}
setInterval(olharPendentes, 3000);

const acoes = {
  // ler a conversa do agente (só leitura)
  async conversa({ address }) { return conversaDoAgente(address); },
  // escolher uma opção numerada de uma pergunta (aperta a tecla do número)
  async opcao({ address, n }) {
    const t = agenteVivo(address);
    if (!t) throw new Error("Esse agente não está mais aberto.");
    if (t.status.state !== "blocked" && !pendentes.has(address)) throw new Error("Esse agente não está mais esperando resposta.");
    if (!/^[1-9]$/.test(String(n))) throw new Error("Opção inválida.");
    const menu = !pendentes.has(address) && perguntas.get(address)?.menu;
    if (menu) {
      // menu sem número: anda da opção marcada até a escolhida e confirma
      const passo = Number(n) - 1 - menu.cursor;
      const teclas = Array(Math.abs(passo)).fill(passo > 0 ? "down" : "up");
      await rodar(["keys", address, ...teclas, "enter"]);
      perguntas.delete(address);
      return "ok";
    }
    await rodar(["keys", address, String(n)]);
    if (pendentes.has(address)) { vistos.delete(address); marcarPendente(address, null); }
    return "ok";
  },
  // responder uma pergunta com opções escrevendo outra coisa ("Type something" do Claude Code)
  async livre({ address, texto }) {
    const t = agenteVivo(address);
    if (!t) throw new Error("Esse agente não está mais aberto.");
    const p = pendentes.get(address);
    if (!p?.livre) throw new Error("Essa pergunta não aceita resposta escrita aqui. Abra no app.");
    texto = String(texto || "").replace(/[\r\n]+/g, " ").trim();
    if (!texto || texto.length > 1000) throw new Error("Resposta vazia ou longa demais.");
    await rodar(["keys", address, p.livre]);
    await new Promise(ok => setTimeout(ok, 250));
    await rodar(["send", "--force", address, texto]);
    vistos.delete(address); marcarPendente(address, null);
    return "ok";
  },
  // mandar um recado de texto para um agente parado ou que terminou
  async texto({ address, texto }) {
    const t = agenteVivo(address);
    if (!t) throw new Error("Esse agente não está mais aberto.");
    texto = String(texto || "").trim();
    if (!texto || texto.length > 2000) throw new Error("Mensagem vazia ou longa demais.");
    if (t.status.state === "working") throw new Error("Esse agente está no meio de um trabalho. Espere ele terminar.");
    const args = ["send", address, texto];
    if (t.status.state === "blocked") args.splice(1, 0, "--force");
    await rodar(args);
    return "ok";
  },
  // cancelar a pergunta (Esc)
  async cancelar({ address }) {
    const t = agenteVivo(address);
    if (!t) throw new Error("Esse agente não está mais aberto.");
    await rodar(["keys", address, "esc"]);
    return "ok";
  },
  // mostrar o agente na janela do Herdr/Bees
  async abrir({ address }) {
    if (!agenteVivo(address)) throw new Error("Esse agente não está mais aberto.");
    let erro = null;
    for (const prog of programasDoApp()) {
      try {
        await new Promise((ok, falha) => execFile(prog, ["do", "agent.focus", "--terminal", address],
          { timeout: 6000, windowsHide: true }, err => err ? falha(err) : ok()));
        return "ok";
      } catch (e) { erro = e; }
    }
    throw new Error("Não consegui mostrar no app. Abra o Bees e tente de novo." + (erro ? " (" + String(erro.message).slice(0, 120) + ")" : ""));
  },
  // abrir um painel do Bees (Recepção, Plantão, Máquinas) na janela do app
  async painel({ nome }) {
    if (!PAINEIS.has(nome)) throw new Error("Painel desconhecido.");
    let erro = null;
    for (const prog of programasDoApp()) {
      try {
        await new Promise((ok, falha) => execFile(prog, ["do", "mod.open", "--name", nome],
          { timeout: 6000, windowsHide: true }, err => err ? falha(err) : ok()));
        return "ok";
      } catch (e) { erro = e; }
    }
    throw new Error("Não consegui abrir no Bees. Ele está aberto?" + (erro ? " (" + String(erro.message).slice(0, 120) + ")" : ""));
  },
  // as rotinas do Plantão, só para ler (criar, aprovar e mudar continua no Bees)
  async plantao() {
    const ler = f => { try { return JSON.parse(readFileSync(join(CASA, f), "utf8")); } catch { return null; } };
    const lista = ler("plantao.json")?.rotinas;
    const estado = ler("plantao-estado.json")?.rotinas || {};
    const regras = await regrasDoPlantao();
    const agora = Date.now();
    const curto = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    return {
      rotinas: (Array.isArray(lista) ? lista : []).slice(0, 60).map(r => {
        const est = estado[r.id] || {};
        let quando = curto(r.quando, 80), proxima = null;
        try {
          const q = regras?.lerQuando(r.quando);
          if (q && !q.erro) { quando = curto(regras.descreverQuando(q), 80) || quando; proxima = regras.proximaVez(q, agora) || null; }
        } catch {}
        const dono = r.dono ? fichaPorId(r.dono) : null;
        const liberada = regras ? !!regras.liberada(r) : r.proposta !== true;
        return {
          dono: curto(r.dono, 64), donoNome: r.dono ? nomeLimpo(dono?.nome) || "agente apagado" : "", donoCara: dono ? caraDaChave(`${barras(dono.pasta)}|${dono.nome}`, dono) : "", avisar: r.avisar === true,
          quandoOriginal: curto(r.quando, 80), temRelatorio: !!est.resultado?.relatorio,
          pasta: curto(r.pasta || dono?.pasta, 200), entrega: curto(r.entrega, 200), maxMinutos: Number(r.maxMinutos) || 30, modo: curto(r.modo, 20),
          tarefa: String(r.tarefa ?? "").slice(0, 8000), cuidado: curto(r.cuidado, 300), ajuste: !!(r.anterior && typeof r.anterior === "object"),
          sensivel: regras ? !!regras.sensivel(r) : false, entendi: quando !== curto(r.quando, 80) || !regras,
          id: curto(r.id, 60), nome: curto(r.nome || r.id, 60), resumo: curto(r.resumo, 200), quando, agente: curto(regras?.programaDe ? regras.programaDe(r) : r.agente, 20),
          // Igual à tela do Plantão: proposta é só o que um agente trouxe; desligada é pausada (ligar = aprovar).
          situacao: r.proposta === true ? "proposta" : r.ativa === false ? "pausada" : !liberada ? "aprovar" : "ativa",
          liberada: !!liberada,
          rodando: !!est.rodada, proxima: r.ativa === false || !liberada ? null : proxima,
          resultado: est.resultado ? { status: curto(est.resultado.status, 20), resumo: curto(est.resultado.resumo, 240), quando: est.resultado.quando || null } : null,
          aviso: curto(est.aviso, 200) || null,
        };
      }),
    };
  },
  // CPU, memória e disco deste PC, mais o uso das contas do agy
  async maquinas() {
    const amostra = () => cpus().reduce((s, c) => { const t = Object.values(c.times); s.total += t.reduce((a, b) => a + b, 0); s.idle += c.times.idle; return s; }, { total: 0, idle: 0 });
    const a = amostra(); await new Promise(ok => setTimeout(ok, 400)); const b = amostra();
    const cpu = b.total > a.total ? 1 - (b.idle - a.idle) / (b.total - a.total) : 0;
    const discos = [];
    const raizes = process.platform === "win32" ? "CDEFGHIJ".split("").map(l => `${l}:\\`).filter(p => existsSync(p)) : ["/"];
    for (const r of raizes) {
      try { const s = await statfs(r); const total = s.blocks * s.bsize; if (total > 0) discos.push({ nome: r.replace(/\\$/, ""), total, livre: s.bavail * s.bsize }); } catch {}
    }
    return { nome: hostname(), cpu, nucleos: cpus().length, memTotal: totalmem(), memLivre: freemem(), discos, agy: await usoAgy() };
  },
};
// ---------------- Plantão: montar e mudar rotinas pelo Escritório ----------------
// O mesmo que a tela do Plantão faz: o montador é um Claude Code com MONTAR.md, e
// aprovar grava `aprovacao` (a assinatura do que a rotina faz), sempre por clique da pessoa.
function rodarApp(args, timeout = 8000) {
  return programasDoApp().reduce((antes, prog) => antes.catch(() => new Promise((ok, falha) =>
    execFile(prog, args, { timeout, windowsHide: true, maxBuffer: 8 << 20 }, (err, out, errOut) => {
      if (err) return falha(new Error(String(errOut || err.message).trim().slice(0, 200)));
      ok(String(out));
    }))), Promise.reject(new Error("sem app")));
}
const ESPACO_PLANTAO = "Plantão", ABA_MONTADOR = "Montar rotina";
acoes.plantaoMontar = async ({ texto, id }) => {
  texto = String(texto || "").trim();
  if (texto.length > 1500) throw new Error("Descrição longa demais.");
  let mensagem;
  if (id) {
    const r = (JSON.parse(readFileSync(join(CASA, "plantao.json"), "utf8")).rotinas || []).find(x => x.id === id);
    if (!r) throw new Error("Essa rotina não existe mais.");
    mensagem = `Ajustar a rotina "${r.nome ?? r.id}" (id ${r.id}) do Plantão. ` + (texto ? `O que mudar: ${texto}` : "Pergunte o que a pessoa quer mudar.");
  } else {
    if (!texto) throw new Error("Descreva a rotina primeiro.");
    mensagem = `Quero uma rotina nova no Plantão: ${texto}`;
  }
  const pasta = join(CASA, "plantao", "montar");
  mkdirSync(pasta, { recursive: true });
  const modelo = readFileSync(join(CASA, "mods", "plantao", "MONTAR.md"), "utf8");
  writeFileSync(join(pasta, "CLAUDE.md"), modelo.replaceAll("{{ARQUIVO}}", join(CASA, "plantao.json")).replaceAll("{{CASA}}", CASA));
  const argv = ["claude", "--add-dir", CASA, "--"];  // "--": o pedido (task) vem depois e não é mais uma pasta
  const ls = JSON.parse(await rodarApp(["ls"]));
  const espaco = (ls.spaces || []).find(s => s.machine === null && s.name === ESPACO_PLANTAO);
  const pedido = espaco
    ? ["do", "tab.new", JSON.stringify({ space: espaco.id, name: ABA_MONTADOR, folder: pasta, argv, task: mensagem, focus: false })]
    : ["do", "space.new", JSON.stringify({ name: ESPACO_PLANTAO, tab: ABA_MONTADOR, folder: pasta, argv, task: mensagem, machine: "", focus: false })];
  const feito = JSON.parse(await rodarApp(pedido));
  if (feito.error) throw new Error(String(feito.error).slice(0, 200));
  setTimeout(tirarFoto, 600);
  return { terminal: typeof feito.terminal === "string" ? feito.terminal : null };
};
// O horário escrito pela pessoa, como o Bees entendeu (null: não entendeu).
acoes.rotinaQuando = async ({ texto }) => {
  const regras = await regrasDoPlantao(), q = regras?.lerQuando(String(texto ?? "").slice(0, 80));
  return q ? { texto: regras.descreverQuando(q), proxima: regras.proximaVez(q, Date.now()) } : null;
};
// Criada ou mudada por você na tela: já vale. A do agente chega como proposta, pelo vigia do Plantão.
acoes.rotinaSalvar = async ({ address, id, nome, quando, tarefa, avisar }) => {
  const regras = await regrasDoPlantao(); if (!regras) throw new Error("Não achei as regras do Plantão. O Bees está atualizado?");
  const t = agenteVivo(address); if (!t) throw new Error("Esse agente não está mais aberto.");
  const dono = fichaDe(t)?.id; if (!arqMemoria({ id: dono })) throw new Error("Só quem foi criado em Novo agente tem rotinas.");
  nome = String(nome ?? "").replace(/\s+/g, " ").trim().slice(0, 60); quando = String(quando ?? "").trim().slice(0, 80); tarefa = String(tarefa ?? "").trim().slice(0, 8000);
  if (!nome || !tarefa) throw new Error("Falta o nome ou o que fazer.");
  if (!regras.lerQuando(quando)) throw new Error("Não entendi o horário.");
  const arq = join(CASA, "plantao.json");
  const texto = existsSync(arq) ? readFileSync(arq, "utf8") : '{ "rotinas": [] }', dados = JSON.parse(texto);
  if (!Array.isArray(dados?.rotinas)) throw new Error("O plantao.json está com erro.");
  let x = id ? dados.rotinas.find(r => r?.id === id && r.dono === dono) : null;
  if (id && !x) throw new Error("Essa rotina não existe mais.");
  if (!x) {
    const raiz = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "rotina";
    let livre = regras.idDaRotina(dono, raiz); for (let i = 2; dados.rotinas.some(r => r?.id === livre); i++) livre = regras.idDaRotina(dono, `${raiz}-${i}`);
    dados.rotinas.push(x = { id: livre, dono, maxMinutos: 30, ativa: true });
  } else if (x.proposta) x.ativa = true;
  if (x.tarefa !== tarefa) delete x.resumo;  // o resumo falava da tarefa antiga
  Object.assign(x, { nome, quando, tarefa, avisar: avisar === true });
  delete x.proposta; delete x.anterior;
  x.aprovacao = regras.assinatura(x);
  if (existsSync(arq) && readFileSync(arq, "utf8") !== texto) throw new Error("O arquivo mudou agora há pouco. Tente de novo.");
  writeFileSync(arq, JSON.stringify(dados, null, 2) + "\n");
  return { msg: id ? `"${nome}" salva.` : `"${nome}" criada. Já está valendo.` };
};
// ---------------- biblioteca de arquivos ----------------
// Fica dentro de "agentes", que o agy já recebe ao abrir.
const BIBLIOTECA = join(CASA, "agentes", "biblioteca");
acoes.biblioteca = async () => {
  lerFichas();
  const arquivos = biblioteca.listar(BIBLIOTECA), donos = new Set(arquivos.map(f => f.dono)), gente = {};
  for (const [chave, f] of fichas) if (donos.has(f.id)) gente[f.id] = { nome: nomeLimpo(equipe.nomes[chave] || f.nome), cara: caraDaChave(chave, f) };
  return { arquivos, gente, pasta: BIBLIOTECA };
};
acoes.bibliotecaVer = async ({ id }) => biblioteca.lerTexto(BIBLIOTECA, id);
acoes.bibliotecaApagar = async ({ id }) => ({ volta: biblioteca.apagar(BIBLIOTECA, id) });
acoes.bibliotecaDesfazer = async ({ id, volta }) => biblioteca.desfazer(BIBLIOTECA, id, volta);
acoes.bibliotecaPasta = async () => { mkdirSync(BIBLIOTECA, { recursive: true }); abrirNoSistema(BIBLIOTECA); };
acoes.bibliotecaAbrir = async ({ id }) => {
  const p = biblioteca.achar(BIBLIOTECA, id);
  if (!biblioteca.abreDireto(p)) throw new Error("Esse tipo de arquivo só abre pela pasta.");
  abrirNoSistema(p);
};
acoes.bibliotecaMostrar = async ({ id }) => abrirNoSistema(biblioteca.achar(BIBLIOTECA, id), true);
/** Abre com o programa padrão, ou mostra na pasta. Sem passar pelo cmd: o nome do arquivo nunca vira comando. */
function abrirNoSistema(p, mostrar) {
  if (process.env.BEES_SEM_ABRIR) return;  // testes
  const [prog, args] = process.platform === "win32" ? ["explorer.exe", [mostrar ? `/select,"${p}"` : `"${p}"`]]
    : process.platform === "darwin" ? ["open", mostrar ? ["-R", p] : [p]] : ["xdg-open", [mostrar ? dirname(p) : p]];
  spawn(prog, args, { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).on("error", () => {}).unref();
}
acoes.plantaoRelatorio = async ({ id }) => {
  const arq = JSON.parse(readFileSync(join(CASA, "plantao-estado.json"), "utf8")).rotinas?.[id]?.resultado?.relatorio;
  if (!arq || !/\d{4}-\d{2}-\d{2}-\d{4}\.md$/.test(arq) || !barras(resolve(arq)).startsWith(barras(resolve(CASA)) + "/")) throw new Error("Não achei o relatório.");
  return { texto: readFileSync(arq, "utf8").replace(/^\ufeff?\s*\**STATUS:[^\n]*\n/i, "").trim().slice(0, 20000) };
};
acoes.plantaoMudar = async ({ id, acao }) => {
  if (!["aprovar", "descartar", "pausar", "ativar", "rodar", "apagar"].includes(acao)) throw new Error("Ação desconhecida.");
  const regras = await regrasDoPlantao();
  if (!regras) throw new Error("Não achei as regras do Plantão. O Bees está atualizado?");
  const arq = join(CASA, "plantao.json");
  const texto = readFileSync(arq, "utf8");
  const dados = JSON.parse(texto);
  const lista = Array.isArray(dados?.rotinas) ? dados.rotinas : null;
  if (!lista) throw new Error("O plantao.json está com erro.");
  const i = lista.findIndex(x => x?.id === id);
  if (i < 0) throw new Error("Essa rotina não existe mais.");
  const x = lista[i];
  let msg = "";
  if (acao === "aprovar" || acao === "ativar") {
    delete x.proposta; delete x.anterior;
    x.ativa = true; x.aprovacao = regras.assinatura(x);
    msg = `"${x.nome ?? x.id}" ${acao === "aprovar" ? "aprovada" : "ativada"}.`;
  } else if (acao === "pausar") { x.ativa = false; msg = `"${x.nome ?? x.id}" pausada.`; }
  else if (acao === "rodar") {
    if (!regras.liberada(x)) throw new Error("Aprove a rotina antes de rodar.");
    x.rodarAgora = Date.now(); msg = "Pedido feito: a rodada abre em até 15 segundos, no space Plantão.";
  } else if (acao === "descartar") {
    if (x.anterior && typeof x.anterior === "object") { lista[i] = { ...x.anterior, id: x.id }; msg = "Voltou para a versão de antes."; }
    else { lista.splice(i, 1); msg = "Proposta descartada."; }
  } else if (acao === "apagar") { lista.splice(i, 1); msg = "Rotina apagada."; }
  if (readFileSync(arq, "utf8") !== texto) throw new Error("O arquivo mudou agora há pouco. Tente de novo.");
  writeFileSync(arq, JSON.stringify(dados, null, 2) + "\n");
  return { msg };
};

// ---------------- Equipe: nomes, setores e o grupo ----------------
// Cada agente ganha um nome de gente, que fica com a pasta e a aba dele. Todo mundo
// trabalha junto no "Escritório"; um setor (ex.: Segurança) só existe se você criar.
const ARQ_EQUIPE = join(CASA, "escritorio-equipe.json");
const NOMES = ["Lia", "Bento", "Nina", "Caio", "Iara", "Davi", "Luna", "Theo", "Maya", "Otto", "Clara", "Rui", "Bia", "Leo",
  "Duda", "Gael", "Ana", "Enzo", "Sofia", "Tito", "Malu", "Joca", "Vera", "Nico", "Zoe", "Ravi", "Lara", "Ivo"];
const ESCRITORIO = "Escritório";
function lerEquipe() {
  try {
    const d = JSON.parse(readFileSync(ARQ_EQUIPE, "utf8"));
    return { nomes: d.nomes && typeof d.nomes === "object" ? d.nomes : {}, setores: Array.isArray(d.setores) ? d.setores.filter(s => typeof s === "string") : [],
      membros: d.membros && typeof d.membros === "object" ? d.membros : {} };
  } catch { return { nomes: {}, setores: [], membros: {} }; }
}
let equipe = lerEquipe();
const gravarEquipe = () => writeFileSync(ARQ_EQUIPE, JSON.stringify(equipe, null, 2) + "\n");
const nomeLimpo = (v, n = 24) => String(v ?? "").replace(/[\u0000-\u001f<>"`]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
function chaveDe(t) {
  const aba = ((t.labels && t.labels.where) || t.where || "").split(" / ")[1] || "";
  return `${barras(t.cwd) || "?"}|${aba}`;
}
// As fichas do "Novo agente" (mod novo-agente): nome, papel e bichinho, achados pela pasta e aba.
const ARQ_FICHAS = join(CASA, "agentes.json");
let fichas = new Map(), fichasEm = -1;
// Na rodada de uma rotina dele, quem está na sala do Plantão é o próprio agente.
const fichaDe = (t) => donoDaRodada(t) || fichaDaChave(chaveDe(t));
let rodadas = new Map(), rodadasEm = -1;
function donoDaRodada(t) {
  const [espaco, aba] = ((t.labels && t.labels.where) || t.where || "").split(" / ");
  if (espaco !== "Plantão" || !aba) return null;
  const arq = join(CASA, "plantao.json");
  let em = 0; try { em = statSync(arq).mtimeMs; } catch {}
  if (em !== rodadasEm) try { rodadas = new Map(em ? JSON.parse(readFileSync(arq, "utf8")).rotinas.filter(r => r?.dono).map(r => [`Plantão: ${String(r.nome ?? r.id).trim()}`, r.dono]) : []); rodadasEm = em; } catch {}
  return rodadas.has(aba) ? fichaPorId(rodadas.get(aba)) : null;
}
const fichaPorId = (id) => { lerFichas(); return [...fichas.values()].find(f => f.id === id) || null; };
const fichaDaChave = (chave) => { lerFichas(); return fichas.get(chave); };
/** O arquivo da memória dele. Só quem foi criado no "Novo agente" tem. */
const arqMemoria = (f) => /^[\w-]+$/.test(String(f?.id)) ? join(CASA, "agentes", "memoria", `${f.id}.md`) : null;
function memoriaDe(address) {
  const t = agenteVivo(address); if (!t) throw new Error("Esse agente não está mais aberto.");
  const arq = arqMemoria(fichaDe(t)); if (!arq) throw new Error("Só quem foi criado em Novo agente tem memória.");
  return arq;
}
function lerFichas() {
  let em = 0; try { em = statSync(ARQ_FICHAS).mtimeMs; } catch {}
  if (em !== fichasEm) {
    try { fichas = new Map(em ? JSON.parse(readFileSync(ARQ_FICHAS, "utf8")).agentes.map(f => [`${barras(f.pasta)}|${f.nome}`, f]) : []); fichasEm = em; } catch {}
  }
}
const FORMAS = ["favo", "gota", "abelha", "flor", "polen", "folha", "cogumelo", "pote"];  // a colmeia é da Recepção
const CORES = ["mel", "laranja", "coral", "rosa", "uva", "lavanda", "azul", "mar", "menta", "folha", "cafe", "nuvem"];
const OLHOS = ["conta", "brilho", "sono", "oculos"];
/** O bichinho: "forma-cor-olhos". Quem não tem ficha ganha um fixo, tirado da pasta e aba. */
const caraDe = (t) => ehRecepcao(t) ? "colmeia-mel-conta" : caraDaChave(chaveDe(t), fichaDe(t));
function caraDaChave(chave, f) {
  if (f && (FORMAS.includes(f.forma) || f.forma === "colmeia") && CORES.includes(f.cor) && OLHOS.includes(f.olhos)) return `${f.forma}-${f.cor}-${f.olhos}`;
  const h = createHash("sha256").update(chave).digest();
  return `${FORMAS[h[0] % FORMAS.length]}-${CORES[h[1] % CORES.length]}-${OLHOS[h[2] % 2]}`;
}
function nomeDe(t) {
  if (ehRecepcao(t)) return "Recepção";
  const k = chaveDe(t);
  if (equipe.nomes[k]) return equipe.nomes[k];
  const ficha = fichaDe(t);
  if (ficha) return nomeLimpo(ficha.nome);
  const usados = new Set([...Object.values(equipe.nomes), ...[...fichas.values()].map(f => f.nome)]);
  const nome = NOMES.find(n => !usados.has(n)) || `${NOMES[usados.size % NOMES.length]} ${Math.floor(usados.size / NOMES.length) + 1}`;
  equipe.nomes[k] = nome;
  try { gravarEquipe(); } catch {}
  return nome;
}
function salaDe(t, espaco) {
  if (ehRecepcao(t)) return "Recepção";
  if (espaco === "Plantão") return "Plantão";
  const s = equipe.membros[chaveDe(t)];
  return s && equipe.setores.includes(s) ? s : ESCRITORIO;
}
function equipePublica() { return { setores: equipe.setores }; }
const cacheGrupo = new Map();
// Pedido do grupo esperando a Recepção ficar livre (só na memória, nunca no disco nem no log).
let recadoGuardado = null;
setInterval(async () => {
  if (!recadoGuardado) return;
  if (Date.now() > recadoGuardado.ate) { recadoGuardado = null; return; }
  const rec = [...terminais.values()].filter(ehAgente).find(ehRecepcao);
  if (!rec || !["idle", "done"].includes(rec.status.state) || pendentes.has(rec.address)) return;
  const { texto } = recadoGuardado; recadoGuardado = null;
  try { await acoes.texto({ address: rec.address, texto }); setTimeout(tirarFoto, 400); } catch {}
}, 3000);  // arquivo da conversa -> mensagens (só relê quando muda)
Object.assign(acoes, {
  async memoria({ address }) { return { itens: itens(memoriaDe(address)) }; },
  async memoriaLembrar({ address, texto, linha }) { lembrar(memoriaDe(address), { texto, linha }); return { itens: itens(memoriaDe(address)) }; },
  async memoriaEsquecer({ address, linha }) { esquecer(memoriaDe(address), linha); return { itens: itens(memoriaDe(address)) }; },
  async renomear({ address, nome }) {
    const t = agenteVivo(address); if (!t) throw new Error("Esse agente não está mais aberto.");
    if (ehRecepcao(t)) throw new Error("A Recepção fica com esse nome.");
    nome = nomeLimpo(nome);
    if (!nome) throw new Error("Escreva um nome.");
    const k = chaveDe(t);
    if (Object.entries(equipe.nomes).some(([c, n]) => c !== k && n.toLowerCase() === nome.toLowerCase())) throw new Error(`Já tem alguém chamado ${nome}.`);
    equipe.nomes[k] = nome; gravarEquipe(); avisarClientes();
    return "ok";
  },
  async mudarSetor({ address, setor }) {
    const t = agenteVivo(address); if (!t) throw new Error("Esse agente não está mais aberto.");
    if (ehRecepcao(t)) throw new Error("A Recepção fica na recepção.");
    setor = nomeLimpo(setor);
    const k = chaveDe(t);
    if (!setor || setor === ESCRITORIO) delete equipe.membros[k];
    else {
      if (["recepção", "plantão"].includes(setor.toLowerCase())) throw new Error("Esse nome já é de uma sala do Bees.");
      if (!equipe.setores.includes(setor)) { if (equipe.setores.length >= 12) throw new Error("Já são 12 setores. Apague um antes."); equipe.setores.push(setor); }
      equipe.membros[k] = setor;
    }
    gravarEquipe(); avisarClientes();
    return "ok";
  },
  async apagarSetor({ setor }) {
    setor = nomeLimpo(setor);
    equipe.setores = equipe.setores.filter(s => s !== setor);
    for (const [k, s] of Object.entries(equipe.membros)) if (s === setor) delete equipe.membros[k];
    gravarEquipe(); avisarClientes();
    return { setores: equipe.setores };
  },
  // O grupo: o que cada agente disse (só as falas, sem os passos), na ordem do tempo.
  async grupo() {
    const itens = [];
    for (const t of [...terminais.values()]) {
      if (!ehAgente(t) || t.status.app !== "claude-code") continue;
      let arq; try { arq = await arquivoDaConversa(t.address); } catch { continue; }
      if (!arq) continue;
      const quem = nomeDe(t);
      let mensagens;
      try {
        const st = statSync(arq), c = cacheGrupo.get(arq);
        if (c && c.mtime === st.mtimeMs && c.size === st.size) mensagens = c.mensagens;
        else { mensagens = mensagensDe(arq).mensagens; cacheGrupo.set(arq, { mtime: st.mtimeMs, size: st.size, mensagens }); }
      } catch { continue; }
      // No grupo só a resposta final de cada pedido: o que o agente fala no meio do trabalho fica no chat dele.
      const textos = mensagens.filter(m => m.tipo === "texto");
      const finais = textos.filter((m, i) => m.quem === "voce" || !textos[i + 1] || textos[i + 1].quem === "voce");
      for (const m of finais.slice(-12))
      {
        // O recado que a Recepção passou chega como se fosse seu: mostra de onde veio.
        const doTime = m.quem === "voce" && recadoCurto(m.texto);
        if (doTime) { itens.push({ address: t.address, nome: quem, time: doTime.time, fluxo: doTime.fluxo, texto: doTime.texto.slice(0, 1500), em: m.em }); continue; }
        const daRecepcao = m.quem === "voce" && /^Pedido que chegou pela Recepção:\s*/i.test(m.texto);
        itens.push({ address: t.address, nome: quem, voce: m.quem === "voce" && !daRecepcao, recepcao: daRecepcao,
          texto: (daRecepcao ? m.texto.replace(/^Pedido que chegou pela Recepção:\s*/i, "") : m.texto).slice(0, 1500), em: m.em });
      }
    }
    itens.sort((a, b) => String(a.em || "").localeCompare(String(b.em || "")));
    return { mensagens: itens.slice(-90) };
  },
  // Falar no grupo: "@Nome ..." vai direto para essa pessoa; o resto vai para a Recepção, que distribui.
  async grupoEnviar({ texto }) {
    texto = String(texto || "").trim();
    if (!texto || texto.length > 2000) throw new Error("Mensagem vazia ou longa demais.");
    const vivos = [...terminais.values()].filter(ehAgente);
    const m = texto.match(/^@([\p{L}\p{N}]+(?: \d+)?)[\s,:]+([\s\S]+)$/u);
    if (m) {
      const alvo = vivos.find(t => nomeDe(t).toLowerCase() === m[1].toLowerCase());
      if (!alvo) throw new Error(`Não achei ninguém chamado ${m[1]} no escritório.`);
      await acoes.texto({ address: alvo.address, texto: m[2].trim() });
      setTimeout(tirarFoto, 400);
      return { para: nomeDe(alvo) };
    }
    let rec = vivos.find(ehRecepcao);
    if (!rec) {
      await acoes.painel({ nome: "recepcao" });
      for (let i = 0; i < 40 && !rec; i++) { await new Promise(ok => setTimeout(ok, 1000)); await tirarFoto(); rec = [...terminais.values()].filter(ehAgente).find(ehRecepcao); }
      if (!rec) throw new Error("Chamei a Recepção, mas ela ainda não abriu. Tente de novo em instantes.");
      for (let i = 0; i < 20 && rec.status.state === "working"; i++) { await new Promise(ok => setTimeout(ok, 1000)); await tirarFoto(); rec = terminais.get(rec.address) || rec; }
    }
    if (rec.status.state === "blocked" || pendentes.has(rec.address)) {
      // Ela está perguntando algo (ex.: confiar na pasta na primeira vez): o pedido espera e segue sozinho.
      recadoGuardado = { texto: `(no grupo) ${texto}`, ate: Date.now() + 10 * 60000 };
      return { para: "Recepção", guardado: true, address: rec.address };
    }
    await acoes.texto({ address: rec.address, texto: `(no grupo) ${texto}` });
    setTimeout(tirarFoto, 400);
    return { para: "Recepção" };
  },
});

// ---------------- Times: vários agentes no mesmo pedido (a regra mora em times.mjs) ----------------
const PASTA_RESPOSTAS = join(CASA, "agentes", "respostas");
const acharPorChave = (chave) => [...terminais.values()].find(t => ehAgente(t) && !ehRecepcao(t) && chaveDe(t) === chave);
const leTranscricao = (chave) => { const t = acharPorChave(chave); return t ? t.status.app === "claude-code" : fichaDaChave(chave)?.programa === "claude"; };
// Resposta que ninguém buscou (a parte foi parada): some no dia seguinte.
try { for (const f of readdirSync(PASTA_RESPOSTAS)) if (/^[0-9a-f]{8}\.md$/.test(f) && Date.now() - statSync(join(PASTA_RESPOSTAS, f)).mtimeMs > 86400000) unlinkSync(join(PASTA_RESPOSTAS, f)); } catch {}
function porQueParou(t) {
  const m = t.match(/limit\b.*?resets\s+([^()]+)/i);
  if (m) return `bateu no limite de uso do Claude, que volta às ${m[1].trim()}`;
  return /limit/i.test(t) ? "bateu no limite de uso do Claude" : /log ?in|authenticat/i.test(t) ? "precisa entrar de novo na conta do Claude" : "parou com erro do programa. Veja no terminal dele";
}
const mundo = {
  avisar: () => avisarClientes(),
  achar(chave) {
    const t = acharPorChave(chave);
    return t ? { address: t.address, estado: t.status.state, cara: caraDe(t), perguntando: pendentes.has(t.address) } : null;
  },
  conhecer(chave) {
    const t = acharPorChave(chave), f = fichaDaChave(chave);
    if (t) return { nome: nomeDe(t), papel: nomeLimpo(f?.papel, 40), cara: caraDe(t) };
    const nome = equipe.nomes[chave] || f?.nome;
    return nome ? { nome: nomeLimpo(nome), papel: nomeLimpo(f?.papel, 40), cara: caraDaChave(chave, f) } : null;
  },
  async abrir(chave) {
    const f = fichaDaChave(chave);
    if (!f) throw new Error("está fechado. Abra a aba dele no Bees e peça de novo");
    // A aba dele existe, mas ainda sem o programa: pode ser o Bees retomando a conversa dele agora.
    for (let i = 0; i < 20 && [...terminais.values()].some(t => t.state === "live" && chaveDe(t) === chave); i++) {
      if (acharPorChave(chave)) return;
      await new Promise(ok => setTimeout(ok, 1000));
    }
    const { comando } = await import(pathToFileURL(join(CASA, "mods", "novo-agente", "modelos.js")).href);
    const pastaDosPapeis = join(CASA, "agentes");
    const ajustes = join(pastaDosPapeis, `${f.id}.json`);
    const { argv } = comando({ ajustes: existsSync(ajustes) ? ajustes : "", programa: f.programa, modelo: f.modelo, run: [f.programa === "agy" ? "agy" : "claude"], arquivo: join(pastaDosPapeis, `${f.id}.md`), pastaDosPapeis });
    const espaco = (JSON.parse(await rodarApp(["ls"])).spaces || []).find(s => s.machine === null && s.folder && barras(s.folder) === barras(f.pasta));
    const pedido = { folder: f.pasta, argv, focus: false };
    const r = JSON.parse(await rodarApp(["do", ...(espaco ? ["tab.new", JSON.stringify({ ...pedido, space: espaco.id, name: f.nome })] : ["space.new", JSON.stringify({ ...pedido, machine: "", tab: f.nome })])]));
    if (r.error) throw new Error("não abriu: " + String(r.error).slice(0, 120));
    setTimeout(tirarFoto, 600);
  },
  mandar: (address, texto) => rodar(["send", address, texto], { timeout: 90000 }).then(() => { setTimeout(tirarFoto, 400); }),
  interromper: (address) => rodar(["interrupt", address], { timeout: 15000 }),
  arquivo: (chave, id) => { if (leTranscricao(chave)) return null; mkdirSync(PASTA_RESPOSTAS, { recursive: true }); return join(PASTA_RESPOSTAS, `${id}.md`); },
  async resposta(address, id, chave) {
    if (!leTranscricao(chave)) {
      const arq = join(PASTA_RESPOSTAS, `${id}.md`);
      try {
        if (Date.now() - statSync(arq).mtimeMs < 1500) return { chegou: true };
        const texto = readFileSync(arq, "utf8").replace(/^\ufeff/, "").trim().slice(0, 20000);
        if (texto) unlinkSync(arq);  // já está no canal do time
        return { chegou: true, texto };
      } catch { return null; }
    }
    const arq = await arquivoDaConversa(address);
    if (!arq) return { chegou: false };
    const { mensagens } = mensagensDe(arq, 12 << 20, Infinity);
    const i = mensagens.findLastIndex(m => m.quem === "voce" && m.texto.startsWith(marca(id)));
    if (i < 0) return { chegou: false };
    const fim = mensagens.findIndex((m, k) => k > i && m.quem === "voce");
    const dele = mensagens.slice(i + 1, fim < 0 ? undefined : fim), ult = dele.at(-1);
    if (ult?.falhou) return { chegou: true, falha: porQueParou(ult.texto) };
    return { chegou: true, texto: ult?.tipo === "texto" ? ult.texto : "", resto: dele.findLast(m => m.tipo === "texto")?.texto || "" };
  },
};
// Uma entrega só para os dois: assim um agente nunca recebe um time e um fluxo ao mesmo tempo.
const entrega = criarEntrega({ mundo });
const times = criarTimes({ casa: CASA, mundo, entrega }), fluxos = criarFluxos({ casa: CASA, mundo, entrega });
for (const [nome, x] of Object.entries({ times, fluxos })) setInterval(() => x.andar().catch(e => console.error(`[ponte] ${nome}:`, e.message)), 1500);
Object.assign(acoes, {
  async time(d) { return times.conversa(d); },
  async timeCriar(d) { return times.criar(d); },
  async timeMudar(d) { return times.mudar(d); },
  async timeEnviar(d) { return times.enviar(d); },
  async timeParar(d) { return times.parar(d); },
  async timeLimpar(d) { return times.limpar(d); },
  async timeApagar(d) { return times.apagar(d); },
  async fluxo(d) { return fluxos.ver(d); },
  async fluxoCriar(d) { return fluxos.criar(d); },
  async fluxoMudar(d) { return fluxos.mudar(d); },
  async fluxoRodar(d) { return fluxos.rodar(d); },
  async fluxoResponder(d) { return fluxos.responder(d); },
  async fluxoParar(d) { return fluxos.parar(d); },
  async fluxoApagar(d) { return fluxos.apagar(d); },
  // Quem pode entrar num time ou num fluxo: os agentes abertos e os que você já criou.
  async timeGente() {
    const lista = new Map();
    lerFichas();
    for (const t of terminais.values()) {
      if (!ehAgente(t) || ehRecepcao(t) || salaDe(t, ((t.labels?.where || t.where || "").split(" / "))[0]) === "Plantão") continue;
      if (!lista.has(chaveDe(t))) lista.set(chaveDe(t), { chave: chaveDe(t), nome: nomeDe(t), papel: nomeLimpo(fichaDe(t)?.papel, 40), cara: caraDe(t), pasta: t.cwd || "", aberto: true });
    }
    for (const [chave, f] of fichas) if (!lista.has(chave)) lista.set(chave, { chave, nome: nomeLimpo(equipe.nomes[chave] || f.nome), papel: nomeLimpo(f.papel, 40), cara: caraDaChave(chave, f), pasta: f.pasta, aberto: false });
    return { gente: [...lista.values()] };
  },
});
const DO_TIME = ["time", "timeCriar", "timeMudar", "timeEnviar", "timeParar", "timeLimpar", "timeApagar", "timeGente", "fluxo", "fluxoCriar", "fluxoMudar", "fluxoRodar", "fluxoResponder", "fluxoParar", "fluxoApagar"];

const PAINEIS = new Set(["recepcao", "plantao", "maquinas", "escritorio", "ilha", "novo-agente"]);
const DA_BIBLIOTECA = ["biblioteca", "bibliotecaVer", "bibliotecaApagar", "bibliotecaDesfazer", "bibliotecaPasta", "bibliotecaAbrir", "bibliotecaMostrar"];
const SEM_AGENTE = new Set([...DA_BIBLIOTECA, "rotinaQuando", "plantaoRelatorio", "painel", "plantao", "maquinas", "plantaoMontar", "plantaoMudar", "apagarSetor", "grupo", "grupoEnviar", ...DO_TIME]);  // ações que não falam com um agente
const DEVOLVEM = new Set([...DA_BIBLIOTECA, "rotinaQuando", "rotinaSalvar", "plantaoRelatorio", "conversa", "memoria", "memoriaLembrar", "memoriaEsquecer", "plantao", "maquinas", "plantaoMontar", "plantaoMudar", "apagarSetor", "grupo", "grupoEnviar", ...DO_TIME]);   // ações que devolvem dados

// As regras do Plantão (hora, aprovação) são as mesmas do Bees: lê o arquivo dele, sem copiar.
let regrasCache = null;
async function regrasDoPlantao() {
  if (regrasCache) return regrasCache;
  const arq = join(CASA, "mods", "sheet-side", "plantao-regras.js");
  if (!existsSync(arq)) return null;
  try { regrasCache = await import(pathToFileURL(arq).href); } catch { return null; }
  return regrasCache;
}

// Quando o limite renova: "renova em 3 h". Data vazia ou de 1970 (sem uso) não aparece.
function renovaEm(iso) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t) || t < Date.UTC(2000, 0, 1)) return "";
  const min = Math.round((t - Date.now()) / 60000);
  if (min <= 0) return "renova já";
  if (min < 60) return `renova em ${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `renova em ${h} h` : `renova em ${Math.round(h / 24)} dias`;
}
// `agy usage`: linhas "grupo<TAB>limite<TAB>88%<TAB>quando renova". Muda devagar: guarda 2 min.
let agyCache = null, agyEm = 0;
function usoAgy() {
  if (agyCache && Date.now() - agyEm < 120000) return Promise.resolve(agyCache);
  return new Promise(ok => execFile("agy", ["usage"], { timeout: 30000, windowsHide: true, shell: process.platform === "win32" }, (err, out) => {
    if (err) { agyCache = { erro: /not recognized|ENOENT|não é reconhecido/i.test(String(err.message)) ? "O agy não está instalado neste PC." : "O agy não devolveu o uso agora." }; agyEm = Date.now(); return ok(agyCache); }
    const grupos = [];
    for (const linha of String(out).split(/\r?\n/)) {
      const [g, rot, livre, renova] = linha.split("\t").map(s => s?.trim());
      if (!g || !rot || !/%$/.test(livre ?? "")) continue;
      const nome = g.replace(/^Claude and GPT models$/i, "Modelos Claude e GPT").replace(/^Gemini Models$/i, "Modelos Gemini");
      const janela = /five\s*hour/i.test(rot) ? "5 horas" : /week/i.test(rot) ? "Semana" : rot.slice(0, 30);
      let x = grupos.find(y => y.nome === nome);
      if (!x) grupos.push(x = { nome, limites: [] });
      x.limites.push({ janela, livre: Number(livre.replace("%", "")), renova: renovaEm(renova) });
    }
    agyCache = grupos.length ? { grupos } : { erro: "O agy não devolveu o uso agora." }; agyEm = Date.now(); ok(agyCache);
  }));
}

// ---------------- servidor ----------------
const HOSTS = new Set([`127.0.0.1:${PORTA}`, `localhost:${PORTA}`]);
function tokenOk(v) {
  if (typeof v !== "string" || v.length !== TOKEN.length) return false;
  return timingSafeEqual(Buffer.from(v), Buffer.from(TOKEN));
}
const SEG = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Cache-Control": "no-store",
};

const servidor = createServer(async (req, res) => {
  // bloqueia "DNS rebinding": só aceita quem chama pelo endereço local certo
  if (!HOSTS.has(req.headers.host || "")) { res.writeHead(403); return res.end(); }
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...SEG });
    return res.end(readFileSync(join(DIR, "index.html")));
  }
  // ícone e manifesto: o Edge usa na barra de título e na barra de tarefas (sem código, não têm nada secreto)
  if (req.method === "GET" && (url.pathname === "/icone.png" || url.pathname === "/icone-512.png")) {
    res.writeHead(200, { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "max-age=86400" });
    return res.end(readFileSync(join(DIR, url.pathname.slice(1))));
  }
  // os bichinhos: imagens que vêm com o Bees, nada secreto
  if (req.method === "GET" && /^\/caras\/(corpo|rosto)-[a-z-]+\.png$/.test(url.pathname)) {
    let img; try { img = readFileSync(join(CASA, "mods", "novo-agente", "caras", url.pathname.slice(7))); } catch { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "max-age=86400" });
    return res.end(img);
  }
  if (req.method === "GET" && url.pathname === "/manifest.webmanifest") {
    res.writeHead(200, { "Content-Type": "application/manifest+json", "X-Content-Type-Options": "nosniff" });
    return res.end(JSON.stringify({
      name: "Escritório · Bees", short_name: "Escritório", display: "standalone", start_url: "/",
      background_color: "#0b0b0d", theme_color: "#0b0b0d",
      icons: [{ src: "/icone.png", sizes: "256x256", type: "image/png" }, { src: "/icone-512.png", sizes: "512x512", type: "image/png" }],
    }));
  }
  if (req.method === "GET" && url.pathname === "/api/estado") {
    if (!tokenOk(url.searchParams.get("t"))) { res.writeHead(401); return res.end(); }
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
    res.write(`data: ${JSON.stringify(resumo())}\n\n`);
    clientes.add(res);
    const vivo = setInterval(() => res.write(": ping\n\n"), 20000);
    req.on("close", () => { clearInterval(vivo); clientes.delete(res); });
    return;
  }
  // Os bytes de um arquivo da biblioteca: GET para ver a imagem, PUT para pôr um seu. Nada vai para o log.
  if (url.pathname === "/api/biblioteca/arquivo" && (req.method === "GET" || req.method === "PUT")) {
    const origem = req.headers.origin;
    if (origem && !HOSTS.has(origem.replace(/^https?:\/\//, ""))) { res.writeHead(403); return res.end(); }
    if (!tokenOk(req.headers["x-token"])) { res.writeHead(401); return res.end(); }
    try {
      if (req.method === "GET") {
        const p = biblioteca.achar(BIBLIOTECA, url.searchParams.get("id")), dados = readFileSync(p);
        res.writeHead(200, { "Content-Type": biblioteca.mimeDe(p), "Content-Security-Policy": "sandbox", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
        return res.end(dados);
      }
      const id = await biblioteca.guardar(BIBLIOTECA, url.searchParams.get("nome"), req);
      res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, id }));
    } catch (e) { if (!res.headersSent && !res.destroyed) { res.writeHead(409, { "Content-Type": "application/json", Connection: "close" }); res.end(JSON.stringify({ ok: false, erro: e.message })); } }
    return;
  }
  if (req.method === "POST" && url.pathname.startsWith("/api/")) {
    const origem = req.headers.origin;
    if (origem && !HOSTS.has(origem.replace(/^https?:\/\//, ""))) { res.writeHead(403); return res.end(); }
    if (!tokenOk(req.headers["x-token"])) { res.writeHead(401); return res.end(); }
    const nome = url.pathname.slice(5);
    if (!Object.hasOwn(acoes, nome)) { res.writeHead(404); return res.end(); }
    let corpo = "";
    const cabe = nome === "fluxoCriar" || nome === "fluxoMudar" ? 160000 : 8000;  // um fluxo tem até 12 etapas escritas
    for await (const c of req) { corpo += c; if (corpo.length > cabe) { res.writeHead(413); return res.end(); } }
    let dados; try { dados = JSON.parse(corpo || "{}"); } catch { res.writeHead(400); return res.end(); }
    if (!SEM_AGENTE.has(nome) && !ADDR.test(String(dados.address || ""))) { res.writeHead(400); return res.end(); }
    try {
      const r = await acoes[nome](dados);
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      if (DEVOLVEM.has(nome)) return res.end(JSON.stringify({ ok: true, dados: r }));
      console.log(`[ponte] ${new Date().toLocaleTimeString()} ${nome} -> ${dados.address || dados.nome}`); // nunca registra o texto
      res.end('{"ok":true}');
      setTimeout(tirarFoto, 400);
    } catch (e) {
      res.writeHead(409, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: false, erro: e.message }));
    }
    return;
  }
  res.writeHead(404); res.end();
});

servidor.listen(PORTA, "127.0.0.1", () => {
  console.log("\n  Escritório local ligado.");
  console.log(`  Abra: http://127.0.0.1:${PORTA}/?t=${TOKEN}\n`);
  console.log("  Só este computador acessa. Feche esta janela para desligar.\n");
  seguirEventos(); tirarFoto();
  // Guarda o código para a próxima vez reabrir esta mesma ponte (pasta do usuário, só ele lê).
  try { writeFileSync(ARQ_PONTE, JSON.stringify({ porta: PORTA, token: TOKEN, pid: process.pid, versao: VERSAO }), { mode: 0o600 }); }
  catch (e) { console.error("[ponte] não guardei o código:", e.message); }
  if (QUER_ABRIR) abrirJanela(`http://127.0.0.1:${PORTA}/?t=${TOKEN}`, COMO_APP);
});
// A ponte antiga é nossa? (o pid ainda é um node; o arquivo pode ter sobrado de outro boot)
function ehNode(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return Promise.resolve(false);
  if (process.platform !== "win32") return Promise.resolve(true);
  return new Promise(ok => execFile("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { windowsHide: true },
    (err, out) => ok(!err && /"node\.exe"/i.test(out || ""))));
}
let tentativas = 0;
servidor.on("error", async e => {
  if (e.code === "EADDRINUSE") {
    let antiga = null;
    try { antiga = JSON.parse(readFileSync(ARQ_PONTE, "utf8")); } catch {}
    // Ponte de uma versão antiga do Bees: desliga ela e assume a porta.
    if (antiga?.porta === PORTA && antiga.versao !== VERSAO && tentativas < 6 && await ehNode(antiga.pid)) {
      tentativas++;
      try { process.kill(antiga.pid); } catch {}
      setTimeout(() => servidor.listen(PORTA, "127.0.0.1"), 700);
      return;
    }
    // Já tem uma ponte igual ligada: só abre a janela dela.
    if (QUER_ABRIR && antiga?.porta === PORTA && /^[0-9a-f]{48}$/.test(antiga?.token || "")) {
      abrirJanela(`http://127.0.0.1:${PORTA}/?t=${antiga.token}`, COMO_APP);
      setTimeout(() => process.exit(0), 1500);
      return;
    }
    console.error(`\n  A porta ${PORTA} já está em uso: a ponte já deve estar aberta em outra janela.\n`);
  } else console.error(e.message);
  process.exit(1);
});
