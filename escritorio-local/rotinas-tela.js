// ---- As abas de um agente: Conversa, Memória, Rotinas e Arquivos ----
const ABAS = [["chat", "Conversa"], ["memoria", "Memória"], ["rotinas", "Rotinas"], ["arquivos", "Arquivos"]];
const paraVer = id => pl.rotinas.filter(r => r.dono === id && (r.situacao === "proposta" || r.situacao === "aprovar")).length;
const abasHTML = (a, ativa) => !a.memoria ? "" : `<nav class="abas" aria-label="${esc(a.name)}">${ABAS.map(([k, nome]) => {
  const n = k === "rotinas" ? paraVer(a.ficha) : 0;
  return `<button type="button" data-aba="${k}"${k === ativa ? ' aria-current="page"' : ""}>${nome}${n ? `<span class="cnt" aria-label="${n} para aprovar">${n}</span>` : ""}</button>`;
}).join("")}</nav>`;
function ligarAbas(a) {
  pBody.querySelectorAll("[data-aba]").forEach(b => b.onclick = () => {
    if (b.hasAttribute("aria-current")) return;
    if (b.dataset.aba === "memoria") showMemoria(a); else if (b.dataset.aba === "rotinas") showRotinas(a); else if (b.dataset.aba === "arquivos") showArquivos(a);
    else { const x = agents.find(y => y.address === a.address); x ? select(x) : showList(null); }
    pBody.querySelector('[data-aba][aria-current]')?.focus({ preventScroll: true });
  });
}
// ---- Rotinas do agente: o que ele faz sozinho na hora marcada ----
let rotForm = null;  // null: fechado · { id } : editando (id vazio = nova)
function showRotinas(a) {
  openPanel("rotinas"); cabecaPainel(a.name); panel.classList.add("chatting");
  rotForm = null; pl.confirmar = null; pl.ajuste = null;
  pBody.innerHTML = `<div class="pnl">${abasHTML(a, "rotinas")}
    <p class="pdesc">O que ${esc(a.name)} faz por conta própria na hora marcada, mesmo com a conversa fechada. Usa o mesmo papel e a mesma memória, no Claude Code, e gasta do seu plano.</p>
    <div id="rotF"></div><div id="rotL" class="lista"><p class="lab-note">Carregando…</p></div></div>`;
  ligarAbas(a); formRotina(a);
  rotL.onclick = e => {
    const b = e.target.closest("button[data-pl]"); if (!b) return;
    if (b.dataset.pl === "ajustar") { rotForm = pl.rotinas.find(r => r.id === b.dataset.id); formRotina(a); rqN.focus(); rotF.scrollIntoView({ block: "nearest" }); return; }
    plantaoAcao(b.dataset.id, b.dataset.pl, b);
  };
  focusTitle();
  vigiarPainel("rotinas", carregarPlantao, 5000);
  rotL._dono = a;
}
function formRotina(a) {
  const el = document.getElementById("rotF"); if (!el) return;
  if (!rotForm) {
    el.innerHTML = `<button class="primary" type="button" id="rqNova">Nova rotina</button><span class="lab-note">Ou peça na conversa: “todo dia às 8h, veja se o site está no ar”.</span>`;
    el.className = "rotabre"; rqNova.onclick = () => { rotForm = {}; formRotina(a); rqN.focus(); }; return;
  }
  const r = rotForm; el.className = "";
  el.innerHTML = `<form class="rotq" id="rqF">
    <label class="tmcampo"><span>Nome</span><input id="rqN" maxlength="60" autocomplete="off" placeholder="Ex.: Site no ar" value="${esc(r.nome || "")}"></label>
    <label class="tmcampo"><span>Quando</span><input id="rqQ" maxlength="80" autocomplete="off" aria-describedby="rqD" placeholder="Ex.: dias úteis 8h" value="${esc(r.quandoOriginal || "")}"></label>
    <p class="lab-note" id="rqD" aria-live="polite"></p>
    <label class="tmcampo"><span>O que fazer</span><textarea id="rqT" rows="4" maxlength="8000" placeholder="Conte como para alguém que não viu a conversa. Ex.: abra o site, veja se carrega e me diga o que falhou.">${esc(r.tarefa || "")}</textarea></label>
    <label class="rotav"><input type="checkbox" id="rqA"${r.id && !r.avisar ? "" : " checked"}><span>Me avisar toda vez que terminar<small>Desligado, você só recebe aviso quando algo pedir atenção.</small></span></label>
    <div class="acoes"><button class="primary" type="submit">${r.id ? (r.situacao === "proposta" ? "Salvar e aprovar" : "Salvar") : "Criar rotina"}</button><button class="secondary" type="button" id="rqX">Cancelar</button></div></form>`;
  const dica = "Aceita “todo dia 7h”, “dias úteis 8h e 18h”, “segunda e quinta às 9h”, “a cada 2 horas” ou “dia 15 às 10h”.";
  let vez = 0, certo = false;
  const ler = () => {
    const v = rqQ.value.trim(), g = ++vez; if (!v) { certo = false; rqD.textContent = dica; return Promise.resolve(); }
    return api("rotinaQuando", { texto: v }).then(({ dados }) => { if (g !== vez || !document.getElementById("rqD")) return; certo = !!dados; rqD.textContent = dados ? `${dados.texto[0].toUpperCase()}${dados.texto.slice(1)} · próxima ${quandoRel(dados.proxima)}` : `Não entendi este horário. ${dica}`; }).catch(() => {});
  };
  let tm; rqQ.oninput = () => { clearTimeout(tm); tm = setTimeout(ler, 250); }; ler();
  rqX.onclick = () => { rotForm = null; formRotina(a); rqNova.focus(); };
  rqF.onsubmit = async e => {
    e.preventDefault();
    if (!rqN.value.trim()) return rqN.focus();
    clearTimeout(tm); await ler(); if (!certo) return rqQ.focus();
    if (!rqT.value.trim()) return rqT.focus();
    const b = rqF.querySelector("button"); b.disabled = true;
    api("rotinaSalvar", { address: a.address, id: r.id, nome: rqN.value, quando: rqQ.value, tarefa: rqT.value, avisar: rqA.checked })
      .then(({ dados }) => { toast(dados.msg); rotForm = null; formRotina(a); return carregarPlantao(); }).catch(e => { toast(e.message); b.disabled = false; });
  };
}
function pintarRotinas(forcar) {
  const el = document.getElementById("rotL"); if (!el || panelMode !== "rotinas") return;
  const a = el._dono, minhas = pl.rotinas.filter(r => r.dono === a.ficha);
  const espera = r => r.situacao === "proposta" || r.situacao === "aprovar";
  const html = minhas.length ? [...minhas.filter(espera), ...minhas.filter(r => !espera(r))].map(cartaoRotina).join("")
    : `<p class="pdesc">${esc(a.name)} ainda não tem rotinas.</p>`;
  if (el._h !== html) { const foco = document.activeElement?.dataset?.pl && [document.activeElement.dataset.pl, document.activeElement.dataset.id]; el.innerHTML = html; el._h = html; if (foco) [...el.querySelectorAll("[data-pl]")].find(b => b.dataset.pl === foco[0] && b.dataset.id === foco[1])?.focus(); }
  const c = pBody.querySelector('[data-aba="rotinas"]'), n = paraVer(a.ficha);
  if (c) c.innerHTML = `Rotinas${n ? `<span class="cnt" aria-label="${n} para aprovar">${n}</span>` : ""}`;
}
