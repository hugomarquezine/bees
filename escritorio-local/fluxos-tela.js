// ---- Fluxos: o desenho das etapas, a sua vez de aprovar e o montador ----
let fluxos = [], fluxosAntes = null, fxAberto = null, fxDados = null, fxSig = "", fxNovo = false;
const fxRascunhos = new Map(), fxNotas = {}, fxVer = new Map();  // o que você escreveu e ainda não enviou; respostas abertas ou fechadas à mão
const fxChama = f => ["sua", "erro"].includes(f.situacao.estado);
const fxRodando = f => fxChama(f) || f.situacao.estado === "andando";
const FX_SIT = { sua: ["esperando você", "wait"], erro: ["precisa de você", "wait"], andando: ["rodando", "run"], pronto: ["terminou", "on"], parado: ["parado", ""] };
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
    if (fxChama(f)) toast(k === "sua" ? `${f.nome} espera você conferir.` : `${f.nome} parou numa etapa e precisa de você.`); else if (k === "pronto") toast(`${f.nome} terminou.`);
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
    return s.estado === "novo" ? `${f.etapas} ${f.etapas > 1 ? "etapas" : "etapa"}, ainda não rodou` : s.estado === "sua" ? `Etapa ${s.etapa} de ${f.total}: sua vez de conferir` : s.estado === "erro" ? s.texto
      : s.estado === "andando" ? `Etapa ${s.etapa} de ${f.total}. ${s.texto}` : `${s.estado === "pronto" ? "Terminou" : "Parado"} ${quandoRel(s.em)}`; };
  const html = fluxos.map(f => { const [r, cls] = FX_SIT[f.situacao.estado] || [];
    return `<button class="tmc" data-fluxo="${f.id}">${pilha(f.membros, 34)}<span class="tmt"><span class="nm">${esc(f.nome)}</span><span class="sub${f.situacao.estado === "andando" ? " ativo" : ""}">${esc(sub(f))}</span></span>${fxRodando(f) ? `<span class="tag ${cls}">${r}</span>` : ""}</button>`; }).join("")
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
const fxGarfo = (n, cls) => `<span class="fxg${n > 1 ? " abre" : ""}${cls}" style="--n:${n}" aria-hidden="true"></span>`;
const FX_MAO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><path d="m8.6 12.2 2.4 2.4 4.4-4.8"/></svg>';
function fxResposta(p) {
  return `<div class="fxr"><div class="tmq">${caraM(p, 22)}<b>${esc(p.nome)}</b><span class="rot">entregou</span></div><div class="tmb" tabindex="0" role="region" aria-label="O que ${esc(p.nome)} entregou">${tmTexto(p.resposta)}</div></div>`;
}
function fxEtapa(e, i, r, viva) {
  const feita = r && (e.estado === "pronta"), agora = viva && i === r.passo, passou = r && i <= r.passo;
  const n = e.tipo === "voce" ? 1 : e.partes.length, antes = r?.etapas[i - 1];
  const junta = antes?.tipo === "agente" && antes.partes.length > 1 ? `<span class="fxg junta${passou ? " foi" : ""}" style="--n:${antes.partes.length}" aria-hidden="true"></span>` : "";
  const topo = (r ? junta : "") + fxGarfo(n, passou ? " foi" : "");
  if (e.tipo === "voce") {
    if (agora && e.estado === "sua") {
      const v = e.vez, quem = antes.partes;
      return `<li>${topo}<form class="fxv vez" id="fxF" data-vez="${v}"><div class="fxq">${FX_MAO}<b>Sua vez</b></div><p>${esc(e.texto || "Veja se está bom para seguir.")}</p>
        <label class="sr-only" for="fxNota">Comentário</label><textarea id="fxNota" rows="2" maxlength="4000" placeholder="Comentário. Para pedir mudança, diga o que mudar."></textarea>
        ${quem.length > 1 ? `<label class="fxpara">Quem muda <select id="fxPara"><option value="">Todos</option>${quem.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}</select></label>` : ""}
        <div class="acoes"><button type="button" class="primary" data-fx="aprovar">Aprovar</button><button type="button" class="secondary" data-fx="mudar">Pedir mudança</button></div></form></li>`;
    }
    return `<li>${topo}<div class="fxv${feita ? " feita" : ""}"><div class="fxq">${FX_MAO}<b>Você confere</b>${feita ? '<span class="tag on">aprovado</span>' : ""}</div>${e.texto ? `<p>${esc(e.texto)}</p>` : ""}${e.nota ? `<p class="fxn">Você disse: ${esc(e.nota)}</p>` : ""}</div></li>`;
  }
  const aberta = p => fxVer.get(p.id) ?? (viva ? r.etapas[r.passo].estado === "sua" && i === r.passo - 1 : r?.como === "pronto" && i === r.etapas.findLastIndex(x => x.tipo === "agente"));
  const caixa = p => {
    const est = r ? p.estado : "", [rot, cls] = FX_EST[est] || ["", ""], tem = !!p.resposta;
    const dentro = `${caraM({ ...p, status: est === "pergunta" ? "need" : est === "trabalhando" ? "working" : "idle" }, n > 1 ? 44 : 46)}<span class="tmt"><span class="nm">${esc(p.nome)}</span><span class="fxt">${esc(p.motivo ? `${p.nome} ${p.motivo}.` : p.nota ? `Mudança pedida: ${p.nota}` : p.texto)}</span></span>${rot ? `<span class="tag ${cls}">${rot}</span>` : ""}`;
    const cl = `fxa${est === "trabalhando" ? " faz" : ""}${est === "pergunta" || est === "erro" ? " chama" : ""}${est === "pronta" ? " feita" : ""}`;
    return `<div class="fxc">${tem ? `<button type="button" class="${cl}" data-ver="${p.id}" aria-expanded="${aberta(p)}" title="${aberta(p) ? "Esconder" : "Ver"} o que ${esc(p.nome)} entregou">${dentro}</button>` : `<div class="${cl}">${dentro}</div>`}${est === "pergunta" && p.address ? `<button type="button" class="primary" data-resp="${esc(p.address)}">Responder</button>` : ""}</div>`;
  };
  return `<li>${topo}<div class="fxp" style="--n:${n}">${e.partes.map(caixa).join("")}</div>${e.partes.filter(p => p.resposta && aberta(p)).map(fxResposta).join("")}
    ${agora && e.estado === "erro" ? `<form class="fxv vez" id="fxF" data-vez="${e.vez}"><div class="fxq">${FX_MAO}<b>Sua vez</b></div><p>Tente de novo ou siga sem essa parte.</p><div class="acoes"><button type="button" class="primary" data-fx="denovo">Tentar de novo</button><button type="button" class="secondary" data-fx="seguir">Seguir sem</button></div></form>` : ""}</li>`;
}
function pintarFluxo() {
  const el = document.getElementById("fxD"); if (!el || !fxDados) return;
  const d = fxDados, r = fxNovo ? null : d.rodada, viva = !!r && !r.fim;
  const etapas = r ? r.etapas : d.etapas;
  const inicio = r ? `<div class="fxi"><b>${r.pedido ? "Pedido" : "Começo"}</b><p>${esc(r.pedido || "Sem pedido: cada agente seguiu as instruções da etapa.")}</p></div>`
    : `<form class="fxi" id="fxRF"><label class="tmcampo"><span>Pedido desta rodada <span class="lab-note">opcional</span></span><textarea id="fxPedido" rows="3" maxlength="4000" placeholder="Ex.: um post sobre a promoção de sexta"></textarea></label><button class="primary" type="submit">Rodar</button></form>`;
  const fim = r && !viva ? `<li><span class="fxg${r.como === "pronto" ? " foi" : ""}" aria-hidden="true"></span><div class="fxfim"><span class="tag ${r.como === "pronto" ? "on" : ""}">${r.como === "pronto" ? "Terminou" : "Você parou"} ${quandoRel(r.fim)}</span><button type="button" class="primary" data-fx="outra">Rodar de novo</button></div></li>` : "";
  const hist = !viva && d.historico.length ? `<details class="fxh"><summary>Rodadas anteriores</summary>${d.historico.map(h => `<details><summary>${esc(h.pedido || "Sem pedido")} <span class="rot">${h.como === "pronto" ? "" : "parado, "}${quandoRel(h.em)}</span></summary>${h.resultado.map(x => `<div class="tmq"><b>${esc(x.nome)}</b></div><div class="tmb">${tmTexto(x.texto)}</div>`).join("") || '<p class="pdesc">Parou antes da primeira entrega.</p>'}</details>`).join("")}</details>` : "";
  const html = `${inicio}<ol class="fx">${etapas.map((e, i) => fxEtapa(e, i, r || { etapas, passo: -1 }, viva)).join("")}${fim}</ol>${hist}`;
  fxPararB.hidden = !viva;
  if (el._h === html) return;
  // Redesenhar não pode apagar o que você está escrevendo nem tirar o teclado de onde estava.
  const f = document.activeElement, foco = el.contains(f) ? (f.id ? "#" + f.id : f.dataset.ver ? `[data-ver="${f.dataset.ver}"]` : f.dataset.fx ? `[data-fx="${f.dataset.fx}"]` : "") : "", pos = f?.selectionStart, era = el.querySelector("#fxF")?.dataset.vez, abertos = [...el.querySelectorAll("details")].map(x => x.open), quem = el.querySelector("#fxPara")?.value, ped = el.querySelector("#fxPedido")?.value;
  el.innerHTML = html; el._h = html;
  el.querySelectorAll("details").forEach((x, i) => { x.open = !!abertos[i]; });
  const nota = el.querySelector("#fxNota"), vez = el.querySelector("#fxF")?.dataset.vez;
  if (nota) { nota.value = fxNotas[vez] || ""; nota.oninput = () => { fxNotas[vez] = nota.value; }; }
  if (quem && vez === era && el.querySelector("#fxPara")) fxPara.value = quem;
  if (ped && el.querySelector("#fxPedido")) fxPedido.value = ped;
  if (foco) { const x = el.querySelector(foco); x?.focus({ preventScroll: true }); if (x && pos != null && x.setSelectionRange) x.setSelectionRange(pos, pos); }
  if (vez && vez !== era) el.querySelector("#fxF").scrollIntoView({ block: "nearest" });
}
const carregarFluxo = () => { const id = fxAberto; return api("fluxo", { fluxo: id }).then(({ dados }) => { if (fxAberto !== id || panelMode !== "fluxo") return; fxDados = dados; pTitle.textContent = dados.nome; pintarFluxo(); }).catch(e => toast(e.message)); };
function showFluxo(id, from) {
  openPanel("fluxo", from); cabecaPainel(fluxos.find(x => x.id === id)?.nome || "Fluxo"); panel.classList.add("chatting");
  backP.classList.add("fica"); backP.innerHTML = '<span aria-hidden="true">←</span> Fluxos'; backP.onclick = () => showFluxos();
  fxAberto = id; fxDados = null; fxSig = ""; fxNovo = false;
  pBody.innerHTML = `<div class="pnl"><div class="fxtopo"><button class="link" id="fxEdit">Editar etapas</button><button class="link" id="fxPararB" hidden>Parar fluxo</button></div><div id="fxD"><p class="lab-note">Carregando…</p></div></div>`;
  fxEdit.onclick = () => formFluxo(id);
  fxPararB.onclick = () => { fxPararB.disabled = true; api("fluxoParar", { fluxo: id }).then(carregarFluxo).catch(e => toast(e.message)).finally(() => { fxPararB.disabled = false; }); };
  fxD.onsubmit = e => { e.preventDefault(); if (e.target.id !== "fxRF") return; const b = e.target.querySelector("[type=submit]"); if (b.disabled) return; b.disabled = true;
    api("fluxoRodar", { fluxo: id, pedido: fxPedido.value }).then(() => { fxNovo = false; fxVer.clear(); return carregarFluxo(); }).catch(err => { toast(err.message); b.disabled = false; }); };
  fxD.onclick = e => {
    const rp = e.target.closest("[data-resp]"); if (rp) { const a = agents.find(x => x.address === rp.dataset.resp); if (a) select(a); return; }
    const v = e.target.closest("[data-ver]"); if (v) { fxVer.set(v.dataset.ver, v.getAttribute("aria-expanded") !== "true"); return pintarFluxo(); }
    const b = e.target.closest("[data-fx]"); if (!b || b.disabled) return;
    if (b.dataset.fx === "outra") { fxNovo = true; pintarFluxo(); return fxPedido.focus(); }
    const nota = document.getElementById("fxNota"), vez = fxF.dataset.vez, acao = b.dataset.fx;
    if (acao === "mudar" && !nota.value.trim()) { toast("Escreva o que precisa mudar."); return nota.focus(); }
    fxF.querySelectorAll("button").forEach(x => { x.disabled = true; });
    api("fluxoResponder", { fluxo: id, vez, acao, nota: nota?.value, parte: document.getElementById("fxPara")?.value || undefined }).then(() => { delete fxNotas[vez]; return carregarFluxo(); })
      .catch(err => { toast(err.message); document.getElementById("fxF")?.querySelectorAll("button").forEach(x => { x.disabled = false; }); carregarFluxo(); });
  };
  carregarFluxo(); focusTitle();
}
// ---- montar ----
function formFluxo(id) {
  const k = id || "novo", volta = () => id ? showFluxo(id) : showFluxos();
  openPanel("fluxoForm"); cabecaPainel(id ? "Editar fluxo" : "Novo fluxo"); panel.classList.add("chatting");
  backP.classList.add("fica"); backP.innerHTML = `<span aria-hidden="true">←</span> ${id ? "Voltar ao fluxo" : "Fluxos"}`; backP.onclick = volta;
  pBody.innerHTML = `<div class="pnl"><p class="lab-note">Carregando…</p></div>`;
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
    const guarda = () => { ed.mexido = true; fxRascunhos.set(k, ed); };
    const mais = i => ed.etapas.length >= 12 ? `<span class="fxg" aria-hidden="true"></span>` : `<div class="fxmais"><button type="button" data-por="agente" data-i="${i}">+ Agente</button><button type="button" data-por="voce" data-i="${i}">+ Você confere</button></div>`;
    const mexer = (i, n) => `<span class="fxm"><button type="button" data-ir="-1" data-i="${i}" aria-label="Subir a etapa ${i + 1}" title="Subir"${i ? "" : " disabled"}>↑</button><button type="button" data-ir="1" data-i="${i}" aria-label="Descer a etapa ${i + 1}" title="Descer"${i < n - 1 ? "" : " disabled"}>↓</button><button type="button" data-tira="${i}" aria-label="Tirar a etapa ${i + 1}" title="Tirar"${n > 1 ? "" : " disabled"}>×</button></span>`;
    function pintar(foco) {
      const n = ed.etapas.length;
      pBody.innerHTML = `<form class="pnl" id="fxE">${ed.mexido && id ? '<p class="lab-note">Mudanças ainda não salvas. <button type="button" class="link" id="fxDesc">Descartar</button></p>' : ""}
        <label class="tmcampo">Nome<input id="fxN" type="text" maxlength="40" autocomplete="off" placeholder="Ex.: Post da semana" value="${esc(ed.nome)}"></label>
        <ol class="fx montar">${ed.etapas.map((e, i) => `<li>${e.tipo === "voce"
          ? `<div class="fxv"><div class="fxq">${FX_MAO}<b>Você confere</b>${mexer(i, n)}</div><input type="text" data-e="${i}" maxlength="500" aria-label="O que conferir" placeholder="O que conferir (opcional)" value="${esc(e.texto || "")}"></div>`
          : `<div class="fxb"><div class="fxq"><b>Etapa ${i + 1}</b>${mexer(i, n)}</div>${e.partes.map((p, j) => `<div class="fxbp">${caraM(gente.find(g => g.chave === p.quem) || {}, 38)}<div><div class="fxbs"><select data-e="${i}" data-p="${j}" aria-label="Agente da etapa ${i + 1}">${gente.map(g => `<option value="${esc(g.chave)}"${g.chave === p.quem ? " selected" : ""}>${esc(g.nome)}${g.papel ? ` (${esc(g.papel)})` : ""}</option>`).join("")}</select>${e.partes.length > 1 ? `<button type="button" class="link" data-tirap="${j}" data-i="${i}">Tirar</button>` : ""}</div><textarea data-e="${i}" data-p="${j}" rows="3" maxlength="4000" aria-label="O que fazer na etapa ${i + 1}" placeholder="O que fazer nesta etapa">${esc(p.texto)}</textarea></div></div>`).join("")}
            ${e.partes.length < 3 && gente.length > e.partes.length ? `<button type="button" class="link" data-junto="${i}">+ Outro agente ao mesmo tempo</button>` : ""}</div>`}${mais(i + 1)}</li>`).join("")}</ol>
        <div class="acoes"><button class="primary" type="submit">${id ? "Salvar" : "Criar fluxo"}</button>${id ? '<span class="sp"></span><button type="button" class="secondary danger" id="fxApaga">Apagar fluxo</button>' : ""}</div></form>`;
      fxE.oninput = e => { const t = e.target; if (t === fxN) ed.nome = t.value; else if (t.dataset.p) { if (t.tagName === "SELECT") return; ed.etapas[t.dataset.e].partes[t.dataset.p].texto = t.value; } else if (t.dataset.e) ed.etapas[t.dataset.e].texto = t.value; guarda(); };
      fxE.onchange = e => { const t = e.target; if (t.tagName !== "SELECT") return; ed.etapas[t.dataset.e].partes[t.dataset.p].quem = t.value; guarda(); t.closest(".fxbp").querySelector(".cara").outerHTML = caraM(gente.find(g => g.chave === t.value), 38); };
      fxE.onclick = e => {
        const b = e.target.closest("button"); if (!b) return; const i = +b.dataset.i;
        if (b.dataset.por) { ed.etapas.splice(i, 0, b.dataset.por === "voce" ? voce() : agente(ed.etapas.slice(0, i).filter(x => x.tipo === "agente").length)); guarda(); return pintar(`[data-e="${i}"]`); }
        if (b.dataset.ir) { const j = i + +b.dataset.ir; [ed.etapas[i], ed.etapas[j]] = [ed.etapas[j], ed.etapas[i]]; guarda(); return pintar(`[data-ir="${b.dataset.ir}"][data-i="${j}"]:not(:disabled), [data-ir][data-i="${j}"]:not(:disabled)`); }
        if (b.dataset.tira) { const q = +b.dataset.tira, fora = ed.etapas.splice(q, 1)[0]; guarda(); pintar(`[data-tira="${Math.min(q, ed.etapas.length - 1)}"]`); return toast("Etapa tirada.", () => { if (panelMode !== "fluxoForm" || !document.getElementById("fxE")) return; ed.etapas.splice(q, 0, fora); pintar(`[data-tira="${q}"]`); }); }
        if (b.dataset.junto) { const q = +b.dataset.junto, usados = ed.etapas[q].partes.map(p => p.quem); ed.etapas[q].partes.push({ quem: gente.find(g => !usados.includes(g.chave)).chave, texto: "" }); guarda(); return pintar(`select[data-e="${q}"][data-p="${usados.length}"]`); }
        if (b.dataset.tirap) { ed.etapas[i].partes.splice(+b.dataset.tirap, 1); guarda(); return pintar(`select[data-e="${i}"]`); }
        if (b.id === "fxDesc") { fxRascunhos.delete(k); return formFluxo(id); }
        if (b.id === "fxApaga") { if (b.textContent !== "Confirmar apagar") { b.textContent = "Confirmar apagar"; return; } api("fluxoApagar", { fluxo: id }).then(() => { fxRascunhos.delete(k); toast("Fluxo apagado."); showFluxos(); }).catch(err => toast(err.message)); }
      };
      fxE.onsubmit = e => { e.preventDefault(); const b = fxE.querySelector("[type=submit]"); if (b.disabled) return; b.disabled = true;
        api(id ? "fluxoMudar" : "fluxoCriar", { fluxo: id || undefined, nome: ed.nome, etapas: ed.etapas }).then(({ dados }) => { fxRascunhos.delete(k); showFluxo(dados.id); }).catch(err => { toast(err.message); b.disabled = false; }); };
      if (foco) fxE.querySelector(foco)?.focus();
    }
    pintar(); id ? focusTitle() : fxN.focus();
  }).catch(e => { pBody.innerHTML = `<div class="pnl"><p class="lab-note">${esc(e.message)}</p></div>`; });
}
