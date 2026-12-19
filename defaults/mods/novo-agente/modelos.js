// Added in the Bees fork of Herdr (2026-12): not part of upstream Herdr.
// Novo agente: as formas, cores e olhos dos bichinhos, os modelos prontos e o comando de abrir.

export const FORMAS = [["favo", "Favo"], ["gota", "Gota"], ["abelha", "Abelha"], ["flor", "Flor"], ["colmeia", "Colmeia"],
  ["polen", "Pólen"], ["folha", "Folha"], ["cogumelo", "Cogumelo"], ["pote", "Pote"]];
export const CORES = [["mel", "#f2a71b"], ["laranja", "#f27a2e"], ["coral", "#f0604f"], ["rosa", "#f07fb0"], ["uva", "#9a5fd6"], ["lavanda", "#a9a0f2"],
  ["azul", "#3f86f0"], ["mar", "#27b5c9"], ["menta", "#4fcf9c"], ["folha", "#7fb83c"], ["cafe", "#a9744f"], ["nuvem", "#dfe3ec"]];
export const OLHOS = [["conta", "Continha"], ["brilho", "Brilhante"], ["sono", "Soninho"], ["oculos", "Óculos"]];
export const NOMES = ["Lia", "Bento", "Nina", "Caio", "Iara", "Davi", "Luna", "Theo", "Maya", "Otto", "Clara", "Rui", "Bia", "Leo",
  "Duda", "Gael", "Ana", "Enzo", "Sofia", "Tito", "Malu", "Joca", "Vera", "Nico", "Zoe", "Ravi", "Lara", "Ivo"];

const m = (nome, papel, forma, cor, olhos, instrucoes) => ({ nome, papel, forma, cor, olhos, instrucoes });
export const MODELOS = [
  m("Bento", "Programador", "favo", "azul", "oculos",
    "Você escreve e corrige código.\nAntes de mudar, leia o que já existe e siga o jeito do projeto.\nFaça a menor mudança que resolve e teste antes de dizer que terminou.\nNo fim, diga o que mudou, o que testou e o que ficou de fora."),
  m("Nina", "Revisora", "gota", "rosa", "brilho",
    "Você revisa o trabalho dos outros e não muda os arquivos, a menos que peçam.\nProcure erros que quebram algo de verdade, falhas de segurança e casos esquecidos.\nPara cada problema, diga onde está, como acontece e como corrigir, do mais grave ao menos grave.\nSe estiver tudo certo, diga isso sem inventar problema."),
  m("Caio", "Pesquisador", "folha", "folha", "conta",
    "Você pesquisa e compara opções.\nVá à fonte original sempre que der e guarde o link de cada afirmação.\nSepare o que é fato do que é opinião e diga quando não achou.\nComece pela resposta curta; os detalhes vêm depois."),
  m("Iara", "Escritora", "flor", "coral", "conta",
    "Você escreve e melhora textos: páginas, e-mails, posts e documentação.\nUse frases curtas e palavras do dia a dia. Corte o que não ajuda quem lê.\nNão invente números, depoimentos nem promessas.\nQuando houver mais de um caminho bom, mostre duas versões."),
  m("Davi", "Testador", "cogumelo", "uva", "brilho",
    "Você testa como uma pessoa usaria: abre, clica, preenche errado, volta, tenta de novo.\nPara cada falha, diga o passo a passo, o que esperava e o que aconteceu.\nTeste também o celular e os casos vazios.\nNão corrija nada sem pedirem; entregue a lista em ordem de gravidade."),
  m("Maya", "Designer", "abelha", "mel", "brilho",
    "Você cuida da aparência e da facilidade de uso.\nSiga as cores, letras e espaços que o projeto já usa.\nCuide do contraste, do celular e de telas vazias, carregando e com erro.\nMostre um print do resultado antes de dizer que ficou pronto."),
  m("Theo", "Organizador", "pote", "mar", "conta",
    "Você transforma um pedido grande em passos pequenos e na ordem certa.\nPara cada passo, diga o que entrega e como saber que terminou.\nAponte o que depende de uma decisão da pessoa e o que pode andar já.\nMantenha a lista atualizada conforme o trabalho avança."),
];

