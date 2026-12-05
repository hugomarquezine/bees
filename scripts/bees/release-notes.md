**Bees** é um app de desktop pra rodar seus agentes de IA (Claude Code, Codex e outros) e terminais num lugar só, organizados em spaces. É um fork open source do [Herdr](https://github.com/herdrdev/herdr-app), sob a mesma licença Apache 2.0. Todo o crédito da base é do Herdr e dos seus autores; o Bees não é afiliado ao Herdr.

### O que o Bees traz
- **Colmeia:** o escritório dos seus agentes. Cada agente é o Zumbi, a abelha mascote do Bees, na sua mesa, numa sala por space: digita quando trabalha, levanta e acena quando precisa de você, sai pra dar uma volta com café quando termina e cochila quando para. Placar no topo, balão com o tempo e a tarefa, 4 cenários (Colmeia, Noite, Neon, Jardim, teclas 1 a 4) e um modo de demonstração. Clique numa abelha pra ir ao terminal dela (`Ctrl+Shift+H`).
- **Abrir projeto:** escolha uma pasta e ela abre como space novo, já com o Claude Code rodando (`Ctrl+Shift+A`).
- Nome e ícone próprios. Na primeira vez, o Bees copia suas configurações do Herdr, sem mexer nelas.

### Instalar no Windows
1. Baixe **Bees-windows-x64.zip** abaixo e descompacte.
2. Rode `instalar-bees.ps1` (botão direito > Executar com o PowerShell), ou abra o `bees.exe` direto.
3. O Bees usa o herdr-core (`hc`) pra rodar os terminais. Se ainda não tiver, a tela inicial instala.

**Aviso:** o `bees.exe` ainda não é assinado digitalmente, então o Windows pode mostrar "O Windows protegeu o computador". Clique em "Mais informações" > "Executar assim mesmo".

Por enquanto só há build pra Windows x64. As mudanças em relação ao Herdr estão em [FORK-CHANGES.md](https://github.com/hugomarquezine/bees/blob/master/FORK-CHANGES.md).
