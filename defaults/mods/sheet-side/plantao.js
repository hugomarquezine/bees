// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Plantão: agentes que rodam sozinhos. As rotinas ficam em <app home>/plantao.json
// (a tela "Plantão" edita). Na hora marcada o Bees abre uma aba no space
// "Plantão", na pasta da rotina, rodando `agy -i "<tarefa>"` (o agy não gasta o
// plano do Claude). O que já rodou fica em plantao-estado.json, escrito só aqui.
// As regras de hora estão em plantao-regras.js. A tela lê as rotinas e o estado
// pelo shared("plantao"), que este vigia publica a cada volta.

import { appHome, hc, home, notify, readTextFile, run, setShared, spaces, writeTextFile } from "herdr";
import { ARQUIVO, COMPARTILHADO, ESTADO, ESPACO, comandoDe, decidir, estaRodando, nomeDaAba } from "./plantao-regras.js";

const INTERVALO = 15000;
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const sep = () => (home().includes("\\") ? "\\" : "/");
const caminho = (nome) => appHome() + sep() + nome;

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
    // Dá tempo do core reabrir os terminais: senão uma rotina rodando parece parada.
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
  return dados.rotinas.filter((r) => r && typeof r === "object" && r.id);
}

async function passo(estado, agora) {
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
    // Acabou de abrir: o terminal pode ainda não aparecer no `hc ls`.
    const ocupada = estaRodando(rotina, vivos) || agora - Number(est.aberta ?? 0) < 60000;
    if (Boolean(est.rodando) !== ocupada) { est.rodando = ocupada; mudou = true; }
    const r = decidir(rotina, est, agora, ocupada);
    if (r.mudou) mudou = true;
    if (!r.abrir) continue;
    abrir(rotina);
    est.aberta = agora;
    est.rodando = true;
    console.log(`plantao: abri "${rotina.nome ?? rotina.id}" (${r.motivo})`);
  }
  // Rotina apagada da lista: esquece o estado dela.
  const ids = new Set(rotinas.map((r) => r.id));
  for (const id of Object.keys(guardado)) if (!ids.has(id)) { delete guardado[id]; mudou = true; }

  if (mudou) {
    const novo = JSON.stringify(estado.dados, null, 2) + "\n";
    try { await writeTextFile(caminho(ESTADO), novo, estado.texto); estado.texto = novo; }
    catch { estado.dados = null; } // alguém mexeu no arquivo: relê na próxima volta
  }
  publicar({ rotinas, estado: guardado });
  return estado;
}

function abrir(rotina) {
  const pasta = String(rotina.pasta ?? "").trim() || home();
  const argv = comandoDe(rotina);
  const aba = nomeDaAba(rotina);
  const espaco = spaces().find((s) => s.machine === null && s.name === ESPACO);
  if (espaco) run("tab.new", { space: espaco.id, name: aba, folder: pasta, argv, focus: false });
  else run("space.new", { name: ESPACO, tab: aba, folder: pasta, argv, machine: "", focus: false });
  notify({ title: `Plantão: ${rotina.nome ?? rotina.id}`, body: "Comecei a rotina numa aba do space Plantão.", level: "info",
    action: { name: "mod.open", args: { name: "plantao" } } });
}

// A primeira rotina, desligada: checagem noturna, só de leitura, da segurança do
// Supabase dos apps MarQ. Ligue na tela "Plantão" quando quiser.
function exemplo() {
  return {
    id: "seguranca-supabase",
    nome: "Segurança Supabase",
    ativa: false,
    quando: "todo dia 03:00",
    pasta: "D:\\PC HUGO\\CODE\\APPS-MarQ",
    agente: "agy",
    tarefa: TAREFA_SUPABASE,
  };
}

export const TAREFA_SUPABASE = [
  "Rotina de plantão: checagem de segurança do Supabase dos apps MarQ nesta pasta.",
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
  "5) Escreva um relatório curto em português em .plantao/seguranca-supabase-AAAA-MM-DD.md (data de hoje) nesta pasta:",
  "primeira linha TUDO FECHADO ou ATENÇÃO: N problemas; depois um item por problema (app, o que é, onde, correção sugerida em SQL para eu aprovar).",
  "Não aplique nenhuma correção. Se não conseguir acessar um projeto, diga isso no relatório em vez de tentar outro jeito.",
  "No fim, diga numa linha onde ficou o relatório.",
].join(" ");
