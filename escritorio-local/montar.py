# Gera escritorio-local/index.html a partir do protótipo aprovado (prototipos/escritorio.html),
# trocando os dados de exemplo pelos agentes reais que a ponte entrega.
# Rode de novo sempre que o protótipo mudar: python montar.py
import os, re
AQUI = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(AQUI, "..", "prototipos", "escritorio.html"), encoding="utf-8").read()
h = src
def rep(old, new, count=1):
    global h
    n = h.count(old)
    assert n == count, f"esperava {count}x, achei {n}x: {old[:70]!r}"
    h = h.replace(old, new)

# ---------- CSS: "?" na cabeça no lugar do balão, lista de opções ----------
CSS = """
  /* ---- escritório ao vivo: sinal "?" na cabeça no lugar do balão ---- */
  .lbl.need { height: 26px; padding: 0 10px 0 4px; border-radius: 13px; flex-direction: row; align-items: center; gap: 6px;
    background: #0d0e13eb; border: 1.5px solid var(--need); color: var(--text); max-width: 220px; white-space: nowrap; z-index: 2;
    box-shadow: 0 0 0 4px #ff6b4a2e, 0 6px 16px -8px #000c; animation: chama 1.6s ease-in-out infinite; }
  .lbl.need::after { display: none; }
  .lbl.need .bang { width: 18px; height: 18px; font-size: 12px; background: var(--need); color: #1d0b05; }
  @keyframes chama { 50% { box-shadow: 0 0 0 8px #ff6b4a12, 0 6px 16px -8px #000c; } }
  @media (prefers-reduced-motion: reduce) { .lbl.need { animation: none; } }
  .opts { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
  .opts button { justify-content: flex-start; text-align: left; white-space: normal; line-height: 1.35; min-height: 40px; }
  .opts button b { font-variant-numeric: tabular-nums; }
  .ask .big { white-space: pre-wrap; }
"""
rep("</style>", CSS + "</style>")

# ---------- "?" em vez de "!" e etiqueta compacta ----------
rep('`<span class="bang${solid ? " solid" : ""}">!</span>`', '`<span class="bang${solid ? " solid" : ""}">?</span>`')
rep("""  if (a.status === "need") b.innerHTML = `<span class="top">${markHTML("need")}<span class="nm">${a.name}</span></span><span class="q"><span class="sr-only">precisa de você: </span>${a.ask[0]}</span>`;""",
    """  if (a.status === "need") b.innerHTML = markHTML("need") + `<span class="nm" aria-hidden="true">${a.name}</span><span class="sr-only">${a.name}, precisa de você: ${a.ask[0]}</span>`;""")
rep('if (a.status === "need" && (dx || dy)) {', 'if (false) { // sem linha de ligação: o sinal é pequeno e fica na cabeça')
rep('const gapY = a.status === "need" ? 10 : 6;', 'const gapY = 6;')
rep('a.status === "need" ? 2.62 : 2.28', '2.28')

# ---------- modo ao vivo ----------
rep("let agents = [];", """let agents = [];
const TOKEN = new URLSearchParams(location.search).get("t");
const LIVE = !!TOKEN && location.protocol.startsWith("http");""")

# salas = espaços do Herdr (cada 6 agentes abre outra sala do mesmo espaço)
rep("  const nRooms = Math.ceil(agents.length / PER);", "  const grupos = roomGroups();\n  const nRooms = grupos.length;")
rep('room(ox, oy, PROJ[r % PROJ.length] + (r >= PROJ.length ? " 2" : ""), agents.slice(r * PER, r * PER + PER));', "room(ox, oy, grupos[r][0], grupos[r][1]);")

rep("function renderDetail(a, live) {", "function renderDetail(a, live) {\n  if (a.live) return renderDetailLive(a, live);")
rep("if (!agents.length || Date.now() - born < 14000) return;", "if (LIVE || !agents.length || Date.now() - born < 14000) return;")

# Personalizar: no modo ao vivo não tem "quantos agentes" de mentira
m = re.search(r'    <div class="sep"></div>\n    <div class="field"><span class="lab">Só neste protótipo</span>.*?Sortear estados</button></div>`;', h, re.S)
assert m, "bloco do protótipo no Personalizar"
bloco = m.group(0)[:-2]  # sem o `; final
h = h.replace(m.group(0), '    ${LIVE ? "" : `' + bloco.replace("`", "\\`") + '`}`;')
rep("  n.oninput = () => { nv.textContent = n.value; makeAgents(+n.value); layout(); };\n  shuffle.onclick",
    "  if (!LIVE) n.oninput = () => { nv.textContent = n.value; makeAgents(+n.value); layout(); };\n  if (!LIVE) shuffle.onclick")

