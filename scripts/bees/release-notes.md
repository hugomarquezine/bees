**Bees** é um app de desktop pra rodar seus agentes de IA (Claude Code, Codex e outros) e terminais num lugar só, organizados em spaces. É um fork open source do [Herdr](https://github.com/herdrdev/herdr-app), sob a mesma licença Apache 2.0. Todo o crédito da base é do Herdr e dos seus autores; o Bees não é afiliado ao Herdr.

### O que o Bees traz
- **Recepção:** fale com um lugar só. Ela descobre qual agente cuida daquele projeto e passa o pedido, espera se ele estiver ocupado, ou abre um novo (menu +).
- **Plantão:** rotinas que rodam sozinhas. Descreva do seu jeito ("todo dia útil às 7h vê se algum site caiu") e um agente monta a rotina para você aprovar, ajustar conversando ou descartar. Entende horários como "a cada 2h em dias úteis", "segunda e quinta às 9h" e "todo dia 1º". Cada rodada lê o relatório anterior e diz o que mudou; se está tudo certo, fica quieta com um ✓, se acha algo, avisa. Roda no agy para não gastar seu plano do Claude, e o que apaga, publica ou mexe em banco nunca liga sem você aprovar (menu +).
- **Máquinas:** CPU, memória e disco deste PC e das suas outras máquinas, e o uso do agy (menu +).
- **Boas-vindas em português ou inglês**, com uma página do que o Bees traz a mais.
- **Conversas que não se perdem:** se o PC reiniciar, o Bees reabre cada Claude Code no terminal onde estava, na mesma conversa, sozinho. Se você sair do Claude de propósito, ele não reabre.
- **Escritório:** o escritório 3D dos seus agentes, numa janela própria, uma sala por space. Quem precisa de você ganha um "?" na cabeça e entra na lista "Precisam de você": clique num agente para ver a conversa dele e falar com ele ali mesmo (Claude Code), responder as perguntas deles sem sair do escritório (as perguntas com opções do Claude Code, com a descrição de cada opção ou uma resposta escrita, e o aviso de confiar numa pasta, em português), e "Mostrar no app" leva ao terminal dele (`Ctrl+Shift+H`). No topo do escritório ficam a Recepção, o Plantão (suas rotinas, a próxima rodada e o último resultado) e as Máquinas (CPU, memória, disco e uso do agy), sem sair dele. Precisa do Node.js; só este computador acessa.
- **Abrir projeto:** escolha uma pasta e ela abre como space novo, já com o Claude Code rodando (`Ctrl+Shift+A`).
- Nome e ícone próprios. Na primeira vez, o Bees copia suas configurações do Herdr, sem mexer nelas.

### Instalar no Windows
1. Baixe **Bees-windows-x64.zip** abaixo e descompacte.
2. Rode `instalar-bees.ps1` (botão direito > Executar com o PowerShell), ou abra o `bees.exe` direto.
3. O Bees usa o herdr-core (`hc`) pra rodar os terminais. Se ainda não tiver, a tela inicial instala.

**Aviso:** o `bees.exe` ainda não é assinado digitalmente, então o Windows pode mostrar "O Windows protegeu o computador". Clique em "Mais informações" > "Executar assim mesmo".

Por enquanto só há build pra Windows x64. As mudanças em relação ao Herdr estão em [FORK-CHANGES.md](https://github.com/hugomarquezine/bees/blob/master/FORK-CHANGES.md).
