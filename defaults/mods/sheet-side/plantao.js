// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Plantão: agentes que rodam sozinhos. As rotinas ficam em <app home>/plantao.json
// (a tela "Plantão" edita; o montador e a Recepção escrevem propostas). Na hora
// marcada o Bees escreve <app home>/plantao/<id>/rodada.md (a tarefa, onde fica o
// relatório anterior, onde escrever o novo) e abre uma aba no space "Plantão"
// com `agy -i "leia rodada.md"` (o agy não gasta o plano do Claude). Depois
// acompanha a rodada até o relatório aparecer:
//   STATUS: ok       guarda o resultado, fecha a aba, sem aviso;
//   STATUS: atencao  avisa com o resumo (clicar abre o relatório) e deixa a aba;
//   sem relatório    no tempo máximo, fecha e marca "não terminou".
// O que já rodou fica em plantao-estado.json, escrito só aqui. As regras de hora,
// aprovação e relatório estão em plantao-regras.js.

import { appHome, hc, home, notify, panes, readTextFile, run, setShared, spaces, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import {
  ARQUIVO, COMPARTILHADO, ESTADO, ESPACO, MAX_MINUTOS, MAX_RELATORIOS,
  carimbo, comandoDe, decidir, lerRelatorio, nomeDaAba, pastaDe, receberProposta, textoDaRodada,
} from "./plantao-regras.js";

const INTERVALO = 15000;
const ESPERA_RELATORIO = 60000;   // o agente parou: espera mais um pouco pelo relatório
const SHELLS = /^(powershell|pwsh|cmd|bash|zsh|fish|sh|nu|dash|ksh)(\.exe)?$/i;
const RELATORIO = /^\d{4}-\d{2}-\d{2}-\d{4}\.md$/;
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const sep = () => (home().includes("\\") ? "\\" : "/");
const caminho = (...partes) => [appHome(), ...partes].join(sep());
const ehShell = (programa) => SHELLS.test(String(programa ?? "").split(/[\\/]/).pop());

let rodando = false;
let publicado = "";

/** Mostra à tela (mods/plantao) as rotinas e o estado, só quando mudam. */
function publicar(valor) {
  const texto = JSON.stringify(valor);
  if (texto === publicado) return;
  publicado = texto;
  setShared(COMPARTILHADO, valor);
}

/** Liga o plantão uma vez por janela (a parte "foot" da barra lateral chama). */
export function vigiarPlantao(cx) {
  if (rodando) return null;
  rodando = true;
  return cx.spawn(async (cx) => {
    // Dá tempo do core reabrir os terminais: senão uma rodada viva parece fechada.
    await cx.sleep(8000);
    let estado = { texto: null, dados: null };
    for (;;) {
      try { estado = await passo(estado, Date.now()); }
      catch (e) { console.warn("plantao:", String(e?.message ?? e)); }
      await cx.sleep(INTERVALO);
    }
  });
}

async function terminais() {
  const r = await hc(["ls", "--json"]);
  if (r.code !== 0) return null;
  return json(r.stdout)?.terminals ?? [];
}

async function lerRotinas() {
  const arquivo = caminho(ARQUIVO);
  const texto = await readTextFile(arquivo).catch(() => null);
  if (texto === null) {
    // Primeira vez: deixa a rotina de exemplo, desligada.
    const inicial = JSON.stringify({ rotinas: [exemplo()] }, null, 2) + "\n";
    try { await writeTextFile(arquivo, inicial, null); } catch {}
    return [];
  }
  const dados = json(texto);
  if (!Array.isArray(dados?.rotinas)) {
    publicar({ erro: `O arquivo ${ARQUIVO} está com erro. Corrija ou apague para recomeçar.` });
    return null;
  }
  return dados.rotinas.filter((r) => r && typeof r === "object" && typeof r.id === "string" && r.id);
}

const ID_BOM = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

// O aviso fica até você clicar (12 h). Zero não serve: no Bees ele some na hora.
const FICA = 12 * 3600000;

// ---------------------------------------------------------------- rotinas dos próprios agentes
// Um agente criado no "Novo agente" propõe uma rotina dele gravando
// agentes/rotinas/<id dele>/propostas/<nome>.json. O vigia leva para o plantao.json,
// sempre como proposta, e apaga o arquivo. O dono é a pasta, não o que está escrito nele.

async function fichas() {
  const lista = json(await readTextFile(caminho("agentes.json")).catch(() => null))?.agentes;
  return new Map((Array.isArray(lista) ? lista : []).filter((f) => /^[\w-]+$/.test(String(f?.id))).map((f) => [f.id, f]));
}

const estranhos = new Map();   // arquivo que não deu para ler -> o texto: pode estar no meio da escrita

async function recolherPropostas() {
  const raiz = caminho("agentes", "rotinas");
  const donos = await fs.readdir(raiz).catch(() => []);
  if (!donos.length) return;
  let gente = null;
  for (const dono of donos) {
    const dir = [raiz, dono, "propostas"].join(sep());
    const nomes = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith(".json"));
    if (!nomes.length) continue;
    const ficha = (gente ??= await fichas()).get(dono);
    if (!ficha) continue;
    for (const n of nomes) {
      const arq = dir + sep() + n, slug = n.slice(0, -5);
      const texto = await readTextFile(arq).catch(() => null);
      const dados = json(texto);
      if (!dados && estranhos.get(arq) !== texto) { estranhos.set(arq, texto); continue; }
      estranhos.delete(arq);
      const antes = await readTextFile(caminho(ARQUIVO)).catch(() => null);
      const tudo = json(antes);
      if (!Array.isArray(tudo?.rotinas)) return;   // o plantao.json está com erro: a proposta espera
      const r = /^[a-z0-9][a-z0-9_-]{0,40}$/.test(slug) ? receberProposta(tudo.rotinas, dono, slug, dados) : { erro: "o nome do arquivo só pode ter letras minúsculas, números e traços" };
      if (!r.erro) await writeTextFile(caminho(ARQUIVO), JSON.stringify(tudo, null, 2) + "\n", antes);
      await fs.unlink(arq);
      const ver = { name: "mod.open", args: { name: "plantao" } };
      if (r.erro) notify({ title: `${ficha.nome} tentou criar uma rotina e não deu`, body: `Motivo: ${r.erro}. Peça a ele para tentar de novo.`, level: "warning" });
      else if (r.tipo === "pausada") notify({ title: `${ficha.nome} pausou uma rotina`, body: r.rotina.nome ?? r.rotina.id, action: ver });
      else notify({ title: `${ficha.nome} propôs ${r.tipo === "nova" ? "uma rotina" : "uma mudança na rotina"}`, body: `${r.rotina.nome}: ${r.rotina.quando}. Só roda depois que você aprovar.`, timeout: FICA, action: ver });
    }
  }
}

