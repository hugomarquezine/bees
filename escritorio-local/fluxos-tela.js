// ---- Fluxos: o desenho das etapas, a sua vez de aprovar e o montador ----
let fluxos = [], fluxosAntes = null, fxAberto = null, fxDados = null, fxSig = "", fxNovo = false;
const fxRascunhos = new Map(), fxNotas = {}, fxVer = new Map();  // o que você escreveu e ainda não enviou; respostas abertas ou fechadas à mão
const fxChama = f => ["sua", "erro"].includes(f.situacao.estado);
const fxRodando = f => fxChama(f) || f.situacao.estado === "andando";
const FX_SIT = { sua: ["sua vez", "vez"], erro: ["precisa de você", "wait"], andando: ["rodando", "run"], pronto: ["terminou", "on"], parado: ["parado", ""] };
const fxAbas = k => `<div class="abas" role="group" aria-label="Times e fluxos"><button type="button" data-fxaba="times"${k === "times" ? ' aria-current="true"' : ""}>Times</button><button type="button" data-fxaba="fluxos"${k === "fluxos" ? ' aria-current="true"' : ""}>Fluxos<span class="cnt" id="fxCnt" hidden></span></button></div>`;
function fxLigarAbas() {
  pBody.querySelector(".abas").onclick = e => { const b = e.target.closest("[data-fxaba]"); if (!b || b.hasAttribute("aria-current")) return; b.dataset.fxaba === "times" ? showTimes() : showFluxos(); pBody.querySelector("[data-fxaba][aria-current]").focus(); };
  fxContar();
}
function fxContar() { const el = document.getElementById("fxCnt"), n = fluxos.filter(fxChama).length; if (el) { el.hidden = !n; el.textContent = n; } contarTimes(); }
function chegouFluxos(lista) {
  fluxos = Array.isArray(lista) ? lista : [];
  if (fluxosAntes) for (const f of fluxos) {
    const era = fluxosAntes.get(f.id), k = f.situacao.estado;
    if (era === undefined || era === k + (f.situacao.vez || "") || (panelMode === "fluxo" && fxAberto === f.id)) continue;
    const aviso = k === "sua" ? `Sua vez em ${f.nome}.` : k === "erro" ? `${f.nome} parou e precisa de você.` : k === "pronto" ? `${f.nome} terminou.` : "";
    if (aviso) { toast(aviso, () => showFluxo(f.id)); document.querySelector("#toast .undo").textContent = "Abrir"; }
  }
  fluxosAntes = new Map(fluxos.map(f => [f.id, f.situacao.estado + (f.situacao.vez || "")]));
  fxContar();
  if (panelMode === "fluxos") pintarFluxos();
  if (panelMode === "fluxo") {
    const f = fluxos.find(x => x.id === fxAberto);
    if (!f) { toast("Esse fluxo foi apagado."); return showFluxos(); }
    const sig = JSON.stringify([f.mexeu, f.situacao, f.membros]);
    if (sig !== fxSig) { fxSig = sig; carregarFluxo(); }
  }
}
// ---- a lista ----
function pintarFluxos() {
  const el = document.getElementById("fxLista"); if (!el) return;
  const sub = f => { const s = f.situacao;
    return s.estado === "novo" ? `${f.etapas} ${f.etapas > 1 ? "etapas" : "etapa"}, ainda não rodou` : s.estado === "sua" || s.estado === "erro" ? s.texto
      : s.estado === "andando" ? s.texto : `${s.estado === "pronto" ? "Terminou" : "Parado"} ${quandoRel(s.em)}`; };
  const rostos = m => `<span class="fxrs">${pilha(m.slice(0, 2), 34)}${m.length > 2 ? `<span class="mais">+${m.length - 2}</span>` : ""}</span>`;
  const trilha = f => { const s = f.situacao, roda = fxRodando(f), n = roda ? f.total : f.etapas;
    return `<span class="fxtr" role="img" aria-label="${roda ? `Etapa ${s.etapa} de ${n}` : `${n} ${n > 1 ? "etapas" : "etapa"}`}">${Array.from({ length: n }, (_, i) => `<i class="${s.estado === "pronto" || (roda && i < s.etapa - 1) ? "foi" : roda && i === s.etapa - 1 ? "agora" : ""}"></i>`).join("")}</span>`; };
  const html = [...fluxos].sort((a, b) => fxChama(b) - fxChama(a)).map(f => { const [r, cls] = FX_SIT[f.situacao.estado] || [];
    return `<button class="tmc${f.situacao.estado === "sua" ? " suavez" : ""}" data-fluxo="${f.id}">${rostos(f.membros)}<span class="tmt"><span class="nm">${esc(f.nome)}</span><span class="sub">${esc(sub(f))}</span>${trilha(f)}</span>${fxRodando(f) ? `<span class="tag ${cls}">${r}</span>` : ""}</button>`; }).join("")
    + (fluxos.length ? "" : `<p class="pdesc">Monte um caminho de etapas: um agente faz, você confere, outro continua. Nada passa da sua etapa sem você aprovar.</p>`);
  if (el._h !== html) { el.innerHTML = html; el._h = html; }
}
function showFluxos(from) {
  fxAberto = null; timeAberto = null;
  openPanel("fluxos", from); cabecaPainel("Times"); panel.classList.add("chatting");
  pBody.innerHTML = `<div class="pnl">${fxAbas("fluxos")}<div id="fxLista" class="tml"></div><button class="primary" id="fxCria">Novo fluxo</button></div>`;
  fxLista.onclick = e => { const b = e.target.closest("[data-fluxo]"); if (b) showFluxo(b.dataset.fluxo); };
  fxCria.onclick = () => formFluxo(null); fxLigarAbas();
  pintarFluxos(); focusTitle();
}
// ---- o desenho ----
const FX_EST = { ...TM_EST, "": ["", ""] };
const fxGarfo = (n, cls, num) => `<span class="fxg${n > 1 ? " abre" : ""}${cls}" style="--n:${n}"><span class="fxnum"><span class="sr-only">Etapa </span><span>${num}</span></span></span>`;
const FX_MAO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><path d="m8.6 12.2 2.4 2.4 4.4-4.8"/></svg>';
const fxIc = (d, t = 16) => `<svg viewBox="0 0 16 16" width="${t}" height="${t}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const FX_I = { sobe: fxIc("M8 13V3M3.8 7.2 8 3l4.2 4.2"), desce: fxIc("M8 3v10M3.8 8.8 8 13l4.2-4.2"), lixo: fxIc("M2.8 4.2h10.4M6.2 4.2V2.8h3.6v1.4M4.2 4.2l.6 9h6.4l.6-9M6.8 7v3.6M9.2 7v3.6"), mais: fxIc("M8 3.2v9.6M3.2 8h9.6", 13), abre: fxIc("M4 6.2 8 10.2l4-4", 14), volta: fxIc("M13 8H3M7.2 3.8 3 8l4.2 4.2", 14), ok: fxIc("M3.2 8.6 6.4 11.8l6.4-7.2", 16) };
const fxSelo = d => `<svg class="fxselo" viewBox="0 0 40 40" width="38" height="38" aria-hidden="true"><path d="M20 2.5 35.2 11.2v17.6L20 37.5 4.8 28.8V11.2z" fill="var(--accent)"/><path d="${d}" fill="none" stroke="#1c1405" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const FX_SELO = fxSelo("M9.5 20s3.9-6.2 10.5-6.2S30.5 20 30.5 20s-3.9 6.2-10.5 6.2S9.5 20 9.5 20zM20 19.8v.4"), FX_SELOX = fxSelo("M20 12.5v9.5M20 27.6v.1");
// A entrega é o que você lê para decidir: títulos, parágrafos, listas e código de verdade.
function fxProsa(texto) {
  const out = []; let par = [], lista = null, cod = null;
  const fecha = () => { if (par.length) out.push(`<p>${par.join("<br>")}</p>`); if (lista) out.push(`<${lista.t}>${lista.i.map(x => `<li>${x}</li>`).join("")}</${lista.t}>`); par = []; lista = null; };
  for (const l of String(texto).replace(/\r/g, "").split("\n")) {
    if (/^\s*```/.test(l)) { if (cod) { out.push(`<pre>${esc(cod.join("\n"))}</pre>`); cod = null; } else { fecha(); cod = []; } continue; }
    if (cod) { cod.push(l); continue; }
    const h = l.match(/^\s*#{1,6}\s+(.+)$/), b = l.match(/^\s*[-*•]\s+(.+)$/), o = l.match(/^\s*\d+[.)]\s+(.+)$/);
    if (h) { fecha(); out.push(`<h4>${leve(h[1])}</h4>`); }
    else if (b || o) { const t = b ? "ul" : "ol"; if (lista?.t !== t) { fecha(); lista = { t, i: [] }; } lista.i.push(leve((b || o)[1])); }
    else if (!l.trim()) fecha(); else { if (lista) fecha(); par.push(leve(l)); }
  }
  if (cod) out.push(`<pre>${esc(cod.join("\n"))}</pre>`); fecha(); return out.join("");
}
const fxTudo = new Set();
function fxResposta(p, instrucao, so) {
  const longa = p.resposta.length > 1100 && !fxTudo.has(p.id);
  return `<div class="fxr${so ? " so" : ""}"><div class="tmq">${so ? `<span class="rot">${esc(p.nome)} entregou</span>` : `${caraM(p, 22)}<b>${esc(p.nome)}</b><span class="rot">entregou</span>`}<button type="button" class="link" data-copia="${p.id}" aria-label="Copiar o que ${esc(p.nome)} entregou">Copiar</button></div>${instrucao ? `<p class="fxin">Pedido da etapa: ${esc(p.texto)}</p>` : ""}<div class="fxpr${longa ? " corta" : ""}">${fxProsa(p.resposta)}</div>${longa ? `<button type="button" class="link" data-tudo="${p.id}">Ver tudo</button>` : ""}</div>`;
}
function fxEtapa(e, i, r, viva) {
  const feita = r && (e.estado === "pronta"), agora = viva && i === r.passo, passou = r && i <= r.passo;
  const n = e.tipo === "voce" ? 1 : e.partes.length, antes = r?.etapas[i - 1];
  const junta = antes?.tipo === "agente" && antes.partes.length > 1 && !(viva && antes.estado === "erro") ? `<span class="fxg junta${passou ? " foi" : ""}" style="--n:${antes.partes.length}" aria-hidden="true"></span>` : "";
  const topo = (r ? junta : "") + fxGarfo(n, passou ? " foi" : "", i + 1);
  if (e.tipo === "voce") {
    if (agora && e.estado === "sua") {
      // O que veio antes da última entrega abre aqui mesmo, sem você ter de subir o desenho.
      const v = e.vez, quem = antes.partes, velhas = r.etapas.slice(0, i - 1).flatMap(x => x.partes).filter(p => p.resposta);
      const abertas = velhas.filter(p => fxVer.get(p.id)).map(p => fxResposta(p)).join("");
      return `<li>${topo}<form class="fxv vez" id="fxF" data-vez="${v}"><div class="fxcab">${FX_SELO}<div><span class="fxeye">Sua vez</span><h3 tabindex="-1" id="fxP">${esc(e.texto || "Está bom para seguir?")}</h3></div></div>
        ${velhas.length ? `<div class="fxvelhas"><span>Antes disso:</span>${velhas.map(p => `<button type="button" class="link" data-ver="${p.id}" aria-expanded="${!!fxVer.get(p.id)}">${fxVer.get(p.id) ? "esconder" : "ver"} o que ${esc(p.nome)} entregou</button>`).join("")}</div>` : ""}
        ${abertas}<label class="tmcampo" for="fxNota">Comentário <span class="lab-note">obrigatório só para pedir mudança</span></label><textarea id="fxNota" rows="2" maxlength="4000" aria-describedby="fxErro" placeholder="Ex.: deixe o título mais curto"></textarea><p class="fxerro" id="fxErro" role="alert"></p>
        ${quem.length > 1 ? `<label class="fxpara" hidden>Quem deve mudar <select id="fxPara"><option value="">Todos</option>${quem.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}</select></label>` : ""}
        <div class="acoes"><button type="button" class="primary" data-fx="aprovar" data-indo="Aprovando…">Aprovar</button><button type="button" class="secondary" data-fx="mudar" data-indo="Enviando…">Pedir mudança</button></div></form></li>`;
    }
    return `<li>${topo}<div class="fxv${feita ? " feita" : ""}" id="fxe-${i}" tabindex="-1"><div class="fxq">${FX_MAO}<b>Você confere</b>${feita ? `<span class="fxok">${FX_I.ok}aprovado</span>` : ""}</div>${e.texto ? `<p>${esc(e.texto)}</p>` : ""}${e.nota ? `<p class="fxn">Você disse: ${esc(e.nota)}</p>` : ""}</div></li>`;
  }
  const caidos = e.partes.filter(p => p.estado === "erro").map(p => p.nome).join(" e ");
  const ilesos = e.partes.filter(p => p.resposta && p.estado !== "erro").map(p => p.nome).join(" e ");
  const aberta = p => fxVer.get(p.id) ?? (viva ? r.etapas[r.passo].estado === "sua" && i === r.passo - 1 : r?.como === "pronto" && i === r.etapas.findLastIndex(x => x.tipo === "agente"));
  const caixa = p => {
    const est = r ? p.estado : "", [rot0, cls] = FX_EST[est] || ["", ""], tem = !!p.resposta, min = Math.floor((Date.now() - p.desde) / 60000), rot = rot0 && est === "trabalhando" && min > 0 ? `${rot0}, ${min} min` : rot0;
    const dentro = `${caraM({ ...p, status: est === "pergunta" ? "need" : est === "trabalhando" ? "working" : "idle" }, n > 1 ? 44 : 46)}<span class="tmt"><span class="nm">${esc(p.nome)}</span><span class="fxt">${esc(p.motivo ? `${p.nome} ${p.motivo}.` : p.nota ? `Mudança pedida: ${p.nota}` : p.texto)}</span></span>${tem ? `<span class="fxok"><span class="fxok">${FX_I.ok}${rot}</span><span class="vermais">${aberta(p) ? "Esconder" : "Ver entrega"}${FX_I.abre}</span></span>` : rot ? `<span class="tag ${cls}">${rot}</span>` : ""}`;
    const cl = `fxa${est === "trabalhando" ? " faz" : ""}${est === "pergunta" || est === "erro" ? " chama" : ""}${est === "pronta" ? " feita" : ""}${viva && i > r.passo ? " depois" : ""}`;
    return `<div class="fxc">${tem ? `<button type="button" class="${cl}" data-ver="${p.id}" aria-expanded="${aberta(p)}" aria-label="${esc(p.nome)}, ${rot}. ${aberta(p) ? "Esconder" : "Ver entrega"}">${dentro}</button>` : `<div class="${cl}">${dentro}</div>`}${est === "pergunta" && p.address ? `<button type="button" class="primary" data-resp="${esc(p.address)}">Responder</button>` : ""}</div>`;
  };
  return `<li>${topo}<div class="fxp" style="--n:${n}" id="fxe-${i}" tabindex="-1">${e.partes.map(caixa).join("")}</div>${e.partes.filter(p => p.resposta && aberta(p) && !(viva && i < r.passo - 1 && r.etapas[r.passo].estado === "sua")).map(p => fxResposta(p, p.texto.length > 60, n === 1)).join("")}
    ${agora && e.estado === "erro" ? `<form class="fxv vez" id="fxF" data-vez="${e.vez}"><div class="fxcab">${FX_SELOX}<div><span class="fxeye">Precisa de você</span><h3 tabindex="-1" id="fxP">${esc(caidos)} não ${e.partes.filter(p => p.estado === "erro").length > 1 ? "terminaram" : "terminou"}. O que fazer?</h3></div></div><p>${e.partes.some(p => /limite/.test(p.motivo)) ? "Antes do horário, tentar de novo deve parar outra vez. " : ""}${esc(`Sem ${caidos}, a próxima etapa ${ilesos ? `recebe só a entrega de ${ilesos}` : "começa sem essa entrega"}.`)}</p><div class="acoes"><button type="button" class="${e.partes.some(p => /limite/.test(p.motivo)) ? "secondary" : "primary"}" data-fx="denovo" data-indo="Tentando…">Tentar de novo</button><button type="button" class="secondary" data-fx="seguir" data-indo="Seguindo…">Seguir sem ${esc(caidos)}</button></div></form>` : ""}</li>`;
}
function pintarFluxo() {
  const el = document.getElementById("fxD"); if (!el || !fxDados) return;
  const d = fxDados, r = fxNovo ? null : d.rodada, viva = !!r && !r.fim;
  const etapas = r ? r.etapas : d.etapas;
  const inicio = r ? `<div class="fxi"><b>${r.pedido ? "Pedido" : "Começo"}</b><p>${esc(r.pedido || "Sem pedido: cada agente seguiu as instruções da etapa.")}</p></div>`
    : `<form class="fxi" id="fxRF"><label class="tmcampo"><span>Pedido desta rodada <span class="lab-note">opcional</span></span><textarea id="fxPedido" rows="3" maxlength="4000" placeholder="Ex.: um post sobre a promoção de sexta"></textarea></label><div class="acoes"><button class="primary" type="submit" data-indo="Começando…">Rodar</button>${fxNovo ? '<button type="button" class="secondary" data-fx="volta">Cancelar</button>' : ""}</div></form>`;
  const fim = r && !viva ? `<li><div class="fxfim"><span class="${r.como === "pronto" ? "fxok" : "fxpar"}">${r.como === "pronto" ? FX_I.ok + "Terminou" : "Você parou"} ${quandoRel(r.fim)}</span><button type="button" class="primary" data-fx="outra">Rodar de novo</button></div></li>` : "";
  const hist = !viva && d.historico.length ? `<details class="fxh"><summary>Rodadas anteriores</summary>${d.historico.map(h => `<details><summary>${esc(h.pedido || "Sem pedido")} <span class="rot">${h.como === "pronto" ? "" : "parado, "}${quandoRel(h.em)}</span></summary>${h.resultado.map(x => `<div class="tmq"><b>${esc(x.nome)}</b></div><div class="tmb">${tmTexto(x.texto)}</div>`).join("") || '<p class="pdesc">Parou antes da primeira entrega.</p>'}</details>`).join("")}</details>` : "";
  const pend = fxRascunhos.has(d.id) ? `<div class="fxaviso fxpend"><span>Você tem mudanças não salvas neste fluxo.</span><button type="button" class="link" data-fx="edita">Continuar</button><button type="button" class="link" data-fx="descarta">Descartar</button></div>` : "";
  const html = `${pend}${inicio}<ol class="fx">${etapas.map((e, i) => fxEtapa(e, i, r || { etapas, passo: -1 }, viva)).join("")}${fim}</ol>${hist}`;
  const st = d.situacao; fxPararB.hidden = !viva;
  fxOnde.textContent = !viva ? "" : `Etapa ${r.passo + 1} de ${r.etapas.length}${st.estado === "sua" ? ", sua vez" : st.estado === "erro" ? ", parou" : ""}`;
  if (el._h === html) return;
  // Redesenhar não pode apagar o que você está escrevendo nem tirar o teclado de onde estava.
  const f = document.activeElement, foco = el.contains(f) ? (f.id ? "#" + f.id : f.dataset.ver ? `[data-ver="${f.dataset.ver}"]` : f.dataset.fx ? `[data-fx="${f.dataset.fx}"]` : "") : "", pos = f?.selectionStart, era = el.querySelector("#fxF")?.dataset.vez, abertos = [...el.querySelectorAll("details")].map(x => x.open), quem = el.querySelector("#fxPara")?.value, ped = el.querySelector("#fxPedido")?.value;
  const marco = r ? r.id + r.passo + etapas[r.passo]?.estado : "", andou = !!el.dataset.marco && el.dataset.marco !== marco; el.dataset.marco = marco;
  el.innerHTML = html; el._h = html;
  if (andou) [...el.querySelectorAll(".fxg.foi")].at(-1)?.classList.add("enche");
  el.querySelectorAll("details").forEach((x, i) => { x.open = !!abertos[i]; });
  const nota = el.querySelector("#fxNota"), vez = el.querySelector("#fxF")?.dataset.vez;
  if (nota) { nota.value = fxNotas[vez] || ""; const rotulo = () => { const b = el.querySelector("[data-fx=aprovar]"); if (b && !b.disabled) b.textContent = nota.value.trim() ? "Aprovar e comentar" : "Aprovar"; const q = el.querySelector(".fxpara"); if (q) q.hidden = !nota.value.trim(); }; rotulo(); nota.oninput = () => { fxNotas[vez] = nota.value; fxErro.textContent = ""; nota.removeAttribute("aria-invalid"); rotulo(); }; }
  if (quem && vez === era && el.querySelector("#fxPara")) fxPara.value = quem;
  if (ped && el.querySelector("#fxPedido")) fxPedido.value = ped;
  if (foco) { const x = el.querySelector(foco); x?.focus({ preventScroll: true }); if (x && pos != null && x.setSelectionRange) x.setSelectionRange(pos, pos); }
  if (vez && vez !== era) { el.querySelector("#fxF").scrollIntoView({ block: "nearest" }); if (andou) announce(`Sua vez: ${fxP.textContent}`); }
  if (fxFocar) { fxFocar = false; (el.querySelector("#fxP") || el.querySelector(`#fxe-${r?.passo}`))?.focus({ preventScroll: true }); }
}
const carregarFluxo = () => { const id = fxAberto; return api("fluxo", { fluxo: id }).then(({ dados }) => { if (fxAberto !== id || panelMode !== "fluxo") return; fxDados = dados; pTitle.textContent = dados.nome; pintarFluxo(); }).catch(e => {
  if (fxAberto !== id || panelMode !== "fluxo") return; if (fxDados) return toast(e.message);
  fxD.innerHTML = `<div class="fxfalha" role="alert"><p>Não deu para abrir este fluxo. ${esc(e.message)}</p><button type="button" class="secondary" data-fx="reabre">Tentar de novo</button></div>`;
}); };
let fxFocar = false;
// O botão diz que está indo, se demorar mais que um piscar de olhos. Devolve a função que o solta.
function fxIndo(b) { const era = b.textContent; b.disabled = true; const t = setTimeout(() => { b.textContent = b.dataset.indo || era; }, 150); return () => { clearTimeout(t); b.disabled = false; b.textContent = era; }; }
// Ação sem volta: o primeiro clique pede confirmação, que vence em 8 segundos.
function fxConfirma(b, texto) { if (b.dataset.certo) return true; const era = b.textContent; b.dataset.certo = "1"; b.textContent = texto; b.classList.add("certo"); announce(texto); setTimeout(() => { delete b.dataset.certo; b.textContent = era; b.classList.remove("certo"); }, 8000); return false; }
setInterval(() => { if (panelMode === "fluxo" && fxDados?.situacao.estado === "andando") pintarFluxo(); }, 30000);
function showFluxo(id, from) {
  openPanel("fluxo", from); cabecaPainel(fluxos.find(x => x.id === id)?.nome || "Fluxo"); panel.classList.add("chatting");
  backP.classList.add("fica"); backP.innerHTML = `${FX_I.volta}Fluxos`; backP.onclick = () => showFluxos();
  pTabs.className = "fxtopo"; pTabs.insertAdjacentHTML("beforeend", '<span id="fxOnde"></span><button class="link" id="fxEdit" aria-label="Editar etapas">Editar</button><button class="link" id="fxPararB" hidden>Parar</button>');
  fxAberto = id; fxDados = null; fxSig = ""; fxNovo = false;
  pBody.innerHTML = `<div class="pnl fxtela"><div id="fxD"><p class="lab-note fxcarr">Carregando…</p></div></div>`;
  fxEdit.onclick = () => formFluxo(id);
  fxPararB.onclick = () => { if (!fxConfirma(fxPararB, "Parar mesmo?")) return; fxPararB.disabled = true; api("fluxoParar", { fluxo: id }).then(carregarFluxo).catch(e => toast(e.message)).finally(() => { fxPararB.disabled = false; }); };
  fxD.onsubmit = e => { e.preventDefault(); if (e.target.id !== "fxRF") return; const b = e.target.querySelector("[type=submit]"); if (b.disabled) return; const solta = fxIndo(b);
    api("fluxoRodar", { fluxo: id, pedido: fxPedido.value }).then(() => { fxNovo = false; fxVer.clear(); fxFocar = true; return carregarFluxo(); }).catch(err => { toast(err.message); solta(); }); };
  const el2 = s => document.querySelector("#fxD " + s);
  fxD.onclick = e => {
    const rp = e.target.closest("[data-resp]"); if (rp) { const a = agents.find(x => x.address === rp.dataset.resp); if (a) select(a); return; }
    const v = e.target.closest("[data-ver]"); if (v) { fxVer.set(v.dataset.ver, v.getAttribute("aria-expanded") !== "true"); return pintarFluxo(); }
    const cp = e.target.closest("[data-copia]"); if (cp) { const p = fxDados.rodada.etapas.flatMap(x => x.partes).find(x => x.id === cp.dataset.copia); navigator.clipboard.writeText(p.resposta).then(() => toast("Copiado.")).catch(() => toast("Não deu para copiar.")); return; }
    const td = e.target.closest("[data-tudo]"); if (td) { fxTudo.add(td.dataset.tudo); return pintarFluxo(); }
    const b = e.target.closest("[data-fx]"); if (!b || b.disabled) return;
    if (b.dataset.fx === "reabre") return carregarFluxo();
    if (b.dataset.fx === "outra") { fxNovo = true; pintarFluxo(); fxPedido.value = fxDados.rodada?.pedido || ""; return fxPedido.select(); }
    if (b.dataset.fx === "volta") { fxNovo = false; pintarFluxo(); return el2("[data-fx=outra]")?.focus(); }
    if (b.dataset.fx === "edita") return formFluxo(id);
    if (b.dataset.fx === "descarta") { if (!fxConfirma(b, "Descartar mesmo?")) return; fxRascunhos.delete(id); return pintarFluxo(); }
    const nota = document.getElementById("fxNota"), vez = fxF.dataset.vez, acao = b.dataset.fx;
    if (acao === "mudar" && !nota.value.trim()) { fxErro.textContent = "Escreva o que precisa mudar."; nota.setAttribute("aria-invalid", "true"); return nota.focus(); }
    const solta = fxIndo(b); fxF.querySelectorAll("button").forEach(x => { x.disabled = true; });
    api("fluxoResponder", { fluxo: id, vez, acao, nota: nota?.value, parte: document.getElementById("fxPara")?.value || undefined }).then(() => { delete fxNotas[vez]; fxFocar = true; return carregarFluxo(); })
      .catch(err => { toast(err.message); solta(); document.getElementById("fxF")?.querySelectorAll("button").forEach(x => { x.disabled = false; }); carregarFluxo(); });
  };
  carregarFluxo(); focusTitle();
}
// ---- montar ----
function formFluxo(id) {
  const k = id || "novo", volta = () => id ? showFluxo(id) : showFluxos();
  openPanel("fluxoForm"); cabecaPainel(id ? "Editar fluxo" : "Novo fluxo"); panel.classList.add("chatting");
  backP.classList.add("fica"); backP.innerHTML = `${FX_I.volta}${id ? "Voltar ao fluxo" : "Fluxos"}`; backP.onclick = volta;
  pBody.innerHTML = `<div class="pnl"><p class="lab-note fxcarr">Carregando…</p></div>`;
  Promise.all([api("timeGente", {}), id ? api("fluxo", { fluxo: id }) : null]).then(([g, d]) => {
    if (panelMode !== "fluxoForm") return;
    const gente = g.dados.gente.sort((a, b) => b.aberto - a.aberto || a.nome.localeCompare(b.nome));
    if (!gente.length && !d) {
      pBody.innerHTML = `<div class="pnl"><p class="pdesc">Um fluxo precisa de pelo menos um agente, e ainda não existe nenhum. Crie um e volte aqui.</p><button class="primary" id="fxAg">Novo agente</button></div>`;
      fxAg.onclick = () => noBees("novo-agente", "Abrindo Novo agente no Bees.", fxAg); return focusTitle();
    }
    const salvo = d?.dados; for (const e of salvo?.etapas || []) for (const p of e.partes || []) if (!gente.some(x => x.chave === p.quem)) gente.push({ chave: p.quem, nome: p.nome, cara: p.cara, papel: "" });
    const parte = i => ({ quem: gente[i % gente.length].chave, texto: "" }), agente = i => ({ tipo: "agente", partes: [parte(i)] }), voce = () => ({ tipo: "voce", texto: "" });
    const ed = fxRascunhos.get(k) || { nome: salvo?.nome || "", etapas: salvo ? structuredClone(salvo.etapas) : [agente(0), voce(), agente(1)], mexido: false };
    const guarda = () => { ed.mexido = true; fxRascunhos.set(k, ed); fxMex.hidden = false; fxErro.textContent = ""; fxE.querySelector("[aria-invalid]")?.removeAttribute("aria-invalid"); };
    let vao = 0;  // o vão entre etapas que está aberto
    const mais = i => ed.etapas.length >= 12 ? `<span class="fxg" aria-hidden="true"></span>` : i < ed.etapas.length && vao !== i ? `<div class="fxmais um"><button type="button" data-vao="${i}" aria-label="Pôr uma etapa depois da ${i}" title="Pôr uma etapa aqui">${FX_I.mais}</button></div>` : `<div class="fxmais"><button type="button" data-por="agente" data-i="${i}" aria-label="Pôr um agente depois da etapa ${i}">${FX_I.mais}Agente</button><button type="button" data-por="voce" data-i="${i}" aria-label="Você confere, depois da etapa ${i}">${FX_I.mais}Você confere</button></div>`;
    const mexer = (i, n) => `<span class="fxm"><button type="button" data-ir="-1" data-i="${i}" aria-label="Subir a etapa ${i + 1}" title="Subir"${i ? "" : " disabled"}>${FX_I.sobe}</button><button type="button" data-ir="1" data-i="${i}" aria-label="Descer a etapa ${i + 1}" title="Descer"${i < n - 1 ? "" : " disabled"}>${FX_I.desce}</button><button type="button" data-tira="${i}" aria-label="Tirar a etapa ${i + 1}" title="Tirar"${n > 1 ? "" : " disabled"}>${FX_I.lixo}</button></span>`;
    function pintar(foco) {
      const n = ed.etapas.length;
      pBody.innerHTML = `<form class="pnl" id="fxE">${salvo?.rodada && !salvo.rodada.fim ? '<p class="fxaviso">Este fluxo está rodando. O que você mudar vale a partir da próxima rodada.</p>' : ""}
        <label class="tmcampo">Nome<input id="fxN" type="text" maxlength="40" autocomplete="off" placeholder="Ex.: Post da semana" value="${esc(ed.nome)}"></label>
        <p class="lab-note fxdica">Cada etapa recebe o que a anterior entregou. O pedido você escreve na hora de rodar.</p>
        <ol class="fx montar">${ed.etapas.map((e, i) => `<li>${e.tipo === "voce"
          ? `<div class="fxv"><div class="fxq">${FX_MAO}<b>Etapa ${i + 1}: você confere</b>${mexer(i, n)}</div><input type="text" data-e="${i}" maxlength="500" aria-label="O que conferir na etapa ${i + 1}" placeholder="O que conferir (opcional)" value="${esc(e.texto || "")}"></div>`
          : `<div class="fxb"><div class="fxq"><b>Etapa ${i + 1}</b>${mexer(i, n)}</div>${e.partes.map((p, j) => `<div class="fxbp">${caraM(gente.find(g => g.chave === p.quem) || {}, 38)}<div><div class="fxbs"><select data-e="${i}" data-p="${j}" aria-label="Agente${e.partes.length > 1 ? ` ${j + 1}` : ""} da etapa ${i + 1}">${gente.map(g => `<option value="${esc(g.chave)}"${g.chave === p.quem ? " selected" : ""}>${esc(g.nome)}${g.papel ? ` (${esc(g.papel)})` : ""}</option>`).join("")}</select>${e.partes.length > 1 ? `<button type="button" class="link" data-tirap="${j}" data-i="${i}" aria-label="Tirar ${esc(gente.find(g => g.chave === p.quem)?.nome || "agente")} da etapa ${i + 1}">Tirar</button>` : ""}</div><textarea data-e="${i}" data-p="${j}" rows="3" maxlength="4000" aria-label="O que fazer na etapa ${i + 1}" placeholder="${i ? "O que fazer com o que chegar aqui" : "Ex.: escreva o post com até 120 palavras"}">${esc(p.texto)}</textarea></div></div>`).join("")}
            ${e.partes.length < 3 && gente.length > e.partes.length ? `<button type="button" class="link" data-junto="${i}">${FX_I.mais}Outro agente ao mesmo tempo</button>` : ""}</div>`}${mais(i + 1)}</li>`).join("")}</ol>
        ${id ? '<button type="button" class="link fxapaga" id="fxApaga">Apagar fluxo</button>' : ""}
        <div class="fxpe"><p class="fxerro" id="fxErro" role="alert"></p><div><button class="primary" type="submit" data-indo="Salvando…">${id ? "Salvar" : "Criar fluxo"}</button><span class="lab-note" id="fxMex"${ed.mexido ? "" : " hidden"}>${id ? "Mudanças não salvas." : "Rascunho guardado."} <button type="button" class="link" id="fxDesc">${id ? "Descartar" : "Começar do zero"}</button></span></div></div></form>`;
      fxE.oninput = e => { const t = e.target; if (t === fxN) ed.nome = t.value; else if (t.dataset.p) { if (t.tagName === "SELECT") return; ed.etapas[t.dataset.e].partes[t.dataset.p].texto = t.value; } else if (t.dataset.e) ed.etapas[t.dataset.e].texto = t.value; guarda(); };
      fxE.onchange = e => { const t = e.target; if (t.tagName !== "SELECT") return; ed.etapas[t.dataset.e].partes[t.dataset.p].quem = t.value; guarda(); t.closest(".fxbp").querySelector(".cara").outerHTML = caraM(gente.find(g => g.chave === t.value), 38); };
      fxE.onclick = e => {
        const b = e.target.closest("button"); if (!b) return; const i = +b.dataset.i;
        if (b.dataset.vao) { vao = +b.dataset.vao; return pintar(`[data-por="agente"][data-i="${vao}"]`); }
        if (!b.dataset.junto && !b.dataset.tirap && b.type === "button" && b.id === "") vao = 0;
        if (b.dataset.por) { ed.etapas.splice(i, 0, b.dataset.por === "voce" ? voce() : agente(ed.etapas.slice(0, i).filter(x => x.tipo === "agente").length)); guarda(); return pintar(`[data-e="${i}"]`); }
        if (b.dataset.ir) { const j = i + +b.dataset.ir; [ed.etapas[i], ed.etapas[j]] = [ed.etapas[j], ed.etapas[i]]; guarda(); return pintar(`[data-ir="${b.dataset.ir}"][data-i="${j}"]:not(:disabled), [data-ir][data-i="${j}"]:not(:disabled)`); }
        if (b.dataset.tira) { const q = +b.dataset.tira, fora = ed.etapas.splice(q, 1)[0]; guarda(); pintar(`[data-tira="${Math.min(q, ed.etapas.length - 1)}"]`); return toast("Etapa tirada.", () => { if (panelMode !== "fluxoForm" || !document.getElementById("fxE")) return; ed.etapas.splice(q, 0, fora); pintar(`[data-tira="${q}"]`); }); }
        if (b.dataset.junto) { const q = +b.dataset.junto, usados = ed.etapas[q].partes.map(p => p.quem); ed.etapas[q].partes.push({ quem: gente.find(g => !usados.includes(g.chave)).chave, texto: "" }); guarda(); return pintar(`select[data-e="${q}"][data-p="${usados.length}"]`); }
        if (b.dataset.tirap) { ed.etapas[i].partes.splice(+b.dataset.tirap, 1); guarda(); return pintar(`select[data-e="${i}"]`); }
        if (b.id === "fxDesc") { if (!fxConfirma(b, "Descartar mesmo?")) return; fxRascunhos.delete(k); return formFluxo(id); }
        if (b.id === "fxApaga") { if (!fxConfirma(b, "Apagar mesmo?")) return; api("fluxoApagar", { fluxo: id }).then(() => { fxRascunhos.delete(k); toast("Fluxo apagado."); showFluxos(); }).catch(err => toast(err.message)); }
      };
      fxE.onsubmit = e => { e.preventDefault(); const b = fxE.querySelector("[type=submit]"); if (b.disabled) return;
        const vazia = ed.etapas.flatMap((x, i) => (x.partes || []).map((p, j) => ({ i, j, p }))).find(x => !x.p.texto.trim());
        const falta = !ed.nome.trim() ? ["Dê um nome ao fluxo.", "#fxN"] : vazia && [`Diga o que fazer na etapa ${vazia.i + 1}.`, `textarea[data-e="${vazia.i}"][data-p="${vazia.j}"]`];
        if (falta) { const c = fxE.querySelector(falta[1]); fxErro.textContent = falta[0]; c.setAttribute("aria-invalid", "true"); return c.focus(); }
        const solta = fxIndo(b);
        api(id ? "fluxoMudar" : "fluxoCriar", { fluxo: id || undefined, nome: ed.nome, etapas: ed.etapas }).then(({ dados }) => { fxRascunhos.delete(k); showFluxo(dados.id); }).catch(err => { fxErro.textContent = err.message; solta(); }); };
      if (foco) fxE.querySelector(foco)?.focus();
    }
    pintar(); id ? focusTitle() : fxN.focus();
  }).catch(e => { if (panelMode !== "fluxoForm") return; pBody.innerHTML = `<div class="pnl"><div class="fxfalha" role="alert"><p>Não deu para abrir. ${esc(e.message)}</p><button type="button" class="secondary" id="fxDn">Tentar de novo</button></div></div>`; fxDn.onclick = () => formFluxo(id); });
}