LIVEJS = r"""
// ================= ao vivo: agentes reais do Herdr/Bees pela ponte local =================
const limpo = s => String(s ?? "").replace(/[<>&"'`]/g, "").trim();  // títulos vêm de programas: nada de HTML
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ST = { working: "working", blocked: "need", error: "error", done: "idle", idle: "idle" };
function hashN(s) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
function fromLive(x, i) {
  const h = hashN(x.address);
  const nome = limpo(x.titulo).replace(/^[^\p{L}\p{N}]+/u, "");
  return { id: i, address: x.address, live: true, sala: limpo(x.sala) || "Sem espaço", app: x.app,
    name: nome ? (nome.length > 24 ? nome.slice(0, 23) + "…" : nome) : `${limpo(x.app)} ${x.address}`,
    status: ST[x.estado] || "idle", done: x.estado === "done",
    task: nome || "Trabalhando", ask: [limpo(x.pergunta?.texto) || "Está esperando você no terminal", null],
    opcoes: (x.pergunta?.opcoes || []).map(o => ({ n: String(o.n).replace(/\D/g, "").slice(0, 1), texto: limpo(o.texto) })).filter(o => o.n),
    err: ["Parou com erro", "Abrir no app", "", false],
    hair: HAIR[h % HAIR.length], skin: SKIN[(h >> 3) % SKIN.length], shirt: SHIRT[(h >> 5) % SHIRT.length], style: h % 3, gear: (h >> 2) % 4 };
}
function roomGroups() {
  const g = [];
  if (!LIVE) { for (let r = 0; r < Math.ceil(agents.length / PER); r++) g.push([PROJ[r % PROJ.length] + (r >= PROJ.length ? " 2" : ""), agents.slice(r * PER, r * PER + PER)]); return g; }
  const by = new Map();
  for (const a of agents) { if (!by.has(a.sala)) by.set(a.sala, []); by.get(a.sala).push(a); }
  for (const [s, l] of by) for (let i = 0; i < l.length; i += PER) g.push([i ? `${s} ${i / PER + 1}` : s, l.slice(i, i + PER)]);
  return g;
}
let primeira = true, needsAntes = 0;
function aplicar(d) {
  const novos = d.agentes.map(fromLive);
  const estrutura = primeira || novos.length !== agents.length || novos.some((a, i) => agents[i].address !== a.address || agents[i].sala !== a.sala);
  if (estrutura) {
    const selAddr = selected?.address;
    agents = novos; selected = selAddr ? agents.find(a => a.address === selAddr) || null : null;
    layout(); primeira = false;
    if (selected && panelMode === "detail") renderDetail(selected, true);
  } else {
    novos.forEach((n, i) => {
      const a = agents[i], prev = a.status, sig = x => x.status + x.ask[0] + x.task + x.name + JSON.stringify(x.opcoes) + x.done;
      if (sig(a) === sig(n)) return;
      Object.assign(a, { status: n.status, task: n.task, ask: n.ask, opcoes: n.opcoes, name: n.name, done: n.done });
      updateAgent(a, prev);
      if (panelMode === "list") renderRows();
    });
  }
  initialNow();
  const n = agents.filter(a => a.status === "need").length;
  if (n > needsAntes && !panelMode && innerWidth >= 1100) showList("need", null, true); // abre a lista quando alguém novo precisa de você
  needsAntes = n;
}
function conectar() {
  const es = new EventSource(`/api/estado?t=${encodeURIComponent(TOKEN)}`);
  es.onmessage = ev => { try { aplicar(JSON.parse(ev.data)); } catch (e) { console.error(e); } };
  es.onerror = () => setNow("Sem conexão com a ponte. Ela está ligada?");
}
function api(acao, corpo) {
  return fetch(`/api/${acao}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Token": TOKEN }, body: JSON.stringify(corpo) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || `Não deu certo (${r.status})`); return j; });
}
function renderDetailLive(a, live) {
  if (live && panel.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
  pTitle.textContent = a.name;
  pTabs.className = ""; pTabs.innerHTML = '<button class="secondary back" id="backD"><span aria-hidden="true">←</span> Todos os agentes</button>';
  backD.onclick = () => showList(null);
  const lab = a.status === "idle" && a.done ? "Terminou" : LBL[a.status][0].toUpperCase() + LBL[a.status].slice(1);
  const pill = `<span style="display:inline-flex;align-items:center;gap:6px;font-weight:600">${markHTML(a.status, true)}${lab}</span>`;
  const risco = t => /apagar|excluir|delet|remov|publicar|deploy|push|drop|rm -/i.test(t);
  let main = "";
  if (a.status === "need") main = `<div class="ask"><div class="lab" style="color:#ffb3a1">Pergunta para você</div><div class="big">${esc(a.ask[0])}</div>
      ${a.opcoes.length ? `<div class="opts">${a.opcoes.map(o => `<button class="${o.n === "1" && !risco(a.ask[0]) ? "primary" : "secondary"}${risco(o.texto) || (o.n === "1" && risco(a.ask[0])) ? " danger" : ""}" data-n="${o.n}"><b>${o.n}.</b>&nbsp;${esc(o.texto)}</button>`).join("")}</div>
      <div class="lab-note">Cada botão aperta a tecla do número no agente de verdade.</div>`
      : `<div class="lab-note">Não consegui ler as opções desta pergunta. Abra no app para responder.</div>`}</div>`;
  else if (a.status === "working") main = `<div><div class="lab">Agora</div><div class="big">${esc(a.task)}</div></div><div class="lab-note">Está trabalhando. Dá para mandar recado quando ele terminar.</div>`;
  else main = `<div><div class="lab">Último trabalho</div><div class="big">${esc(a.task)}</div></div>
      <form class="reply" id="replyF"><label class="sr-only" for="replyI">Recado para ${esc(a.name)}</label><input id="replyI" type="text" placeholder="Mande um recado: o que ele faz agora?" autocomplete="off" maxlength="2000"><button class="primary" type="submit">Enviar</button></form>`;
  pBody.innerHTML = `<div class="detail"><div>${pill}</div><div><div class="lab">Sala</div><div class="big">${esc(a.room)}</div></div>${main}
    <button class="secondary" id="term">Mostrar no app</button>
    <button class="secondary" id="backList">Todos os agentes</button></div>`;
  pBody.querySelectorAll("[data-n]").forEach(b => b.onclick = () => enviar(a, "opcao", { n: b.dataset.n }, `Resposta enviada para ${a.name}: “${b.textContent.trim()}”.`, b));
  const rf = document.getElementById("replyF");
  if (rf) rf.onsubmit = e => { e.preventDefault(); const v = replyI.value.trim(); if (v) enviar(a, "texto", { texto: v }, `Recado enviado para ${a.name}.`, rf.querySelector("button")); };
  term.onclick = () => api("abrir", { address: a.address }).then(() => toast("Mostrando no app.")).catch(e => toast(e.message));
  backList.onclick = () => showList(null);
}
function enviar(a, acao, extra, ok, btn) {
  if (btn) btn.disabled = true;
  api(acao, { address: a.address, ...extra }).then(() => {
    toast(ok); setNow(`Você respondeu <b>${esc(a.name)}</b>`);
    if (acao === "opcao") { const next = agents.find(x => x.status === "need" && x !== a); if (next) select(next); else showList(null); }
    else { const i = document.getElementById("replyI"); if (i) i.value = ""; if (btn) btn.disabled = false; }
  }).catch(e => { toast(e.message); if (btn) btn.disabled = false; });
}
"""
rep("// ================= vida =================", LIVEJS + "\n// ================= vida =================")

