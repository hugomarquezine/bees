// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Sessões que não se perdem: quando o PC reinicia, o herdr-core reabre cada
// terminal guardado ("keep") como um shell vazio no mesmo lugar, mas o agente
// que rodava ali some. Aqui o Bees anota, de tempo em tempo, qual conversa do
// Claude Code roda em cada terminal (o Claude grava isso em
// ~/.claude/sessions/<pid>.json) e, quando vê o mesmo terminal voltar com um
// shell novo, roda `claude --resume <conversa>` nele sozinho.
//
// Só lê o id da conversa e a pasta, nunca o conteúdo. Se você sair do Claude
// de propósito (o shell continua o mesmo), a anotação é apagada e nada reabre.

import { appHome, hc, home, readTextFile, writeTextFile } from "herdr";

const INTERVALO = 10000;
const SHELLS = /^(powershell|pwsh|cmd|bash|zsh|fish|sh|nu)(\.exe)?$/i;
const base = (p) => String(p ?? "").split(/[\\/]/).pop() ?? "";
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const sep = () => (home().includes("\\") ? "\\" : "/");

let rodando = false;

/** Liga o vigia uma vez por janela (a parte "foot" da barra lateral chama). */
export function vigiarSessoes(cx) {
  if (rodando) return null;
  rodando = true;
  return cx.spawn(async (cx) => {
    const arquivo = appHome() + sep() + "sessoes.json";
    let texto = await readTextFile(arquivo).catch(() => null);
    let salvo = json(texto) ?? { terminais: {} };
    if (!salvo.terminais || typeof salvo.terminais !== "object") salvo = { terminais: {} };
    // Dá tempo do core reabrir os terminais e dos shells chegarem ao prompt.
    await cx.sleep(4000);
    for (;;) {
      try {
        const mudou = await passo(salvo);
        if (mudou) {
          const novo = JSON.stringify(salvo, null, 2);
          try { await writeTextFile(arquivo, novo, texto); texto = novo; }
          catch { texto = await readTextFile(arquivo).catch(() => null); }
        }
      } catch (e) {
        console.warn("sessoes:", String(e?.message ?? e));
      }
      await cx.sleep(INTERVALO);
    }
  });
}

async function terminais() {
  const r = await hc(["ls", "--json"]);
  if (r.code !== 0) return [];
  return (json(r.stdout)?.terminals ?? []).filter((t) => t.state === "live");
}

async function detalhes(address) {
  const r = await hc(["get", address, "--json"]);
  return r.code === 0 ? json(r.stdout) : null;
}

async function conversaDoClaude(pid) {
  const s = sep();
  const info = json(await readTextFile(`${home()}${s}.claude${s}sessions${s}${pid}.json`).catch(() => null));
  return info?.sessionId ? { sessionId: String(info.sessionId), cwd: String(info.cwd ?? "") } : null;
}

// O agente criado no "Novo agente" volta com o modelo e o papel dele (a ficha é achada pela pasta e aba).
async function ficha(cwd, onde) {
  const barras = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const aba = String(onde ?? "").split(" / ")[1] ?? "";
  const lista = json(await readTextFile(appHome() + sep() + "agentes.json").catch(() => ""))?.agentes;
  const f = Array.isArray(lista) ? lista.find((x) => x?.programa === "claude" && x.nome === aba && barras(x.pasta) === barras(cwd)) : null;
  if (!f || !/^[\w-]+$/.test(String(f.id))) return null;
  const papel = [appHome(), "agentes", `${f.id}.md`].join(sep());
  const ajustes = [appHome(), "agentes", `${f.id}.json`].join(sep());
  const existe = async (p) => (await readTextFile(p).catch(() => null)) !== null ? p : "";
  return { modelo: /^[\w.-]+$/.test(String(f.modelo)) ? f.modelo : "", papel: await existe(papel), ajustes: await existe(ajustes) };
}

// O que digitar no shell para voltar à pasta e retomar a conversa.
function comando(shell, cwd, sessionId, agente) {
  if (!/^[0-9a-f-]{8,64}$/i.test(sessionId)) return null;
  const nome = base(shell).toLowerCase();
  const aspas = (p) => /^(powershell|pwsh)/.test(nome) ? `'${p.replace(/'/g, "''")}'` : /^cmd/.test(nome) ? `"${p}"` : `'${p.replace(/'/g, "'\\''")}'`;
  const resume = `claude --resume ${sessionId}` + (agente?.modelo ? ` --model ${agente.modelo}` : "") + (agente?.papel ? ` --append-system-prompt-file ${aspas(agente.papel)}` : "") + (agente?.ajustes ? ` --settings ${aspas(agente.ajustes)}` : "");
  if (!cwd) return resume;
  if (/^(powershell|pwsh)/.test(nome)) return `Set-Location -LiteralPath '${cwd.replace(/'/g, "''")}'; ${resume}`;
  if (/^cmd/.test(nome)) return cwd.includes('"') ? resume : `cd /d "${cwd}" && ${resume}`;
  return `cd '${cwd.replace(/'/g, "'\\''")}' && ${resume}`;
}

async function passo(salvo) {
  const lista = salvo.terminais;
  let mudou = false;
  const vivos = new Set();
  const agora = await terminais();
  if (!agora.length) return false; // core ainda subindo: não mexe em nada
  for (const t of agora) {
    vivos.add(t.address);
    const d = await detalhes(t.address);
    if (!d) continue;
    const fg = d.foreground;
    const claude = d.status?.app === "claude-code" || /^claude(\.exe)?$/i.test(fg?.name ?? "");
    const anotado = lista[t.address];
    if (anotado?.sumiu) { delete anotado.sumiu; mudou = true; }

    if (claude && fg?.pid) {
      const conversa = await conversaDoClaude(fg.pid);
      if (!conversa) continue;
      const nova = { sessionId: conversa.sessionId, cwd: conversa.cwd || d.cwd, shellPid: d.pid, criado: d.created_ms, onde: t.where ?? "" };
      if (!anotado || anotado.sessionId !== nova.sessionId || anotado.shellPid !== nova.shellPid || anotado.onde !== nova.onde) {
        lista[t.address] = nova;
        mudou = true;
      }
      continue;
    }

    if (!anotado) continue;
    const soShell = !fg || SHELLS.test(base(fg.argv?.[0] ?? fg.name));
    if (!soShell) continue;
    if (anotado.criado !== d.created_ms) { delete lista[t.address]; mudou = true; continue; }
    if (anotado.shellPid === d.pid) {
      // Mesmo shell: você saiu do Claude de propósito. Não reabre.
      delete lista[t.address];
      mudou = true;
      continue;
    }
    // Shell novo no mesmo terminal: o core reabriu depois de reiniciar.
    const linha = comando(d.argv?.[0], anotado.cwd, anotado.sessionId, await ficha(anotado.cwd, anotado.onde));
    anotado.shellPid = d.pid;
    mudou = true;
    if (linha) {
      const r = await hc(["send", t.address, linha]);
      console.log(`sessoes: retomei a conversa em ${t.address} (${anotado.onde}):`, r.code === 0 ? "ok" : r.stderr.trim().slice(0, 200));
    }
  }
  // Terminal que sumiu: guarda por um dia (o core pode demorar a reabrir), depois esquece.
  for (const [a, n] of Object.entries(lista)) {
    if (vivos.has(a)) continue;
    if (!n.sumiu) { n.sumiu = Date.now(); mudou = true; }
    else if (Date.now() - n.sumiu > 86400000) { delete lista[a]; mudou = true; }
  }
  return mudou;
}
