// ---- Memória de um agente: o que ele guarda de uma conversa para outra ----
let memAddr = null, memItens = null, memFora = [];  // memFora: o que você acabou de esquecer, para desfazer
function showMemoria(a) {
  memAddr = a.address; memItens = null; memFora = [];
  openPanel("memoria"); cabecaPainel(`Memória de ${a.name}`); panel.classList.add("chatting");
  backP.classList.add("fica"); backP.innerHTML = `<span aria-hidden="true">←</span> ${esc(a.name)}`;
  backP.onclick = () => { const x = agents.find(y => y.address === a.address); x ? select(x) : showList(null); };
  pBody.innerHTML = `<div class="pnl"><p class="pdesc">O que ${esc(a.name)} leva de uma conversa para outra. ${a.recepcao ? "" : "Ele anota sozinho enquanto trabalha, e você pode ensinar ou apagar."}</p>
    <ul class="mem" id="memL" aria-live="polite"><li class="lab-note">Carregando…</li></ul>
    <form class="reply" id="memF"><label class="sr-only" for="memI">Ensinar algo a ${esc(a.name)}</label><input id="memI" maxlength="400" autocomplete="off" placeholder="Ex.: responder sempre em tópicos curtos"><button class="primary" type="submit">Ensinar</button></form>
    <p class="lab-note">Ele lê a memória quando abre ou retoma a conversa. O que você mudar agora vale a partir daí. Não guarde senhas aqui.</p></div>`;
  const pedir = (acao, corpo = {}) => api(acao, { address: a.address, ...corpo }).then(r => { if (memAddr === a.address) { memItens = r.dados.itens; pintarMemoria(a); } });
  memF.onsubmit = e => {
    e.preventDefault(); const v = memI.value.trim(); if (!v) return memI.focus();
    const b = memF.querySelector("button"); b.disabled = true;
    pedir("memoriaLembrar", { texto: v }).then(() => { memI.value = ""; memL.lastElementChild?.scrollIntoView({ block: "nearest" }); }).catch(e => toast(e.message)).finally(() => { b.disabled = false; memI.focus(); });
  };
  memL.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    b.disabled = true;
    const volta = b.dataset.volta !== undefined, linha = volta ? memFora[+b.dataset.volta].linha : memItens[+b.dataset.i].linha;
    if (!volta) memFora.push(memItens[+b.dataset.i]);
    const antes = memFora; if (volta) memFora = memFora.filter((_, i) => i !== +b.dataset.volta);
    pedir(volta ? "memoriaLembrar" : "memoriaEsquecer", { linha })
      .then(() => (memL.querySelector(volta ? "[data-i]:last-of-type" : "li.fora:last-child button") || memI).focus())
      .catch(e => { memFora = volta ? antes : memFora.filter(x => x.linha !== linha); toast(e.message); pedir("memoria").catch(() => {}); });
  };
  const g = panelMode, tick = () => {
    if (panelMode !== g || memAddr !== a.address || !document.getElementById("memL")) return;
    pedir("memoria").catch(e => { if (!memItens) memL.innerHTML = `<li class="lab-note">${esc(e.message)}</li>`; }).finally(() => setTimeout(tick, document.hidden ? 10000 : 4000));
  };
  tick(); focusTitle();
}
function pintarMemoria(a) {
  const el = document.getElementById("memL"); if (!el) return;
  const html = (memItens.length ? memItens.map((x, i) => x.titulo ? `<li class="mtit">${esc(x.texto)}</li>`
    : `<li><span>${leve(x.texto)}</span><button class="link" data-i="${i}" aria-label="Esquecer: ${esc(x.texto.slice(0, 80))}">Esquecer</button></li>`).join("")
    : memFora.length ? "" : `<li class="vaz">${caraHTML(a, 56)}<span>Nada guardado ainda. Ensine algo aqui, ou peça na conversa: “lembre que…”</span></li>`)
    + memFora.map((x, i) => `<li class="fora"><span><s>${leve(x.texto)}</s></span><button class="link" data-volta="${i}">Desfazer</button></li>`).join("");
  if (el._h !== html) { el.innerHTML = html; el._h = html; }
}
