# Colmeia com abelhas orb (rascunho, branch `colmeia-orb`)

Guia para quem for continuar este trabalho (outro Claude, ou o Hugo). Esta branch
guarda a Colmeia como ficou em 5/dez/2026. **Ela não foi aprovada:** o Hugo gostou
da abelha orb, mas rejeitou os cenários. Nada daqui foi para o `master`, e o
`master` ainda tem a versão anterior (escritório com o Zumbi, commit 736d371).

## O que o Hugo quer (palavras dele e o que ficou entendido)

- Uma view dos agentes trabalhando, "mais épica que o office", com abelhas estilizadas
  e cenários para o usuário escolher.
- A abelha tem que ser uma **abelhinha orb**, no estilo do orb do app de agentes dele.
  Essa parte ele aprovou ("ta melhorzinho").
- Sobre os cenários: "os cenários ainda estão uma merda, quero elas andando etc."
  Depois da versão com as abelhas voando: "ta muuuuito merda". Ou seja, a versão
  desta branch **ainda não chega lá**.
- O que falta: abelhas **andando e circulando pelo espaço** de forma bem mais épica,
  com vida de verdade (indo aos lugares de trabalho, indo e voltando, se juntando
  quando precisam dele), não ícones parados num cenário. Os cenários precisam ser bem
  mais bonitos e vivos.
- Marca: só Bees. Nada com o nome ou o logo do Herdr na interface.
- Ele não compila localmente por conta própria. O build do Windows sai do CI
  (workflow "bees windows", em todo push para `master`).

## Onde fica cada coisa

| Caminho | O que é |
| --- | --- |
| `defaults/mods/vila/main.js` | O mod inteiro (view, layout, animações). Abre com `mod.open {name: "vila"}`, Ctrl+Shift+H ou pela paleta. |
| `defaults/mods/vila/mod.json` | Manifesto: abre como diálogo (92% x 88% da janela). |
| `defaults/mods/vila/orb/` | A abelha orb em camadas (PNG e SVG), numa caixa de 200 unidades. |
| `defaults/mods/vila/mundo/` | Os 4 cenários: `{cena}-fundo.jpg`, `{cena}-luz.png`, `{cena}-frente.png`, os postos (`posto-*.png`), máscaras de luz (`*.svg`) e partículas (`ponto-*.png`). |
| `scripts/bees/colmeia/abelha.py` | Gera toda a arte da abelha: `python3 abelha.py <pasta-de-saída>`. |
| `scripts/bees/colmeia/cenarios.py` | Gera os cenários e postos: `python3 cenarios.py <pasta> [colmeia jardim noite vidro postos]`. |
| `scripts/bees/colmeia/rect.json` | Onde cada camada da abelha fica dentro da caixa de 200 (o mesmo `RECT` do main.js). |
| `scripts/bees/colmeia/previa/` | Prévia no navegador que roda o mesmo `main.js` com uma imitação do gpui-kit em HTML. |
| `build.rs` | Embute `defaults/mods/**` no executável. Mudou o mod, precisa de um build novo para ver no app. |

Os scripts de arte usam Python 3 com Pillow e numpy, e o `resvg` (`cargo install resvg`,
o caminho está fixo em `~/.cargo/bin/resvg`).

### Ver a prévia sem compilar

```
cp -r defaults/mods/vila scripts/bees/colmeia/previa/mods/
cd scripts/bees/colmeia/previa && python3 -m http.server 8000
```

Depois abra http://localhost:8000. A prévia é uma aproximação: `transition` não anima,
e o texto pode sair um pouco diferente do GPUI.

## Como o mod funciona

- **Runtime:** mods do Bees são JS com `gpui-kit`, que desenha GPUI nativo. Não tem HTML
  nem CSS. Os tipos estão em `api/gpui-kit.d.ts`.