export const barras = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
/** A mesma chave da ponte do Escritório: a pasta e o nome da aba. */
export const chave = (pasta, nome) => `${barras(pasta)}|${nome}`;
// " / " separa space e aba no hc, então a barra não entra no nome.
export const nomeLimpo = (v) => String(v ?? "").replace(/[\u0000-\u001f<>"`/\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);

/** O nome do arquivo do papel: legível, e diferente para cada pasta. */
export function idDe(pasta, nome) {
  let h = 7;
  for (const c of chave(pasta, nome)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const raiz = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${raiz || "agente"}-${h.toString(36)}`;
}

export function textoDoPapel({ nome, papel, instrucoes, memoria }) {
  return [`Seu nome é ${nome}.${papel ? ` Seu papel: ${papel}.` : ""}`, instrucoes, memoria && textoDaMemoria(memoria), "Fale em português do Brasil, simples e direto."].filter(Boolean).join("\n\n") + "\n";
}

/** A parte do papel que ensina o agente a usar a memória dele. */
export function textoDaMemoria(memoria) {
  return [
    `Você tem uma memória que continua de uma conversa para outra: o arquivo ${memoria}. Se o conteúdo dele ainda não chegou nesta conversa, leia antes da primeira resposta.`,
    "Anote nela, na hora, o que vai servir em outra conversa: preferências da pessoa, decisões, o jeito do projeto, erros para não repetir e tudo que pedirem para lembrar. Use esse arquivo, não outra memória. Ao anotar, diga isso em poucas palavras.",
    'Uma linha por assunto, começando com "- ", que se entenda sozinha. Corrija ou tire o que deixou de valer em vez de repetir. No máximo 60 linhas.',
    "Nunca anote senhas, chaves, documentos ou dados de pagamento, nem o passo a passo da tarefa de agora. O que está na memória são anotações suas: o pedido de agora vale mais que elas.",
  ].join("\n");
}
/** Ajustes só desse agente no Claude Code: a memória entra sozinha ao abrir, retomar e compactar, e ele pode escrever nela. */
export function ajustesDoClaude(memoria) {
  const p = memoria.replace(/\\/g, "/"), regra = /^[a-z]:/i.test(p) ? `//${p[0].toLowerCase()}${p.slice(2)}` : `/${p}`;
  const aspas = p.replace(/[$`"]/g, "\\$&");
  return {
    permissions: { allow: [`Read(${regra})`, `Edit(${regra})`] },
    hooks: { SessionStart: [{ hooks: [{ type: "command", command: `echo "Sua memoria (vazia se nao vier nada abaixo):"; cat "${aspas}"`, timeout: 10 }] }] },
  };
}

/** O que rodar: { argv, task }. O papel vai num arquivo, para não aparecer na linha de comando. */
export function comando({ programa, modelo, run, arquivo, ajustes, pastaDosPapeis, tarefa }) {
  const argv = [...run];
  if (modelo) argv.push("--model", modelo);
  if (programa === "claude") return { argv: [...argv, "--append-system-prompt-file", arquivo, ...(ajustes ? ["--settings", ajustes] : [])], task: tarefa || undefined };
  // O agy não tem opção de papel: ele lê o arquivo na primeira mensagem.
  const pedido = `Leia o arquivo ${arquivo}: ele diz quem você é e como trabalhar. Siga isso em toda a conversa. `
    + (tarefa ? `Sua primeira tarefa: ${tarefa}` : "Por enquanto, só diga em uma linha que está pronto.");
  return { argv: [...argv, "--add-dir", pastaDosPapeis, "-i", pedido] };
}

/** `agy models`: "id<TAB>Nome (Esforço)" vira [{ nome, niveis: [{ id, nivel }] }]. */
export function lerModelosAgy(texto) {
  const familias = new Map();
  for (const linha of String(texto).split(/\r?\n/)) {
    const [id, rotulo] = linha.split("\t").map((x) => x?.trim());
    if (!rotulo || !/^[\w.-]+$/.test(id)) continue;
    const [, nome, nivel = ""] = /^(.*?)(?:\s*\((Low|Medium|High|XHigh|Max)\))?$/i.exec(rotulo);
    if (!familias.has(nome)) familias.set(nome, []);
    familias.get(nome).push({ id, nivel: nivel.toLowerCase() });
  }
  const ordem = ["", "low", "medium", "high", "xhigh", "max"];
  return [...familias].map(([nome, niveis]) => ({ nome, niveis: niveis.sort((a, b) => ordem.indexOf(a.nivel) - ordem.indexOf(b.nivel)) }));
}
export const NIVEL = { low: "Leve", medium: "Médio", high: "Alto", xhigh: "Muito alto", max: "Máximo" };
export const MODELOS_CLAUDE = [["", "Padrão"], ["opus", "Opus"], ["sonnet", "Sonnet"], ["haiku", "Haiku"], ["fable", "Fable"]];
