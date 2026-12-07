# Plano do Bees: do terminal ao escritório de agentes

Data: 6/12/2026. Escrito depois de ler o código do Bees (fork do Herdr 0.1.20).

## A ideia em uma frase

Você fala com **um** lugar só. Dezenas de agentes trabalham ao mesmo tempo,
se conferem sozinhos, e só chegam até você quando precisam de uma decisão. O
escritório é a tela onde você vê isso acontecendo.

## O que separa quem usa o máximo da IA

Não é ter mais agentes, e sim **você deixar de ser o gargalo**. Cinco coisas
fazem essa diferença:

1. **Muitos agentes em paralelo.** Você só olha quem está travado.
2. **Agentes que se conferem.** Testes, revisor e júri de design rodam antes de
   chegar até você. Você aprova o resultado, não cada passo.
3. **Trabalho que roda sem você pedir.** São rotinas com hora marcada e uma
   entrega clara.
4. **Uma porta de entrada só.** Você fala com um agente e ele distribui, seja
   do PC, do celular ou por voz.
5. **Medir o que importa:** horas de trabalho dos agentes para cada hora sua de
   atenção. Esse número tem que subir.

O resto do plano é construir essas cinco coisas, nessa ordem.

## O que o Bees já tem hoje (de graça, do Herdr)

| Já existe | Para que serve no plano |
|---|---|
| Lista de agentes com estado ao vivo: trabalhando, travado, terminou, parado | A base do escritório e do roteador |
| Agentes podem abrir outros agentes (os workers aparecem na lista) | O chefe distribuindo tarefas |
| Comandos por linha de comando: `herdr-app status`, `herdr-app do terminal.open`, `terminal.send_key` | Um agente consegue comandar o Bees |
| Mods em JavaScript com acesso a estado, tela do terminal e teclas | Escritório, painel e botões novos sem mexer em Rust |
| Celular conectado no mesmo Bees | Ver e responder de fora de casa |
| Outras máquinas (SSH) e worktrees | Agentes isolados, um por tarefa, sem um pisar no outro |
| **Colmeia** (mod do Bees, 2D) e **Abrir projeto** | O primeiro escritório já roda; o 3D e as imagens são a evolução dele |

Legenda do custo de cada item abaixo:

- **Mod:** JavaScript, dá para testar aqui no PC.
- **Rust:** compila pelo GitHub, mais lento de testar.
- **Fora:** outro programa.

## Fase 1. Bater o olho e responder (o núcleo)

É o teste de utilidade: se essa fase não mudar o seu dia, as outras não valem
a pena.

- O escritório mostra quem precisa de você, há quanto tempo e o que está
  perguntando. **Mod.** A Colmeia já faz metade.
- Você responde no balão ("Sim, pode apagar") e a resposta vai direto para o
  agente.
  - Já existe e funciona: o motor do Herdr (`hc`) tem `hc keys` (apertar a
    opção) e `hc send` (mandar texto). **Nada de Rust.** Testado em 6/12 no
    escritório local (`bees/escritorio-local`).
- Aviso no celular quando alguém trava há mais de X minutos. **Mod + celular**
  (já conectado).
- O número da semana: quanto tempo os agentes ficaram parados esperando você.

**Pronto quando:** você passar uma semana atendendo os agentes pelo escritório
em vez de caçar aba.

## Fase 2. A recepção: você fala, ela sabe com quem falar

- Um agente fixo, a "Recepção" (um Claude Code numa aba própria), com uma skill
  que ensina a usar o `herdr-app`. A partir de um pedido, ela:
  - descobre qual agente cuida daquele projeto e se está livre;
  - se estiver livre, passa o recado; se estiver ocupado, espera terminar;
  - se não existir agente para aquilo, abre um novo no projeto certo;
  - te responde "mandei pro Kai, ele começou".
- Regra de ouro: **nunca manda recado para agente no meio de um trabalho.** O
  estado já diz quem está livre.
- Voz depois: você fala no microfone e o texto vai para a Recepção.

**Custo:** a skill da Recepção é um **mod/arquivo**; o `send_text` é **Rust**
(da Fase 1). **Pronto quando:** você pedir 5 coisas para 5 projetos sem abrir
nenhuma aba.

