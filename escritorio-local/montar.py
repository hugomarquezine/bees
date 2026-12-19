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
  .opts button b { font-variant-numeric: tabular-nums; align-self: flex-start; }
  .opts button { display: flex; align-items: flex-start; gap: 6px; height: auto; padding-top: 9px; padding-bottom: 9px; }
  .opts button > span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .opts .odesc { font-size: 12px; font-weight: 400; opacity: .75; }
  .ask .big { white-space: pre-wrap; overflow-wrap: anywhere; }
  .detail.comchat .ask { flex: none; max-height: 58vh; overflow: auto; scrollbar-width: thin; }
  .opts .odesc { overflow-wrap: anywhere; }
  /* ---- chat com o agente ---- */
  aside.chatting { width: min(420px, calc(100vw - 36px)); }
  aside.chatting .body { mask-image: none; padding-bottom: 12px; flex: 1 1 auto; min-height: 0; }
  .detail.comchat { gap: 12px; height: 100%; }
  .dhead { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: var(--muted); font-size: 13px; }
  .dhead .sala { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chat { flex: 1; min-height: 90px; max-height: calc(100vh - 380px); overflow: auto; display: flex; flex-direction: column; gap: 8px;
    padding: 12px 10px; margin: 0 -6px; background: var(--bg); border: 1px solid var(--line); border-radius: 12px;
    scrollbar-width: thin; scrollbar-color: #2a3142 transparent; overscroll-behavior: contain; }
  .msg { max-width: 88%; padding: 8px 11px; border-radius: 12px; font-size: 13.5px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
  .msg.ele { align-self: flex-start; background: var(--panel-2); border-bottom-left-radius: 4px; }
  .msg.eu { align-self: flex-end; background: #f5b5421f; border: 1px solid #f5b54240; border-bottom-right-radius: 4px; }
  .msg.ferr { align-self: flex-start; max-width: 100%; padding: 2px 4px; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .msg.ferr b { color: var(--text); font-weight: 600; }
  .msg code { font: 12.5px ui-monospace, Consolas, monospace; background: #ffffff10; padding: 1px 4px; border-radius: 4px; }
  .msg.novo { opacity: .6; }
  .chat-vazio { margin: auto; text-align: center; color: var(--muted); font-size: 13px; max-width: 260px; line-height: 1.45; }
  .reply input:disabled { opacity: .55; }
  .dfoot { display: flex; gap: 8px; }
  .dfoot button { flex: 1; }
  /* ---- painéis do Bees: Recepção, Plantão, Máquinas ---- */
  .pnl { display: flex; flex-direction: column; gap: 12px; padding: 4px 2px 12px; }
  .pdesc { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .pnl > .primary, .pnl > .secondary { align-self: flex-start; }
  .card { border: 1px solid var(--line); background: var(--panel-2); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
  .card .ttl { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 600; font-size: 14px; }
  .card .ttl span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .card .sub { color: var(--muted); font-size: 12.5px; line-height: 1.45; }
  .card .res { font-size: 12.5px; line-height: 1.45; white-space: pre-line; }
  .card .res.atencao { color: #ffc9b8; }
  .tag { flex: none; font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line-strong); color: var(--muted); }
  .tag.on { border-color: #4fd1a566; color: #8ee8c6; }
  .tag.run { border-color: var(--accent); color: var(--text); }
  .tag.wait { border-color: var(--need); color: #ffb3a1; }
  .mt { display: flex; flex-direction: column; gap: 5px; }
  .mt .ln { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--muted); }
  .mt .ln b { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; }
  .bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 3px; background: var(--accent); transition: width .4s; }
  .bar i.alto { background: var(--need); }
  @media (prefers-reduced-motion: reduce) { .bar i { transition: none; } }
  .grp { font-size: 12.5px; color: var(--muted); margin-top: 4px; }
  .cnt { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--accent); color: #1a1206; font-size: 11px; font-weight: 700; display: inline-grid; place-items: center; margin-left: 2px; }
  .cnt[hidden] { display: none; }
  .irpl { width: 100%; flex: none; }
  .equipe { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); margin-top: -2px; }
  .equipe .tsk { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .equipe .link { background: none; border: 0; padding: 4px 2px; color: var(--accent); font: inherit; cursor: pointer; }
  .equipe .link:hover { text-decoration: underline; }
  .equipe select { height: 30px; max-width: 140px; background: var(--panel-2); color: var(--text); border: 1px solid var(--line-strong); border-radius: 8px; padding: 0 6px; font: inherit; font-size: 12.5px; }
  .equipe .eqf { flex: 1; }
  .equipe .eqf button { height: 34px; padding: 0 10px; }
  .grupo .chat { max-height: none; min-height: 0; }
  .grupo .msg .gq { display: block; font-size: 11.5px; font-weight: 700; margin-bottom: 2px; background: none; border: 0; padding: 0; color: var(--muted); font-family: inherit; cursor: default; text-align: left; }
  .grupo .msg button.gq { cursor: pointer; } .grupo .msg button.gq:hover { text-decoration: underline; }
  .msg.rec .gq { display: block; font-size: 11.5px; font-weight: 700; margin-bottom: 2px; }
  .msg.rec { background: transparent; border: 1px dashed var(--line-strong); color: var(--muted); }
  .gaviso { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 10px; background: #ff7a5a1a; border: 1px solid #ff7a5a55; font-size: 12.5px; }
  .gaviso[hidden] { display: none; } .gaviso button { height: 30px; padding: 0 10px; flex: none; }
  .quem { display: flex; flex-wrap: wrap; gap: 5px; }
  .chipn { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px; border-radius: 13px; background: var(--panel-2); border: 1px solid var(--line); color: var(--text); font: inherit; font-size: 12px; cursor: pointer; }
  .chipn:hover { border-color: var(--line-strong); } .chipn i { width: 7px; height: 7px; border-radius: 50%; }
  body.panel-open:has(aside.chatting) .zoom { transform: translateX(calc(-1 * min(420px, 100vw - 36px) - 14px)); }
  .empty:has(.vazio) { place-items: end center; padding-bottom: 72px; }
  .empty .vazio { max-width: 380px; padding: 20px 20px 16px; border-radius: 16px; background: color-mix(in srgb, var(--panel) 92%, transparent); border: 1px solid var(--line); box-shadow: 0 18px 50px #0008; backdrop-filter: blur(8px); align-items: stretch; text-align: left; pointer-events: auto; }
  .empty .vazio strong { font-size: 16px; }
  .empty .vazio .reply { width: 100%; }
  .lista { display: flex; flex-direction: column; gap: 10px; }
  .card.prop { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .card .sub.fg { color: var(--text); }
  .card .acoes, .nova .acoes { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
  .card .acoes button { height: 32px; padding: 0 11px; font-size: 12.5px; }
  .card .acoes .sp { flex: 1; }
  .card .reply { margin-top: 4px; }
  .det { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; margin: 2px 0 0; font-size: 12.5px; }
  .det dt { color: var(--muted); } .det dd { margin: 0; overflow-wrap: anywhere; }
  .tarefa { font-size: 12px; line-height: 1.5; color: var(--muted); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 9px; white-space: pre-wrap; max-height: 220px; overflow: auto; }
  .nova { display: flex; flex-direction: column; gap: 6px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2); }
  .nova textarea { resize: vertical; min-height: 64px; background: var(--bg); color: var(--text); border: 1px solid var(--line-strong); border-radius: 10px; padding: 9px 11px; font: inherit; font-size: 13.5px; line-height: 1.45; }
  .nova textarea:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
  .nova .lab-note { flex: 1; min-width: 160px; }
"""
ler = lambda nome: open(os.path.join(AQUI, nome), encoding="utf-8").read()
rep("</style>", CSS + ler("times-tela.css") + ler("memoria-tela.css") + ler("rotinas-tela.css") + ler("biblioteca-tela.css") + ler("fluxos-tela.css") + "</style>")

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

rep('panelMode = mode; panel.classList.add("open");', 'panelMode = mode; if (mode !== "detail") panel.classList.remove("chatting"); panel.classList.add("open");')
rep('panel.classList.remove("open"); panel.inert = true;', 'panel.classList.remove("open", "chatting"); panel.inert = true;')
rep('listBtn.setAttribute("aria-pressed", mode === "list"); customBtn.setAttribute("aria-pressed", mode === "custom");',
    'listBtn.setAttribute("aria-pressed", mode === "list"); customBtn.setAttribute("aria-pressed", mode === "custom"); marcarPaineis(mode);')
rep('listBtn.setAttribute("aria-pressed", false); customBtn.setAttribute("aria-pressed", false);',
    'listBtn.setAttribute("aria-pressed", false); customBtn.setAttribute("aria-pressed", false); marcarPaineis(null);')

# ---------- topo: Recepção, Plantão e Máquinas, os painéis do Bees ----------
rep('  <span class="spacer"></span>\n  <button class="ghost" id="listBtn"',
    '''  <span class="spacer"></span>
  <button class="ghost" data-painel="times" aria-pressed="false" aria-controls="panel" aria-label="Times: vários agentes no mesmo pedido" title="Times e fluxos" hidden>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.2c0-.9.7-1.6 1.6-1.6h7.8c.9 0 1.6.7 1.6 1.6v5c0 .9-.7 1.6-1.6 1.6H7.2L4.4 13v-2.2h-.3c-.9 0-1.6-.7-1.6-1.6z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M5.4 6.7h5.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span class="lbt">Times</span><span class="cnt" id="tmCnt" hidden></span></button>
  <button class="ghost" data-painel="recepcao" aria-pressed="false" aria-controls="panel" aria-label="Recepção: pedir algo a um agente" title="Recepção" hidden>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11.5a5 5 0 0 1 10 0M2 11.5h12M8 6.5v-1.5M6.8 5h2.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span class="lbt">Recepção</span></button>
  <button class="ghost" data-painel="plantao" aria-pressed="false" aria-controls="panel" aria-label="Plantão: rotinas" title="Plantão" hidden>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.8V8l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="lbt">Plantão</span><span class="cnt" id="plCnt" hidden></span></button>
  <button class="ghost" data-painel="biblioteca" aria-pressed="false" aria-controls="panel" aria-label="Biblioteca: arquivos dos agentes" title="Biblioteca" hidden>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.2 4.3c0-.8.6-1.4 1.4-1.4h2.7l1.5 1.7h4.6c.8 0 1.4.6 1.4 1.4v5.7c0 .8-.6 1.4-1.4 1.4H3.6c-.8 0-1.4-.6-1.4-1.4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg><span class="lbt">Biblioteca</span><span class="cnt" id="bbCnt" hidden></span></button>
  <button class="ghost" data-painel="maquinas" aria-pressed="false" aria-controls="panel" aria-label="Máquinas: CPU, memória, disco e uso" title="Máquinas" hidden>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 13.5h4M8 11v2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span class="lbt">Máquinas</span></button>
  <button class="ghost" id="listBtn" title="Todos os agentes"''')
rep("function renderDetail(a, live) {","function renderDetail(a, live) {\n  if (a.live) return renderDetailLive(a, live);")
rep("if (!agents.length || Date.now() - born < 14000) return;", "if (LIVE || !agents.length || Date.now() - born < 14000) return;")

# nome trocado (renomear) também redesenha a etiqueta da mesa
rep("    const sig = a.status + a.ask[0] + (selected === a);", "    const sig = a.status + a.ask[0] + a.name + (selected === a);")
# Esc numa caixa de texto grande (nova rotina) só tira o foco, igual aos campos: não fecha o painel com o texto
rep('  if (e.target.tagName === "INPUT") { if (e.key === "Escape") e.target.blur(); return; }',
    '  if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) { if (e.key === "Escape") e.target.blur(); return; }')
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
const RECEPCAO = "Recepção";  // o agente da Recepção (mod recepcao) fica na primeira sala, num balcão
function hashN(s) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
function fromLive(x, i) {
  const h = hashN(x.address);
  const nome = limpo(x.titulo).replace(/^[^\p{L}\p{N}]+/u, "");
  return { id: i, address: x.address, live: true, recepcao: !!x.recepcao, sala: x.recepcao ? RECEPCAO : limpo(x.sala) || "Escritório", app: x.app,
    name: x.recepcao ? RECEPCAO : limpo(x.nome) || (nome ? (nome.length > 24 ? nome.slice(0, 23) + "…" : nome) : `${limpo(x.app)} ${x.address}`),
    status: ST[x.estado] || "idle", done: x.estado === "done",
    cara: /^[a-z]+-[a-z]+-[a-z]+$/.test(String(x.cara)) ? x.cara : "", papel: limpo(x.papel), ficha: /^[\w-]+$/.test(String(x.ficha)) ? x.ficha : "", memoria: !!x.ficha,
    task: nome || limpo(x.espaco) || "Trabalhando", ask: [limpo(x.pergunta?.texto) || "Está esperando você no terminal", null],
    opcoes: (x.pergunta?.opcoes || []).map(o => ({ n: String(o.n).replace(/\D/g, "").slice(0, 1), texto: limpo(o.texto), desc: limpo(o.desc) }))
      .filter(o => o.n && !/^(type something|chat about this)\.?$/i.test(o.texto)),
    livre: /^[1-9]$/.test(String(x.pergunta?.livre || "")) ? String(x.pergunta.livre) : null,
    sugerida: /^[1-9]$/.test(String(x.pergunta?.sugerida || "")) ? String(x.pergunta.sugerida) : "1",
    recado: x.recado && /^[A-Za-z0-9_/-]{1,40}$/.test(x.recado.de) ? { de: x.recado.de, em: Number(x.recado.em) || 0 } : null,
    err: ["Parou com erro", "Abrir no app", "", false],
    hair: HAIR[h % HAIR.length], skin: SKIN[(h >> 3) % SKIN.length], shirt: SHIRT[(h >> 5) % SHIRT.length], style: h % 3, gear: (h >> 2) % 4 };
}
function roomGroups() {
  const g = [];
  if (LIVE && !agents.length) return [["Escritório", []]];  // vazio: a sala fica, esperando gente
  if (!LIVE) { for (let r = 0; r < Math.ceil(agents.length / PER); r++) g.push([PROJ[r % PROJ.length] + (r >= PROJ.length ? " 2" : ""), agents.slice(r * PER, r * PER + PER)]); return g; }
  const by = new Map();
  for (const a of agents) { if (!by.has(a.sala)) by.set(a.sala, []); by.get(a.sala).push(a); }
  const ordem = s => s === RECEPCAO ? 0 : s === "Escritório" ? 1 : s === "Plantão" ? 3 : 2;
  const salas = [...by].sort((x, y) => ordem(x[0]) - ordem(y[0]) || x[0].localeCompare(y[0]));
  for (const [s, l] of salas) for (let i = 0; i < l.length; i += PER) g.push([i ? `${s} ${i / PER + 1}` : s, l.slice(i, i + PER)]);
  return g;
}
let primeira = true, needsAntes = 0;
function aplicar(d) {
  setores = (d.setores || []).map(limpo);
  const novos = d.agentes.map(fromLive);
  const estrutura = primeira || novos.length !== agents.length || novos.some((a, i) => agents[i].address !== a.address || agents[i].sala !== a.sala);
  if (estrutura) {
    const selAddr = selected?.address;
    agents = novos; selected = selAddr ? agents.find(a => a.address === selAddr) || null : null;
    layout(); primeira = false;
    if (selected && panelMode === "detail") renderDetail(selected, true);
  } else {
    novos.forEach((n, i) => {
      const a = agents[i], prev = a.status, sig = x => x.status + x.ask[0] + x.task + x.name + JSON.stringify(x.opcoes) + x.done + x.cara;
      if (sig(a) === sig(n) && a.task === n.task) return;
      Object.assign(a, { status: n.status, task: n.task, ask: n.ask, opcoes: n.opcoes, livre: n.livre, sugerida: n.sugerida, name: n.name, done: n.done, cara: n.cara, papel: n.papel });
      updateAgent(a, prev);
      if (panelMode === "list") renderRows();
    });
  }
  initialNow();
  if (panelMode === "recepcao" && recepcaoViva()) select(recepcaoViva());
  if (panelMode === "grupo") pintarGrupo();
  chegouTimes(d.times); chegouFluxos(d.fluxos);
  for (const a of agents) if (a.recado && recadosVistos.get(a.address) !== a.recado.em) {
    recadosVistos.set(a.address, a.recado.em);
    voar(agents.find(x => x.address === a.recado.de), a);
  }
  if (esperandoAgente) { const m = agents.find(a => a.address === esperandoAgente); if (m) { esperandoAgente = null; select(m); } }  // chamou a Recepção: ela chegou, abre a conversa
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
      ${a.opcoes.length ? `<div class="opts">${a.opcoes.map(o => `<button class="${o.n === a.sugerida && !risco(a.ask[0]) ? "primary" : "secondary"}${risco(o.texto) || (o.n === a.sugerida && risco(a.ask[0])) ? " danger" : ""}" data-n="${o.n}"><b>${o.n}.</b><span><span class="otx">${esc(o.texto)}</span>${o.desc ? `<span class="odesc">${esc(o.desc)}</span>` : ""}</span></button>`).join("")}</div>
      ${a.livre ? `<form class="reply" id="livreF"><label class="sr-only" for="livreI">Outra resposta para ${esc(a.name)}</label><input id="livreI" type="text" placeholder="Ou escreva outra resposta…" autocomplete="off" maxlength="1000"><button class="secondary" type="submit">Enviar</button></form>` : ""}`
      : `<div class="lab-note">Não consegui ler as opções desta pergunta. Abra no app para responder.</div>`}</div>`;
  else {
    const ocupado = a.status === "working";
    main = `<form class="reply" id="replyF"><label class="sr-only" for="replyI">Mensagem para ${esc(a.name)}</label><input id="replyI" type="text" placeholder="${ocupado ? "Ele está trabalhando. Espere terminar…" : "Escreva para ele…"}" autocomplete="off" maxlength="2000"${ocupado ? " disabled" : ""}><button class="primary" type="submit"${ocupado ? " disabled" : ""}>Enviar</button></form>`;
  }
  panel.classList.add("chatting");
  pBody.innerHTML = `<div class="detail comchat">${abasHTML(a, "chat")}<div class="dhead">${caraHTML(a, 44)}${pill}<span class="sala">${esc(a.room)}</span></div>${equipeHTML(a)}
    <div class="chat" id="chatL" role="log" aria-live="polite" aria-label="Conversa com ${esc(a.name)}"></div>${main}
    ${a.room === "Plantão" && plPend ? `<button class="primary irpl" id="irPl">Aprovar no Plantão (${plPend})</button>` : ""}
    <div class="dfoot"><button class="secondary" id="term">Mostrar no app</button><button class="secondary" id="backList">Todos os agentes</button></div></div>`;
  pintarChat(a.address, true);
  vigiarChat(a);
  pBody.querySelectorAll("[data-n]").forEach(b => b.onclick = () => enviar(a, "opcao", { n: b.dataset.n }, `Resposta enviada para ${a.name}: “${(b.querySelector(".otx") || b).textContent.trim()}”.`, b));
  const lf = document.getElementById("livreF");
  if (lf) lf.onsubmit = e => { e.preventDefault(); const v = livreI.value.trim(); if (v) enviar(a, "livre", { texto: v }, `Resposta enviada para ${a.name}.`, lf.querySelector("button")); };
  const rf = document.getElementById("replyF");
  if (rf) rf.onsubmit = e => { e.preventDefault(); const v = replyI.value.trim(); if (v) enviar(a, "texto", { texto: v }, `Mensagem enviada para ${a.name}.`, rf.querySelector("button")); };
  term.onclick = () => api("abrir", { address: a.address }).then(() => toast("Mostrando no app.")).catch(e => toast(e.message));
  backList.onclick = () => showList(null);
  const ip = document.getElementById("irPl"); if (ip) ip.onclick = () => showPlantao(ip);
  ligarEquipe(a); ligarAbas(a);
}
// ---- chat: a conversa do agente, lida do histórico do Claude Code pela ponte ----
const conversas = new Map();  // address -> { suportado, mensagens }
let chatAddr = null, chatGen = 0;
const leve = s => comArquivos(esc(s)).replace(/`([^`\n]{1,200})`/g, "<code>$1</code>").replace(/\*\*([^*\n]{1,200})\*\*/g, "<b>$1</b>");
function chatHTML(d) {
  if (!d) return `<div class="chat-vazio">Carregando a conversa…</div>`;
  if (!d.suportado) return `<div class="chat-vazio">Por enquanto a conversa aparece só para o Claude Code. Este agente você acompanha no app.</div>`;
  if (!d.mensagens.length) return `<div class="chat-vazio">Nada conversado ainda. Mande a primeira mensagem.</div>`;
  const out = []; let ferr = [];
  const fecha = () => {
    if (!ferr.length) return;
    const ult = ferr.slice(-2).map(t => `<b>${esc(t.nome)}</b>${t.dica ? " " + esc(t.dica) : ""}`).join(" · ");
    const tudo = ferr.map(t => t.nome + (t.dica ? " " + t.dica : "")).join("\n");
    out.push(`<div class="msg ferr" title="${esc(tudo)}">${ferr.length > 2 ? `${ferr.length} passos · ` : ""}${ult}</div>`); ferr = [];
  };
  for (const m of d.mensagens) {
    if (m.tipo === "ferramenta") { ferr.push(m); continue; }
    fecha();
    const t = m.texto.length > 1800 ? m.texto.slice(0, 1800) + "…" : m.texto;
    if (m.time) { out.push(`<div class="msg ele rec"><span class="gq">${m.fluxo ? "Fluxo" : "Time"} ${esc(m.time)}</span>${leve(t)}</div>`); continue; }
    out.push(`<div class="msg ${m.quem === "voce" ? "eu" : "ele"}${m.novo ? " novo" : ""}">${leve(t)}</div>`);
  }
  fecha();
  return out.join("");
}
function pintarChat(addr, novo) {
  const el = document.getElementById("chatL"); if (!el) return;
  const html = chatHTML(conversas.get(addr));
  if (!novo && el._h === html) return;
  const noFim = novo || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  el.innerHTML = html; el._h = html;
  if (noFim) el.scrollTop = el.scrollHeight;
}
function vigiarChat(a) {
  if (chatAddr === a.address) return;  // já está vigiando este
  const g = ++chatGen; chatAddr = a.address;
  const vivo = () => g === chatGen && panelMode === "detail" && selected?.address === a.address && document.getElementById("chatL");
  const tick = () => {
    if (!vivo()) { if (g === chatGen) chatAddr = null; return; }
    api("conversa", { address: a.address })
      .then(r => { conversas.set(a.address, r.dados); if (vivo()) pintarChat(a.address); })
      .catch(() => {})
      .finally(() => { if (vivo()) setTimeout(tick, document.hidden ? 8000 : 2500); else if (g === chatGen) chatAddr = null; });
  };
  setTimeout(tick, 0);  // select() desenha antes de abrir o painel
}
function lerChatJa(addr) { chatAddr = null; const a = agents.find(x => x.address === addr); if (a && selected === a) vigiarChat(a); }
function enviar(a, acao, extra, ok, btn) {
  if (btn) btn.disabled = true;
  api(acao, { address: a.address, ...extra }).then(() => {
    toast(ok); setNow(`Você respondeu <b>${esc(a.name)}</b>`);
    if (acao === "opcao" || acao === "livre") { const next = agents.find(x => x.status === "need" && x !== a); if (next) select(next); else { select(a); setTimeout(() => lerChatJa(a.address), 900); } }
    else {
      const i = document.getElementById("replyI"); if (i) i.value = ""; if (btn) btn.disabled = false;
      const c = conversas.get(a.address);
      if (c?.suportado && extra.texto) { c.mensagens.push({ quem: "voce", tipo: "texto", texto: extra.texto, novo: true }); pintarChat(a.address, true); }
      setTimeout(() => lerChatJa(a.address), 900);
    }
  }).catch(e => { toast(e.message); if (btn) btn.disabled = false; });
}
// ---- painéis do Bees dentro do escritório: Recepção, Plantão, Máquinas ----
const recepcaoViva = () => agents.find(a => a.recepcao);
function marcarPaineis(mode) {
  document.querySelectorAll("[data-painel]").forEach(b => b.setAttribute("aria-pressed",
    mode === b.dataset.painel || (b.dataset.painel === "times" && ["time", "timeForm", "grupo", "fluxos", "fluxo", "fluxoForm"].includes(mode)) || (b.dataset.painel === "recepcao" && mode === "detail" && !!selected?.recepcao)));
}
function cabecaPainel(titulo) {
  pTitle.textContent = titulo; selected = null; filter = null;
  pTabs.className = ""; pTabs.innerHTML = '<button class="secondary back" id="backP"><span aria-hidden="true">←</span> Todos os agentes</button>';
  backP.onclick = () => showList(null);
}
function noBees(nome, msg, btn) {
  if (btn) btn.disabled = true;
  return api("painel", { nome }).then(() => toast(msg)).catch(e => toast(e.message)).finally(() => { if (btn) btn.disabled = false; });
}
let painelGen = 0;
function vigiarPainel(mode, carregar, ms) {
  const g = ++painelGen;
  const tick = () => {
    if (g !== painelGen || panelMode !== mode) return;
    carregar().catch(e => { if (g === painelGen && panelMode === mode && !pBody.querySelector(".card, .mt")) pBody.querySelector(".pnl").insertAdjacentHTML("beforeend", `<p class="lab-note">${esc(e.message)}</p>`); })
      .finally(() => { if (g === painelGen && panelMode === mode) setTimeout(tick, document.hidden ? ms * 3 : ms); });
  };
  tick();
}
function quandoRel(ms) {
  if (!ms) return "";
  const d = ms - Date.now(), m = Math.round(Math.abs(d) / 60000), h = Math.round(m / 60), dias = Math.round(h / 24);
  const t = m < 1 ? "agora" : m < 60 ? `${m} min` : h < 36 ? `${h} h` : `${dias} dias`;
  return t === "agora" ? "agora" : d > 0 ? `em ${t}` : `há ${t}`;
}
const gb = n => (n / 1073741824).toFixed(n >= 1073741824 * 100 ? 0 : 1).replace(".", ",") + " GB";
const pctTxt = x => Math.round(x * 100) + "%";
const medidor = (rotulo, valor, frac) => `<div class="mt"><div class="ln"><span>${esc(rotulo)}</span><b>${esc(valor)}</b></div>
  <div class="bar" role="meter" aria-label="${esc(rotulo)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(frac * 100)}"><i class="${frac > .85 ? "alto" : ""}" style="width:${Math.max(0, Math.min(100, frac * 100)).toFixed(1)}%"></i></div></div>`;

function showRecepcao(from) {
  const r = recepcaoViva();
  if (r) return select(r, from);
  openPanel("recepcao", from); cabecaPainel("Recepção");
  pBody.innerHTML = `<div class="pnl"><p class="pdesc">A Recepção é um agente que recebe o que você precisa e manda cada pedido para o agente certo. Ela senta no balcão da primeira sala, e você conversa com ela por aqui.</p>
    <button class="primary" id="chamaRec">Chamar a Recepção</button>
    <p class="lab-note" id="recNota">Ela abre numa aba do Bees e chega ao balcão em alguns segundos.</p></div>`;
  chamaRec.onclick = () => noBees("recepcao", "Chamando a Recepção…", chamaRec).then(() => { recNota.textContent = "Esperando ela chegar ao balcão…"; });
  focusTitle();
}
// ---- Plantão: montar, aprovar, ajustar, pausar e rodar, tudo daqui ----
const SITUACAO = { ativa: ["Ativa", "on"], pausada: ["Pausada", ""], proposta: ["Para aprovar", "wait"], aprovar: ["Mudou: aprove de novo", "wait"] };
const pl = { abertas: new Set(), confirmar: null, ajuste: null, rotinas: [] };
let esperandoAgente = null;  // o montador abriu: quando ele aparecer, abre a conversa dele
function cartaoRotina(r) {
  const [sit, cls] = r.rodando ? ["Rodando agora", "run"] : SITUACAO[r.situacao] || ["", ""];
  const paraAprovar = r.situacao === "proposta" || r.situacao === "aprovar";
  const ligarAprova = r.situacao === "pausada" && !r.liberada;  // ligar uma rotina nunca aprovada é aprová-la
  const res = r.resultado;
  const ult = res ? `<div class="res ${res.status === "atencao" ? "atencao" : ""}"><b>${res.status === "ok" ? "Tudo certo" : res.status === "atencao" ? "Pediu atenção" : "Não terminou"}</b>${res.quando ? ` · ${quandoRel(res.quando)}` : ""}${pl.relatos?.[r.id] ? "" : res.resumo ? `\n${esc(res.resumo)}` : ""}</div>${pl.relatos?.[r.id] ? `<div class="tarefa relat">${leve(pl.relatos[r.id])}</div>` : ""}` : "";
  const quando = [r.entendi ? r.quando : `“${r.quando}” (não entendi este horário)`, !paraAprovar && r.proxima ? `próxima ${quandoRel(r.proxima)}` : ""].filter(Boolean).join(" · ");
  const risco = r.cuidado || (r.sensivel ? "A tarefa fala em apagar, publicar, deploy ou banco. Leia antes de aprovar." : "");
  const aberta = pl.abertas.has(r.id), conf = k => pl.confirmar === `${k}:${r.id}`;
  const det = paraAprovar || ligarAprova ? `<dl class="det">
      <dt>Quando</dt><dd>${esc(r.quando)}</dd><dt>Pasta</dt><dd>${esc(r.pasta || "não definida")}</dd>
      <dt>Entrega</dt><dd>${esc(r.entrega || "não definida")}</dd>
      <dt>Limite</dt><dd>${r.maxMinutos} min · ${esc(r.agente || "agy")}${r.modo === "auto" ? " · roda comandos sem perguntar" : ""}</dd></dl>` : "";
  const botoes = paraAprovar
    ? `<button class="primary" data-pl="aprovar" data-id="${esc(r.id)}">${conf("aprovar") ? "Confirmar aprovação" : "Aprovar"}</button>
       <button class="secondary" data-pl="ajustar" data-id="${esc(r.id)}">Ajustar</button>
       <button class="secondary" data-pl="tarefa" data-id="${esc(r.id)}">${aberta ? "Esconder tarefa" : "Ver tarefa"}</button>
       <span class="sp"></span><button class="secondary danger" data-pl="descartar" data-id="${esc(r.id)}">${conf("descartar") ? (r.ajuste ? "Voltar à versão de antes" : "Confirmar descartar") : "Descartar"}</button>`
    : `${ligarAprova ? "" : `<button class="secondary" data-pl="rodar" data-id="${esc(r.id)}"${r.rodando ? " disabled" : ""}>Rodar agora</button>`}
       <button class="${ligarAprova ? "primary" : "secondary"}" data-pl="${r.situacao === "pausada" ? "ativar" : "pausar"}" data-id="${esc(r.id)}">${r.situacao === "pausada" ? (ligarAprova ? (conf("ativar") ? "Confirmar: aprovar e ativar" : "Aprovar e ativar") : "Ativar") : "Pausar"}</button>
       ${ligarAprova ? `<button class="secondary" data-pl="tarefa" data-id="${esc(r.id)}">${aberta ? "Esconder tarefa" : "Ver tarefa"}</button>` : ""}
       ${r.temRelatorio ? `<button class="secondary" data-pl="relatorio" data-id="${esc(r.id)}">${pl.relatos?.[r.id] ? "Esconder relatório" : "Ver relatório"}</button>` : ""}
       <button class="secondary" data-pl="ajustar" data-id="${esc(r.id)}">Ajustar</button>
       <span class="sp"></span><button class="secondary danger" data-pl="apagar" data-id="${esc(r.id)}">${conf("apagar") ? "Confirmar apagar" : "Apagar"}</button>`;
  const ajuste = pl.ajuste === r.id ? `<form class="reply" data-ajuste="${esc(r.id)}"><input type="text" maxlength="1500" placeholder="O que mudar? Ex.: passa pra 7h" aria-label="O que mudar em ${esc(r.nome)}"><button class="primary" type="submit">Mandar</button></form>` : "";
  return `<div class="card${paraAprovar ? " prop" : ""}"><div class="ttl"><span${r.dono && panelMode !== "rotinas" ? ' class="dono"' : ""}>${r.donoCara && panelMode !== "rotinas" ? caraHTML({ cara: r.donoCara, status: "idle" }, 22) : ""}${esc(r.nome)}</span>${sit ? `<span class="tag ${cls}">${r.ajuste && paraAprovar ? "Ajuste proposto" : sit}</span>` : ""}</div>
    ${r.resumo ? `<div class="sub fg">${esc(r.resumo)}</div>` : ""}
    ${paraAprovar || ligarAprova ? det : `<div class="sub">${esc(quando)}${r.dono ? (panelMode === "rotinas" ? "" : ` · ${esc(r.donoNome)}`) : r.agente ? ` · ${esc(r.agente)}` : ""}</div>`}
    ${risco && paraAprovar ? `<div class="res atencao">⚠ ${esc(risco)}</div>` : ""}
    ${aberta ? `<div class="tarefa">${esc(r.tarefa)}</div>` : ""}${ult}
    ${r.aviso ? `<div class="res atencao">${esc(r.aviso)}</div>` : ""}
    <div class="acoes">${botoes}</div>${ajuste}</div>`;
}
function pintarPlantao(forcar) {
  if (panelMode === "rotinas") return pintarRotinas(forcar);
  const el = document.getElementById("plLista"); if (!el || panelMode !== "plantao") return;
  if (!forcar && el.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;  // não atrapalha quem digita
  const props = pl.rotinas.filter(r => r.situacao === "proposta" || r.situacao === "aprovar");
  const rots = pl.rotinas.filter(r => !props.includes(r));
  const html = (props.length ? `<div class="grp">Para aprovar (${props.length})</div>` + props.map(cartaoRotina).join("") : "")
    + (rots.length ? `<div class="grp">Rotinas (${rots.length})</div>` + rots.map(cartaoRotina).join("") : "")
    + (!pl.rotinas.length ? `<p class="pdesc">Nenhuma rotina ainda. Descreva a primeira aí em cima.</p>` : "");
  if (el._h === html) return;
  el.innerHTML = html; el._h = html;
  const f = el.querySelector("form[data-ajuste] input"); if (f && forcar) f.focus();
}
function plantaoAcao(id, acao, btn) {
  const r = pl.rotinas.find(x => x.id === id); if (!r) return;
  if (acao === "tarefa") { pl.abertas.has(id) ? pl.abertas.delete(id) : pl.abertas.add(id); return pintarPlantao(true); }
  if (acao === "relatorio") {
    pl.relatos ??= {};
    if (pl.relatos[id]) { delete pl.relatos[id]; return pintarPlantao(true); }
    return api("plantaoRelatorio", { id }).then(({ dados }) => { pl.relatos[id] = dados.texto || "(vazio)"; pintarPlantao(true); }).catch(e => toast(e.message));
  }
  if (acao === "ajustar") { pl.ajuste = pl.ajuste === id ? null : id; return pintarPlantao(true); }
  const precisaConfirmar = acao === "descartar" || acao === "apagar" || (acao === "aprovar" && (r.sensivel || r.cuidado)) || (acao === "ativar" && !r.liberada);
  if (precisaConfirmar && pl.confirmar !== `${acao}:${id}`) { pl.confirmar = `${acao}:${id}`; return pintarPlantao(true); }
  pl.confirmar = null; btn.disabled = true;
  api("plantaoMudar", { id, acao }).then(({ dados }) => { toast(dados.msg); return carregarPlantao(); })
    .catch(e => { toast(e.message); btn.disabled = false; });
}
function montarRotina(texto, id, btn) {
  if (btn) btn.disabled = true;
  return api("plantaoMontar", { texto, id: id || undefined }).then(({ dados }) => {
    esperandoAgente = dados.terminal || null;
    toast(esperandoAgente ? "O montador abriu. Ele aparece aqui para conversar com você em instantes." : "O montador abriu no space Plantão.");
    pl.ajuste = null;
  }).catch(e => toast(e.message)).finally(() => { if (btn) btn.disabled = false; });
}
const carregarPlantao = () => api("plantao", {}).then(({ dados }) => { pl.rotinas = dados.rotinas; contarPlantao(pl.rotinas); pintarPlantao(); });
function showPlantao(from) {
  openPanel("plantao", from); cabecaPainel("Plantão");
  pl.confirmar = null; pl.ajuste = null;
  pBody.innerHTML = `<div class="pnl"><p class="pdesc">Agentes que trabalham sozinhos na hora marcada e só chamam você quando algo pede atenção.</p>
    <form class="nova" id="novaR"><label class="lab" for="novaT">Nova rotina</label>
      <textarea id="novaT" rows="3" maxlength="1500" placeholder="Descreva do seu jeito. Ex.: todo dia útil às 7h vê se algum site caiu e só me avisa se tiver problema."></textarea>
      <div class="acoes"><button class="primary" type="submit">Montar rotina</button><span class="lab-note">Um Claude Code pergunta só o que faltar e traz a rotina para você aprovar aqui.</span></div></form>
    <div id="plLista" class="lista"><p class="lab-note">Carregando as rotinas…</p></div></div>`;
  novaR.onsubmit = e => { e.preventDefault(); const v = novaT.value.trim(); if (!v) return novaT.focus(); montarRotina(v, null, novaR.querySelector("button")).then(() => { novaT.value = ""; }); };
  novaT.onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) novaR.requestSubmit(); };
  plLista.onclick = e => { const b = e.target.closest("button[data-pl]"); if (b) plantaoAcao(b.dataset.id, b.dataset.pl, b); };
  plLista.onsubmit = e => { const f = e.target.closest("form[data-ajuste]"); if (!f) return; e.preventDefault(); const v = f.querySelector("input").value.trim(); montarRotina(v, f.dataset.ajuste, f.querySelector("button")); };
  focusTitle();
  vigiarPainel("plantao", carregarPlantao, 8000);
}
function showMaquinas(from) {
  openPanel("maquinas", from); cabecaPainel("Máquinas");
  pBody.innerHTML = `<div class="pnl"><div id="mqL"><p class="lab-note">Lendo este PC…</p></div>
    <button class="secondary" id="abreMq">Ver as outras máquinas no Bees…</button>
    <p class="lab-note">Atualiza sozinho enquanto está aberto. O uso do Claude Code não aparece: ele não guarda os limites no PC.</p></div>`;
  abreMq.onclick = () => noBees("maquinas", "Abrindo Máquinas no Bees.", abreMq);
  focusTitle();
  vigiarPainel("maquinas", () => api("maquinas", {}).then(({ dados: d }) => {
    const el = document.getElementById("mqL"); if (!el || panelMode !== "maquinas") return;
    const usada = d.memTotal - d.memLivre;
    let html = `<div class="card"><div class="ttl"><span>${esc(d.nome)}</span><span class="tag on">Este PC</span></div>
      ${medidor(`Processador · ${d.nucleos} núcleos`, pctTxt(d.cpu), d.cpu)}
      ${medidor("Memória", `${gb(usada)} de ${gb(d.memTotal)}`, usada / d.memTotal)}
      ${d.discos.map(x => medidor(`Disco ${x.nome}`, `${gb(x.livre)} livres`, 1 - x.livre / x.total)).join("")}</div>`;
    html += `<div class="card"><div class="ttl"><span>Uso das contas</span><span class="tag">agy</span></div>
      ${d.agy.erro ? `<div class="sub">${esc(d.agy.erro)}</div>` : d.agy.grupos.map(g => `<div class="grp">${esc(g.nome)}</div>` +
        g.limites.map(l => medidor(l.janela, `${l.livre}% livre${l.renova ? ` · ${l.renova}` : ""}`, 1 - l.livre / 100)).join("")).join("")}</div>`;
    if (el._h !== html) { el.innerHTML = html; el._h = html; el.style.cssText = "display:flex;flex-direction:column;gap:10px"; }
  }), 4000);
}
// ---- Grupo: todo mundo numa conversa só ----
const COR_NOME = ["#f5b542", "#7cc4ff", "#9be38a", "#ff9db0", "#c7a6ff", "#ffcf8a", "#7fe0d0", "#ffa585"];
const corDe = n => COR_NOME[hashN(n) % COR_NOME.length];
let grupoMsgs = null;
function grupoHTML() {
  if (!grupoMsgs) return `<div class="chat-vazio">Carregando o grupo…</div>`;
  if (!grupoMsgs.length) return `<div class="chat-vazio">Ninguém falou nada ainda. Escreva aí embaixo: a Recepção distribui para quem cuida.</div>`;
  return grupoMsgs.map(m => {
    const t = m.texto.replace(/^\(no grupo\)\s*/, "");
    const curto = t.length > 900 ? t.slice(0, 900) + "…" : t;
    if (m.time) return `<div class="msg ele rec"><span class="gq">${m.fluxo ? "Fluxo" : "Time"} ${esc(m.time)} → ${esc(m.nome)}</span>${leve(curto)}</div>`;
    if (m.recepcao) return `<div class="msg ele rec"><span class="gq">Recepção → ${esc(m.nome)}</span>${leve(curto)}</div>`;
    return m.voce
      ? `<div class="msg eu"><span class="gq">Você → ${esc(m.nome)}</span>${leve(curto)}</div>`
      : `<div class="msg ele"><button class="gq" data-addr="${esc(m.address)}" style="color:${corDe(m.nome)}">${esc(m.nome)}</button>${leve(curto)}</div>`;
  }).join("");
}
function pintarGrupo() {
  const el = document.getElementById("grupoL"); if (!el) return;
  const html = grupoHTML(); if (el._h === html) return;
  const noFim = !el._h || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  el.innerHTML = html; el._h = html;
  if (noFim) el.scrollTop = el.scrollHeight;
  const precisam = agents.filter(a => a.status === "need");
  grupoAviso.innerHTML = precisam.length ? `<span>${precisam.map(a => `<b>${esc(a.name)}</b>`).join(", ")} ${precisam.length > 1 ? "precisam" : "precisa"} de você</span><button class="secondary" id="grupoResp">Responder</button>` : "";
  grupoAviso.hidden = !precisam.length;
  const gr = document.getElementById("grupoResp"); if (gr) gr.onclick = () => select(precisam[0]);
  grupoQuem.innerHTML = agents.filter(a => !a.recepcao).map(a => `<button type="button" class="chipn" data-nome="${esc(a.name)}"><i style="background:${corDe(a.name)}"></i>${esc(a.name)}</button>`).join("");
}
const carregarGrupo = () => api("grupo", {}).then(({ dados }) => { grupoMsgs = dados.mensagens; pintarGrupo(); });
function showGrupo(from) {
  openPanel("grupo", from); cabecaPainel("Todos");
  backP.classList.add("fica"); backP.innerHTML = '<span aria-hidden="true">←</span> Times'; backP.onclick = () => showTimes();
  panel.classList.add("chatting");
  pBody.innerHTML = `<div class="detail comchat grupo">
    <div class="gaviso" id="grupoAviso" hidden></div>
    <div class="chat" id="grupoL" role="log" aria-live="polite" aria-label="Conversa do grupo"></div>
    <div class="quem" id="grupoQuem" aria-label="Falar direto com alguém"></div>
    <form class="reply" id="grupoF"><label class="sr-only" for="grupoI">Mensagem para o grupo</label>
      <input id="grupoI" type="text" maxlength="2000" autocomplete="off" placeholder="Mensagem para todos"><button class="primary" type="submit">Enviar</button></form></div>`;
  grupoMsgs = grupoMsgs || null; pintarGrupo();
  grupoL.onclick = e => { const b = e.target.closest("[data-addr]"); const a = b && agents.find(x => x.address === b.dataset.addr); if (a) select(a); };
  grupoQuem.onclick = e => { const b = e.target.closest("[data-nome]"); if (!b) return; grupoI.value = `@${b.dataset.nome} ` + grupoI.value.replace(/^@\S+(?: \d+)?\s*/, ""); grupoI.focus(); };
  grupoF.onsubmit = e => {
    e.preventDefault(); const v = grupoI.value.trim(); if (!v) return grupoI.focus();
    const btn = grupoF.querySelector("button"); btn.disabled = true;
    if (!v.startsWith("@") && !recepcaoViva()) toast("Chamando a Recepção para distribuir…");
    api("grupoEnviar", { texto: v }).then(({ dados }) => {
      grupoI.value = "";
      if (dados.guardado) return recepcaoPergunta(dados.address);
      toast(`Mandei para ${dados.para}.`); setTimeout(carregarGrupo, 1500);
    })
      .catch(e => toast(e.message)).finally(() => { btn.disabled = false; });
  };
  grupoI.focus();
  vigiarPainel("grupo", carregarGrupo, 4000);
}
// A Recepção pergunta algo antes (na primeira vez: confiar na pasta). Abre a pergunta; o pedido segue depois.
function recepcaoPergunta(addr) {
  toast("A Recepção quer uma confirmação antes. Responda a ela: seu pedido segue logo depois.");
  const r = agents.find(a => a.address === addr);
  if (r) select(r); else esperandoAgente = addr;
}
// ---- Recado entre agentes: um pontinho de luz voa de uma mesa à outra e some ----
const recadosVistos = new Map();
function voar(de, para) {
  if (!de?._pos || !para?._pos || reduce || !world) return;
  const cor = new THREE.Color(accent());
  const bola = new THREE.Mesh(new THREE.SphereGeometry(.13, 18, 14), new THREE.MeshBasicMaterial({ color: cor.clone().multiplyScalar(2.6), toneMapped: false, transparent: true }));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(.34, 18, 14), new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: .22, depthWrite: false, toneMapped: false }));
  bola.add(halo);
  const luz = new THREE.PointLight(cor, 5, 3.4, 1.4); bola.add(luz);
  world.add(bola);
  const a = new THREE.Vector3(de._pos[0], 1.3, de._pos[1]), b = new THREE.Vector3(para._pos[0], 1.3, para._pos[1]);
  const alto = Math.min(3, 1 + a.distanceTo(b) * .16), t0 = performance.now(), dur = 1500;
  const passo = agora => {
    const k = Math.min(1, (agora - t0) / dur), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    bola.position.lerpVectors(a, b, e); bola.position.y += Math.sin(Math.PI * e) * alto;
    const op = k > .82 ? (1 - k) / .18 : Math.min(1, k / .1);
    bola.material.opacity = op; halo.material.opacity = .22 * op; luz.intensity = 5 * op; dirty = true;
    if (k < 1) requestAnimationFrame(passo); else { world.remove(bola); for (const m of [bola, halo]) { m.geometry.dispose(); m.material.dispose(); } dirty = true; }
  };
  requestAnimationFrame(passo);
}
// ---- Equipe: nome e setor de cada agente ----
let setores = [];
function equipeHTML(a) {
  if (a.recepcao) return "";
  const opts = ["Escritório", ...setores].map(s => `<option${s === a.sala ? " selected" : ""}>${esc(s)}</option>`).join("");
  return `<div class="equipe" id="equipeB"><span class="tsk" title="${esc(a.task)}">${a.papel ? `${esc(a.papel)} · ` : ""}${esc(a.task)}</span>
    <button class="link" id="renA">Renomear</button>
    <label class="sr-only" for="setorS">Setor de ${esc(a.name)}</label><select id="setorS">${opts}<option value="+novo">+ Novo setor…</option></select></div>`;
}
function editarEquipe(a, rotulo, valor, acao, chave) {
  const box = document.getElementById("equipeB");
  box.innerHTML = `<form class="reply eqf"><label class="sr-only" for="eqI">${rotulo}</label><input id="eqI" maxlength="24" autocomplete="off" placeholder="${rotulo}" value="${esc(valor)}"><button class="primary" type="submit">Salvar</button><button class="secondary" type="button" id="eqX">Cancelar</button></form>`;
  eqI.focus(); eqI.select();
  eqX.onclick = () => renderDetail(a, false);
  box.querySelector("form").onsubmit = e => {
    e.preventDefault(); const v = eqI.value.trim(); if (!v) return eqI.focus();
    api(acao, { address: a.address, [chave]: v }).then(() => {
      toast(acao === "renomear" ? `Agora é ${v}.` : `${a.name} foi para ${v}.`);
      document.activeElement?.blur();
      const atual = agents.find(x => x.address === a.address) || a;
      if (selected?.address === a.address) renderDetail(atual, false);
    }).catch(e => toast(e.message));
  };
}
function ligarEquipe(a) {
  if (a.recepcao) return;
  renA.onclick = () => editarEquipe(a, "Nome", a.name, "renomear", "nome");
  setorS.onchange = () => {
    if (setorS.value === "+novo") return editarEquipe(a, "Nome do setor (ex.: Segurança)", "", "mudarSetor", "setor");
    api("mudarSetor", { address: a.address, setor: setorS.value }).then(() => toast(`${a.name} foi para ${setorS.value}.`)).catch(e => toast(e.message));
  };
}
const PAINEIS = { biblioteca: showBiblioteca, times: from => fluxos.some(fxChama) && !times.some(tmNovidade) ? showFluxos(from) : showTimes(from), recepcao: showRecepcao, plantao: showPlantao, maquinas: showMaquinas };
document.querySelectorAll("[data-painel]").forEach(b => {
  b.hidden = !LIVE;
  b.onclick = () => (b.getAttribute("aria-pressed") === "true") ? closePanel() : PAINEIS[b.dataset.painel](b);
});
// Quantas rotinas esperam você aprovar: aparece no botão do Plantão e na conversa do montador.
let plPend = 0;
function contarPlantao(lista) {
  const n = lista.filter(r => r.situacao === "proposta" || r.situacao === "aprovar").length;
  const mudou = n !== plPend; plPend = n;
  plCnt.hidden = !n; plCnt.textContent = n;
  document.querySelector('[data-painel=plantao]').setAttribute("aria-label", `Plantão: rotinas${n ? `, ${n} para aprovar` : ""}`);
  if (mudou && panelMode === "detail" && selected?.room === "Plantão") select(selected);
}
if (LIVE) { const olhar = () => api("plantao", {}).then(({ dados }) => { pl.rotinas = dados.rotinas; contarPlantao(dados.rotinas); }).catch(() => {}); olhar(); setInterval(olhar, 10000);
  const bibOlhar = () => { if (!["biblioteca", "arquivos"].includes(panelMode)) carregarBiblioteca().catch(() => {}); }; bibOlhar(); setInterval(bibOlhar, 10000); }
"""
rep("// ================= vida =================", LIVEJS.replace("// ---- Equipe: nome e setor", ler("times-tela.js") + ler("memoria-tela.js") + ler("rotinas-tela.js") + ler("biblioteca-tela.js") + ler("fluxos-tela.js") + "// ---- Equipe: nome e setor", 1) + "\n// ================= vida =================")

rep("""makeAgents(14);
setHeaderLogo();
const start = () => { resize(); layout(); initialNow(); if (mobile()) showList(null, null, true); loop(); };""",
"""setHeaderLogo();
let start;
if (LIVE) {
  // Vazio: a sala continua lá, e dá para pedir o primeiro trabalho dali mesmo.
  const vazio = document.querySelector("#empty > div");
  vazio.classList.add("vazio");
  vazio.innerHTML = `<strong>O escritório está vazio</strong>
    <p>Peça algo. A Recepção chama quem cuida, e a pessoa aparece aqui numa mesa.</p>
    <form class="reply" id="vazioF"><label class="sr-only" for="vazioI">Seu pedido</label>
      <input id="vazioI" type="text" maxlength="2000" autocomplete="off" placeholder="Ex.: revisa o login do EIXO"><button class="primary" type="submit">Pedir</button></form>
    <span class="lab-note">Ou abra o Claude Code numa aba do Bees: ele aparece aqui também.</span>`;
  vazioF.onsubmit = e => {
    e.preventDefault(); const v = vazioI.value.trim(); if (!v) return vazioI.focus();
    const btn = vazioF.querySelector("button"); btn.disabled = true;
    toast("Chamando a Recepção…");
    api("grupoEnviar", { texto: v }).then(({ dados }) => {
      vazioI.value = "";
      if (dados.guardado) return recepcaoPergunta(dados.address);
      toast("Pedido entregue à Recepção. Acompanhe em Times, Todos."); showGrupo(document.querySelector("[data-painel=times]"));
    })
      .catch(e => toast(e.message)).finally(() => { btn.disabled = false; });
  };
  start = () => { resize(); loop(); conectar(); if (mobile()) showList(null, null, true); };
} else {
  makeAgents(14);
  start = () => { resize(); layout(); initialNow(); if (mobile()) showList(null, null, true); loop(); };
}""")

# ---------- Recepção: balcão na frente da mesa dela ----------
rep("""  if (a.gear === 3) plant(g, cx - .78, y + .55, .35);
}""", """  if (a.gear === 3) plant(g, cx - .78, y + .55, .35);
  if (a.recepcao) balcao(g, cx, y);
}
// Balcão da Recepção: painel alto com tampo, em L, e um friso na cor da marca.
function balcao(g, cx, y) {
  mesh(rbox(2.7, 1.5, .12, .03), M.wood, cx, .75, y + .1, g);
  mesh(rbox(2.9, .07, .46, .02), M.wood, cx, 1.53, y + .16, g);
  mesh(rbox(.12, 1.5, 1.5, .03), M.wood, cx - 1.36, .75, y + .82, g);
  mesh(rbox(.36, .07, 1.6, .02), M.wood, cx - 1.36, 1.53, y + .82, g);
  const friso = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent()).multiplyScalar(1.6), toneMapped: false });
  mesh(new THREE.BoxGeometry(2.7, .05, .01), friso, cx, 1.18, y + .035, g, { cast: false }).userData.ownMat = true;
}""")

# placa da sala presa na viga de cima do vidro do fundo da PRÓPRIA sala (antes caía na sala da frente)
rep("rooms.push({ name, list, anchor: [ox + RW / 2, 0, oy + RD] });", "rooms.push({ name, list, anchor: [ox + RW / 2, WALL, oy] });")
rep("const w = d.offsetWidth, h = d.offsetHeight, l = sx - w / 2, t = sy + 12;", "const w = d.offsetWidth, h = d.offsetHeight, l = sx - w / 2, t = sy - h - 6;")

# os bichinhos (mod novo-agente) na lista, na conversa e na etiqueta de cada agente
rep("""  b.innerHTML = `${markHTML(a.status, true)}<span class="t">""", """  b.innerHTML = `${caraHTML(a, 34)}${markHTML(a.status, true)}<span class="t">""")
rep("""  else b.innerHTML = markHTML(a.status) + `<span class="nm\"""", """  else b.innerHTML = markHTML(a.status) + caraHTML(a, 20) + `<span class="nm\"""")
rep("""b.innerHTML = markHTML("need") + `<span class="nm\"""", """b.innerHTML = markHTML("need") + caraHTML(a, 20) + `<span class="nm\"""")
rep("function markHTML(s, solid) {", """function caraHTML(a, tam) {
  if (!a.cara) return "";
  const [forma, cor, olhos] = a.cara.split("-"), rosto = a.status === "need" ? "pergunta" : a.status === "error" ? "falhou" : "livre";
  return `<span class="cara" aria-hidden="true" style="width:${tam}px;height:${tam}px"><img src="/caras/corpo-${forma}-${cor}.png" alt=""><img src="/caras/rosto-${forma}-${olhos}-${rosto}.png" alt=""></span>`;
}
function markHTML(s, solid) {""")
rep("  .row .t { display: flex;", "  .cara { position: relative; flex: none; display: inline-block; }\n  .cara img { position: absolute; inset: 0; width: 100%; height: 100%; }\n  .lbl.pin .cara { display: none; }\n  .dhead .cara { margin-right: -2px; }\n  .dhead .sala { margin-left: auto; }\n  .row .t { display: flex;")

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
    for f in ("ponte.mjs", "times.mjs", "entrega.mjs", "fluxos.mjs", "memoria.mjs", "biblioteca.mjs", "icone.png", "icone-512.png"):
        shutil.copyfile(os.path.join(AQUI, f), os.path.join(MOD, f))
    print("ok: copiado para defaults/mods/escritorio")