- **Animação:** só nativa.
  - `.loop(prop, {from, to, period, easing})` anima `opacity`, `width`, `height`,
    `left` e `top` em onda triangular, num relógio global sem fase. Para dessincronizar
    as abelhas, cada uma recebe um `period` diferente.
  - `.transition(prop, {duration, easing})` anima a mudança de posição quando o
    status muda (num container com `.id(...)` fixo).
  - Também existem `.spring`, `.spin(ms)` (mínimo de 100 ms) e `.frames(lista, ms)`.
  - A opacidade fica presa em 0..1. Por isso um loop de 14 a 0 junto com outro de
    -13 a 1 vira uma troca seca, que é a piscada.
- **Status:** vêm de `agents` (herdr). Cada agente tem `status` (blocked, working,
  done ou idle), `since`, `space`, `pane_name` e `tab_name`. O único timer do mod
  atualiza os minutos.

### A abelha (`orb(pal, mode, size, seed, shadow)`)

Ela é feita de camadas empilhadas, nesta ordem: sombra, glow, asas, antenas, casca,
núcleo de mel (3 quadros), aro, reflexo e rosto. As paletas são mel, âmbar, ciano,
violeta, menta, rosa e sono (sem cor). A cor de cada agente sai de um hash do endereço.

Cada modo tem o seu ritmo em `MOTION`: flutuar, mel se mexendo (dois quadros do
núcleo que se misturam), batida das asas, rosto e glow.

| Modo | Rosto | Ritmo |
| --- | --- | --- |
| working | foco (pisca) | asas 140 ms, mel rápido |
| blocked | aflito (pisca) | asas 160 ms, glow pulsando a cada 1 s |
| done | feliz | asas 260 ms, glow 1,4 s |
| idle | parada (pisca) | asas quase paradas (2,6 s), mel lento |
| sleep | dorme, sem cor | parada há mais de 20 min, asas paradas |

### Os cenários (`SCENES`)

São 4: colmeia (salão de favos), jardim (pôr do sol com flores), noite (lua e cidade
de colmeias ao longe) e vidro (estúdio claro). As teclas 1 a 4 trocam, e a escolha
fica salva em `bees.colmeia.cena`. As camadas vão do fundo para a frente: fundo, luz
pulsando, partículas distantes, postos e abelhas, primeiro plano, partículas próximas
e placas. Cada camada desliza devagar para dar parallax.

### O layout (`layout` e `world`)

- Cada space é uma faixa vertical com o nome em cima.
- Os agentes ficam em postos (favo, flor) em até 4 fileiras que diminuem para o fundo.
- **working:** voa do posto até o alto da cena e volta, num arco, sem parar.
- **done:** paira em oito em cima do posto.
- **idle:** fica sentada. **sleep:** afunda um pouco.
- **blocked:** sai do posto e voa até um anel vermelho no alto, onde se junta com as
  outras que esperam. O anel diz "N PRECISAM DE VOCÊ".
- Clique na abelha ou no posto para ir ao terminal do agente. Esc fecha.
- Sem agentes, aparece um estado vazio com o botão "Ver demonstração". `DEMO` tem
  10 agentes de mentira em 3 spaces.

## Por que não ficou bom (para não repetir)

- As abelhas só fazem loops fixos: vão e voltam em linha reta e pairam. Isso parece
  um protetor de tela, não abelhas vivendo num lugar.
- Os postos ficam em grade, sem caminhos nem lugares com sentido. O cenário vira um
  papel de parede atrás de ícones.
- A arte dos cenários foi gerada por script (SVG), e ficou com cara de genérica.
- Ideias que ainda não foram tentadas:
  - Rotas com vários pontos (várias `transition` em sequência, ou `loop`s encadeados
    com períodos diferentes) para as abelhas circularem pelo cenário.
  - Lugares com função, como um balcão de mel para "terminou" e uma porta ou alarme
    para "precisa de você".
  - Arte feita à mão pelo Hugo, que é designer.

## Para subir para o master (quando estiver aprovado)

1. Atualize as linhas que ainda descrevem o escritório e o Zumbi: `FORK-CHANGES.md`
   (linha ~14), `README.md` (linha ~12) e `scripts/bees/release-notes.md` (linha ~4).
2. Faça o merge e o push para o `master`. O CI roda os testes Linux, que renderizam os
   mods padrão (`cargo test -p herdr-app`), e o build do Windows.
3. Não lance uma Release sem o Hugo mandar.
