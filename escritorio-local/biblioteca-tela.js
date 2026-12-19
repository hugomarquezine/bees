// ---- Biblioteca: os arquivos que os agentes entregam e os que você põe para eles ----
// O mesmo painel serve para todos (botão Biblioteca) e para um agente só (aba Arquivos).
const bib = { lista: [], gente: {}, pasta: "", filtro: "", busca: "", aberto: null, ver: new Map(), de: null };
const VISTO = "bees.biblioteca.visto";
const tamanho = n => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1).replace(".", ",")} MB`;
const donoDe = f => f.dono === "pessoa" ? { nome: "Você" } : bib.gente[f.dono] || { nome: "Outro agente" };
// Um caminho da biblioteca na conversa vira um botão com o nome do arquivo.
// A pasta de verdade entra inteira (pode ter espaço); as outras formas, como "~/…", pelo final.
let camBib = null, camPasta = null;
function caminhosDaBiblioteca() {
  if (camPasta !== bib.pasta) {
    camPasta = bib.pasta;
    const exata = bib.pasta ? esc(bib.pasta).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "|" : "";
    camBib = new RegExp("(?:\\[([^\\]\\n]{1,120})\\]\\()?`?(?:file:/{2,3})?(?:" + exata + "(?:[A-Za-z]:|~)?[\\\\/](?:[^\\s`*()\\[\\]]*[\\\\/])?agentes[\\\\/]biblioteca)[\\\\/]([\\w-]+(?:[\\\\/][^\\s`\\\\/:*?<>|()\\[\\]]+)+)`?\\)?", "g");
  }
  return camBib;
}
function comArquivos(html) {
  if (!html.includes("biblioteca")) return html;
  return html.replace(caminhosDaBiblioteca(), (tudo, rotulo, rel) => {
    const limpo = rel.replace(/&(quot|#39);.*$/, "").replace(/[.,;!]+$/, ""), id = limpo.replace(/\\/g, "/"), nome = id.split("/").pop();
    if (!/\.\w{1,12}$/.test(nome)) return tudo;  // é uma pasta
    return `<button type="button" class="arqb" data-arq="${id}" title="Ver na biblioteca">${rotulo || nome}</button>${rel.slice(limpo.length)}`;
  });
}
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-arq]"); if (!b) return;
  e.preventDefault(); showBiblioteca(null, b.dataset.arq);
});
function carregarBiblioteca() {
  return api("biblioteca", {}).then(({ dados }) => { Object.assign(bib, { lista: dados.arquivos, gente: dados.gente, pasta: dados.pasta }); contarBiblioteca(); pintarBiblioteca(); });
}
function contarBiblioteca() {
  const vendo = panelMode === "biblioteca" && !document.hidden, novo = Math.max(0, ...bib.lista.map(f => f.em));
  let visto = null; try { visto = localStorage.getItem(VISTO); if (vendo || visto === null) localStorage.setItem(VISTO, visto = Math.max(+visto || 0, novo)); } catch {}
  const n = bib.lista.filter(f => f.dono !== "pessoa" && f.em > +visto).length;
  bbCnt.hidden = !n; bbCnt.textContent = n;
  document.querySelector("[data-painel=biblioteca]").setAttribute("aria-label", `Biblioteca: arquivos dos agentes${n ? `, ${n} ${n === 1 ? "novo" : "novos"}` : ""}`);
}
function showBiblioteca(from, id) {
  openPanel("biblioteca", from || undefined); cabecaPainel("Biblioteca"); panel.classList.add("chatting");
  Object.assign(bib, { de: null, busca: "", filtro: "", aberto: id || null });
  montarBiblioteca(`<p class="pdesc">Os arquivos que os agentes entregam ficam aqui, e os que você põe todos eles podem ler.</p>`);
  if (id) carregarBiblioteca().then(() => { if (panelMode !== "biblioteca") return; const c = bbL.querySelector(".arq.aberto"); c ? c.scrollIntoView({ block: "nearest" }) : toast("Esse arquivo não está mais na biblioteca."); }).catch(() => {});
}
function showArquivos(a) {
  openPanel("arquivos"); cabecaPainel(a.name); panel.classList.add("chatting");
  Object.assign(bib, { de: a, busca: "", filtro: a.ficha, aberto: null });
  montarBiblioteca(`${abasHTML(a, "arquivos")}<p class="pdesc">O que ${esc(a.name)} entregou. Para dar um arquivo a ${esc(a.name)}, escolha ou solte aqui: ele entra na biblioteca e já aparece na sua mensagem.</p>`);
  ligarAbas(a);
}
function montarBiblioteca(topo) {
  const a = bib.de, modo = panelMode;
  pBody.innerHTML = `<div class="pnl" id="bbP">${topo}
    <div class="bbt"><button class="primary" type="button" id="bbN">${a ? "Dar um arquivo" : "Pôr arquivo"}</button><input type="file" id="bbI" multiple hidden>${a ? "" : `<label class="sr-only" for="bbQ">Buscar arquivo</label><input id="bbQ" type="search" placeholder="Buscar" autocomplete="off">`}</div>
    <div id="bbF" class="quem" role="group" aria-label="De quem"></div>
    <ul class="arqs" id="bbL"><li class="lab-note">Carregando…</li></ul>
    <p class="lab-note" id="bbR" hidden></p></div>`;
  bbN.onclick = () => bbI.click();
  bbI.onchange = () => { porArquivos([...bbI.files]); bbI.value = ""; };
  if (!a) bbQ.oninput = () => { bib.busca = bbQ.value; pintarBiblioteca(); };
  // Soltar arquivos em qualquer lugar do painel. Conta entradas e saídas: passar por cima dos filhos também dispara.
  let dentro = 0; const temArq = e => [...(e.dataTransfer?.types || [])].includes("Files"), marca = v => bbP.classList.toggle("solta", v);
  bbP.ondragenter = e => { if (temArq(e)) { e.preventDefault(); dentro++; marca(true); } };
  bbP.ondragover = e => { if (temArq(e)) e.preventDefault(); };
  bbP.ondragleave = e => { if (temArq(e) && --dentro <= 0) { dentro = 0; marca(false); } };
  bbP.ondrop = e => { if (!temArq(e)) return; e.preventDefault(); dentro = 0; marca(false); porArquivos([...e.dataTransfer.files]); };
  bbF.onclick = e => { const b = e.target.closest("[data-de]"); if (!b) return; bib.filtro = b.dataset.de; pintarBiblioteca(); [...bbF.children].find(x => x.dataset.de === bib.filtro)?.focus(); };
  bbL.onclick = e => {
    const c = e.target.closest("[data-abre]"), b = e.target.closest("[data-bb]");
    if (c) { bib.aberto = bib.aberto === c.dataset.abre ? null : c.dataset.abre; return pintarBiblioteca(); }
    if (b) acaoArquivo(b.dataset.bb, bib.aberto, b);
  };
  bbL.onchange = e => { if (e.target.matches("[data-para]") && e.target.value) { const x = agents.find(y => y.address === e.target.value); x && usarNaConversa(x, [bib.aberto]); } };
  bbR.innerHTML = `Ficam neste computador. <button class="link" type="button">Abrir a pasta</button>`;
  bbR.querySelector("button").onclick = () => api("bibliotecaPasta", {}).catch(e => toast(e.message));
  if (bib.lista.length) pintarBiblioteca();
  focusTitle(); vigiarPainel(modo, carregarBiblioteca, 4000);
}
/** Abre a conversa com o caminho já escrito; quem manda é a pessoa. */
function usarNaConversa(a, ids) {
  const s = bib.pasta.includes("\\") ? "\\" : "/", txt = `Use ${ids.length > 1 ? "estes arquivos" : "este arquivo"}: ${ids.map(id => bib.pasta + s + id.split("/").join(s)).join(" ")} `;
  select(a);
  const i = document.getElementById("replyI");
  if (!i || i.disabled) return toast(`${a.name} está ${i ? "trabalhando" : "com uma pergunta"}. O arquivo está na biblioteca; mande quando terminar.`);
  i.value = (i.value.trim() ? i.value.trim() + " " : "") + txt; i.focus(); i.setSelectionRange(i.value.length, i.value.length); i.scrollLeft = i.scrollWidth;
}
async function porArquivos(files) {
  if (!files.length || bbN.disabled) return;
  const a = bib.de, modo = panelMode, rot = bbN.textContent, btn = bbN, ids = [], falhas = []; btn.disabled = true;
  for (const [i, f] of files.entries()) {
    btn.textContent = files.length > 1 ? `Guardando ${i + 1} de ${files.length}…` : "Guardando…";
    try {
      const r = await fetch(`/api/biblioteca/arquivo?nome=${encodeURIComponent(f.name)}`, { method: "PUT", headers: { "X-Token": TOKEN }, body: f });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || "não deu certo"); ids.push(j.id);
    } catch (e) { falhas.push(`${f.name}: ${e.message === "Failed to fetch" ? "não dá para pôr uma pasta, só arquivos" : e.message}`); }
  }
  btn.disabled = false; btn.textContent = rot;
  await carregarBiblioteca().catch(() => {});
  if (falhas.length) toast(falhas[0]); else if (!a) toast(ids.length > 1 ? `${ids.length} arquivos na biblioteca.` : "Arquivo na biblioteca.");
  if (a && ids.length && panelMode === modo && bib.de === a) { const x = agents.find(y => y.address === a.address); if (x) usarNaConversa(x, ids); }
}
function acaoArquivo(acao, id, b) {
  if (acao === "apagar") {
    if (b.textContent !== "Confirmar") { b.textContent = "Confirmar"; return; }
    b.disabled = true;
    return api("bibliotecaApagar", { id }).then(({ dados }) => {
      bib.aberto = null; toast("Arquivo na lixeira da biblioteca.", () => api("bibliotecaDesfazer", { id, volta: dados.volta }).then(carregarBiblioteca).catch(e => toast(e.message)));
      return carregarBiblioteca();
    }).catch(e => { toast(e.message); b.disabled = false; });
  }
  b.disabled = true;
  api(acao === "abrir" ? "bibliotecaAbrir" : "bibliotecaMostrar", { id }).catch(e => toast(e.message)).finally(() => { b.disabled = false; });
}
// A prévia é guardada por versão do arquivo: se o agente regravar, ela é lida de novo.
function previa(f) {
  if (f.tipo === "outro") return "";
  const k = `${f.id}|${f.em}`, v = bib.ver.get(k);
  if (v) return v.erro ? `<p class="lab-note">${esc(v.erro)}</p>` : v.url ? `<img class="arqimg" src="${v.url}" alt="${esc(f.nome)}">` : v.texto === undefined ? `<p class="lab-note">Abrindo…</p>`
    : `<div class="tarefa arqtxt" tabindex="0" role="region" aria-label="Conteúdo de ${esc(f.nome)}">${esc(v.texto) || "(vazio)"}${v.cortado ? "\n\n… O arquivo continua. Abra para ver tudo." : ""}</div>`;
  if (bib.ver.size > 12) { const [velha, x] = bib.ver.entries().next().value; if (x.url) URL.revokeObjectURL(x.url); bib.ver.delete(velha); }
  bib.ver.set(k, {});
  const pronto = x => { bib.ver.set(k, x); pintarBiblioteca(); };
  if (f.tipo === "texto") api("bibliotecaVer", { id: f.id }).then(({ dados }) => pronto(dados)).catch(e => pronto({ erro: e.message }));
  else if (f.tamanho > 25 * 1048576) return bib.ver.set(k, { erro: "Imagem grande demais para mostrar aqui. Use Abrir." }), previa(f);
  else fetch(`/api/biblioteca/arquivo?id=${encodeURIComponent(f.id)}`, { headers: { "X-Token": TOKEN } }).then(r => { if (!r.ok) throw new Error("Não consegui ler a imagem."); return r.blob(); })
    .then(b => pronto({ url: URL.createObjectURL(b) })).catch(e => pronto({ erro: e.message }));
  return `<p class="lab-note">Abrindo…</p>`;
}
function arquivoHTML(f) {
  const d = donoDe(f), aberto = bib.aberto === f.id, ext = (f.nome.match(/\.(\w{1,5})$/)?.[1] || "arq").toUpperCase(), sub = f.id.split("/").slice(1, -1).join("/");
  const vivos = agents.filter(a => !a.recepcao && a.room !== "Plantão");
  return `<li class="arq${aberto ? " aberto" : ""}"><button type="button" class="arqh" data-abre="${esc(f.id)}" aria-expanded="${aberto}">
      <span class="ext ${f.tipo}" aria-hidden="true">${esc(ext)}</span><span class="tmt"><span class="nm"><span>${esc(f.nome)}</span></span><span class="sub">${bib.de ? "" : `${esc(d.nome)} · `}${sub ? `${esc(sub)} · ` : ""}${quandoRel(f.em)} · ${tamanho(f.tamanho)}</span></span>${!bib.de && d.cara ? caraHTML({ cara: d.cara, status: "idle" }, 26) : ""}</button>
    ${aberto ? `<div class="arqd">${previa(f)}<div class="acoes">${f.abre ? `<button class="primary" type="button" data-bb="abrir">Abrir</button>` : ""}<button class="secondary" type="button" data-bb="mostrar">Ver na pasta</button>
      ${vivos.length ? `<select class="arqp" data-para aria-label="Usar na conversa com"><option value="">Usar com…</option>${vivos.map(a => `<option value="${esc(a.address)}">${esc(a.name)}</option>`).join("")}</select>` : ""}<span class="sp"></span><button class="secondary danger" type="button" data-bb="apagar">Apagar</button></div></div>` : ""}</li>`;
}
function pintarBiblioteca() {
  const el = document.getElementById("bbL"); if (!el || !["biblioteca", "arquivos"].includes(panelMode)) return;
  const foco = document.activeElement; if (el.contains(foco) && foco.tagName === "SELECT") return;  // a lista de agentes está aberta
  if (!bib.de) {
    const donos = [...new Set(bib.lista.map(f => f.dono))];
    if (bib.filtro && !donos.includes(bib.filtro)) bib.filtro = "";
    const h = donos.length > 1 ? [["", "Todos"], ...donos.map(d => [d, donoDe({ dono: d }).nome])].map(([k, n]) => `<button type="button" class="chipn" data-de="${esc(k)}" aria-pressed="${k === bib.filtro}">${esc(n)}</button>`).join("") : "";
    if (bbF._h !== h) { bbF.innerHTML = h; bbF._h = h; } bbF.hidden = !h;
  } else bbF.hidden = true;
  const limpo = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), q = limpo(bib.busca.trim());
  const ver = bib.lista.filter(f => (!bib.filtro || f.dono === bib.filtro) && (!q || limpo(`${f.id} ${donoDe(f).nome}`).includes(q)));
  const html = ver.map(arquivoHTML).join("") || `<li class="vaz">${bib.de ? `${caraHTML(bib.de, 56)}<span>${esc(bib.de.name)} ainda não guardou nada aqui. Peça na conversa: “faça um resumo e guarde na biblioteca”.</span>`
    : `<span>${bib.lista.length ? "Nenhum arquivo com esse nome." : "Nada por aqui ainda. Peça um arquivo a um agente ou ponha um seu: basta soltar aqui."}</span>`}</li>`;
  bbR.hidden = false;
  if (el._h === html) return;
  const rola = el.querySelector(".arqtxt")?.scrollTop, sel = el.contains(foco) && (foco.dataset.abre ? `[data-abre="${CSS.escape(foco.dataset.abre)}"]` : foco.dataset.bb ? `[data-bb="${foco.dataset.bb}"]` : null);
  el.innerHTML = html; el._h = html;
  if (rola && el.querySelector(".arqtxt")) el.querySelector(".arqtxt").scrollTop = rola;
  if (sel) el.querySelector(sel)?.focus({ preventScroll: true });
}