/** O papel, os ajustes e o modelo do dono, para a rodada abrir como ele. */
async function comoDono(id) {
  const ficha = (await fichas()).get(id);
  if (!ficha) throw new Error("o agente dono desta rotina não existe mais");
  const papel = caminho("agentes", `${id}.md`), ajustes = caminho("agentes", `${id}.json`);
  const existe = async (p) => (await readTextFile(p).catch(() => null)) !== null;
  if (!(await existe(papel))) throw new Error("não achei o papel do agente dono desta rotina");
  return { programa: ficha.programa, modelo: /^[\w.-]+$/.test(String(ficha.modelo)) ? ficha.modelo : "", pasta: caminho("agentes"), trabalho: ficha.pasta, papel, ajustes: (await existe(ajustes)) ? ajustes : "" };
}

async function passo(estado, agora) {
  try { await recolherPropostas(); } catch (e) { console.warn("plantao: propostas:", String(e?.message ?? e)); }
  const rotinas = await lerRotinas();
  if (rotinas === null) return estado; // arquivo com erro: não mexe em nada
  const vivos = await terminais();
  if (vivos === null) return estado; // core fora: não dá para saber o que roda

  if (estado.dados === null) {
    estado.texto = await readTextFile(caminho(ESTADO)).catch(() => null);
    estado.dados = json(estado.texto) ?? {};
    if (!estado.dados.rotinas || typeof estado.dados.rotinas !== "object") estado.dados.rotinas = {};
  }
  const guardado = estado.dados.rotinas;
  let mudou = false;
  for (const rotina of rotinas) {
    const est = guardado[rotina.id] ?? (guardado[rotina.id] = {});
    if ("rodando" in est) { delete est.rodando; mudou = true; } // campo da primeira versão
    if (!ID_BOM.test(rotina.id)) {
      const aviso = "O id da rotina só pode ter letras, números e traços.";
      if (est.aviso !== aviso) { est.aviso = aviso; mudou = true; }
      continue;
    }
    if (est.rodada && await acompanhar(rotina, est, vivos, agora)) mudou = true;
    const r = decidir(rotina, est, agora, Boolean(est.rodada));
    if (r.mudou) mudou = true;
    if (!r.abrir) continue;
    try {
      await iniciar(rotina, est, vivos, agora);
      console.log(`plantao: abri "${rotina.nome ?? rotina.id}" (${r.motivo})`);
    } catch (e) {
      est.aviso = "Não consegui abrir: " + String(e?.message ?? e).slice(0, 160);
    }
    mudou = true;
  }
  // Rotina apagada da lista: esquece o estado dela (os relatórios ficam na pasta).
  const ids = new Set(rotinas.map((r) => r.id));
  for (const id of Object.keys(guardado)) if (!ids.has(id)) { delete guardado[id]; mudou = true; }

  if (mudou) {
    const novo = JSON.stringify(estado.dados, null, 2) + "\n";
    try { await writeTextFile(caminho(ESTADO), novo, estado.texto); estado.texto = novo; }
    catch { estado.dados = null; } // alguém mexeu no arquivo: relê na próxima volta
  }
  const donos = rotinas.some((r) => r.dono) ? Object.fromEntries([...(await fichas())].map(([id, f]) => [id, f.nome])) : {};
  publicar({ rotinas, estado: guardado, donos });
  return estado;
}