## Fase 3. Plantão: agentes que rodam sozinhos

Só entra rotina com **tarefa fixa e entrega clara**. Agente "de segurança"
ligado o tempo todo sem tarefa só queima token.

| Rotina | Quando | Entrega |
|---|---|---|
| Segurança Supabase: permissões (RLS) de todos os apps MarQ | toda noite | "tudo fechado" ou a correção pronta para você aprovar |
| Pacotes com falha de segurança | segunda de manhã | correções abertas, testadas |
| Erros de deploy e de produção | todo dia | resumo de 5 linhas + correção sugerida |
| Backup e chaves vencendo | semanal | aviso só se tiver problema |

No escritório, isso vira a **sala de plantão**. Cada rotina tem teto de gasto.
Quando termina, o agente deixa um balão com o resultado e vai embora.

**Quem roda:** as rotinas pesadas rodam por padrão no **agy** (Antigravity),
para não gastar o plano do Claude. O agy no terminal não tem agendamento
próprio, então quem marca a hora é o Bees: na hora certa, ele abre uma aba
com `agy -i "<tarefa>"`. O Bees já reconhece o agy como agente.

**Custo:** agendamento + abrir agente pelo `herdr-app`, **Mod/Fora**.

## Fase 4. O chefe: projeto grande vira fábrica

- Você descreve uma entrega grande para o chefe. Ele quebra em tarefas e abre
  um worker por tarefa, cada um no seu worktree.
- Cada worker só termina quando passa: testes, revisor de código e, se for
  visual, o júri.
- Chega para você **o pacote pronto para aprovar**, não 30 perguntas.
- No escritório, é a mesa grande no centro, com o chefe e as tarefas saindo
  para as salas, igual à referência.

**Custo:** quase tudo é skill + `herdr-app`, **Mod**. É a fase que mais
multiplica, mas só funciona bem depois das Fases 1 e 2.

## Fase 5. Memória e conta

- Resumo da manhã: o que cada agente fez ontem, o que travou, quanto gastou.
- Gasto de token por agente e por projeto, com limite.
- Memória compartilhada dos projetos, para um agente novo não começar do zero.

## Fase 6 (futuro). Telegram, casa e OpenClaw

- Mensagem no Telegram vai para a Recepção, que distribui igual ao PC. Dá para
  fazer "manda o do site subir a correção" do mercado.
- OpenClaw cuidando da casa (luz, câmeras, rotinas) e conversando com o Bees.
- **Cuidado de segurança, obrigatório antes de ligar:**
  - só o **seu** usuário do Telegram é aceito; qualquer outro é ignorado;
  - ação que apaga, paga, publica ou destrava porta pede confirmação com botão;
  - texto que chega de fora (mensagem encaminhada, e-mail, site) é tratado como
    dado e nunca como ordem. É assim que se invade esse tipo de sistema;
  - o OpenClaw roda isolado e sem acesso às suas senhas e chaves;
  - nada de senha ou chave em mensagem.
- Antes disso, o celular já conectado no Bees resolve boa parte.

## O que não vale a pena

- 3D ao vivo dentro do Bees: mod não roda WebGL. O caminho é fotografar o
  nosso escritório 3D em pedaços (salas, mesas, pessoas em cada estado), com a
  mesma câmera fixa, e o mod montar essas imagens. O visual fica igual ao
  protótipo aprovado. A Colmeia das abelhas sai.
- Agentes "sempre ligados" sem tarefa.
- Mais agentes do que você consegue aprovar. O limite real é o seu tempo de
  revisão, por isso a Fase 4 confere tudo antes de chegar em você.

## Ordem sugerida

1. **Fase 1** + o comando `send_text`: testar se muda o seu dia.
2. **Fase 2**, a Recepção. É o "épico" e usa a mesma peça.
3. **Fase 3**, começando com a rotina de segurança Supabase, que é a que mais
   protege.
4. **Fase 4**, o chefe com a mesa grande.
5. Visual do escritório com imagens geradas, em paralelo, quando o núcleo
   estiver de pé.
6. **Fases 5 e 6.**