rep("""makeAgents(14);
setHeaderLogo();
const start = () => { resize(); layout(); initialNow(); if (mobile()) showList(null, null, true); loop(); };""",
"""setHeaderLogo();
let start;
if (LIVE) {
  document.querySelector("#empty strong").textContent = "Nenhum agente aberto agora";
  document.querySelector("#empty p").textContent = "Abra o Claude Code (ou outro agente) numa aba do Bees. Ele aparece aqui numa mesa.";
  document.querySelector("#empty button").hidden = true;
  start = () => { resize(); loop(); conectar(); if (mobile()) showList(null, null, true); };
} else {
  makeAgents(14);
  start = () => { resize(); layout(); initialNow(); if (mobile()) showList(null, null, true); loop(); };
}""")

# placa da sala presa na viga de cima do vidro do fundo da PRÓPRIA sala (antes caía na sala da frente)
rep("rooms.push({ name, list, anchor: [ox + RW / 2, 0, oy + RD] });", "rooms.push({ name, list, anchor: [ox + RW / 2, WALL, oy] });")
rep("const w = d.offsetWidth, h = d.offsetHeight, l = sx - w / 2, t = sy + 12;", "const w = d.offsetWidth, h = d.offsetHeight, l = sx - w / 2, t = sy - h - 6;")

rep("<title>Escritório · Bees</title>", "<title>Escritório · Bees</title>\n"
    '<link rel="icon" type="image/png" href="/icone.png">\n'
    '<link rel="manifest" href="/manifest.webmanifest">\n'
    '<meta name="theme-color" content="#0b0b0d">')

open(os.path.join(AQUI, "index.html"), "w", encoding="utf-8").write(h)
print("ok:", len(h), "bytes")

# O Bees leva a mesma página e a mesma ponte no mod do Escritório.
import shutil
MOD = os.path.join(AQUI, "..", "defaults", "mods", "escritorio")
if os.path.isdir(MOD):
    open(os.path.join(MOD, "index.html"), "w", encoding="utf-8").write(h)
    for f in ("ponte.mjs", "icone.png", "icone-512.png"):
        shutil.copyfile(os.path.join(AQUI, f), os.path.join(MOD, f))
    print("ok: copiado para defaults/mods/escritorio")