// ---------------------------------------------------------------- abrir uma rodada

async function relatorios(dir) {
  const nomes = await fs.readdir(dir).catch(() => []);
  return nomes.filter((n) => RELATORIO.test(n)).sort();
}

async function iniciar(rotina, est, vivos, agora) {
  const s = sep();
  const dono = rotina.dono ? await comoDono(rotina.dono) : null;
  const dir = caminho(...pastaDe(rotina));
  await fs.mkdir(dir, { recursive: true });
  const anteriores = await relatorios(dir);
  const anterior = anteriores.length ? dir + s + anteriores[anteriores.length - 1] : null;
  // Um nome novo, depois do último (duas rodadas no mesmo minuto, relógio que voltou).
  let quando = agora;
  while (anterior && dir + s + carimbo(quando) + ".md" <= anterior) quando += 60000;
  const relatorio = dir + s + carimbo(quando) + ".md";
  const maxMinutos = Math.max(1, Math.min(24 * 60, Number(rotina.maxMinutos) || MAX_MINUTOS));
  const brief = dir + s + "rodada.md";
  await fs.writeFile(brief, textoDaRodada(dono ? { ...rotina, pasta: rotina.pasta || dono.trabalho } : rotina, { relatorio, anterior, agora, maxMinutos }));

  const nome = rotina.nome ?? rotina.id;
  const mensagem = `Rotina do Plantão “${nome}”. Leia o arquivo ${brief} e faça o que ele pede, até escrever o relatório.`;
  const argv = comandoDe(rotina, mensagem, dir, dono);
  const aba = nomeDaAba(rotina);
  const pasta = String(rotina.pasta || dono?.trabalho || "").trim() || home();
  // Abas antigas com o mesmo nome (uma rodada que pediu atenção fica aberta) não são esta.
  const antes = vivos.filter((t) => String(t.where ?? "").endsWith(" / " + aba)).map((t) => t.address);
  const espaco = spaces().find((x) => x.machine === null && x.name === ESPACO);
  if (espaco) run("tab.new", { space: espaco.id, name: aba, folder: pasta, argv, focus: false });
  else run("space.new", { name: ESPACO, tab: aba, folder: pasta, argv, machine: "", focus: false });
  est.rodada = { inicio: agora, aba, relatorio, maxMinutos, antes, terminal: null };
  est.aberta = agora;
}

