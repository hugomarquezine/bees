// ---- Times: o canal de um grupo de agentes, com quem faz o quê, Parar e o resultado final ----
let times = [], timeAberto = null, timeDados = null, timeSig = "";
const tmExpandidas = new Set();
let tmVistos = {}; try { tmVistos = JSON.parse(localStorage.getItem("bees-times-vistos") || "{}"); } catch {}
const caraM = (m, tam) => m.cara ? caraHTML({ cara: m.cara, status: m.status || "idle" }, tam) : `<span class="cara sem" aria-hidden="true" style="width:${tam}px;height:${tam}px">${esc((m.nome || "?")[0])}</span>`;
const pilha = (membros, tam) => `<span class="pilha">${membros.slice(0, 4).map(m => caraM(m, tam)).join("")}${membros.length > 4 ? `<span class="mais">+${membros.length - 4}</span>` : ""}</span>`;
const tmNovidade = t => !!t.ultima && tmVistos[t.id] !== t.ultima.id;
function tmVer(t) { if (!t?.ultima || tmVistos[t.id] === t.ultima.id) return; tmVistos[t.id] = t.ultima.id; try { localStorage.setItem("bees-times-vistos", JSON.stringify(tmVistos)); } catch {} contarTimes(); }
function contarTimes() {
  const esperam = fluxos.filter(fxChama).length, novas = times.filter(t => tmNovidade(t) && t.id !== timeAberto).length, n = novas + esperam;
  tmCnt.hidden = !n; tmCnt.textContent = n;
  document.querySelector("[data-painel=times]").setAttribute("aria-label", `Times e fluxos: vários agentes no mesmo pedido${novas ? `, ${novas} com resposta nova` : ""}${esperam ? `, ${esperam} ${esperam > 1 ? "fluxos esperam" : "fluxo espera"} você` : ""}`);
}
let timesAntes = null;
function chegouTimes(lista) {
  times = Array.isArray(lista) ? lista : [];
  if (timesAntes) for (const t of times) if (t.ultima && timesAntes.get(t.id) !== t.ultima.id && !t.pedidos.length && !(panelMode === "time" && timeAberto === t.id)) toast(`O time ${t.nome} respondeu.`);
  timesAntes = new Map(times.map(t => [t.id, t.ultima?.id]));
  if (panelMode === "times") pintarTimes();
  if (panelMode === "time") {
    const t = times.find(x => x.id === timeAberto);
    if (!t) { toast("Esse time foi apagado."); return showTimes(); }
    pintarEspera(t); tmVer(t);
    const sig = `${t.total}|${t.ultima?.id}|${t.nome}|${t.membros.map(m => m.nome + m.cara + m.coordena)}`;
    if (sig !== timeSig) { timeSig = sig; carregarTime(); }
  } else contarTimes();
}
// O que o time está fazendo, numa linha.
function tmResumo(t) {
  const p = t.pedidos[0]; if (!p) return "";
  if (p.partes.length) { const faltam = p.partes.filter(x => ["fila", "abrindo", "trabalhando", "ocupado", "pergunta"].includes(x.estado)).map(x => x.nome); return `Esperando ${faltam.join(" e ")} · ${p.prontas}/${p.total}`; }
  return p.vez ? (p.juntando ? `${p.vez.nome} está juntando tudo` : `${p.vez.nome} ${TM_EST[p.vez.estado]?.[0] || "trabalhando"}`) : "";
}
const TM_EST = { fila: ["na fila", ""], ocupado: ["terminando outra coisa antes", ""], abrindo: ["abrindo", ""], trabalhando: ["trabalhando", "run"], pergunta: ["precisa de você", "wait"], pronta: ["pronto", "on"], parada: ["parado", ""], erro: ["não conseguiu", "wait"] };
function pintarTimes() {
  const el = document.getElementById("tmLista"); if (!el) return;
  const cartao = t => `<button class="tmc" data-time="${t.id}">${pilha(t.membros, 34)}<span class="tmt"><span class="nm">${esc(t.nome)}${tmNovidade(t) ? '<i class="tmnova" aria-label="resposta nova"></i>' : ""}</span>
    <span class="sub${t.pedidos.length ? " ativo" : ""}">${esc(tmResumo(t) || (t.ultima ? `${t.ultima.nome}: ${t.ultima.texto.replace(/[*#`]+/g, "").replace(/\s+/g, " ").slice(0, 90)}` : t.membros.map(m => m.nome).join(", ")))}</span></span></button>`;
  const html = times.map(cartao).join("")
    + (times.length ? "" : `<p class="pdesc">Junte dois ou mais agentes num canal e peça uma vez só. Um deles cuida do pedido, passa partes para os outros e traz um resultado único.</p>`);
  if (el._h !== html) { el.innerHTML = html; el._h = html; }
}
function showTimes(from) {
  timeAberto = null;
  openPanel("times", from); cabecaPainel("Times"); panel.classList.add("chatting");
  pBody.innerHTML = `<div class="pnl">${fxAbas("times")}<div id="tmLista" class="tml"></div>
    <button class="primary" id="tmNovo">Novo time</button>
    <div class="tml fim"><button class="tmc" id="tmTodos"><span class="tmt"><span class="nm">Todos</span><span class="sub">A conversa de todo mundo, com a Recepção distribuindo os pedidos</span></span></button></div></div>`;
  tmLista.onclick = e => { const b = e.target.closest("[data-time]"); if (b) showTime(b.dataset.time); };
  tmNovo.onclick = () => formTime(null); fxLigarAbas();
  tmTodos.onclick = () => showGrupo();
  pintarTimes(); contarTimes(); focusTitle();
}
// ---- o canal ----
const tmTexto = s => leve(s).replace(/^#{1,4}\s+(.+)$/gm, "<b>$1</b>").replace(/^(\s*)[-*]\s+/gm, "$1• ");
function tmMensagem(m) {
  if (m.tipo === "aviso") return `<div class="tma">${esc(m.texto)}</div>`;
  const limite = m.tipo === "final" ? 4000 : m.tipo === "fala" ? 1800 : 240;
  const longa = m.texto.length > limite + 80, aberta = tmExpandidas.has(m.id);
  const corpo = tmTexto(longa && !aberta ? m.texto.slice(0, limite).trimEnd() + "…" : m.texto) + (longa ? `<button class="link" data-mais="${m.id}">${aberta ? "Mostrar menos" : "Mostrar tudo"}</button>` : "");
  if (m.de === "voce") return `<div class="msg eu"><span class="gq">Você → ${esc(m.paraNome)}</span>${corpo}</div>`;
  const rot = m.tipo === "passou" ? `<span class="rot">passou para ${esc(m.paraNome)}</span>` : m.tipo === "parte" ? `<span class="rot">respondeu para ${esc(m.paraNome)}</span>` : m.tipo === "final" ? `<span class="tag on">Resultado final</span>` : "";
  return `<div class="tmm ${m.tipo}">${caraM(m, 30)}<div class="tmx"><div class="tmq"><b>${esc(m.nome)}</b>${rot}</div><div class="tmb">${corpo}</div></div></div>`;
}
function pintarTime(noFimJa) {
  const el = document.getElementById("timeL"); if (!el || !timeDados) return;
  const html = timeDados.mensagens.map(tmMensagem).join("") || `<div class="chat-vazio">${pilha(timeDados.membros, 48)}<br>Peça algo ao time. ${esc(timeDados.membros.find(m => m.coordena)?.nome || "")} cuida do pedido e chama os outros quando precisar.</div>`;
  if (el._h === html) return;
  const noFim = noFimJa || !el._h || el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  el.innerHTML = html; el._h = html;
  if (noFim) el.scrollTop = el.scrollHeight;
}
function pintarEspera(t) {
  const el = document.getElementById("timeE"); if (!el) return;
  const linhaP = (p, x, parte) => { const [r, cls] = TM_EST[x.estado] || ["", ""]; const vivo = ["fila", "abrindo", "trabalhando", "ocupado", "pergunta"].includes(x.estado);
    return `<li>${caraM({ ...x, status: x.estado === "pergunta" ? "need" : "idle" }, 26)}<span class="tmt"><span class="nm">${esc(x.nome)}</span><span class="sub">${esc(p.juntando ? "Juntando tudo no resultado final" : x.resumo)}</span></span><span class="tag ${cls}">${r}</span>
      ${x.estado === "pergunta" && x.address ? `<button class="primary" data-resp="${esc(x.address)}">Responder</button>` : ""}${vivo && parte ? `<button class="secondary" data-parar="${p.id}" data-parte="${x.id}" aria-label="Parar ${esc(x.nome)}">Parar</button>` : ""}</li>`; };
  const html = t.pedidos.map(p => `<section class="espera"><div class="ecima"><b>${p.partes.length ? "Esperando as partes" : p.juntando ? "Quase pronto" : "Cuidando do pedido"}</b>
      ${p.total ? `<span class="conta" aria-label="${p.prontas} de ${p.total} partes prontas">${p.prontas}/${p.total}</span>` : ""}<span class="sp"></span><button class="link" data-parar="${p.id}">Parar tudo</button></div>
      <ul>${p.partes.length ? p.partes.map(x => linhaP(p, x, true)).join("") : p.vez ? linhaP(p, p.vez, false) : ""}</ul></section>`).join("");
  if (el._h === html) return;
  const chat = document.getElementById("timeL"), noFim = chat && chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90;
  el.innerHTML = html; el._h = html; el.hidden = !html;
  if (noFim) chat.scrollTop = chat.scrollHeight;
}
const carregarTime = () => { const id = timeAberto; return api("time", { time: id }).then(({ dados }) => {
  if (timeAberto !== id || panelMode !== "time") return;
  timeDados = dados; pintarTime();
  timeQ.innerHTML = dados.membros.map(m => `<button type="button" class="chipn" data-nome="${esc(m.nome)}" title="${m.aberto ? `Falar direto com ${esc(m.nome)}` : `${esc(m.nome)} está fechado: abre sozinho quando for preciso`}">${caraM(m, 18)}${esc(m.nome)}${m.coordena ? '<span class="coord">cuida</span>' : ""}</button>`).join("");
}).catch(e => toast(e.message)); };
function showTime(id, from) {
  const t = times.find(x => x.id === id);
  openPanel("time", from); cabecaPainel(t?.nome || "Time"); panel.classList.add("chatting");
  backP.classList.add("fica"); backP.innerHTML = '<span aria-hidden="true">←</span> Times'; backP.onclick = () => showTimes();
  timeAberto = id; timeDados = null; timeSig = "";
  pBody.innerHTML = `<div class="detail comchat time"><div class="tmtopo"><div class="quem" id="timeQ" aria-label="Quem está no time"></div><button class="link" id="timeAj">Ajustes</button></div>
    <div class="chat" id="timeL" role="log" aria-live="polite" aria-label="Conversa do time"><div class="chat-vazio">Carregando…</div></div>
    <div id="timeE" hidden></div>
    <form class="reply" id="timeF"><label class="sr-only" for="timeI">Pedido para o time</label><textarea id="timeI" rows="1" maxlength="4000" placeholder="Peça algo ao time"></textarea><button class="primary" type="submit">Enviar</button></form></div>`;
  timeAj.onclick = () => formTime(id);
  timeQ.onclick = e => { const b = e.target.closest("[data-nome]"); if (!b) return; const eu = timeDados.membros.map(m => m.nome).sort((a, b) => b.length - a.length).find(n => timeI.value.startsWith("@" + n)); timeI.value = `@${b.dataset.nome} ` + (eu ? timeI.value.slice(eu.length + 1) : timeI.value).trimStart(); timeI.focus(); };
  timeL.onclick = e => { const b = e.target.closest("[data-mais]"); if (!b) return; const k = b.dataset.mais; tmExpandidas.has(k) ? tmExpandidas.delete(k) : tmExpandidas.add(k); pintarTime(); };
  timeE.onclick = e => {
    const r = e.target.closest("[data-resp]"); if (r) { const a = agents.find(x => x.address === r.dataset.resp); if (a) select(a); return; }
    const b = e.target.closest("[data-parar]"); if (!b) return; b.disabled = true;
    api("timeParar", { time: id, pedido: b.dataset.parar, parte: b.dataset.parte }).catch(err => { toast(err.message); b.disabled = false; });
  };
  const cresce = () => { timeI.style.height = "auto"; timeI.style.height = Math.min(140, timeI.scrollHeight + 2) + "px"; };
  timeI.oninput = cresce;
  timeI.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); timeF.requestSubmit(); } };
  timeF.onsubmit = e => {
    e.preventDefault(); const v = timeI.value.trim(); if (!v) return timeI.focus();
    const btn = timeF.querySelector("button"); if (btn.disabled) return; btn.disabled = true;
    api("timeEnviar", { time: id, texto: v }).then(() => { timeI.value = ""; cresce(); timeL.scrollTop = timeL.scrollHeight; return carregarTime(); }).catch(err => toast(err.message)).finally(() => { btn.disabled = false; });
  };
  if (t) { pintarEspera(t); tmVer(t); }
  carregarTime().then(() => document.getElementById("timeL") && (timeL.scrollTop = timeL.scrollHeight));
  timeI.focus();
}
// ---- criar e ajustar ----
function formTime(id) {
  openPanel("timeForm"); cabecaPainel(id ? "Ajustes do time" : "Novo time"); panel.classList.add("chatting");
  const volta = () => id ? showTime(id) : showTimes();
  backP.classList.add("fica"); backP.innerHTML = `<span aria-hidden="true">←</span> ${id ? "Voltar ao time" : "Times"}`; backP.onclick = volta;
  pBody.innerHTML = `<div class="pnl"><p class="lab-note">Carregando…</p></div>`;
  Promise.all([api("timeGente", {}), id ? api("time", { time: id }) : null]).then(([g, d]) => {
    if (panelMode !== "timeForm") return;
    const t = d?.dados, gente = g.dados.gente, dentro = new Set(t?.membros.map(m => m.chave));
    for (const m of t?.membros || []) if (!gente.some(x => x.chave === m.chave)) gente.push({ ...m, pasta: "" });
    gente.sort((a, b) => dentro.has(b.chave) - dentro.has(a.chave) || b.aberto - a.aberto || a.nome.localeCompare(b.nome));
    let coord = t?.coordena || null;
    if (gente.length < 2 && !t) {
      pBody.innerHTML = `<div class="pnl"><p class="pdesc">Um time precisa de pelo menos dois agentes, e ${gente.length ? `por enquanto só existe ${esc(gente[0].nome)}` : "ainda não existe nenhum"}. Crie outro e volte aqui.</p><button class="primary" id="tmCria">Novo agente</button></div>`;
      tmCria.onclick = () => noBees("novo-agente", "Abrindo Novo agente no Bees.", tmCria); return focusTitle();
    }
    pBody.innerHTML = `<form class="pnl" id="tmF"><label class="tmcampo">Nome<input id="tmN" type="text" maxlength="40" autocomplete="off" placeholder="Ex.: Site novo" value="${esc(t?.nome || "")}"></label>
      <fieldset class="tmg"><legend>Quem entra</legend>${gente.map((m, i) => `<div class="tmi"><label><input type="checkbox" value="${i}"${dentro.has(m.chave) ? " checked" : ""}>${caraM(m, 34)}<span class="tmt"><span class="nm">${esc(m.nome)}</span><span class="sub">${esc([m.papel, m.pasta.split(/[\\/]/).filter(Boolean).pop(), m.aberto ? "" : "fechado"].filter(Boolean).join(" · "))}</span></span></label><button type="button" class="cuida" data-i="${i}" aria-pressed="false">Cuida dos pedidos</button></div>`).join("")}</fieldset>
      <label class="tmcampo"><span>Combinados do time <span class="lab-note">opcional</span></span><textarea id="tmO" rows="3" maxlength="2000" placeholder="Ex.: site em português, tom leve, sempre testar no celular.">${esc(t?.instrucoes || "")}</textarea></label>
      <div class="acoes"><button class="primary" type="submit">${t ? "Salvar" : "Criar time"}</button>${t ? `<span class="sp"></span><button type="button" class="secondary" data-risco="timeLimpar" data-conf="Confirmar limpar">Limpar conversa</button><button type="button" class="secondary danger" data-risco="timeApagar" data-conf="Confirmar apagar">Apagar time</button>` : ""}</div></form>`;
    const marcados = () => [...tmF.querySelectorAll("input[type=checkbox]:checked")].map(c => gente[+c.value].chave);
    const acertar = () => {
      const m = marcados(); if (!m.includes(coord)) coord = m[0] || null;
      tmF.querySelectorAll(".cuida").forEach(b => { const k = gente[+b.dataset.i].chave; b.hidden = !m.includes(k); b.setAttribute("aria-pressed", k === coord); b.textContent = k === coord ? "Cuida dos pedidos" : "Pôr para cuidar"; });
    };
    acertar(); tmF.onchange = acertar;
    tmF.onclick = e => {
      const c = e.target.closest(".cuida"); if (c) { coord = gente[+c.dataset.i].chave; return acertar(); }
      const r = e.target.closest("[data-risco]"); if (!r) return;
      if (r.textContent !== r.dataset.conf) { r.textContent = r.dataset.conf; return; }
      api(r.dataset.risco, { time: id }).then(() => { if (r.dataset.risco === "timeApagar") { timeAberto = null; toast("Time apagado."); showTimes(); } else { toast("Conversa limpa."); showTime(id); } }).catch(err => toast(err.message));
    };
    tmF.onsubmit = e => {
      e.preventDefault(); const btn = tmF.querySelector("[type=submit]"); btn.disabled = true;
      api(t ? "timeMudar" : "timeCriar", { time: id || undefined, nome: tmN.value, membros: marcados(), coordena: coord, instrucoes: tmO.value })
        .then(({ dados }) => showTime(dados.id)).catch(err => { toast(err.message); btn.disabled = false; });
    };
    t ? focusTitle() : tmN.focus();
  }).catch(e => { pBody.innerHTML = `<div class="pnl"><p class="lab-note">${esc(e.message)}</p></div>`; });
}
