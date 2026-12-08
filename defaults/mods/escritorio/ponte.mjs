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
import { existsSync, readFileSync, writeFileSync, openSync, readSync, closeSync, fstatSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { homedir, cpus, totalmem, freemem, hostname } from "node:os";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const DIR = dirname(fileURLToPath(import.meta.url));
const PORTA = Number((process.argv.find(a => a.startsWith("--porta=")) || "--porta=47900").split("=")[1]);
const TOKEN = randomBytes(24).toString("hex");
// Versão = impressão do próprio arquivo: quando o Bees atualiza, a ponte nova troca a velha.
const VERSAO = createHash("sha256").update(readFileSync(fileURLToPath(import.meta.url))).digest("hex").slice(0, 12);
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
  return { texto: pergunta.slice(0, 300), opcoes: ops.slice(0, 9) };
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
  const lista = [];
  for (const t of terminais.values()) {
    if (!ehAgente(t)) continue;
    const onde = (t.labels && t.labels.where) || t.where || "";
    const [espaco, aba] = onde.split(" / ");
    const p = perguntas.get(t.address);
    lista.push({
      address: t.address,
      app: t.status.app,
      estado: t.status.state,              // working | blocked | done | idle | error
      desde: t.status_ms || null,
      titulo: t.title || "",
      sala: espaco || "Sem espaço",
      aba: aba || "",
      pasta: t.cwd || "",
      recepcao: ehRecepcao(t),
      pergunta: t.status.state === "blocked" && p ? { texto: p.texto, opcoes: p.opcoes } : null,
    });
  }
  lista.sort((a, b) => a.sala.localeCompare(b.sala) || a.address.localeCompare(b.address, undefined, { numeric: true }));
  return { versao, agentes: lista, em: Date.now() };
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
  }
  terminais = novo;
  await Promise.all(leituras.map(atualizarPergunta));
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
function mensagensDe(arquivo) {
  const saida = [];
  for (const linha of lerFim(arquivo).split("\n")) {
    if (!linha.trim()) continue;
    let o; try { o = JSON.parse(linha); } catch { continue; }
    if ((o.type !== "user" && o.type !== "assistant") || o.isSidechain || o.isMeta) continue;
    const c = o.message?.content;
    const partes = typeof c === "string" ? [{ type: "text", text: c }] : Array.isArray(c) ? c : [];
    for (const p of partes) {
      if (p.type === "text") {
        const t = String(p.text || "").trim();
        if (!t || t.startsWith("<")) continue; // comandos internos e avisos do sistema
        const quem = o.type === "user" ? "voce" : "agente";
        const ult = saida[saida.length - 1];
        if (ult && ult.quem === quem && quem === "agente" && ult.tipo === "texto") ult.texto += "\n\n" + t;
        else saida.push({ quem, tipo: "texto", texto: t.slice(0, 12000), em: o.timestamp || null });
      } else if (p.type === "tool_use" && o.type === "assistant") {
        saida.push({ quem: "agente", tipo: "ferramenta", nome: curto(p.name, 40), dica: dicaDaFerramenta(p.name, p.input || {}), em: o.timestamp || null });
      }
    }
  }
  return saida.slice(-120);
}
async function conversaDoAgente(address) {
  const t = terminais.get(address);
  if (!t) throw new Error("Esse agente não está mais aberto.");
  const d = JSON.parse(await rodar(["get", address, "--json"]));
  const pid = d.foreground?.pid;
  if (!pid || !(d.status?.app === "claude-code" || /^claude(\.exe)?$/i.test(d.foreground?.name || "")))
    return { suportado: false, mensagens: [] };
  let sessao; try { sessao = JSON.parse(readFileSync(join(CLAUDE, "sessions", `${pid}.json`), "utf8")); } catch {}
  if (!sessao?.sessionId || !/^[0-9a-f-]{8,64}$/i.test(sessao.sessionId)) return { suportado: true, mensagens: [] };
  const arq = join(CLAUDE, "projects", pastaCodificada(sessao.cwd || d.cwd), `${sessao.sessionId}.jsonl`);
  if (!existsSync(arq)) return { suportado: true, mensagens: [] };
  return { suportado: true, mensagens: mensagensDe(arq) };
}

const acoes = {
  // ler a conversa do agente (só leitura)
  async conversa({ address }) { return conversaDoAgente(address); },
  // escolher uma opção numerada de uma pergunta (aperta a tecla do número)
  async opcao({ address, n }) {
    const t = agenteVivo(address);
    if (!t) throw new Error("Esse agente não está mais aberto.");
    if (t.status.state !== "blocked") throw new Error("Esse agente não está mais esperando resposta.");
    if (!/^[1-9]$/.test(String(n))) throw new Error("Opção inválida.");
    await rodar(["keys", address, String(n)]);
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
        const liberada = regras ? !!regras.liberada(r) : r.proposta !== true;
        return {
          id: curto(r.id, 60), nome: curto(r.nome || r.id, 60), resumo: curto(r.resumo, 200), quando, agente: curto(r.agente, 20),
          situacao: r.proposta === true || !r.aprovacao ? "proposta" : !liberada ? "aprovar" : r.ativa === false ? "pausada" : "ativa",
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
const PAINEIS = new Set(["recepcao", "plantao", "maquinas"]);
const SEM_AGENTE = new Set(["painel", "plantao", "maquinas"]);  // ações que não falam com um agente
const DEVOLVEM = new Set(["conversa", "plantao", "maquinas"]);   // ações que devolvem dados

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
  if (req.method === "POST" && url.pathname.startsWith("/api/")) {
    const origem = req.headers.origin;
    if (origem && !HOSTS.has(origem.replace(/^https?:\/\//, ""))) { res.writeHead(403); return res.end(); }
    if (!tokenOk(req.headers["x-token"])) { res.writeHead(401); return res.end(); }
    const nome = url.pathname.slice(5);
    if (!Object.hasOwn(acoes, nome)) { res.writeHead(404); return res.end(); }
    let corpo = "";
    for await (const c of req) { corpo += c; if (corpo.length > 8000) { res.writeHead(413); return res.end(); } }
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