// ---------------------------------------------------------------- acompanhar

/** Olha a rodada em andamento. Devolve true se mudou o estado. */
async function acompanhar(rotina, est, vivos, agora) {
  const rd = est.rodada;
  let mudou = false;
  let t = null;
  if (rd.terminal) t = vivos.find((v) => v.address === rd.terminal && v.state === "live") ?? null;
  else {
    t = vivos.find((v) => v.state === "live" && String(v.where ?? "").endsWith(" / " + rd.aba) && !(rd.antes ?? []).includes(v.address)) ?? null;
    if (t) { rd.terminal = t.address; mudou = true; }
  }
  const agente = Boolean(t) && !ehShell(t.agent);
  if (agente && !rd.viuAgente) { rd.viuAgente = true; mudou = true; }
  if (t?.status === "working" && !rd.trabalhou) { rd.trabalhou = true; mudou = true; }

  const rel = lerRelatorio(await readTextFile(rd.relatorio).catch(() => null));
  if (rel) { await concluir(rotina, est, rel.status, rel.resumo, agora, { relatorio: true }); return true; }

  // Esperando você (uma permissão): avisa uma vez.
  if (t?.status === "blocked" && !rd.avisouBloqueio) {
    rd.avisouBloqueio = true;
    notify({ title: `Plantão: ${rotina.nome ?? rotina.id} está esperando você`, body: "O agente pediu uma permissão ou fez uma pergunta.",
      level: "warning", action: { name: "agent.focus", args: { terminal: t.address } } });
    mudou = true;
  }

  const parou = Boolean(t) && ((rd.trabalhou && (t.status === "idle" || t.status === "done")) || (rd.viuAgente && !agente));
  if (parou) {
    if (!rd.parou) { rd.parou = agora; mudou = true; }
    else if (agora - rd.parou > ESPERA_RELATORIO) { await concluir(rotina, est, "falhou", "O agente terminou sem escrever o relatório.", agora, { foco: t.address }); return true; }
  } else if (rd.parou) { delete rd.parou; mudou = true; }

  // A aba sumiu (fechada à mão, PC reiniciou) e não há relatório.
  if (rd.terminal && !t) { await concluir(rotina, est, "falhou", "A aba fechou antes do relatório.", agora, {}); return true; }
  if (!rd.terminal && agora - rd.inicio > 5 * 60000) { await concluir(rotina, est, "falhou", "A aba do agente não abriu.", agora, {}); return true; }

  if (agora - rd.inicio > rd.maxMinutos * 60000) {
    if (t) run("terminal.kill", { terminal: t.address });
    await concluir(rotina, est, "falhou", `Não terminou em ${rd.maxMinutos} min: fechei a aba.`, agora, {});
    return true;
  }
  return mudou;
}

const abrirRelatorio = (relatorio, nome) => ({ name: "tab.new", args: { mod: "plantao", props: { relatorio, titulo: nome }, name: `Relatório: ${nome}` } });

/** Fecha a rodada. `relatorio`: ela escreveu o relatório; `foco`: terminal vivo para o aviso abrir. */
async function concluir(rotina, est, status, resumo, agora, { relatorio = false, foco = null } = {}) {
  const rd = est.rodada;
  const nome = rotina.nome ?? rotina.id;
  delete est.rodada;
  est.resultado = { status, resumo, quando: agora, inicio: rd.inicio, relatorio: relatorio ? rd.relatorio : null };
  const pane = rd.terminal ? panes().find((p) => p.terminal === rd.terminal) : null;
  if (status === "ok") {
    // Tudo certo: fecha a aba em silêncio, a não ser que você queira receber o resultado toda vez.
    if (rotina.avisar === true && relatorio) notify({ title: nome, body: resumo, timeout: FICA, action: abrirRelatorio(rd.relatorio, nome) });
    if (pane) run("tab.close", { id: pane.tab, confirmed: true });
    else if (rd.terminal) run("terminal.kill", { terminal: rd.terminal });
  } else if (status === "atencao") {
    notify({ title: `Plantão: ${nome} pede atenção`, body: resumo, level: "warning", timeout: FICA, action: abrirRelatorio(rd.relatorio, nome) });
  } else {
    notify({ title: `Plantão: ${nome} não terminou`, body: resumo, level: "error",
      action: foco ? { name: "agent.focus", args: { terminal: foco } } : { name: "mod.open", args: { name: "plantao" } } });
  }
  // Guarda só os últimos relatórios.
  const dir = caminho(...pastaDe(rotina));
  const nomes = await relatorios(dir);
  for (const n of nomes.slice(0, Math.max(0, nomes.length - MAX_RELATORIOS))) await fs.unlink(dir + sep() + n).catch(() => {});
}

// ---------------------------------------------------------------- exemplo

// A primeira rotina, desligada e sem aprovação: checagem noturna, só de leitura,
// da segurança do Supabase dos apps MarQ. Ative na tela "Plantão" quando quiser.
function exemplo() {
  return {
    id: "seguranca-supabase",
    nome: "Segurança Supabase",
    resumo: "Toda noite confere, só lendo, se os bancos Supabase dos apps MarQ estão fechados.",
    ativa: false,
    quando: "todo dia 03:00",
    pasta: "D:\\PC HUGO\\CODE\\APPS-MarQ",
    agente: "agy",
    entrega: "Relatório: TUDO FECHADO ou a lista de problemas, cada um com a correção em SQL para você aprovar.",
    maxMinutos: 30,
    tarefa: TAREFA_SUPABASE,
  };
}

export const TAREFA_SUPABASE = [
  "Checagem de segurança do Supabase dos apps MarQ nesta pasta.",
  "REGRA PRINCIPAL: SOMENTE LEITURA.",
  "Nunca altere banco, tabelas, políticas, buckets, usuários, funções, migrações ou configurações.",
  "Não rode INSERT, UPDATE, DELETE, ALTER, CREATE, DROP, GRANT, REVOKE, TRUNCATE, nem supabase db push, db reset ou migration up.",
  "Só consultas SELECT em catálogos (pg_tables, pg_class, pg_policies, storage.buckets) e leitura de arquivos.",
  "Nunca mostre, copie ou grave chaves, tokens, senhas ou connection strings: se achar uma exposta, cite só o arquivo e a linha, nunca o valor.",
  "Passos:",
  "1) Ache os apps desta pasta que usam Supabase (supabase/config.toml, .env.example, código com createClient) e o projeto de cada um.",
  "2) Em cada projeto que você conseguir ler (CLI do Supabase já logada ou MCP do Supabase), liste as tabelas dos schemas public e storage e confira:",
  "RLS ligado em toda tabela; nenhuma tabela sem política; nenhuma política de escrita aberta para anon ou authenticated com using (true) ou with check (true).",
  "3) Liste os buckets públicos (storage.buckets com public = true). Os apps guardam arquivos no Cloudflare R2, então bucket público no Supabase é suspeito.",
  "4) Procure chaves expostas: service_role ou sb_secret em arquivo versionado, em código de front-end ou em .env commitado.",
  "No relatório: STATUS: ok só se estiver tudo fechado; senão STATUS: atencao e um item por problema (app, o que é, onde, correção sugerida em SQL para aprovar).",
  "Não aplique nenhuma correção. Se não conseguir acessar um projeto, diga isso no relatório em vez de tentar outro jeito.",
].join(" ");
